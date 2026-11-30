(function () {
  let map = null;
  let state = null;
  let rafId = null;
  let isPlaying = false;
  let progress = 0; // 0 to 1
  let lastTimestamp = null;
  let routeLine = null;
  let totalKm = 0;
  let computedStops = [];
  let wheelPhase = 0;
  let smoothedBearing = null;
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
          paint: { 'raster-saturation': 0.08, 'raster-contrast': 0.06 }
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

    // Map user stops ("kmFromDest") onto exact route fractions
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
          side: idx % 2 === 0 ? -1 : 1 // Alternate left/right side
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

    // Subtle upcoming route preview line
    map.addLayer({
      id: 'upcoming-route-line',
      type: 'line',
      source: 'full-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-width': 3,
        'line-opacity': 0.25,
        'line-dasharray': [2, 2]
      }
    });

    // Outer casing / border
    map.addLayer({
      id: 'route-border-layer',
      type: 'line',
      source: 'active-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': state.borderColor,
        'line-width': 11,
        'line-opacity': 0.95
      }
    });

    // Main glowing path
    map.addLayer({
      id: 'route-main-layer',
      type: 'line',
      source: 'active-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': state.mode === 'train' ? '#334155' : state.pathColor,
        'line-width': state.mode === 'train' ? 8 : 6,
        'line-opacity': 1
      }
    });

    // Automatic Railway Sleepers (Patriyan) when Train mode is active
    map.addLayer({
      id: 'train-sleepers-layer',
      type: 'line',
      source: 'active-route',
      layout: { 'line-join': 'butt', 'line-cap': 'butt' },
      paint: {
        'line-color': '#cbd5e1',
        'line-width': 10,
        'line-dasharray': [0.4, 0.9],
        'line-opacity': state.mode === 'train' ? 0.95 : 0
      }
    });

    // Dual steel rails highlight for Train mode
    map.addLayer({
      id: 'train-rails-layer',
      type: 'line',
      source: 'active-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': state.pathColor,
        'line-width': 3,
        'line-opacity': state.mode === 'train' ? 0.95 : 0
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

  // Compute kinematic speed multiplier (smooth start, slow down near stops, smooth arrival)
  function getSpeedFactor(travelFrac) {
    // Smooth acceleration at start & deceleration at end
    const edgeEase = Math.sin(Math.min(1, Math.max(0.02, travelFrac)) * Math.PI);
    let factor = 0.35 + 0.65 * Math.pow(edgeEase, 0.45);

    // Slow down smoothly near every custom stop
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

        // Base travel duration scales naturally with maxSpeed (slower speed = longer cinematic time)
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
      // Phase 1: Earth Zoom-In
      const t = easeInOutCubic(p / introShare);
      camZoom = 2.1 + (state.routeZoom - 2.1) * t;
      camPitch = state.tilt * t;
      travelFrac = 0;
      currentSpeedKmh = 0;
    } else if (p <= 1 - outroShare) {
      // Phase 2: Route Travel
      travelFrac = Math.min(1, Math.max(0, (p - introShare) / travelShare));
      camZoom = state.routeZoom;
      camPitch = state.tilt;
      const factor = getSpeedFactor(travelFrac);
      currentSpeedKmh = Math.round(state.maxSpeed * factor);
      wheelPhase += (currentSpeedKmh / 60) * 0.35;
    } else {
      // Phase 3: Optional Earth Zoom-Out
      travelFrac = 1;
      const t = easeInOutCubic((p - (1 - outroShare)) / outroShare);
      camZoom = state.routeZoom - (state.routeZoom - 2.3) * t;
      camPitch = state.tilt * (1 - t);
      currentSpeedKmh = 0;
    }

    const coveredKm = totalKm * travelFrac;
    const remainingKm = Math.max(0, totalKm - coveredKm);

    const currentPt = turf.along(routeLine, coveredKm, { units: 'kilometers' });
    const lookAheadPt = turf.along(
      routeLine,
      Math.min(totalKm, coveredKm + Math.max(0.05, totalKm * 0.015)),
      { units: 'kilometers' }
    );

    const rawBearing = turf.bearing(currentPt, lookAheadPt);
    if (smoothedBearing === null) {
      smoothedBearing = rawBearing;
    } else {
      const diff = ((rawBearing - smoothedBearing + 540) % 360) - 180;
      smoothedBearing += diff * 0.14;
    }

    // Update active route GeoJSON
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

    // Update HUD numbers
    hudSpeed.textContent = `${currentSpeedKmh} km/h`;
    hudCovered.textContent = `${coveredKm.toFixed(1)} km`;
    hudRemaining.textContent = `${remainingKm.toFixed(1)} km`;

    drawOverlay(currentPt.geometry.coordinates, smoothedBearing, travelFrac);
  }

  function drawOverlay(vehicleLngLat, bearingDeg, travelFrac) {
    const w = overlayCanvas.clientWidth;
    const h = overlayCanvas.clientHeight;
    ctx.clearRect(0, 0, w, h);

    // 1. Draw Intermediate Stops (Roadside Flag + Alternate Bold Hindi Labels + Green Checkmark)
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

    // 3. Draw Realistic Top-Down Vehicle (No white circle around vehicle!)
    const vPt = map.project(vehicleLngLat);
    const mapBearing = map.getBearing();
    const relAngleRad = ((bearingDeg - mapBearing) * Math.PI) / 180;

    ctx.save();
    ctx.translate(vPt.x, vPt.y);
    ctx.rotate(relAngleRad);

    if (state.mode === 'train') {
      drawTrainSprite(ctx, wheelPhase);
    } else if (state.mode === 'bike') {
      drawBikeSprite(ctx, wheelPhase);
    } else if (state.mode === 'flight') {
      drawPlaneSprite(ctx);
    } else {
      drawCarSprite(ctx, wheelPhase);
    }

    ctx.restore();
  }

  function drawEndpointBadge(c, x, y, label, pinColor, isStart) {
    if (!label) return;
    c.save();

    // Pin dot
    c.beginPath();
    c.arc(x, y, 7, 0, Math.PI * 2);
    c.fillStyle = pinColor;
    c.fill();
    c.lineWidth = 2.5;
    c.strokeStyle = '#ffffff';
    c.stroke();

    // Bold Hindi pill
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

    // Roadside Flag Pole & Pennant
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

    // Smaller Hindi Label Badge on Alternate Side
    c.font = '700 12.5px "Noto Sans Devanagari", "Inter", sans-serif';
    const checkPrefix = passed ? '✓ ' : '';
    const displayText = `${checkPrefix}${name}`;
    const textW = c.measureText(displayText).width;
    const boxW = textW + 16;
    const boxH = 24;
    const boxX = side === 1 ? flagX + 8 : flagX - boxW - 8;
    const boxY = y - boxH / 2;

    c.fillStyle = passed ? 'rgba(6, 78, 59, 0.9)' : 'rgba(15, 23, 42, 0.82)';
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

  // Realistic Top-Down Car with Rotating Wheels & Headlight Glow
  function drawCarSprite(c, phase) {
    // Headlight beams
    const grad = c.createLinearGradient(0, -18, 0, -48);
    grad.addColorStop(0, 'rgba(254, 249, 195, 0.45)');
    grad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(-7, -18);
    c.lineTo(-16, -48);
    c.lineTo(16, -48);
    c.lineTo(7, -18);
    c.closePath();
    c.fill();

    // 4 Rotating Tires
    const treadOffset = Math.sin(phase * 5) * 1.5;
    c.fillStyle = '#0f172a';
    [
      [-12, -11],
      [9, -11],
      [-12, 8],
      [9, 8]
    ].forEach(([wx, wy]) => {
      roundRect(c, wx, wy + treadOffset * 0.3, 3.5, 7, 1.5);
      c.fill();
    });

    // Drop Shadow
    c.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(c, -9, -17, 20, 36, 6);
    c.fill();

    // Car Body (White/Silver Metallic SUV)
    c.fillStyle = '#f8fafc';
    roundRect(c, -10, -18, 20, 36, 6);
    c.fill();
    c.lineWidth = 1.2;
    c.strokeStyle = '#94a3b8';
    c.stroke();

    // Windshield & Rear Glass
    c.fillStyle = '#0f172a';
    roundRect(c, -7.5, -10, 15, 7, 2.5);
    c.fill();
    roundRect(c, -7, 8, 14, 5, 2);
    c.fill();

    // Roof
    c.fillStyle = '#e2e8f0';
    roundRect(c, -7, -2, 14, 9, 2);
    c.fill();

    // Taillights
    c.fillStyle = '#ef4444';
    c.fillRect(-8, 16.5, 4, 2);
    c.fillRect(4, 16.5, 4, 2);
  }

  // Realistic Top-Down Vande Bharat / Express Train
  function drawTrainSprite(c, phase) {
    // Headlight beam
    const grad = c.createLinearGradient(0, -34, 0, -68);
    grad.addColorStop(0, 'rgba(224, 242, 254, 0.5)');
    grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(-6, -34);
    c.lineTo(-15, -68);
    c.lineTo(15, -68);
    c.lineTo(6, -34);
    c.closePath();
    c.fill();

    // Train Engine + Coach Body
    c.fillStyle = '#f8fafc';
    roundRect(c, -9, -34, 18, 68, 7);
    c.fill();
    c.lineWidth = 1.4;
    c.strokeStyle = '#0284c7';
    c.stroke();

    // Blue Aerodynamic Stripe
    c.fillStyle = '#0284c7';
    c.fillRect(-8.5, -24, 3, 54);
    c.fillRect(5.5, -24, 3, 54);

    // Cockpit Windshield
    c.fillStyle = '#0f172a';
    roundRect(c, -6.5, -29, 13, 6, 3);
    c.fill();

    // Roof AC Vents & Pantograph Pulse
    const pulse = Math.sin(phase * 4) * 1;
    c.fillStyle = '#94a3b8';
    roundRect(c, -5, -14, 10, 12, 2);
    c.fill();
    roundRect(c, -5, 8, 10, 14, 2);
    c.fill();

    c.strokeStyle = '#38bdf8';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-6, 2 + pulse);
    c.lineTo(6, 2 + pulse);
    c.stroke();
  }

  // Realistic Top-Down Sports Bike with Spinning Wheels
  function drawBikeSprite(c, phase) {
    const spin = Math.sin(phase * 7) * 1.5;
    // Front & Rear Tires
    c.fillStyle = '#0f172a';
    roundRect(c, -2.5, -16 + spin * 0.2, 5, 9, 2);
    c.fill();
    roundRect(c, -2.5, 7 + spin * 0.2, 5, 9, 2);
    c.fill();

    // Handlebar
    c.strokeStyle = '#cbd5e1';
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(-9, -7);
    c.lineTo(9, -7);
    c.stroke();

    // Bike Tank & Frame
    c.fillStyle = '#f97316';
    roundRect(c, -4.5, -9, 9, 18, 4);
    c.fill();

    // Rider Helmet
    c.beginPath();
    c.arc(0, 0, 5, 0, Math.PI * 2);
    c.fillStyle = '#f8fafc';
    c.fill();
    c.strokeStyle = '#0f172a';
    c.lineWidth = 1.5;
    c.stroke();
  }

  // Commercial Jet Plane
  function drawPlaneSprite(c) {
    // Shadow
    c.fillStyle = 'rgba(0,0,0,0.3)';
    c.beginPath();
    c.moveTo(4, -22);
    c.lineTo(28, 6);
    c.lineTo(4, 2);
    c.lineTo(-20, 6);
    c.closePath();
    c.fill();

    // Wings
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

    // Tail Stabilizer
    c.beginPath();
    c.moveTo(0, 14);
    c.lineTo(10, 22);
    c.lineTo(0, 20);
    c.lineTo(-10, 22);
    c.closePath();
    c.fill();

    // Fuselage
    c.fillStyle = '#ffffff';
    roundRect(c, -3.5, -24, 7, 46, 3.5);
    c.fill();

    // Cockpit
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
    if (map.getLayer('route-border-layer')) {
      map.setPaintProperty('route-border-layer', 'line-color', state.borderColor);
    }
    if (map.getLayer('route-main-layer')) {
      map.setPaintProperty(
        'route-main-layer',
        'line-color',
        state.mode === 'train' ? '#334155' : state.pathColor
      );
    }
    if (map.getLayer('train-rails-layer')) {
      map.setPaintProperty('train-rails-layer', 'line-color', state.pathColor);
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
