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

  const overlayCanvas = document.getElementById('overlay-canvas');
  const ctx = overlayCanvas.getContext('2d');

  const hudSpeed = document.getElementById('hud-speed');
  const hudCovered = document.getElementById('hud-covered');
  const hudRemaining = document.getElementById('hud-remaining');
  const scrubber = document.getElementById('timeline-scrubber');

  function getMapStyle() {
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
          paint: { 'raster-saturation': 0.08, 'raster-contrast': 0.08 }
        },
        {
          id: 'place-labels',
          type: 'raster',
          source: 'esriLabels',
          paint: { 'raster-opacity': 0.85 }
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

    buildRouteData();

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
    totalKm = Math.max(0.2, turf.length(routeLine, { units: 'kilometers' }));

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

    map.addSource('full-route', {
      type: 'geojson',
      data: routeLine
    });

    map.addSource('active-route', {
      type: 'geojson',
      data: turf.lineString([state.routeCoords[0], state.routeCoords[0]])
    });

    // 1. Full Asphalt Road Shoulder (White Edge Line)
    map.addLayer({
      id: 'road-shoulder-layer',
      type: 'line',
      source: 'full-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#e2e8f0',
        'line-width': state.mode === 'flight' ? 2 : 13,
        'line-opacity': state.mode === 'flight' ? 0.35 : 0.85
      }
    });

    // 2. Full Asphalt Road Surface (Dark Highway Tarmac)
    map.addLayer({
      id: 'road-tarmac-layer',
      type: 'line',
      source: 'full-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': state.borderColor,
        'line-width': state.mode === 'flight' ? 0 : 10,
        'line-opacity': state.mode === 'flight' ? 0 : 0.96
      }
    });

    // 3. Center Highway Dashed Lane Markings (for Car & Bike)
    map.addLayer({
      id: 'road-center-dashes',
      type: 'line',
      source: 'full-route',
      layout: { 'line-join': 'round', 'line-cap': 'butt' },
      paint: {
        'line-color': '#f8fafc',
        'line-width': 1.6,
        'line-dasharray': [2.5, 2.5],
        'line-opacity': state.mode === 'car' || state.mode === 'bike' ? 0.75 : 0
      }
    });

    // 4. Covered Path Progress (Turns Green / Selected Covered Color behind vehicle!)
    map.addLayer({
      id: 'covered-route-glow',
      type: 'line',
      source: 'active-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': state.pathColor,
        'line-width': state.mode === 'flight' ? 6 : 12,
        'line-opacity': 0.35,
        'line-blur': 3
      }
    });

    map.addLayer({
      id: 'covered-route-main',
      type: 'line',
      source: 'active-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': state.pathColor,
        'line-width': state.mode === 'flight' ? 4 : 7.5,
        'line-opacity': 0.96
      }
    });

    // 5. Automatic Railway Sleepers (Patriyan) when Train mode is selected
    map.addLayer({
      id: 'train-sleepers-layer',
      type: 'line',
      source: 'full-route',
      layout: { 'line-join': 'butt', 'line-cap': 'butt' },
      paint: {
        'line-color': '#cbd5e1',
        'line-width': 11,
        'line-dasharray': [0.4, 0.9],
        'line-opacity': state.mode === 'train' ? 0.95 : 0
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
        'line-opacity': state.mode === 'train' ? 0.9 : 0
      }
    });
  }

  function resizeOverlay() {
    const container = document.getElementById('video-frame-container');
    if (!container) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = container.getBoundingClientRect();
    overlayCanvas.width = Math.round(rect.width * dpr);
    overlayCanvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  window.addEventListener('resize', () => {
    if (map) map.resize();
    resizeOverlay();
  });

  function getSpeedFactor(travelFrac) {
    const edgeEase = Math.sin(Math.min(1, Math.max(0.02, travelFrac)) * Math.PI);
    let factor = 0.35 + 0.65 * Math.pow(edgeEase, 0.45);

    for (const stop of computedStops) {
      const dist = Math.abs(travelFrac - stop.fraction);
      if (dist < 0.065) {
        const dip = 0.24 + 0.76 * (dist / 0.065);
        factor = Math.min(factor, dip);
      }
    }
    return Math.max(0.18, factor);
  }

  function startLoop() {
    if (rafId) cancelAnimationFrame(rafId);

    function tick(ts) {
      if (!lastTimestamp) lastTimestamp = ts;
      const dt = Math.min(0.05, (ts - lastTimestamp) / 1000);
      lastTimestamp = ts;

      if (isPlaying && state && routeLine) {
        const introShare = state.earthZoomIn ? 0.16 : 0;
        const outroShare = state.earthZoomOut ? 0.14 : 0;
        const travelShare = 1 - introShare - outroShare;

        const baseTravelSec = Math.max(7, Math.min(48, (60 / state.maxSpeed) * 14));
        const totalDuration = baseTravelSec / travelShare;

        let stepScale = 1;
        if (progress > introShare && progress < 1 - outroShare) {
          const travelFrac = (progress - introShare) / travelShare;
          stepScale = getSpeedFactor(travelFrac);
        }

        progress += (dt / totalDuration) * stepScale;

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

    const introShare = state.earthZoomIn ? 0.16 : 0;
    const outroShare = state.earthZoomOut ? 0.14 : 0;
    const travelShare = 1 - introShare - outroShare;

    let travelFrac = 0;
    let camZoom = state.routeZoom;
    let camPitch = state.tilt;
    let currentSpeedKmh = 0;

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
      const factor = getSpeedFactor(travelFrac);
      currentSpeedKmh = Math.round(state.maxSpeed * factor);
      wheelPhase += (currentSpeedKmh / 45) * 0.45;
    } else {
      travelFrac = 1;
      const t = easeInOutCubic((p - (1 - outroShare)) / outroShare);
      camZoom = state.routeZoom - (state.routeZoom - 2.3) * t;
      camPitch = state.tilt * (1 - t);
      currentSpeedKmh = 0;
    }

    const coveredKm = totalKm * travelFrac;
    const remainingKm = Math.max(0, totalKm - coveredKm);

    const currentPt = turf.along(routeLine, coveredKm, { units: 'kilometers' });
    const stepAheadKm = Math.max(0.02, Math.min(0.18, totalKm * 0.008));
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
      smoothedBearing += diff * 0.14;
    }

    // Update Green Covered Route
    if (coveredKm > 0.005) {
      const sliced = turf.lineSliceAlong(routeLine, 0, coveredKm, { units: 'kilometers' });
      const activeSrc = map.getSource('active-route');
      if (activeSrc) activeSrc.setData(sliced);
    }

    // Smooth camera follow
    map.jumpTo({
      center: currentPt.geometry.coordinates,
      zoom: camZoom,
      pitch: camPitch,
      bearing: state.mode === 'flight' ? smoothedBearing * 0.25 : smoothedBearing * 0.45
    });

    // Compute EXACT screen-space tangent angle AFTER map.jumpTo so vehicle never looks crooked on tilted 3D pitch!
    const p1 = map.project(
      coveredKm < totalKm - stepAheadKm ? currentPt.geometry.coordinates : lookBehindPt.geometry.coordinates
    );
    const p2 = map.project(
      coveredKm < totalKm - stepAheadKm ? lookAheadPt.geometry.coordinates : currentPt.geometry.coordinates
    );

    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    // Vehicle sprite nose points UP (-Y in canvas), so angle = atan2(dy, dx) + PI/2
    const rawScreenAngle = Math.hypot(dx, dy) > 0.001 ? Math.atan2(dy, dx) + Math.PI / 2 : 0;

    if (smoothedScreenAngle === null) {
      smoothedScreenAngle = rawScreenAngle;
    } else {
      let aDiff = rawScreenAngle - smoothedScreenAngle;
      while (aDiff > Math.PI) aDiff -= Math.PI * 2;
      while (aDiff < -Math.PI) aDiff += Math.PI * 2;
      smoothedScreenAngle += aDiff * 0.25;
    }

    hudSpeed.textContent = `${currentSpeedKmh} km/h`;
    hudCovered.textContent = `${coveredKm.toFixed(1)} km`;
    hudRemaining.textContent = `${remainingKm.toFixed(1)} km`;

    drawOverlay(currentPt.geometry.coordinates, smoothedScreenAngle, travelFrac, currentSpeedKmh > 0);
  }

  function drawOverlay(vehicleLngLat, screenAngleRad, travelFrac, isMoving) {
    const w = overlayCanvas.clientWidth;
    const h = overlayCanvas.clientHeight;
    ctx.clearRect(0, 0, w, h);

    // 1. Draw Intermediate Stops
    computedStops.forEach((stop) => {
      const screenPt = map.project(stop.coord);
      if (screenPt.x < -80 || screenPt.x > w + 80 || screenPt.y < -80 || screenPt.y > h + 80) return;

      const passed = travelFrac >= stop.fraction - 0.005;
      drawStopMarker(ctx, screenPt.x, screenPt.y, stop.name, stop.side, passed);
    });

    // 2. Draw Start & Destination Bold Hindi Badges
    const startPt = map.project(state.routeCoords[0]);
    const endPt = map.project(state.routeCoords[state.routeCoords.length - 1]);

    drawEndpointBadge(ctx, startPt.x, startPt.y, state.start.displayLabel, '#22c55e', true);
    drawEndpointBadge(ctx, endPt.x, endPt.y, state.end.displayLabel, '#ef4444', false);

    // 3. Draw Realistic Top-Down Vehicle Aligned 100% Straight with Screen Road Tangent
    const vPt = map.project(vehicleLngLat);

    ctx.save();
    ctx.translate(vPt.x, vPt.y);
    ctx.rotate(screenAngleRad);

    if (state.mode === 'train') {
      drawTrainSprite(ctx, wheelPhase);
    } else if (state.mode === 'bike') {
      drawBikeSprite(ctx, wheelPhase);
    } else if (state.mode === 'flight') {
      drawPlaneSprite(ctx);
    } else {
      drawCarSprite(ctx, wheelPhase, isMoving);
    }

    ctx.restore();
  }

  function drawEndpointBadge(c, x, y, label, pinColor, isStart) {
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
    const boxW = textW + padX * 2;
    const boxH = 30;
    const boxX = x - boxW / 2;
    const boxY = isStart ? y + 12 : y - boxH - 12;

    c.fillStyle = 'rgba(9, 13, 22, 0.86)';
    roundRect(c, boxX, boxY, boxW, boxH, 9);
    c.fill();

    c.lineWidth = 1.5;
    c.strokeStyle = pinColor;
    c.stroke();

    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, x, boxY + boxH / 2 + 1);
    c.restore();
  }

  function drawStopMarker(c, x, y, name, side, passed) {
    c.save();

    const flagX = x + side * 12;
    const flagY = y - 16;

    c.strokeStyle = '#f8fafc';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(flagX, y + 4);
    c.lineTo(flagX, flagY);
    c.stroke();

    c.fillStyle = passed ? '#22c55e' : '#f59e0b';
    c.beginPath();
    c.moveTo(flagX, flagY);
    c.lineTo(flagX + side * 12, flagY + 4);
    c.lineTo(flagX, flagY + 9);
    c.closePath();
    c.fill();

    c.font = '700 12.5px "Noto Sans Devanagari", "Inter", sans-serif';
    const checkPrefix = passed ? '✓ ' : '';
    const displayText = `${checkPrefix}${name}`;
    const textW = c.measureText(displayText).width;
    const boxW = textW + 16;
    const boxH = 24;
    const boxX = side === 1 ? flagX + 8 : flagX - boxW - 8;
    const boxY = y - boxH / 2;

    c.fillStyle = passed ? 'rgba(6, 78, 59, 0.92)' : 'rgba(15, 23, 42, 0.85)';
    roundRect(c, boxX, boxY, boxW, boxH, 7);
    c.fill();

    c.lineWidth = 1.2;
    c.strokeStyle = passed ? '#22c55e' : 'rgba(255,255,255,0.28)';
    c.stroke();

    c.fillStyle = passed ? '#86efac' : '#f8fafc';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(displayText, boxX + boxW / 2, boxY + boxH / 2 + 1);

    c.restore();
  }

  // Premium Top-Down Car with Rolling Wheel Treads, Side Mirrors, Hood Creases & Headlights
  function drawCarSprite(c, phase, isMoving) {
    // subtle engine vibration when moving
    const vibX = isMoving ? Math.sin(phase * 14) * 0.25 : 0;
    c.translate(vibX, 0);

    // 1. Headlight Beams
    const beamGrad = c.createLinearGradient(0, -21, 0, -56);
    beamGrad.addColorStop(0, 'rgba(254, 249, 195, 0.5)');
    beamGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    c.fillStyle = beamGrad;
    c.beginPath();
    c.moveTo(-8, -21);
    c.lineTo(-18, -56);
    c.lineTo(18, -56);
    c.lineTo(8, -21);
    c.closePath();
    c.fill();

    // 2. Four Realistic Tires with Rolling Tread Lines
    const wheelCoords = [
      [-12.5, -14],
      [9, -14],
      [-12.5, 7],
      [9, 7]
    ];
    wheelCoords.forEach(([wx, wy]) => {
      c.fillStyle = '#090d16';
      roundRect(c, wx, wy, 3.8, 8.5, 1.6);
      c.fill();

      // Animated tire tread bar moving downward to simulate forward wheel spin
      const treadY = ((phase * 12) % 6);
      c.fillStyle = '#64748b';
      c.fillRect(wx + 0.5, wy + 1 + treadY, 2.8, 1.4);
    });

    // 3. Soft Ground Shadow
    c.fillStyle = 'rgba(0, 0, 0, 0.45)';
    roundRect(c, -9.5, -20, 21, 42, 6.5);
    c.fill();

    // 4. Side Mirrors
    c.fillStyle = '#e2e8f0';
    roundRect(c, -13, -9, 3.5, 2.5, 1);
    c.fill();
    roundRect(c, 9.5, -9, 3.5, 2.5, 1);
    c.fill();

    // 5. Sleek Metallic Car Body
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

    // Hood aerodynamic lines
    c.strokeStyle = 'rgba(100, 116, 139, 0.45)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(-5.5, -19);
    c.lineTo(-6.5, -11);
    c.moveTo(5.5, -19);
    c.lineTo(6.5, -11);
    c.stroke();

    // 6. Panoramic Front Windshield
    c.fillStyle = '#0f172a';
    c.beginPath();
    c.moveTo(-8, -11);
    c.lineTo(8, -11);
    c.lineTo(7, -4);
    c.lineTo(-7, -4);
    c.closePath();
    c.fill();

    // Windshield glass reflection
    c.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-5, -9.5);
    c.lineTo(-1, -5.5);
    c.stroke();

    // 7. Cabin Roof & Sunroof
    c.fillStyle = '#e2e8f0';
    roundRect(c, -7.2, -3, 14.4, 12, 2.5);
    c.fill();
    c.fillStyle = '#1e293b';
    roundRect(c, -5, -1.5, 10, 5.5, 1.5);
    c.fill();

    // 8. Rear Windshield
    c.fillStyle = '#0f172a';
    c.beginPath();
    c.moveTo(-7, 10);
    c.lineTo(7, 10);
    c.lineTo(8, 15.5);
    c.lineTo(-8, 15.5);
    c.closePath();
    c.fill();

    // 9. LED Headlights & Red Taillights
    c.fillStyle = '#fef08a';
    c.fillRect(-8.5, -20.8, 4.5, 2);
    c.fillRect(4, -20.8, 4.5, 2);

    c.fillStyle = '#ef4444';
    c.fillRect(-8.5, 19, 4.5, 2.2);
    c.fillRect(4, 19, 4.5, 2.2);
  }

  // Realistic Top-Down Vande Bharat / Express Train
  function drawTrainSprite(c, phase) {
    const grad = c.createLinearGradient(0, -36, 0, -72);
    grad.addColorStop(0, 'rgba(224, 242, 254, 0.5)');
    grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(-6, -36);
    c.lineTo(-15, -72);
    c.lineTo(15, -72);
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

  // Realistic Top-Down Sports Bike with Spinning Wheels
  function drawBikeSprite(c, phase) {
    const treadY = (phase * 14) % 6;

    // Front & Rear Tires
    c.fillStyle = '#090d16';
    roundRect(c, -2.8, -17, 5.6, 9.5, 2);
    c.fill();
    roundRect(c, -2.8, 7.5, 5.6, 9.5, 2);
    c.fill();

    c.fillStyle = '#64748b';
    c.fillRect(-2, -16 + treadY, 4, 1.5);
    c.fillRect(-2, 8.5 + treadY, 4, 1.5);

    // Handlebar
    c.strokeStyle = '#cbd5e1';
    c.lineWidth = 2.6;
    c.beginPath();
    c.moveTo(-9.5, -7);
    c.lineTo(9.5, -7);
    c.stroke();

    // Bike Tank & Frame
    c.fillStyle = '#f97316';
    roundRect(c, -4.8, -9, 9.6, 18, 4);
    c.fill();

    // Rider Helmet
    c.beginPath();
    c.arc(0, 0, 5.2, 0, Math.PI * 2);
    c.fillStyle = '#f8fafc';
    c.fill();
    c.strokeStyle = '#0f172a';
    c.lineWidth = 1.5;
    c.stroke();
  }

  function drawPlaneSprite(c) {
    c.fillStyle = 'rgba(0,0,0,0.32)';
    c.beginPath();
    c.moveTo(4, -22);
    c.lineTo(28, 6);
    c.lineTo(4, 2);
    c.lineTo(-20, 6);
    c.closePath();
    c.fill();

    c.fillStyle = '#e2e8f0';
    c.beginPath();
    c.moveTo(0, -10);
    c.lineTo(26, 6);
    c.lineTo(26, 10);
    c.lineTo(0, 2);
    c.lineTo(-26, 10);
    c.lineTo(-26, 6);
    c.closePath();
    c.fill();

    c.beginPath();
    c.moveTo(0, 14);
    c.lineTo(10, 22);
    c.lineTo(0, 20);
    c.lineTo(-10, 22);
    c.closePath();
    c.fill();

    c.fillStyle = '#ffffff';
    roundRect(c, -3.5, -24, 7, 46, 3.5);
    c.fill();

    c.fillStyle = '#0284c7';
    roundRect(c, -2, -20, 4, 4, 1.5);
    c.fill();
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
    onCompleteCallback = onDone || null;
    isPlaying = true;
    startLoop();
  }

  function seek(norm) {
    progress = Math.max(0, Math.min(1, norm));
    renderFrame(progress);
  }

  function updateConfig(newState) {
    state = newState;
    if (!map) return;
    if (map.getLayer('road-tarmac-layer')) {
      map.setPaintProperty('road-tarmac-layer', 'line-color', state.borderColor);
    }
    if (map.getLayer('covered-route-main')) {
      map.setPaintProperty('covered-route-main', 'line-color', state.pathColor);
    }
    if (map.getLayer('covered-route-glow')) {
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
