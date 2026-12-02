(function () {
  let map = null;
  let state = null;
  let rafId = null;
  let isPlaying = false;
  let isExportControlled = false;
  let progress = 0;
  let lastTimestamp = null;
  let routeLine = null;
  let totalKm = 0;
  let computedStops = [];
  let sharpTurns = [];
  let wheelPhase = 0;
  let smoothedScreenAngle = null;
  let smoothedSteer = 0;
  let smoothedZoom = null;
  let smoothedPitch = null;
  let destinationPhotoImg = null;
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

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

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
          id: 'base-backdrop',
          type: 'background',
          paint: {
            'background-color': isNight ? '#060c18' : '#0f1c14'
          }
        },
        {
          id: 'satellite-base',
          type: 'raster',
          source: 'esriSatellite',
          paint: isNight
            ? {
                'raster-brightness-max': 0.36,
                'raster-brightness-min': 0.03,
                'raster-saturation': -0.35,
                'raster-contrast': 0.25,
                'raster-hue-rotate': 200,
                'raster-fade-duration': 0
              }
            : {
                'raster-brightness-max': 1,
                'raster-brightness-min': 0,
                'raster-saturation': 0.08,
                'raster-contrast': 0.08,
                'raster-hue-rotate': 0,
                'raster-fade-duration': 0
              }
        },
        {
          id: 'place-labels',
          type: 'raster',
          source: 'esriLabels',
          paint: {
            'raster-opacity': isNight ? 0.65 : 0.85,
            'raster-fade-duration': 0
          }
        }
      ]
    };
  }

  function preloadDestinationPhoto() {
    destinationPhotoImg = null;
    if (!state || !state.end || !state.end.pinPhotoDataUrl) return;
    const img = new Image();
    img.onload = () => {
      destinationPhotoImg = img;
      renderFrame(progress);
    };
    img.src = state.end.pinPhotoDataUrl;
  }

  function init(newState) {
    state = newState;
    progress = 0;
    lastTimestamp = null;
    isExportControlled = false;
    smoothedScreenAngle = null;
    smoothedSteer = 0;
    smoothedZoom = null;
    smoothedPitch = null;
    wheelPhase = 0;
    activeHaltStopIdx = -1;
    haltRemainingSec = 0;
    completedHaltIndices.clear();

    preloadDestinationPhoto();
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
      fadeDuration: 0,
      maxTileCacheSize: 500,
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

    sharpTurns = window.RouteKinematics
      ? window.RouteKinematics.detectSharpTurns(routeLine, totalKm)
      : [];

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
    if (isExportControlled) return;
    if (map) map.resize();
    resizeOverlay();
  });

  // Core simulation step used by both live playback and deterministic 60fps MP4 export
  function advanceSimulation(dt) {
    if (!state || !routeLine) return true;

    const introShare = state.earthZoomIn ? 0.15 : 0;
    const outroShare = state.earthZoomOut ? 0.13 : 0;
    const travelShare = 1 - introShare - outroShare;

    const safeSpeed = Math.max(5, Number(state.maxSpeed) || 60);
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
        const kin = window.RouteKinematics.evaluateKinematics({
          travelFrac,
          state,
          computedStops,
          sharpTurns,
          activeHaltStopIdx
        });
        const stepScale = Math.max(0.16, kin.factor);
        progress += (dt / totalDuration) * stepScale;
      }
    } else {
      progress += dt / totalDuration;
    }

    if (progress >= 1) {
      progress = 1;
      renderFrame(1);
      return true;
    }

    renderFrame(progress);
    return false;
  }

  function startLoop() {
    if (rafId) cancelAnimationFrame(rafId);

    function tick(ts) {
      if (isExportControlled) return;
      if (!lastTimestamp) lastTimestamp = ts;
      const dt = Math.min(0.05, (ts - lastTimestamp) / 1000);
      lastTimestamp = ts;

      if (isPlaying && state && routeLine) {
        const finished = advanceSimulation(dt);
        if (finished) {
          isPlaying = false;
          document.getElementById('btn-play-pause').textContent = '▶';
          if (typeof onCompleteCallback === 'function') {
            const cb = onCompleteCallback;
            onCompleteCallback = null;
            cb();
          }
          return;
        }
      } else {
        renderFrame(progress);
      }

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
    let targetZoom = state.routeZoom;
    let targetPitch = state.tilt;
    let currentSpeedKmh = 0;
    let isBraking = false;
    let highlightedStopIdx = -1;
    let isIntroOrOutro = false;

    if (p < introShare) {
      isIntroOrOutro = true;
      const t = easeInOutCubic(p / introShare);
      targetZoom = 2.1 + (state.routeZoom - 2.1) * t;
      targetPitch = state.tilt * t;
      travelFrac = 0;
      currentSpeedKmh = 0;
    } else if (p <= 1 - outroShare) {
      travelFrac = Math.min(1, Math.max(0, (p - introShare) / travelShare));
      const kin = window.RouteKinematics.evaluateKinematics({
        travelFrac,
        state,
        computedStops,
        sharpTurns,
        activeHaltStopIdx
      });

      targetZoom = Math.min(18.5, state.routeZoom + (kin.turnZoomBoost || 0));
      targetPitch = state.tilt;
      isBraking = kin.isBraking;
      highlightedStopIdx = kin.highlightedStopIdx;

      const modeMult = state.mode === 'flight' ? 4.5 : 1;
      currentSpeedKmh = activeHaltStopIdx !== -1 ? 0 : Math.round(state.maxSpeed * kin.factor * modeMult);
      if (currentSpeedKmh > 0) {
        wheelPhase += (Math.min(180, currentSpeedKmh) / 45) * 0.45;
      }
    } else {
      isIntroOrOutro = true;
      travelFrac = 1;
      const t = easeInOutCubic((p - (1 - outroShare)) / outroShare);
      targetZoom = state.routeZoom - (state.routeZoom - 2.3) * t;
      targetPitch = state.tilt * (1 - t);
      currentSpeedKmh = 0;
      isBraking = true;
    }

    if (smoothedZoom === null || isIntroOrOutro) {
      smoothedZoom = targetZoom;
    } else {
      smoothedZoom += (targetZoom - smoothedZoom) * 0.08;
    }

    if (smoothedPitch === null || isIntroOrOutro) {
      smoothedPitch = targetPitch;
    } else {
      smoothedPitch += (targetPitch - smoothedPitch) * 0.14;
    }

    const coveredKm = totalKm * travelFrac;
    const currentPt = turf.along(routeLine, coveredKm, { units: 'kilometers' });

    const tangentStepKm = Math.max(0.012, Math.min(0.035, totalKm * 0.0012));
    const lookAheadPt = turf.along(
      routeLine,
      Math.min(totalKm, coveredKm + tangentStepKm),
      { units: 'kilometers' }
    );
    const lookBehindPt = turf.along(
      routeLine,
      Math.max(0, coveredKm - tangentStepKm),
      { units: 'kilometers' }
    );

    if (coveredKm > 0.005) {
      const sliced = turf.lineSliceAlong(routeLine, 0, coveredKm, { units: 'kilometers' });
      const activeSrc = map.getSource('active-route');
      if (activeSrc) activeSrc.setData(sliced);
    } else {
      const activeSrc = map.getSource('active-route');
      if (activeSrc) {
        activeSrc.setData(turf.lineString([state.routeCoords[0], state.routeCoords[0]]));
      }
    }

    map.jumpTo({
      center: currentPt.geometry.coordinates,
      zoom: smoothedZoom,
      pitch: smoothedPitch,
      bearing: 0
    });

    const p1 = map.project(
      coveredKm < totalKm - tangentStepKm ? currentPt.geometry.coordinates : lookBehindPt.geometry.coordinates
    );
    const p2 = map.project(
      coveredKm < totalKm - tangentStepKm ? lookAheadPt.geometry.coordinates : currentPt.geometry.coordinates
    );

    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const rawScreenAngle = Math.hypot(dx, dy) > 0.0005 ? Math.atan2(dy, dx) + Math.PI / 2 : 0;

    if (smoothedScreenAngle === null) {
      smoothedScreenAngle = rawScreenAngle;
      smoothedSteer = 0;
    } else {
      let aDiff = rawScreenAngle - smoothedScreenAngle;
      while (aDiff > Math.PI) aDiff -= Math.PI * 2;
      while (aDiff < -Math.PI) aDiff += Math.PI * 2;

      smoothedScreenAngle += aDiff * 0.34;
      const targetSteer = Math.max(-0.55, Math.min(0.55, aDiff * 2.4));
      smoothedSteer += (targetSteer - smoothedSteer) * 0.25;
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
      smoothedSteer,
      travelFrac,
      currentSpeedKmh > 0,
      isBraking,
      highlightedStopIdx,
      smoothedZoom,
      smoothedPitch
    );
  }

  function drawOverlay(
    vehicleLngLat,
    screenAngleRad,
    steerAngle,
    travelFrac,
    isMoving,
    isBraking,
    highlightedStopIdx,
    camZoom,
    camPitch
  ) {
    // Use logical CSS coordinate dimensions of the map container
    const mapContainer = document.getElementById('map-container');
    const w = mapContainer ? mapContainer.clientWidth : overlayCanvas.clientWidth;
    const h = mapContainer ? mapContainer.clientHeight : overlayCanvas.clientHeight;
    ctx.clearRect(0, 0, w, h);

    const isNight = state.theme === 'night';

    if (isNight) {
      const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, Math.max(w, h) * 0.75);
      vig.addColorStop(0, 'rgba(2, 6, 23, 0)');
      vig.addColorStop(1, 'rgba(2, 6, 23, 0.38)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    drawTranslucentCompassDirections(ctx, w, h);

    if (state.mode !== 'flight' && camZoom >= 9.5) {
      computedStops.forEach((stop, idx) => {
        const screenPt = map.project(stop.coord);
        if (screenPt.x < -90 || screenPt.x > w + 90 || screenPt.y < -90 || screenPt.y > h + 90) return;

        const passed = travelFrac >= stop.fraction - 0.005;
        const isPopped = idx === highlightedStopIdx;
        drawStopMarker(ctx, screenPt.x, screenPt.y, stop.name, stop.side, passed, isPopped, w, h);
      });
    }

    const startPt = map.project(state.routeCoords[0]);
    const endPt = map.project(state.routeCoords[state.routeCoords.length - 1]);

    drawEndpointBadge(ctx, startPt.x, startPt.y, state.start.displayLabel, '#22c55e', true, w, h, null);
    drawEndpointBadge(
      ctx,
      endPt.x,
      endPt.y,
      state.end.displayLabel,
      '#ef4444',
      false,
      w,
      h,
      destinationPhotoImg
    );

    const vPt = map.project(vehicleLngLat);
    const drawX = Number.isFinite(vPt.x) ? vPt.x : w / 2;
    const drawY = Number.isFinite(vPt.y) ? vPt.y : h / 2;

    ctx.save();
    ctx.translate(drawX, drawY);
    ctx.rotate(screenAngleRad);

    const spriteOpts = {
      phase: wheelPhase,
      isMoving,
      isBraking,
      isNight,
      steerAngle,
      pitch: camPitch,
      headingRad: screenAngleRad,
      altitude: Math.sin(travelFrac * Math.PI)
    };

    if (window.VehicleSprites) {
      if (state.mode === 'train') window.VehicleSprites.drawTrainSprite(ctx, spriteOpts);
      else if (state.mode === 'bus') window.VehicleSprites.drawBusSprite(ctx, spriteOpts);
      else if (state.mode === 'bike') window.VehicleSprites.drawBikeSprite(ctx, spriteOpts);
      else if (state.mode === 'flight') window.VehicleSprites.drawPlaneSprite(ctx, spriteOpts);
      else window.VehicleSprites.drawCarSprite(ctx, spriteOpts);
    }

    ctx.restore();

    drawBottomLeftWatermark(ctx, w, h, state);
  }

  function drawTranslucentCompassDirections(c, w, h) {
    c.save();
    c.font = '700 11px "Noto Sans Devanagari", "Inter", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';

    const labels = [
      { text: '▲ उत्तर (N)', x: w / 2, y: 15 },
      { text: '▼ दक्षिण (S)', x: w / 2, y: h - 15 },
      { text: 'पूर्व (E) ▶', x: w - 34, y: h / 2 },
      { text: '◀ पश्चिम (W)', x: 38, y: h / 2 }
    ];

    labels.forEach((item) => {
      c.shadowColor = 'rgba(0, 0, 0, 0.75)';
      c.shadowBlur = 4;
      c.fillStyle = 'rgba(248, 250, 252, 0.42)';
      c.fillText(item.text, item.x, item.y);
    });

    c.restore();
  }

  function formatWatermarkStamp(mode) {
    if (!mode || mode === 'off') return '';
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const dateStr = `${day} ${monthNames[now.getMonth()]} ${now.getFullYear()}`;
    if (mode === 'date') return dateStr;

    const timeStr = now.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
    return `${dateStr} • ${timeStr}`;
  }

  function drawBottomLeftWatermark(c, w, h, appSt) {
    if (!appSt) return;
    const wmMode = appSt.watermarkMode || 'off';
    const customTxt = (appSt.watermarkText || '').trim();
    if (wmMode === 'off' && !customTxt) return;

    const stamp = formatWatermarkStamp(wmMode);
    const parts = [customTxt, stamp].filter(Boolean);
    if (!parts.length) return;

    const fullText = parts.join('  |  ');

    c.save();
    c.font = '600 10.5px "Noto Sans Devanagari", "Inter", sans-serif';
    const textW = c.measureText(fullText).width;
    const padX = 8;
    const boxW = Math.min(w - 24, textW + padX * 2);
    const boxH = 21;
    const x = 10;
    const y = h - boxH - 10;

    c.fillStyle = 'rgba(9, 13, 22, 0.56)';
    roundRect(c, x, y, boxW, boxH, 6);
    c.fill();

    c.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    c.lineWidth = 1;
    c.stroke();

    c.fillStyle = 'rgba(248, 250, 252, 0.82)';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(fullText, x + padX, y + boxH / 2 + 0.5, boxW - padX * 2);
    c.restore();
  }

  function drawTeardropPhotoPin(c, tipX, tipY, pinColor, photoImg) {
    const r = 21;
    const centerY = tipY - 34;

    c.save();
    c.shadowColor = 'rgba(0, 0, 0, 0.55)';
    c.shadowBlur = 10;
    c.shadowOffsetY = 3;

    c.beginPath();
    c.arc(tipX, centerY, r, Math.PI * 0.82, Math.PI * 0.18, false);
    c.quadraticCurveTo(tipX + 7, tipY - 12, tipX, tipY);
    c.quadraticCurveTo(tipX - 7, tipY - 12, tipX - r * Math.cos(Math.PI * 0.18), centerY + r * Math.sin(Math.PI * 0.18));
    c.closePath();
    c.fillStyle = pinColor;
    c.fill();

    c.shadowBlur = 0;
    c.lineWidth = 2.2;
    c.strokeStyle = '#ffffff';
    c.stroke();

    const innerR = r - 3.5;
    c.save();
    c.beginPath();
    c.arc(tipX, centerY, innerR, 0, Math.PI * 2);
    c.clip();

    const iw = photoImg.naturalWidth || photoImg.width;
    const ih = photoImg.naturalHeight || photoImg.height;
    const scale = Math.max((innerR * 2) / iw, (innerR * 2) / ih);
    const drawW = iw * scale;
    const drawH = ih * scale;
    c.drawImage(photoImg, tipX - drawW / 2, centerY - drawH / 2, drawW, drawH);
    c.restore();

    c.restore();
  }

  function drawEndpointBadge(c, x, y, label, pinColor, isStart, canvasW, canvasH, photoImg) {
    if (!label) return;
    if (y < -60 || y > canvasH + 60 || x < -100 || x > canvasW + 100) return;

    c.save();

    c.beginPath();
    c.arc(x, y, 6.5, 0, Math.PI * 2);
    c.fillStyle = pinColor;
    c.fill();
    c.lineWidth = 2.2;
    c.strokeStyle = '#ffffff';
    c.stroke();

    let badgeOffsetAbove = 12;
    if (!isStart && photoImg) {
      drawTeardropPhotoPin(c, x, y - 4, pinColor, photoImg);
      badgeOffsetAbove = 64;
    }

    c.font = '800 15px "Noto Sans Devanagari", "Inter", sans-serif';
    const textW = c.measureText(label).width;
    const boxW = Math.min(canvasW - 24, textW + 24);
    const boxH = 30;
    const margin = 12;

    const boxX = Math.max(margin, Math.min(canvasW - boxW - margin, x - boxW / 2));
    const boxY = isStart ? y + 12 : y - boxH - badgeOffsetAbove;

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

  function drawStopMarker(c, x, y, name, side, passed, isPopped, canvasW, canvasH) {
    c.save();

    const flagX = x + side * 8;
    const flagY = y - 15;

    c.strokeStyle = '#f8fafc';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(flagX, y + 3);
    c.lineTo(flagX, flagY);
    c.stroke();

    c.fillStyle = passed || isPopped ? '#22c55e' : '#f59e0b';
    c.beginPath();
    c.moveTo(flagX, flagY);
    c.lineTo(flagX + side * 11, flagY + 4);
    c.lineTo(flagX, flagY + 8);
    c.closePath();
    c.fill();

    const fontSize = isPopped ? 13.5 : 12.5;
    c.font = `800 ${fontSize}px "Noto Sans Devanagari", "Inter", sans-serif`;
    const checkPrefix = passed || isPopped ? '✓ ' : '';
    const displayText = `${checkPrefix}${name}`;
    const textW = c.measureText(displayText).width;
    const boxW = Math.min(canvasW - 24, textW + 18);
    const boxH = isPopped ? 26 : 23;
    const margin = 12;

    const anchorX = flagX + side * (boxW * 0.32);
    const boxX = Math.max(margin, Math.min(canvasW - boxW - margin, anchorX - boxW / 2));
    const boxY = flagY - boxH - 4;

    if (boxY < -35 || boxY > canvasH + 35) {
      c.restore();
      return;
    }

    if (isPopped) {
      c.shadowColor = 'rgba(34, 197, 94, 0.85)';
      c.shadowBlur = 12;
    }

    c.fillStyle = isPopped
      ? 'rgba(5, 150, 105, 0.96)'
      : passed
      ? 'rgba(6, 78, 59, 0.92)'
      : 'rgba(15, 23, 42, 0.88)';
    roundRect(c, boxX, boxY, boxW, boxH, 7);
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
    smoothedScreenAngle = null;
    smoothedSteer = 0;
    smoothedZoom = null;
    smoothedPitch = null;
    activeHaltStopIdx = -1;
    haltRemainingSec = 0;
    completedHaltIndices.clear();
    onCompleteCallback = onDone || null;
    isPlaying = true;
    startLoop();
  }

  // Deterministic frame-by-frame export controller (guarantees exact speed/timing & HD resolution)
  function startDeterministicExport(outWidth, outHeight, dprScale) {
    isExportControlled = true;
    isPlaying = false;
    if (rafId) cancelAnimationFrame(rafId);

    progress = 0;
    lastTimestamp = null;
    smoothedScreenAngle = null;
    smoothedSteer = 0;
    smoothedZoom = null;
    smoothedPitch = null;
    wheelPhase = 0;
    activeHaltStopIdx = -1;
    haltRemainingSec = 0;
    completedHaltIndices.clear();

    const frameContainer = document.getElementById('video-frame-container');
    if (frameContainer) {
      frameContainer.style.width = `${Math.round(outWidth / dprScale)}px`;
      frameContainer.style.height = `${Math.round(outHeight / dprScale)}px`;
      frameContainer.style.maxHeight = 'none';
      frameContainer.style.maxWidth = 'none';
    }

    if (map) {
      map.setPixelRatio(dprScale);
      map.resize();
    }

    overlayCanvas.width = outWidth;
    overlayCanvas.height = outHeight;
    ctx.setTransform(dprScale, 0, 0, dprScale, 0, 0);

    renderFrame(0);
  }

  function stepDeterministicFrame(dt) {
    const done = advanceSimulation(dt);
    return { done, progress };
  }

  function finishDeterministicExport() {
    isExportControlled = false;
    const frameContainer = document.getElementById('video-frame-container');
    if (frameContainer) {
      frameContainer.style.width = '';
      frameContainer.style.height = '';
      frameContainer.style.maxHeight = '';
      frameContainer.style.maxWidth = '';
    }

    if (map) {
      map.setPixelRatio(window.devicePixelRatio || 1);
      map.resize();
    }
    resizeOverlay();
    renderFrame(progress);
  }

  function seek(norm) {
    progress = Math.max(0, Math.min(1, norm));
    activeHaltStopIdx = -1;
    haltRemainingSec = 0;
    smoothedZoom = null;
    renderFrame(progress);
  }

  function updateConfig(newState) {
    const prevTheme = state ? state.theme : 'day';
    state = newState;
    if (!map) return;

    if (prevTheme !== state.theme) {
      const isNight = state.theme === 'night';
      const isFlight = state.mode === 'flight';

      if (map.getLayer('base-backdrop')) {
        map.setPaintProperty('base-backdrop', 'background-color', isNight ? '#060c18' : '#0f1c14');
      }
      if (map.getLayer('satellite-base')) {
        map.setPaintProperty('satellite-base', 'raster-brightness-max', isNight ? 0.36 : 1);
        map.setPaintProperty('satellite-base', 'raster-brightness-min', isNight ? 0.03 : 0);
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
    startDeterministicExport,
    stepDeterministicFrame,
    finishDeterministicExport,
    getMapInstance: () => map,
    getOverlayCanvas: () => overlayCanvas
  };
})();
