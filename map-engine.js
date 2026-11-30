(function () {
  let map = null;
  let state = null;
  let rafId = null;
  let isPlaying = false;
  let progress = 0;
  let lastTimestamp = null;
  let routeLine = null;
  let totalKm = 0;
  let computedStops = [];
  let wheelPhase = 0;
  let smoothedBearing = null;
  let smoothedScreenAngle = null;
  let onCompleteCallback = null;

  // Brief Halt runtime state
  let activeHaltStopIdx = -1;
  let haltRemainingSec = 0;
  let completedHaltIndices = new Set();

  const overlayCanvas = document.getElementById('overlay-canvas');
  const ctx = overlayCanvas.getContext('2d');

  const hudSpeed = document.getElementById('hud-speed');
  const hudCovered = document.getElementById('hud-covered');
  const hudTotal = document.getElementById('hud-total');
  const hudProgressFill = document.getElementById('hud-progress-fill');
  const hudProgressDot = document.getElementById('hud-progress-dot');
  const scrubber = document.getElementById('timeline-scrubber');

  function getMapStyle() {
    const isNight = state && state.theme === 'night';
    return {
      version: 8,
      projection: { type: 'globe' },
      sources: {
        esriSatellite: {
          type: 'raster',
          tiles: [
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
          ],
          tileSize: 256
        },
        esriLabels: {
          type: 'raster',
          tiles: [
            'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'
          ],
          tileSize: 256
        }
      },
      layers: [
        {
          id: 'satellite-base',
          type: 'raster',
          source: 'esriSatellite',
          paint: isNight
            ? {
                'raster-brightness-max': 0.34,
                'raster-brightness-min': 0.02,
                'raster-saturation': -0.35,
                'raster-contrast': 0.25,
                'raster-hue-rotate': 200
              }
            : {
                'raster-brightness-max': 1,
                'raster-brightness-min': 0,
                'raster-saturation': 0.08,
                'raster-contrast': 0.08,
                'raster-hue-rotate': 0
              }
        },
        {
          id: 'place-labels',
          type: 'raster',
          source: 'esriLabels',
          paint: { 'raster-opacity': isNight ? 0.65 : 0.85 }
        }
      ]
    };
  }

  function init(newState) {
    state = newState;
    progress = 0;
    lastTimestamp = null;
    smoothedBearing = null;
    smoothedScreenAngle = null;
    wheelPhase = 0;
    activeHaltStopIdx = -1;
    haltRemainingSec = 0;
    completedHaltIndices.clear();

    buildRouteData();

    if (hudTotal) {
      hudTotal.textContent = Math.round(totalKm);
    }

    if (map) {
      map.remove();
      map = null;
    }

    const startCoord = state.routeCoords[0];
    const initialZoom = state.earthZoomIn ? 2.1 : state.routeZoom;
    const initialPitch = state.earthZoomIn ? 0 : state.tilt;

    map = new maplibregl.Map({
      container: 'map-container',
      style: getMapStyle(),
      center: startCoord,
      zoom: initialZoom,
      pitch: initialPitch,
      bearing: 0,
      preserveDrawingBuffer: true,
      antialias: true,
      interactive: false
    });

    map.on('load', () => {
      map.resize();
      setupRouteLayers();
      resizeOverlay();
      isPlaying = true;
      document.getElementById('btn-play-pause').textContent = '❚❚';
      startLoop();
    });
  }

  function buildRouteData() {
    const coords = state.routeCoords || [];
    if (coords.length < 2) return;

    routeLine = turf.lineString(coords);
    totalKm = Math.max(1, turf.length(routeLine, { units: 'kilometers' }));

    if (state.mode === 'flight') {
      computedStops = [];
      return;
    }

    computedStops = (state.stops || [])
      .filter((s) => s.name && s.name.trim())
      .map((s, idx) => {
        const kmFromDest = Math.max(0.1, Math.min(totalKm - 0.1, Number(s.kmFromDest) || 0));
        const distFromStart = Math.max(0.05, totalKm - kmFromDest);
        const fraction = Math.max(0.04, Math.min(0.96, distFromStart / totalKm));
        const pt = turf.along(routeLine, distFromStart, { units: 'kilometers' });
        return {
          name: s.name.trim(),
          kmFromDest,
          fraction,
          coord: pt.geometry.coordinates,
          side: idx % 2 === 0 ? -1 : 1
        };
      })
      .sort((a, b) => a.fraction - b.fraction);
  }

  function setupRouteLayers() {
    if (!map || !routeLine) return;

    const isFlight = state.mode === 'flight';
    const isTrain = state.mode === 'train';
    const isRoadVehicle = state.mode === 'car' || state.mode === 'bus' || state.mode === 'bike';
    const isNight = state.theme === 'night';

    map.addSource('full-route', {
      type: 'geojson',
      data: routeLine
    });

    map.addSource('active-route', {
      type: 'geojson',
      data: turf.lineString([state.routeCoords[0], state.routeCoords[0]])
    });

    // Night Mode Golden Streetlights Glow
    map.addLayer({
      id: 'night-streetlights-glow',
      type: 'line',
      source: 'full-route',
      layout: { 'line-join': 'round', 'line-cap': 'butt' },
      paint: {
        'line-color': '#fbbf24',
        'line-width': 18,
        'line-dasharray': [0.25, 2.8],
        'line-blur': 4,
        'line-opacity': isNight && !isFlight ? 0.72 : 0
      }
    });

    map.addLayer({
      id: 'night-streetlights-bulbs',
      type: 'line',
      source: 'full-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#fef08a',
        'line-width': 14,
        'line-dasharray': [0.08, 2.97],
        'line-opacity': isNight && !isFlight ? 0.92 : 0
      }
    });

    // Road Shoulder
    map.addLayer({
      id: 'road-shoulder-layer',
      type: 'line',
      source: 'full-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': isFlight ? '#38bdf8' : isNight ? '#64748b' : '#e2e8f0',
        'line-width': isFlight ? 2.5 : 13,
        'line-dasharray': isFlight ? [3, 3] : [1, 0],
        'line-opacity': isFlight ? 0.55 : 0.85
      }
    });

    // Asphalt Road Surface
    map.addLayer({
      id: 'road-tarmac-layer',
      type: 'line',
      source: 'full-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': isNight ? '#090d16' : state.borderColor,
        'line-width': isFlight ? 0 : 10,
        'line-opacity': isFlight ? 0 : 0.96
      }
    });

    // Center Highway Dashed Lane Markings
    map.addLayer({
      id: 'road-center-dashes',
      type: 'line',
      source: 'full-route',
      layout: { 'line-join': 'round', 'line-cap': 'butt' },
      paint: {
        'line-color': isNight ? '#fde047' : '#f8fafc',
        'line-width': 1.6,
        'line-dasharray': [2.5, 2.5],
        'line-opacity': isRoadVehicle ? 0.78 : 0
      }
    });

    // Covered Path Progress Glow
    map.addLayer({
      id: 'covered-route-glow',
      type: 'line',
      source: 'active-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': isFlight ? '#ffffff' : state.pathColor,
        'line-width': isFlight ? 8 : isNight ? 15 : 12,
        'line-opacity': isNight ? 0.55 : 0.35,
        'line-blur': 4
      }
    });

    map.addLayer({
      id: 'covered-route-main',
      type: 'line',
      source: 'active-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': isFlight ? '#e0f2fe' : state.pathColor,
        'line-width': isFlight ? 3.5 : 7.5,
        'line-opacity': 0.98
      }
    });

    // Railway Sleepers & Steel Rails
    map.addLayer({
      id: 'train-sleepers-layer',
      type: 'line',
      source: 'full-route',
      layout: { 'line-join': 'butt', 'line-cap': 'butt' },
      paint: {
        'line-color': '#cbd5e1',
        'line-width': 11,
        'line-dasharray': [0.4, 0.9],
        'line-opacity': isTrain ? 0.95 : 0
      }
    });

    map.addLayer({
      id: 'train-rails-layer',
      type: 'line',
      source: 'full-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#94a3b8',
        'line-width': 3.5,
        'line-opacity': isTrain ? 0.9 : 0
      }
    });
  }

  function resizeOverlay() {
    const container = document.getElementById('video-frame-container');
    if (!container) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = container.getBoundingClientRect();
    overlayCanvas.width = Math.floor(rect.width * dpr);
    overlayCanvas.height = Math.floor(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  window.addEventListener('resize', () => {
    if (map) map.resize();
    resizeOverlay();
  });

  // Tight ~1-second Braking Curve before Stop + Highlight Detection
  function evaluateKinematics(travelFrac) {
    const edgeEase = Math.sin(Math.min(1, Math.max(0.015, travelFrac)) * Math.PI);
    let factor = 0.25 + 0.75 * Math.pow(edgeEase, 0.42);
    // Final arrival brake only in the last ~1 second before destination
    let isBraking = travelFrac > 0.965;
    let highlightedStopIdx = -1;

    if (state.mode !== 'flight') {
      // Tight approach radius (~1 to 1.2 seconds before reaching stop)
      const approachRadius = 0.022;
      const departRadius = 0.025;

      for (let i = 0; i < computedStops.length; i++) {
        const stop = computedStops[i];
        const delta = stop.fraction - travelFrac;

        if (delta >= 0 && delta < approachRadius) {
          const norm = delta / approachRadius; // 1 -> 0
          const minCrawl = state.stopBehavior === 'halt' ? 0.05 : 0.15;
          const brakeCurve = minCrawl + (1 - minCrawl) * Math.pow(norm, 1.4);
          if (brakeCurve < factor) {
            factor = brakeCurve;
            isBraking = true;
          }
          highlightedStopIdx = i;
        } else if (delta < 0 && Math.abs(delta) < departRadius) {
          // Smooth acceleration leaving stop (brake lights immediately OFF)
          const norm = Math.abs(delta) / departRadius;
          const minCrawl = state.stopBehavior === 'halt' ? 0.1 : 0.15;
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
      highlightedStopIdx
    };
  }

  function startLoop() {
    if (rafId) cancelAnimationFrame(rafId);

    function tick(ts) {
      if (!lastTimestamp) lastTimestamp = ts;
      const dt = Math.min(0.05, (ts - lastTimestamp) / 1000);
      lastTimestamp = ts;

      if (isPlaying && state && routeLine) {
        const introShare = state.earthZoomIn ? 0.15 : 0;
        const outroShare = state.earthZoomOut ? 0.13 : 0;
        const travelShare = 1 - introShare - outroShare;

        const safeSpeed = Math.max(5, state.maxSpeed);
        const baseTravelSec = Math.max(7, Math.min(75, (60 / safeSpeed) * 14));
        const totalDuration = baseTravelSec / travelShare;

        if (progress > introShare && progress < 1 - outroShare) {
          const travelFrac = (progress - introShare) / travelShare;

          if (state.mode !== 'flight' && state.stopBehavior === 'halt') {
            if (activeHaltStopIdx !== -1) {
              haltRemainingSec -= dt;
              if (haltRemainingSec <= 0) {
                completedHaltIndices.add(activeHaltStopIdx);
                activeHaltStopIdx = -1;
                haltRemainingSec = 0;
              }
            } else {
              for (let i = 0; i < computedStops.length; i++) {
                if (!completedHaltIndices.has(i) && Math.abs(travelFrac - computedStops[i].fraction) < 0.005) {
                  activeHaltStopIdx = i;
                  haltRemainingSec = Math.max(0.5, Math.min(5, Number(state.haltSeconds) || 1.5));
                  progress = introShare + computedStops[i].fraction * travelShare;
                  break;
                }
              }
            }
          }

          if (activeHaltStopIdx === -1) {
            const kin = evaluateKinematics(travelFrac);
            const stepScale = Math.max(0.14, kin.factor);
            progress += (dt / totalDuration) * stepScale;
          }
        } else {
          progress += dt / totalDuration;
        }

        if (progress >= 1) {
          progress = 1;
          isPlaying = false;
          document.getElementById('btn-play-pause').textContent = '▶';
          renderFrame(1);
          if (typeof onCompleteCallback === 'function') {
            const cb = onCompleteCallback;
            onCompleteCallback = null;
            cb();
          }
          return;
        }
      }

      renderFrame(progress);
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
  }

  function renderFrame(p) {
    if (!map || !routeLine) return;

    scrubber.value = Math.round(p * 1000);

    const introShare = state.earthZoomIn ? 0.15 : 0;
    const outroShare = state.earthZoomOut ? 0.13 : 0;
    const travelShare = 1 - introShare - outroShare;

    let travelFrac = 0;
    let camZoom = state.routeZoom;
    let camPitch = state.tilt;
    let currentSpeedKmh = 0;
    let isBraking = false;
    let highlightedStopIdx = -1;

    if (p < introShare) {
      const t = easeInOutCubic(p / introShare);
      camZoom = 2.1 + (state.routeZoom - 2.1) * t;
      camPitch = state.tilt * t;
      travelFrac = 0;
      currentSpeedKmh = 0;
    } else if (p <= 1 - outroShare) {
      travelFrac = Math.min(1, Math.max(0, (p - introShare) / travelShare));
      camZoom = state.routeZoom;
      camPitch = state.tilt;

      const kin = evaluateKinematics(travelFrac);
      isBraking = kin.isBraking;
      highlightedStopIdx = kin.highlightedStopIdx;

      const modeMult = state.mode === 'flight' ? 4.5 : 1;
      currentSpeedKmh = activeHaltStopIdx !== -1 ? 0 : Math.round(state.maxSpeed * kin.factor * modeMult);
      if (currentSpeedKmh > 0) {
        wheelPhase += (Math.min(180, currentSpeedKmh) / 45) * 0.45;
      }
    } else {
      travelFrac = 1;
      const t = easeInOutCubic((p - (1 - outroShare)) / outroShare);
      camZoom = state.routeZoom - (state.routeZoom - 2.3) * t;
      camPitch = state.tilt * (1 - t);
      currentSpeedKmh = 0;
      isBraking = true;
    }

    const coveredKm = totalKm * travelFrac;
    const currentPt = turf.along(routeLine, coveredKm, { units: 'kilometers' });
    const stepAheadKm = Math.max(0.02, Math.min(0.22, totalKm * 0.01));
    const lookAheadPt = turf.along(
      routeLine,
      Math.min(totalKm, coveredKm + stepAheadKm),
      { units: 'kilometers' }
    );
    const lookBehindPt = turf.along(
      routeLine,
      Math.max(0, coveredKm - stepAheadKm),
      { units: 'kilometers' }
    );

    const rawBearing = turf.bearing(
      coveredKm < totalKm - stepAheadKm ? currentPt : lookBehindPt,
      coveredKm < totalKm - stepAheadKm ? lookAheadPt : currentPt
    );

    if (smoothedBearing === null) {
      smoothedBearing = rawBearing;
    } else {
      const diff = ((rawBearing - smoothedBearing + 540) % 360) - 180;
      smoothedBearing += diff * 0.1;
    }

    if (coveredKm > 0.005) {
      const sliced = turf.lineSliceAlong(routeLine, 0, coveredKm, { units: 'kilometers' });
      const activeSrc = map.getSource('active-route');
      if (activeSrc) activeSrc.setData(sliced);
    }

    map.jumpTo({
      center: currentPt.geometry.coordinates,
      zoom: camZoom,
      pitch: camPitch,
      bearing: state.mode === 'flight' ? smoothedBearing * 0.2 : smoothedBearing * 0.42
    });

    const p1 = map.project(
      coveredKm < totalKm - stepAheadKm ? currentPt.geometry.coordinates : lookBehindPt.geometry.coordinates
    );
    const p2 = map.project(
      coveredKm < totalKm - stepAheadKm ? lookAheadPt.geometry.coordinates : currentPt.geometry.coordinates
    );

    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const rawScreenAngle = Math.hypot(dx, dy) > 0.001 ? Math.atan2(dy, dx) + Math.PI / 2 : 0;

    if (smoothedScreenAngle === null) {
      smoothedScreenAngle = rawScreenAngle;
    } else {
      let aDiff = rawScreenAngle - smoothedScreenAngle;
      while (aDiff > Math.PI) aDiff -= Math.PI * 2;
      while (aDiff < -Math.PI) aDiff += Math.PI * 2;
      smoothedScreenAngle += aDiff * 0.25;
    }

    const pct = Math.min(100, Math.max(0, travelFrac * 100));
    hudSpeed.textContent = Math.round(currentSpeedKmh);
    hudCovered.textContent = Math.round(coveredKm);
    if (hudTotal) hudTotal.textContent = Math.round(totalKm);
    if (hudProgressFill) hudProgressFill.style.width = `${pct}%`;
    if (hudProgressDot) hudProgressDot.style.left = `${pct}%`;

    drawOverlay(
      currentPt.geometry.coordinates,
      smoothedScreenAngle,
      travelFrac,
      currentSpeedKmh > 0,
      isBraking,
      highlightedStopIdx,
      camZoom
    );
  }

  function drawOverlay(vehicleLngLat, screenAngleRad, travelFrac, isMoving, isBraking, highlightedStopIdx, camZoom) {
    const w = overlayCanvas.clientWidth;
    const h = overlayCanvas.clientHeight;
    ctx.clearRect(0, 0, w, h);

    const isNight = state.theme === 'night';

    if (isNight) {
      const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, Math.max(w, h) * 0.75);
      vig.addColorStop(0, 'rgba(2, 6, 23, 0)');
      vig.addColorStop(1, 'rgba(2, 6, 23, 0.42)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    // 1. Draw Intermediate Stops strictly clamped inside screen bounds
    if (state.mode !== 'flight' && camZoom >= 9.5) {
      computedStops.forEach((stop, idx) => {
        const screenPt = map.project(stop.coord);
        if (screenPt.x < -80 || screenPt.x > w + 80 || screenPt.y < -80 || screenPt.y > h + 80) return;

        const passed = travelFrac >= stop.fraction - 0.005;
        const isPopped = idx === highlightedStopIdx;
        drawStopMarker(ctx, screenPt.x, screenPt.y, stop.name, stop.side, passed, isPopped, w, h);
      });
    }

    // 2. Draw Start & Destination Bold Hindi Badges (also screen-clamped)
    const startPt = map.project(state.routeCoords[0]);
    const endPt = map.project(state.routeCoords[state.routeCoords.length - 1]);

    drawEndpointBadge(ctx, startPt.x, startPt.y, state.start.displayLabel, '#22c55e', true, w, h);
    drawEndpointBadge(ctx, endPt.x, endPt.y, state.end.displayLabel, '#ef4444', false, w, h);

    // 3. Draw Vehicle Centered at Screen Middle
    const vPt = map.project(vehicleLngLat);
    const drawX = Number.isFinite(vPt.x) ? vPt.x : w / 2;
    const drawY = Number.isFinite(vPt.y) ? vPt.y : h / 2;

    ctx.save();
    ctx.translate(drawX, drawY);
    ctx.rotate(screenAngleRad);

    if (state.mode === 'train') {
      drawTrainSprite(ctx, wheelPhase, isNight);
    } else if (state.mode === 'bus') {
      drawBusSprite(ctx, wheelPhase, isMoving, isBraking, isNight);
    } else if (state.mode === 'bike') {
      drawBikeSprite(ctx, wheelPhase, isMoving, isBraking, isNight);
    } else if (state.mode === 'flight') {
      const altitude = Math.sin(travelFrac * Math.PI);
      drawPlaneSprite(ctx, altitude);
    } else {
      drawCarSprite(ctx, wheelPhase, isMoving, isBraking, isNight);
    }

    ctx.restore();
  }

  function drawEndpointBadge(c, x, y, label, pinColor, isStart, canvasW, canvasH) {
    if (!label) return;
    c.save();

    c.beginPath();
    c.arc(x, y, 7, 0, Math.PI * 2);
    c.fillStyle = pinColor;
    c.fill();
    c.lineWidth = 2.5;
    c.strokeStyle = '#ffffff';
    c.stroke();

    c.font = '800 15px "Noto Sans Devanagari", "Inter", sans-serif';
    const textW = c.measureText(label).width;
    const padX = 12;
    const boxW = Math.min(canvasW - 24, textW + padX * 2);
    const boxH = 30;
    const margin = 12;

    const boxX = Math.max(margin, Math.min(canvasW - boxW - margin, x - boxW / 2));
    const rawBoxY = isStart ? y + 12 : y - boxH - 12;
    const boxY = Math.max(64, Math.min(canvasH - boxH - margin, rawBoxY));

    c.fillStyle = 'rgba(9, 13, 22, 0.88)';
    roundRect(c, boxX, boxY, boxW, boxH, 9);
    c.fill();

    c.lineWidth = 1.5;
    c.strokeStyle = pinColor;
    c.stroke();

    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, boxX + boxW / 2, boxY + boxH / 2 + 1, boxW - 12);
    c.restore();
  }

  // Screen-Safe Stop Marker: Auto-flips side & strictly clamps inside video frame so text NEVER clips!
  function drawStopMarker(c, x, y, name, preferredSide, passed, isPopped, canvasW, canvasH) {
    c.save();

    const flagX = x + preferredSide * 10;
    const flagY = y - 15;

    // Roadside Flag Pole & Pennant
    c.strokeStyle = '#f8fafc';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(flagX, y + 4);
    c.lineTo(flagX, flagY);
    c.stroke();

    c.fillStyle = passed || isPopped ? '#22c55e' : '#f59e0b';
    c.beginPath();
    c.moveTo(flagX, flagY);
    c.lineTo(flagX + preferredSide * 11, flagY + 4);
    c.lineTo(flagX, flagY + 8);
    c.closePath();
    c.fill();

    // Measure label size (slightly larger when highlighted, but strictly fitted inside screen width)
    const fontSize = isPopped ? 14 : 12.5;
    c.font = `800 ${fontSize}px "Noto Sans Devanagari", "Inter", sans-serif`;
    const checkPrefix = passed || isPopped ? '✓ ' : '';
    const displayText = `${checkPrefix}${name}`;
    const textW = c.measureText(displayText).width;
    const padX = isPopped ? 10 : 8;
    const boxW = Math.min(canvasW - 24, textW + padX * 2);
    const boxH = isPopped ? 28 : 24;
    const margin = 12;

    // Choose side with enough horizontal space; flip if preferred side overflows screen edge
    let side = preferredSide;
    if (side === 1 && flagX + 8 + boxW > canvasW - margin) {
      side = -1;
    } else if (side === -1 && flagX - 8 - boxW < margin) {
      side = 1;
    }

    let boxX = side === 1 ? flagX + 8 : flagX - boxW - 8;
    // Final hard clamp so not even 1 pixel goes outside the left or right video border
    boxX = Math.max(margin, Math.min(canvasW - boxW - margin, boxX));

    // Keep vertically clear of top HUD (66px) and bottom edge
    let boxY = y - boxH / 2;
    // If vehicle is right under the badge when popped, nudge slightly downward/upward so vehicle doesn't cover text
    if (isPopped && Math.abs(boxX + boxW / 2 - canvasW / 2) < boxW * 0.55) {
      boxY = y + 26;
    }
    boxY = Math.max(66, Math.min(canvasH - boxH - margin, boxY));

    if (isPopped) {
      c.shadowColor = 'rgba(34, 197, 94, 0.9)';
      c.shadowBlur = 14;
    }

    c.fillStyle = isPopped
      ? 'rgba(5, 150, 105, 0.96)'
      : passed
      ? 'rgba(6, 78, 59, 0.92)'
      : 'rgba(15, 23, 42, 0.88)';
    roundRect(c, boxX, boxY, boxW, boxH, 8);
    c.fill();

    c.shadowBlur = 0;
    c.lineWidth = isPopped ? 1.8 : 1.2;
    c.strokeStyle = isPopped ? '#ffffff' : passed ? '#22c55e' : 'rgba(255,255,255,0.3)';
    c.stroke();

    c.fillStyle = isPopped ? '#ffffff' : passed ? '#86efac' : '#f8fafc';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(displayText, boxX + boxW / 2, boxY + boxH / 2 + 1, boxW - 10);

    c.restore();
  }

  function drawBrakeGlow(c, leftX, rightX, rearY, width, isBraking) {
    if (!isBraking) return;
    c.save();
    c.shadowColor = '#ff1e1e';
    c.shadowBlur = 16;
    c.fillStyle = '#ff2a2a';
    c.fillRect(leftX, rearY, width, 3.2);
    c.fillRect(rightX, rearY, width, 3.2);

    const rearGlow = c.createRadialGradient(0, rearY + 6, 1, 0, rearY + 6, 20);
    rearGlow.addColorStop(0, 'rgba(239, 68, 68, 0.72)');
    rearGlow.addColorStop(1, 'rgba(239, 68, 68, 0)');
    c.fillStyle = rearGlow;
    c.beginPath();
    c.arc(0, rearY + 6, 20, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function drawCarSprite(c, phase, isMoving, isBraking, isNight) {
    const vibX = isMoving ? Math.sin(phase * 14) * 0.25 : 0;
    c.translate(vibX, 0);

    const beamLen = isNight ? -92 : -56;
    const beamSpread = isNight ? 28 : 18;
    const beamAlpha = isNight ? 0.82 : 0.48;
    const beamGrad = c.createLinearGradient(0, -21, 0, beamLen);
    beamGrad.addColorStop(0, `rgba(254, 249, 195, ${beamAlpha})`);
    beamGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    c.fillStyle = beamGrad;
    c.beginPath();
    c.moveTo(-8, -21);
    c.lineTo(-beamSpread, beamLen);
    c.lineTo(beamSpread, beamLen);
    c.lineTo(8, -21);
    c.closePath();
    c.fill();

    [
      [-12.5, -14],
      [9, -14],
      [-12.5, 7],
      [9, 7]
    ].forEach(([wx, wy]) => {
      c.fillStyle = '#090d16';
      roundRect(c, wx, wy, 3.8, 8.5, 1.6);
      c.fill();
      const treadY = (phase * 12) % 6;
      c.fillStyle = '#64748b';
      c.fillRect(wx + 0.5, wy + 1 + treadY, 2.8, 1.4);
    });

    c.fillStyle = 'rgba(0, 0, 0, 0.45)';
    roundRect(c, -9.5, -20, 21, 42, 6.5);
    c.fill();

    c.fillStyle = '#e2e8f0';
    roundRect(c, -13, -9, 3.5, 2.5, 1);
    c.fill();
    roundRect(c, 9.5, -9, 3.5, 2.5, 1);
    c.fill();

    const bodyGrad = c.createLinearGradient(-10, -21, 10, 21);
    bodyGrad.addColorStop(0, '#ffffff');
    bodyGrad.addColorStop(0.5, '#f1f5f9');
    bodyGrad.addColorStop(1, '#cbd5e1');
    c.fillStyle = bodyGrad;
    roundRect(c, -10.5, -21, 21, 42, 6.5);
    c.fill();

    c.lineWidth = 1.2;
    c.strokeStyle = '#475569';
    c.stroke();

    c.fillStyle = '#0f172a';
    c.beginPath();
    c.moveTo(-8, -11);
    c.lineTo(8, -11);
    c.lineTo(7, -4);
    c.lineTo(-7, -4);
    c.closePath();
    c.fill();

    c.fillStyle = '#e2e8f0';
    roundRect(c, -7.2, -3, 14.4, 12, 2.5);
    c.fill();
    c.fillStyle = '#1e293b';
    roundRect(c, -5, -1.5, 10, 5.5, 1.5);
    c.fill();

    c.fillStyle = '#0f172a';
    c.beginPath();
    c.moveTo(-7, 10);
    c.lineTo(7, 10);
    c.lineTo(8, 15.5);
    c.lineTo(-8, 15.5);
    c.closePath();
    c.fill();

    c.fillStyle = '#fef08a';
    c.fillRect(-8.5, -20.8, 4.5, 2);
    c.fillRect(4, -20.8, 4.5, 2);

    drawBrakeGlow(c, -9, 4, 18.8, 5, isBraking);
  }

  function drawBusSprite(c, phase, isMoving, isBraking, isNight) {
    const vibX = isMoving ? Math.sin(phase * 12) * 0.2 : 0;
    c.translate(vibX, 0);

    const beamLen = isNight ? -105 : -68;
    const beamSpread = isNight ? 32 : 22;
    const beamAlpha = isNight ? 0.85 : 0.48;
    const beamGrad = c.createLinearGradient(0, -32, 0, beamLen);
    beamGrad.addColorStop(0, `rgba(254, 249, 195, ${beamAlpha})`);
    beamGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    c.fillStyle = beamGrad;
    c.beginPath();
    c.moveTo(-10, -32);
    c.lineTo(-beamSpread, beamLen);
    c.lineTo(beamSpread, beamLen);
    c.lineTo(10, -32);
    c.closePath();
    c.fill();

    [
      [-14.5, -22],
      [10.5, -22],
      [-14.5, 12],
      [10.5, 12],
      [-14.5, 22],
      [10.5, 22]
    ].forEach(([wx, wy]) => {
      c.fillStyle = '#090d16';
      roundRect(c, wx, wy, 4, 8, 1.5);
      c.fill();
      const treadY = (phase * 12) % 5;
      c.fillStyle = '#64748b';
      c.fillRect(wx + 0.6, wy + 1 + treadY, 2.8, 1.4);
    });

    c.fillStyle = 'rgba(0, 0, 0, 0.48)';
    roundRect(c, -11.5, -31, 25, 64, 6);
    c.fill();

    c.fillStyle = '#f8fafc';
    roundRect(c, -12.5, -32, 25, 64, 6);
    c.fill();
    c.lineWidth = 1.4;
    c.strokeStyle = '#334155';
    c.stroke();

    c.fillStyle = '#f97316';
    c.fillRect(-12, -22, 2.5, 48);
    c.fillRect(9.5, -22, 2.5, 48);

    c.fillStyle = '#0f172a';
    roundRect(c, -10.5, -29.5, 21, 7.5, 2.5);
    c.fill();

    c.fillStyle = '#cbd5e1';
    roundRect(c, -7, -14, 14, 13, 2.5);
    c.fill();
    roundRect(c, -7, 6, 14, 13, 2.5);
    c.fill();

    c.fillStyle = '#0f172a';
    roundRect(c, -9.5, 26, 19, 3.5, 1.5);
    c.fill();

    c.fillStyle = '#fef08a';
    c.fillRect(-10.5, -31.8, 5, 2);
    c.fillRect(5.5, -31.8, 5, 2);

    drawBrakeGlow(c, -11, 5.5, 29.8, 5.5, isBraking);
  }

  function drawTrainSprite(c, phase, isNight) {
    const beamLen = isNight ? -115 : -72;
    const beamAlpha = isNight ? 0.85 : 0.48;
    const grad = c.createLinearGradient(0, -36, 0, beamLen);
    grad.addColorStop(0, `rgba(224, 242, 254, ${beamAlpha})`);
    grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(-6, -36);
    c.lineTo(-22, beamLen);
    c.lineTo(22, beamLen);
    c.lineTo(6, -36);
    c.closePath();
    c.fill();

    c.fillStyle = '#f8fafc';
    roundRect(c, -9.5, -36, 19, 72, 7.5);
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = '#0284c7';
    c.stroke();

    c.fillStyle = '#0284c7';
    c.fillRect(-9, -25, 3, 56);
    c.fillRect(6, -25, 3, 56);

    c.fillStyle = '#0f172a';
    roundRect(c, -6.5, -31, 13, 6.5, 3);
    c.fill();

    const pulse = Math.sin(phase * 4) * 1;
    c.fillStyle = '#94a3b8';
    roundRect(c, -5, -15, 10, 12, 2);
    c.fill();
    roundRect(c, -5, 9, 10, 15, 2);
    c.fill();

    c.strokeStyle = '#38bdf8';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-6, 2 + pulse);
    c.lineTo(6, 2 + pulse);
    c.stroke();
  }

  function drawBikeSprite(c, phase, isMoving, isBraking, isNight) {
    const lean = isMoving ? Math.sin(phase * 6) * 0.04 : 0;
    c.rotate(lean);

    const beamLen = isNight ? -85 : -54;
    const beamAlpha = isNight ? 0.85 : 0.52;
    const beamGrad = c.createLinearGradient(0, -21, 0, beamLen);
    beamGrad.addColorStop(0, `rgba(254, 249, 195, ${beamAlpha})`);
    beamGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    c.fillStyle = beamGrad;
    c.beginPath();
    c.moveTo(-4, -21);
    c.lineTo(-20, beamLen);
    c.lineTo(20, beamLen);
    c.lineTo(4, -21);
    c.closePath();
    c.fill();

    c.fillStyle = 'rgba(0, 0, 0, 0.42)';
    roundRect(c, -6, -18, 14, 38, 6);
    c.fill();

    const treadY = (phase * 16) % 7;
    c.fillStyle = '#090d16';
    roundRect(c, -3.4, -21, 6.8, 11, 2.5);
    c.fill();
    roundRect(c, -3.4, 10, 6.8, 11, 2.5);
    c.fill();

    c.fillStyle = '#64748b';
    c.fillRect(-2.4, -20 + treadY, 4.8, 1.6);
    c.fillRect(-2.4, 11 + treadY, 4.8, 1.6);

    c.strokeStyle = '#cbd5e1';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-12, -9);
    c.lineTo(12, -9);
    c.stroke();

    c.fillStyle = '#f97316';
    roundRect(c, -6, -13, 12, 24, 5);
    c.fill();
    c.strokeStyle = '#9a3412';
    c.lineWidth = 1.2;
    c.stroke();

    c.fillStyle = '#1e293b';
    roundRect(c, -9.5, -4, 19, 11, 5);
    c.fill();

    c.strokeStyle = '#334155';
    c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(-8, -2);
    c.lineTo(-10.5, -9);
    c.moveTo(8, -2);
    c.lineTo(10.5, -9);
    c.stroke();

    c.beginPath();
    c.arc(0, 0, 6.2, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    c.strokeStyle = '#0f172a';
    c.lineWidth = 1.5;
    c.stroke();

    c.beginPath();
    c.arc(0, -1.5, 5, Math.PI * 1.15, Math.PI * 1.85);
    c.strokeStyle = '#0284c7';
    c.lineWidth = 2.5;
    c.stroke();

    if (isBraking) {
      c.save();
      c.shadowColor = '#ff1e1e';
      c.shadowBlur = 14;
      c.fillStyle = '#ff2a2a';
      c.fillRect(-3, 19.2, 6, 2.8);
      c.restore();
    }
  }

  function drawPlaneSprite(c, altitude) {
    const scale = 1 + altitude * 0.42;
    const shadowOffsetX = 18 + altitude * 48;
    const shadowOffsetY = 18 + altitude * 48;
    const shadowAlpha = Math.max(0.14, 0.36 - altitude * 0.18);

    c.save();
    c.translate(shadowOffsetX, shadowOffsetY);
    c.scale(0.85, 0.85);
    c.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
    c.beginPath();
    c.moveTo(0, -24);
    c.lineTo(28, 7);
    c.lineTo(28, 11);
    c.lineTo(0, 3);
    c.lineTo(-28, 11);
    c.lineTo(-28, 7);
    c.closePath();
    c.fill();
    c.restore();

    c.save();
    c.scale(scale, scale);

    c.fillStyle = '#e2e8f0';
    c.beginPath();
    c.moveTo(0, -11);
    c.lineTo(30, 7);
    c.lineTo(30, 11);
    c.lineTo(0, 3);
    c.lineTo(-30, 11);
    c.lineTo(-30, 7);
    c.closePath();
    c.fill();
    c.strokeStyle = '#94a3b8';
    c.lineWidth = 1;
    c.stroke();

    c.fillStyle = '#475569';
    roundRect(c, -14, -2, 4, 8, 1.5);
    c.fill();
    roundRect(c, 10, -2, 4, 8, 1.5);
    c.fill();

    c.fillStyle = '#cbd5e1';
    c.beginPath();
    c.moveTo(0, 15);
    c.lineTo(11, 24);
    c.lineTo(0, 21);
    c.lineTo(-11, 24);
    c.closePath();
    c.fill();

    c.fillStyle = '#ffffff';
    roundRect(c, -4, -26, 8, 50, 4);
    c.fill();
    c.strokeStyle = '#64748b';
    c.lineWidth = 1;
    c.stroke();

    c.fillStyle = '#0284c7';
    roundRect(c, -2.4, -22, 4.8, 4.5, 1.8);
    c.fill();

    c.fillStyle = '#ef4444';
    c.beginPath();
    c.arc(-29.5, 8.5, 1.5, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#22c55e';
    c.beginPath();
    c.arc(29.5, 8.5, 1.5, 0, Math.PI * 2);
    c.fill();

    c.restore();
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function togglePlay() {
    if (progress >= 1) progress = 0;
    isPlaying = !isPlaying;
    lastTimestamp = null;
    if (isPlaying) startLoop();
    return isPlaying;
  }

  function pause() {
    isPlaying = false;
  }

  function replay(onDone) {
    progress = 0;
    lastTimestamp = null;
    smoothedBearing = null;
    smoothedScreenAngle = null;
    activeHaltStopIdx = -1;
    haltRemainingSec = 0;
    completedHaltIndices.clear();
    onCompleteCallback = onDone || null;
    isPlaying = true;
    startLoop();
  }

  function seek(norm) {
    progress = Math.max(0, Math.min(1, norm));
    activeHaltStopIdx = -1;
    haltRemainingSec = 0;
    renderFrame(progress);
  }

  function updateConfig(newState) {
    const prevTheme = state ? state.theme : 'day';
    state = newState;
    if (!map) return;

    if (prevTheme !== state.theme) {
      const isNight = state.theme === 'night';
      const isFlight = state.mode === 'flight';

      if (map.getLayer('satellite-base')) {
        map.setPaintProperty('satellite-base', 'raster-brightness-max', isNight ? 0.34 : 1);
        map.setPaintProperty('satellite-base', 'raster-brightness-min', isNight ? 0.02 : 0);
        map.setPaintProperty('satellite-base', 'raster-saturation', isNight ? -0.35 : 0.08);
        map.setPaintProperty('satellite-base', 'raster-contrast', isNight ? 0.25 : 0.08);
        map.setPaintProperty('satellite-base', 'raster-hue-rotate', isNight ? 200 : 0);
      }
      if (map.getLayer('night-streetlights-glow')) {
        map.setPaintProperty('night-streetlights-glow', 'line-opacity', isNight && !isFlight ? 0.72 : 0);
      }
      if (map.getLayer('night-streetlights-bulbs')) {
        map.setPaintProperty('night-streetlights-bulbs', 'line-opacity', isNight && !isFlight ? 0.92 : 0);
      }
      if (map.getLayer('road-center-dashes')) {
        map.setPaintProperty('road-center-dashes', 'line-color', isNight ? '#fde047' : '#f8fafc');
      }
    }

    if (map.getLayer('road-tarmac-layer')) {
      map.setPaintProperty(
        'road-tarmac-layer',
        'line-color',
        state.theme === 'night' ? '#090d16' : state.borderColor
      );
    }
    if (map.getLayer('covered-route-main') && state.mode !== 'flight') {
      map.setPaintProperty('covered-route-main', 'line-color', state.pathColor);
    }
    if (map.getLayer('covered-route-glow') && state.mode !== 'flight') {
      map.setPaintProperty('covered-route-glow', 'line-color', state.pathColor);
    }
    renderFrame(progress);
  }

  window.MapEngine = {
    init,
    togglePlay,
    pause,
    replay,
    seek,
    updateConfig,
    getMapInstance: () => map,
    getOverlayCanvas: () => overlayCanvas
  };
})();
