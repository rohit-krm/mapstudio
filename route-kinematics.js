(function () {
  // Scan route geometry to find sharp corners (> 26 deg turn)
  function detectSharpTurns(routeLine, totalKm) {
    if (!routeLine || totalKm < 0.3) return [];
    const turns = [];
    const sampleStepKm = Math.max(0.03, Math.min(0.12, totalKm / 250));
    const windowKm = Math.max(0.04, Math.min(0.15, sampleStepKm * 1.4));

    for (let d = windowKm * 2; d < totalKm - windowKm * 2; d += sampleStepKm) {
      const pPrev = turf.along(routeLine, d - windowKm, { units: 'kilometers' });
      const pCurr = turf.along(routeLine, d, { units: 'kilometers' });
      const pNext = turf.along(routeLine, d + windowKm, { units: 'kilometers' });

      const b1 = turf.bearing(pPrev, pCurr);
      const b2 = turf.bearing(pCurr, pNext);
      const angleDiff = Math.abs(((b2 - b1 + 540) % 360) - 180);

      if (angleDiff >= 26) {
        const frac = d / totalKm;
        const severity = Math.min(1, (angleDiff - 26) / 65);
        const last = turns[turns.length - 1];
        if (last && Math.abs(frac - last.fraction) < 0.025) {
          if (severity > last.severity) {
            last.fraction = frac;
            last.severity = severity;
          }
        } else {
          turns.push({ fraction: frac, severity });
        }
      }
    }
    return turns;
  }

  // Evaluate speed factor, braking state, sharp-turn zoom boost, and active stop highlight
  function evaluateKinematics({
    travelFrac,
    state,
    computedStops,
    sharpTurns,
    activeHaltStopIdx
  }) {
    const edgeEase = Math.sin(Math.min(1, Math.max(0.015, travelFrac)) * Math.PI);
    let factor = 0.28 + 0.72 * Math.pow(edgeEase, 0.42);
    let isBraking = travelFrac > 0.968;
    let highlightedStopIdx = -1;
    let turnZoomBoost = 0;

    // 1. Sharp Turn Slow-Down + Auto Zoom-In on Corners (for Road Vehicles)
    if (state.mode !== 'flight' && state.mode !== 'train' && Array.isArray(sharpTurns)) {
      const turnRadius = 0.022;
      for (let i = 0; i < sharpTurns.length; i++) {
        const turn = sharpTurns[i];
        const dist = Math.abs(travelFrac - turn.fraction);
        if (dist < turnRadius) {
          const proximity = 1 - dist / turnRadius; // 0 at edge -> 1 at apex
          const smoothBell = Math.sin(proximity * (Math.PI / 2));
          const cornerSlow = 1 - smoothBell * (0.48 + 0.22 * turn.severity);
          if (cornerSlow < factor) {
            factor = cornerSlow;
            // Light brake tap only on entry to sharp corner
            if (travelFrac < turn.fraction && proximity > 0.35) {
              isBraking = true;
            }
          }
          const zoomBoost = smoothBell * (0.85 + 0.55 * turn.severity);
          if (zoomBoost > turnZoomBoost) {
            turnZoomBoost = zoomBoost;
          }
        }
      }
    }

    // 2. Intermediate Stops (~1 second braking before stop + immediate release on depart)
    if (state.mode !== 'flight') {
      const approachRadius = 0.02;
      const departRadius = 0.022;

      for (let i = 0; i < computedStops.length; i++) {
        const stop = computedStops[i];
        const delta = stop.fraction - travelFrac;

        if (delta >= 0 && delta < approachRadius) {
          const norm = delta / approachRadius;
          const minCrawl = state.stopBehavior === 'halt' ? 0.05 : 0.16;
          const brakeCurve = minCrawl + (1 - minCrawl) * Math.pow(norm, 1.4);
          if (brakeCurve < factor) {
            factor = brakeCurve;
            isBraking = true;
          }
          highlightedStopIdx = i;
        } else if (delta < 0 && Math.abs(delta) < departRadius) {
          const norm = Math.abs(delta) / departRadius;
          const minCrawl = state.stopBehavior === 'halt' ? 0.12 : 0.16;
          const accelCurve = minCrawl + (1 - minCrawl) * Math.pow(norm, 0.75);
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
