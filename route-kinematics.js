(function () {
  // Scan route geometry to detect corners:
  // - Moderate turns (> 28 deg) trigger smooth braking & speed recovery
  // - Major/sharp turns (> 44 deg, spaced at least 550m apart) trigger controlled, non-pumping zoom-in
  function detectSharpTurns(routeLine, totalKm) {
    if (!routeLine || totalKm < 0.3) return [];
    const turns = [];
    const sampleStepKm = Math.max(0.03, Math.min(0.1, totalKm / 260));
    const windowKm = Math.max(0.045, Math.min(0.14, sampleStepKm * 1.4));
    const minZoomGapFrac = Math.min(0.18, 0.55 / Math.max(1, totalKm));
    let lastZoomFrac = -1;

    for (let d = windowKm * 2; d < totalKm - windowKm * 2; d += sampleStepKm) {
      const pPrev = turf.along(routeLine, d - windowKm, { units: 'kilometers' });
      const pCurr = turf.along(routeLine, d, { units: 'kilometers' });
      const pNext = turf.along(routeLine, d + windowKm, { units: 'kilometers' });

      const b1 = turf.bearing(pPrev, pCurr);
      const b2 = turf.bearing(pCurr, pNext);
      const angleDiff = Math.abs(((b2 - b1 + 540) % 360) - 180);

      if (angleDiff >= 28) {
        const frac = d / totalKm;
        const severity = Math.min(1, (angleDiff - 28) / 62);
        const allowZoom = angleDiff >= 44 && (lastZoomFrac < 0 || frac - lastZoomFrac >= minZoomGapFrac);

        const last = turns[turns.length - 1];
        if (last && Math.abs(frac - last.fraction) < 0.03) {
          if (severity > last.severity) {
            last.fraction = frac;
            last.severity = severity;
            if (allowZoom && !last.allowZoom) {
              last.allowZoom = true;
              lastZoomFrac = frac;
            }
          }
        } else {
          if (allowZoom) lastZoomFrac = frac;
          turns.push({ fraction: frac, severity, allowZoom });
        }
      }
    }
    return turns;
  }

  // Evaluate speed factor, braking state, controlled turn zoom boost, and active stop highlight
  function evaluateKinematics({
    travelFrac,
    state,
    computedStops,
    sharpTurns,
    activeHaltStopIdx
  }) {
    const edgeEase = Math.sin(Math.min(1, Math.max(0.015, travelFrac)) * Math.PI);
    let factor = 0.3 + 0.7 * Math.pow(edgeEase, 0.4);
    let isBraking = travelFrac > 0.968;
    let highlightedStopIdx = -1;
    let turnZoomBoost = 0;

    const zoomScale = (Number(state.turnZoomIntensity ?? 40) || 0) / 100; // 0.0 to 1.0
    const slowScale = (Number(state.turnSlowIntensity ?? 55) || 0) / 100; // 0.0 to 1.0

    // 1. Balanced Corner Braking + Spaced-Out Smooth Zoom-In (No Rapid Pumping)
    if (state.mode !== 'flight' && state.mode !== 'train' && Array.isArray(sharpTurns)) {
      const brakeRadius = 0.026;
      const zoomRadius = 0.042; // Wider radius so zoom eases in and out gently

      for (let i = 0; i < sharpTurns.length; i++) {
        const turn = sharpTurns[i];
        const dist = Math.abs(travelFrac - turn.fraction);

        // Smooth Corner Braking & Acceleration Recovery
        if (dist < brakeRadius && slowScale > 0) {
          const proximity = 1 - dist / brakeRadius;
          const smoothBell = 0.5 - 0.5 * Math.cos(proximity * Math.PI); // Ultra-smooth cosine bell
          const slowDrop = smoothBell * slowScale * (0.45 + 0.3 * turn.severity);
          const cornerFactor = Math.max(0.22, 1 - slowDrop);

          if (cornerFactor < factor) {
            factor = cornerFactor;
            // Apply brake light smoothly on approach into the corner
            if (travelFrac <= turn.fraction + 0.003 && proximity > 0.28) {
              isBraking = true;
            }
          }
        }

        // Controlled Zoom Pulse ONLY on major spaced-out turns (never pumps on every bend)
        if (turn.allowZoom && dist < zoomRadius && zoomScale > 0) {
          const zProx = 1 - dist / zoomRadius;
          const zBell = 0.5 - 0.5 * Math.cos(zProx * Math.PI);
          const boost = zBell * zoomScale * (0.55 + 0.45 * turn.severity);
          if (boost > turnZoomBoost) {
            turnZoomBoost = boost;
          }
        }
      }
    }

    // 2. Intermediate Stops (~1 second braking before stop + smooth acceleration out)
    if (state.mode !== 'flight') {
      const approachRadius = 0.022;
      const departRadius = 0.024;

      for (let i = 0; i < computedStops.length; i++) {
        const stop = computedStops[i];
        const delta = stop.fraction - travelFrac;

        if (delta >= 0 && delta < approachRadius) {
          const norm = delta / approachRadius;
          const minCrawl = state.stopBehavior === 'halt' ? 0.05 : 0.18;
          const brakeCurve = minCrawl + (1 - minCrawl) * Math.pow(norm, 1.35);
          if (brakeCurve < factor) {
            factor = brakeCurve;
            isBraking = true;
          }
          highlightedStopIdx = i;
        } else if (delta < 0 && Math.abs(delta) < departRadius) {
          const norm = Math.abs(delta) / departRadius;
          const minCrawl = state.stopBehavior === 'halt' ? 0.14 : 0.18;
          const accelCurve = minCrawl + (1 - minCrawl) * Math.pow(norm, 0.72);
          if (accelCurve < factor) {
            factor = accelCurve;
          }
          if (Math.abs(delta) < 0.015) {
            highlightedStopIdx = i;
          }
        }
      }
    }

    if (activeHaltStopIdx !== -1) {
      factor = 0;
      isBraking = true;
      highlightedStopIdx = activeHaltStopIdx;
    }

    return {
      factor: Math.max(0, factor),
      isBraking,
      highlightedStopIdx,
      turnZoomBoost
    };
  }

  window.RouteKinematics = {
    detectSharpTurns,
    evaluateKinematics
  };
})();
