(function () {
  let previewMap = null;
  let state = null;
  let routeHistory = []; // Stack of previous route coords for Undo
  let stopMarkers = [];
  let startMarker = null;
  let endMarker = null;

  let clickMode = 'route';     // 'route' | 'stop'
  let routeSubMode = 'move';   // 'move' | 'tap' | 'draw'
  let altRoutes = [];
  let activeRouteIdx = 0;

  let isDrawingStroke = false;
  let currentStrokeCoords = [];

  let pendingStopDraft = null;
  let onConfirmCallback = null;

  const els = {
    screen: document.getElementById('route-preview-screen'),
    title: document.getElementById('preview-route-title'),
    distPill: document.getElementById('preview-dist-pill'),
    subModeKids: document.getElementById('route-submode-kids'),
    altRoutesBar: document.getElementById('alt-routes-bar'),
    helperBanner: document.getElementById('preview-helper-banner'),
    btnUndoVia: document.getElementById('btn-undo-via'),
    btnClearVia: document.getElementById('btn-clear-via'),
    btnBack: document.getElementById('btn-preview-back'),
    btnConfirmGo: document.getElementById('btn-confirm-route-go'),
    popover: document.getElementById('quick-stop-popover'),
    popoverKm: document.getElementById('popover-auto-km'),
    popoverName: document.getElementById('popover-stop-name'),
    btnPopoverCancel: document.getElementById('btn-popover-cancel'),
    btnPopoverSave: document.getElementById('btn-popover-save'),
    stopsCount: document.getElementById('preview-stops-count'),
    stopsList: document.getElementById('preview-stops-list'),
    toastBox: document.getElementById('toast-box')
  };

  function showPreviewToast(msg, duration = 3400) {
    if (!els.toastBox) return;
    els.toastBox.textContent = msg;
    els.toastBox.classList.remove('hidden');
    clearTimeout(els.toastBox._timer);
    els.toastBox._timer = setTimeout(() => {
      els.toastBox.classList.add('hidden');
    }, duration);
  }

  function getPreviewMapStyle() {
    return {
      version: 8,
      sources: {
        googleHybrid: {
          type: 'raster',
          tiles: [
            'https://mt0.google.com/vt/lyrs=y&hl=hi&x={x}&y={y}&z={z}',
            'https://mt1.google.com/vt/lyrs=y&hl=hi&x={x}&y={y}&z={z}',
            'https://mt2.google.com/vt/lyrs=y&hl=hi&x={x}&y={y}&z={z}'
          ],
          tileSize: 256
        }
      },
      layers: [
        {
          id: 'preview-hybrid-base',
          type: 'raster',
          source: 'googleHybrid'
        }
      ]
    };
  }

  async function open(appState, onConfirm) {
    state = appState;
    onConfirmCallback = onConfirm;
    routeHistory = [];
    altRoutes = [];
    activeRouteIdx = 0;
    clickMode = 'route';
    routeSubMode = 'move';
    isDrawingStroke = false;
    currentStrokeCoords = [];
    pendingStopDraft = null;

    els.title.textContent = `${state.start.displayLabel} → ${state.end.displayLabel}`;
    els.popover.classList.add('hidden');
    updateToolbarUI();

    els.screen.classList.remove('hidden');

    const startPt = [state.start.lng, state.start.lat];

    if (!previewMap) {
      previewMap = new maplibregl.Map({
        container: 'preview-map-container',
        style: getPreviewMapStyle(),
        center: startPt,
        zoom: 13
      });

      previewMap.addControl(new maplibregl.NavigationControl(), 'top-right');

      previewMap.on('load', async () => {
        setupPreviewLayers();
        attachFreehandDrawEvents();
        await fetchAndRenderAutoRoutes(true);
      });

      previewMap.on('click', handleMapClick);
    } else {
      setTimeout(async () => {
        previewMap.resize();
        applyMapInteractionLock();
        await fetchAndRenderAutoRoutes(true);
      }, 30);
    }
  }

  function setupPreviewLayers() {
    if (!previewMap) return;

    previewMap.addSource('preview-alt-routes', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] }
    });

    previewMap.addSource('preview-selected-route', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] }
    });

    previewMap.addSource('preview-live-stroke', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] }
    });

    previewMap.addLayer({
      id: 'preview-alt-line',
      type: 'line',
      source: 'preview-alt-routes',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#94a3b8',
        'line-width': 5,
        'line-dasharray': [2, 2],
        'line-opacity': 0.72
      }
    });

    previewMap.addLayer({
      id: 'preview-selected-casing',
      type: 'line',
      source: 'preview-selected-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#041019',
        'line-width': 10,
        'line-opacity': 0.9
      }
    });

    previewMap.addLayer({
      id: 'preview-selected-line',
      type: 'line',
      source: 'preview-selected-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#00e5ff',
        'line-width': 6,
        'line-opacity': 0.96
      }
    });

    previewMap.addLayer({
      id: 'preview-live-stroke-line',
      type: 'line',
      source: 'preview-live-stroke',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#f59e0b',
        'line-width': 6,
        'line-dasharray': [1.5, 1],
        'line-opacity': 0.95
      }
    });
  }

  function applyMapInteractionLock() {
    if (!previewMap) return;
    const isDrawActive = clickMode === 'route' && routeSubMode === 'draw';
    const canvas = previewMap.getCanvas();

    if (isDrawActive) {
      previewMap.dragPan.disable();
      previewMap.doubleClickZoom.disable();
      canvas.style.cursor = 'crosshair';
    } else {
      previewMap.dragPan.enable();
      previewMap.doubleClickZoom.enable();
      canvas.style.cursor =
        clickMode === 'stop' ? 'cell' : routeSubMode === 'tap' ? 'pointer' : 'grab';
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Control' && previewMap && clickMode === 'route' && routeSubMode === 'draw') {
      previewMap.dragPan.enable();
      previewMap.getCanvas().style.cursor = 'grab';
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'Control' && previewMap && clickMode === 'route' && routeSubMode === 'draw') {
      if (!isDrawingStroke) {
        previewMap.dragPan.disable();
        previewMap.getCanvas().style.cursor = 'crosshair';
      }
    }
  });

  // =========================================================================
  // 1. TAP EXTERNAL / ALTERNATIVE ROAD INTELLIGENCE
  // =========================================================================
  async function handleTapRoad(clickedLngLat) {
    if (!state || state.mode === 'flight') return;
    const chosen = altRoutes[activeRouteIdx];
    const startPt = [state.start.lng, state.start.lat];
    const endPt = [state.end.lng, state.end.lat];
    const tapPt = [clickedLngLat.lng, clickedLngLat.lat];

    // Check if user tapped on one of the already-loaded alternative dashed routes first
    for (let i = 0; i < altRoutes.length; i++) {
      if (i === activeRouteIdx) continue;
      const altLine = turf.lineString(altRoutes[i].coords);
      const snapAlt = turf.nearestPointOnLine(altLine, turf.point(tapPt), { units: 'kilometers' });
      if ((snapAlt.properties.dist ?? 999) <= 0.12) {
        routeHistory = [];
        applySelectedRoute(i, false);
        showPreviewToast(`✓ ${altRoutes[i].label} चुन लिया गया!`);
        return;
      }
    }

    // Otherwise query OSRM connecting Start -> Tapped External Road -> Destination
    const profile = state.mode === 'bike' ? 'bike' : 'driving';
    const url = `https://router.project-osrm.org/route/v1/${profile}/${startPt[0]},${startPt[1]};${tapPt[0]},${tapPt[1]};${endPt[0]},${endPt[1]}?overview=full&geometries=geojson`;

    els.distPill.textContent = 'Checking road...';

    try {
      const res = await fetch(url);
      const data = await res.json();

      if (data.routes && data.routes.length > 0) {
        const newRoute = data.routes[0];
        const newCoords = newRoute.geometry.coordinates;
        const newDistKm = newRoute.distance / 1000;
        const newLine = turf.lineString(newCoords);

        // Verify tapped road actually exists in OSRM map data (within 150m of user's tap)
        const snapCheck = turf.nearestPointOnLine(newLine, turf.point(tapPt), { units: 'kilometers' });
        const distFromTapKm = snapCheck.properties.dist ?? 999;

        // Also guard against massive "jalebi" detours (> 2.2x original route length)
        const baseDistKm = chosen ? chosen.distanceKm : newDistKm;
        if (distFromTapKm > 0.15 || newDistKm > baseDistKm * 2.2) {
          els.distPill.textContent = `कुल दूरी: ${Math.round(baseDistKm)} km`;
          showPreviewToast('⚠️ इस गली का डेटा मैप में नहीं है — ✏️ Draw Bypass से जोड़ें');
          return;
        }

        if (chosen) routeHistory.push(chosen.coords.slice());
        altRoutes[activeRouteIdx] = {
          coords: newCoords,
          distanceKm: newDistKm,
          label: 'Selected External Road'
        };
        applySelectedRoute(activeRouteIdx, false);
        showPreviewToast('✓ बाहरी सड़क से पूरा रास्ता जुड़ गया!');
        return;
      }
    } catch (err) {
      console.warn('Tap road error:', err);
    }

    if (chosen) els.distPill.textContent = `कुल दूरी: ${Math.round(chosen.distanceKm)} km`;
    showPreviewToast('⚠️ इस सड़क पर ऑटो-रूट नहीं मिला — ✏️ Draw Bypass से जोड़ें');
  }

  // =========================================================================
  // 2. HYBRID DRAW BYPASS: 150m ROAD-SNAP + JITTER SIMPLIFY + BEZIER SMOOTHING
  // =========================================================================
  function attachFreehandDrawEvents() {
    if (!previewMap) return;
    const canvas = previewMap.getCanvas();

    function getLngLatFromClient(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const pt = [clientX - rect.left, clientY - rect.top];
      const lngLat = previewMap.unproject(pt);
      return [lngLat.lng, lngLat.lat];
    }

    function startStroke(clientX, clientY) {
      isDrawingStroke = true;
      currentStrokeCoords = [getLngLatFromClient(clientX, clientY)];
      updateLiveStrokeLayer();
    }

    function moveStroke(clientX, clientY) {
      if (!isDrawingStroke) return;
      const nextPt = getLngLatFromClient(clientX, clientY);
      const lastPt = currentStrokeCoords[currentStrokeCoords.length - 1];
      if (Math.hypot(nextPt[0] - lastPt[0], nextPt[1] - lastPt[1]) > 0.00004) {
        currentStrokeCoords.push(nextPt);
        updateLiveStrokeLayer();
      }
    }

    async function endStroke() {
      if (!isDrawingStroke) return;
      isDrawingStroke = false;
      clearLiveStrokeLayer();

      if (currentStrokeCoords.length >= 2) {
        const rawStroke = currentStrokeCoords.slice();
        currentStrokeCoords = [];
        await processAndSpliceSmartBypass(rawStroke);
      } else {
        currentStrokeCoords = [];
      }
    }

    canvas.addEventListener('mousedown', (e) => {
      if (clickMode !== 'route' || routeSubMode !== 'draw') return;
      if (e.ctrlKey || e.button !== 0) return;
      e.preventDefault();
      startStroke(e.clientX, e.clientY);
    });

    window.addEventListener('mousemove', (e) => {
      if (isDrawingStroke) moveStroke(e.clientX, e.clientY);
    });

    window.addEventListener('mouseup', () => {
      if (isDrawingStroke) endStroke();
    });

    canvas.addEventListener(
      'touchstart',
      (e) => {
        if (clickMode !== 'route' || routeSubMode !== 'draw') return;
        if (e.touches.length !== 1) return;
        e.preventDefault();
        const t = e.touches[0];
        startStroke(t.clientX, t.clientY);
      },
      { passive: false }
    );

    canvas.addEventListener(
      'touchmove',
      (e) => {
        if (!isDrawingStroke || e.touches.length !== 1) return;
        e.preventDefault();
        const t = e.touches[0];
        moveStroke(t.clientX, t.clientY);
      },
      { passive: false }
    );

    canvas.addEventListener('touchend', () => {
      if (isDrawingStroke) endStroke();
    });
  }

  function updateLiveStrokeLayer() {
    if (!previewMap) return;
    const src = previewMap.getSource('preview-live-stroke');
    if (src && currentStrokeCoords.length >= 2) {
      src.setData(turf.lineString(currentStrokeCoords));
    }
  }

  function clearLiveStrokeLayer() {
    if (!previewMap) return;
    const src = previewMap.getSource('preview-live-stroke');
    if (src) {
      src.setData({ type: 'FeatureCollection', features: [] });
    }
  }

  // Smooth hand-drawn jitter using Douglas-Peucker simplification + Bezier spline
  function smoothHandStroke(coords) {
    if (!coords || coords.length < 3) return coords;
    try {
      const rawLine = turf.lineString(coords);
      // Remove tiny hand-shake trembles (~12 meters tolerance)
      const simplified = turf.simplify(rawLine, { tolerance: 0.00011, highQuality: true });
      const simpCoords = simplified.geometry.coordinates;

      if (simpCoords.length >= 3) {
        const curved = turf.bezierSpline(simplified, { resolution: 6000, sharpness: 0.35 });
        return curved.geometry.coordinates;
      }
      return simpCoords;
    } catch {
      return coords;
    }
  }

  // Align drawn points to real OSRM road wherever road exists within 150m,
  // and keep smooth hand-drawn curve ONLY for missing village road gaps!
  async function alignStrokeWith150mRoads(orderedStroke) {
    if (!state || state.mode === 'flight' || orderedStroke.length < 2) {
      return smoothHandStroke(orderedStroke);
    }

    const smoothed = smoothHandStroke(orderedStroke);

    // Sample up to 6 control waypoints along the drawn stroke to check OSRM road alignment
    const step = Math.max(1, Math.floor((smoothed.length - 1) / 5));
    const samplePts = [];
    for (let i = 0; i < smoothed.length; i += step) {
      samplePts.push(smoothed[i]);
    }
    const lastPt = smoothed[smoothed.length - 1];
    if (
      samplePts[samplePts.length - 1][0] !== lastPt[0] ||
      samplePts[samplePts.length - 1][1] !== lastPt[1]
    ) {
      samplePts.push(lastPt);
    }

    if (samplePts.length < 2) return smoothed;

    try {
      const profile = state.mode === 'bike' ? 'bike' : 'driving';
      const coordParam = samplePts.map((p) => `${p[0]},${p[1]}`).join(';');
      const url = `https://router.project-osrm.org/route/v1/${profile}/${coordParam}?overview=full&geometries=geojson`;

      const res = await fetch(url);
      const data = await res.json();

      if (data.routes && data.routes.length > 0) {
        const osrmCoords = data.routes[0].geometry.coordinates;
        const osrmLine = turf.lineString(osrmCoords);
        const osrmLen = turf.length(osrmLine, { units: 'kilometers' });
        const handLen = turf.length(turf.lineString(smoothed), { units: 'kilometers' });

        // Only accept OSRM road alignment if it doesn't make a detour (>1.45x hand length)
        if (osrmLen <= handLen * 1.45) {
          // Hybrid check: for each smoothed point, snap to OSRM road if within 150m,
          // otherwise preserve the smooth hand-drawn curve over the missing road gap!
          const hybridCoords = [];
          for (let i = 0; i < smoothed.length; i++) {
            const pt = turf.point(smoothed[i]);
            const snapped = turf.nearestPointOnLine(osrmLine, pt, { units: 'kilometers' });
            const distKm = snapped.properties.dist ?? 999;

            if (distKm <= 0.15) {
              hybridCoords.push(snapped.geometry.coordinates);
            } else {
              hybridCoords.push(smoothed[i]);
            }
          }
          return smoothHandStroke(hybridCoords);
        }
      }
    } catch {
      // Fallback to pure smoothed hand stroke
    }

    return smoothed;
  }

  async function processAndSpliceSmartBypass(strokeCoords) {
    const chosen = altRoutes[activeRouteIdx];
    if (!chosen || chosen.coords.length < 2) return;

    const baseLine = turf.lineString(chosen.coords);
    const totalLen = turf.length(baseLine, { units: 'kilometers' });

    const snapA = turf.nearestPointOnLine(baseLine, turf.point(strokeCoords[0]), {
      units: 'kilometers'
    });
    const snapB = turf.nearestPointOnLine(
      baseLine,
      turf.point(strokeCoords[strokeCoords.length - 1]),
      { units: 'kilometers' }
    );

    const distA = snapA.properties.location || 0;
    const distB = snapB.properties.location || 0;

    let entryDist = distA;
    let exitDist = distB;
    let orderedStroke = strokeCoords.slice();

    if (distA > distB) {
      entryDist = distB;
      exitDist = distA;
      orderedStroke.reverse();
    }

    // Anchor start & end of drawn bypass cleanly onto the main road splice points
    const entryCoord =
      entryDist > 0.01
        ? turf.along(baseLine, entryDist, { units: 'kilometers' }).geometry.coordinates
        : chosen.coords[0];
    const exitCoord =
      exitDist < totalLen - 0.01
        ? turf.along(baseLine, exitDist, { units: 'kilometers' }).geometry.coordinates
        : chosen.coords[chosen.coords.length - 1];

    orderedStroke[0] = entryCoord;
    orderedStroke[orderedStroke.length - 1] = exitCoord;

    els.distPill.textContent = 'Aligning path...';
    const alignedBypass = await alignStrokeWith150mRoads(orderedStroke);

    // Save current route to Undo stack
    routeHistory.push(chosen.coords.slice());

    const beforeCoords =
      entryDist > 0.01
        ? turf.lineSliceAlong(baseLine, 0, entryDist, { units: 'kilometers' }).geometry.coordinates
        : [chosen.coords[0]];

    const afterCoords =
      exitDist < totalLen - 0.01
        ? turf.lineSliceAlong(baseLine, exitDist, totalLen, { units: 'kilometers' }).geometry.coordinates
        : [chosen.coords[chosen.coords.length - 1]];

    const mergedCoords = [...beforeCoords, ...alignedBypass, ...afterCoords];
    const mergedLine = turf.lineString(mergedCoords);
    const newDistKm = turf.length(mergedLine, { units: 'kilometers' });

    altRoutes[activeRouteIdx] = {
      coords: mergedCoords,
      distanceKm: newDistKm,
      label: 'Smart Bypass Route'
    };

    applySelectedRoute(activeRouteIdx, false);
  }

  // =========================================================================
  // 3. INITIAL AUTO-ROUTES + OFF-ROUTE STOP PRUNING
  // =========================================================================
  async function fetchAndRenderAutoRoutes(fitCamera = false) {
    if (!state) return;

    const startPt = [state.start.lng, state.start.lat];
    const endPt = [state.end.lng, state.end.lat];

    if (state.mode === 'flight') {
      const line = turf.greatCircle(turf.point(startPt), turf.point(endPt), { npoints: 180 });
      const distKm = turf.length(line, { units: 'kilometers' });
      altRoutes = [{ coords: line.geometry.coordinates, distanceKm: distKm, label: 'Direct Flight' }];
      activeRouteIdx = 0;
      applySelectedRoute(0, fitCamera);
      return;
    }

    const profile = state.mode === 'bike' ? 'bike' : 'driving';
    const url = `https://router.project-osrm.org/route/v1/${profile}/${startPt[0]},${startPt[1]};${endPt[0]},${endPt[1]}?overview=full&geometries=geojson&alternatives=true`;

    els.distPill.textContent = 'Calculating...';

    try {
      const res = await fetch(url);
      const data = await res.json();

      if (data.routes && data.routes.length > 0) {
        altRoutes = data.routes.map((r, idx) => ({
          coords: r.geometry.coordinates,
          distanceKm: r.distance / 1000,
          label: `Route ${idx + 1}`
        }));
        activeRouteIdx = 0;
        applySelectedRoute(0, fitCamera);
        return;
      }
    } catch (err) {
      console.warn('Preview route fetch error:', err);
    }

    const fallbackLine = turf.lineString([startPt, endPt]);
    const distKm = turf.length(fallbackLine, { units: 'kilometers' });
    altRoutes = [{ coords: [startPt, endPt], distanceKm: distKm, label: 'Direct Path' }];
    activeRouteIdx = 0;
    applySelectedRoute(0, fitCamera);
  }

  function pruneAndSyncStopsWithRoute(coords) {
    if (!state || !Array.isArray(state.stops) || state.stops.length === 0 || coords.length < 2) {
      return;
    }

    const line = turf.lineString(coords);
    const totalLen = turf.length(line, { units: 'kilometers' });
    const maxToleranceKm = 0.15;

    const keptStops = [];
    for (const stop of state.stops) {
      if (!stop.name || !stop.name.trim()) continue;

      if (Number.isFinite(stop.lat) && Number.isFinite(stop.lng)) {
        const pt = turf.point([stop.lng, stop.lat]);
        const snapped = turf.nearestPointOnLine(line, pt, { units: 'kilometers' });
        const distOffRouteKm = snapped.properties.dist ?? 999;

        if (distOffRouteKm <= maxToleranceKm) {
          const distFromStart = snapped.properties.location || 0;
          const updatedKmFromDest = Math.max(0.2, Math.round((totalLen - distFromStart) * 10) / 10);
          keptStops.push({
            ...stop,
            kmFromDest: updatedKmFromDest
          });
        }
      } else if (Number(stop.kmFromDest) > 0 && Number(stop.kmFromDest) < totalLen) {
        keptStops.push(stop);
      }
    }

    keptStops.sort((a, b) => (Number(b.kmFromDest) || 0) - (Number(a.kmFromDest) || 0));
    state.stops = keptStops;
  }

  function applySelectedRoute(idx, fitCamera = false) {
    activeRouteIdx = idx;
    const chosen = altRoutes[idx];
    if (!chosen) return;

    state.routeCoords = chosen.coords;
    state.totalDistanceKm = chosen.distanceKm;

    pruneAndSyncStopsWithRoute(chosen.coords);

    els.distPill.textContent = `कुल दूरी: ${Math.round(chosen.distanceKm)} km`;
    renderAltRouteChips();
    updateMapGeoJson();
    refreshAllMarkers();
    renderPreviewStopsSidebar();

    if (fitCamera && previewMap && chosen.coords.length >= 2) {
      const bbox = turf.bbox(turf.lineString(chosen.coords));
      previewMap.fitBounds(
        [
          [bbox[0], bbox[1]],
          [bbox[2], bbox[3]]
        ],
        { padding: 65, duration: 500 }
      );
    }
  }

  function renderAltRouteChips() {
    els.altRoutesBar.innerHTML = '';
    if (altRoutes.length <= 1) return;

    altRoutes.forEach((r, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `alt-route-chip ${idx === activeRouteIdx ? 'active' : ''}`;
      btn.textContent = `${r.label} (${Math.round(r.distanceKm)} km)`;
      btn.addEventListener('click', () => {
        routeHistory = [];
        applySelectedRoute(idx, false);
      });
      els.altRoutesBar.appendChild(btn);
    });
  }

  function updateMapGeoJson() {
    if (!previewMap) return;

    const selected = altRoutes[activeRouteIdx];
    const selectedSrc = previewMap.getSource('preview-selected-route');
    if (selectedSrc && selected) {
      selectedSrc.setData(turf.lineString(selected.coords));
    }

    const altSrc = previewMap.getSource('preview-alt-routes');
    if (altSrc) {
      const others = altRoutes
        .filter((_, i) => i !== activeRouteIdx)
        .map((r) => turf.lineString(r.coords));
      altSrc.setData({ type: 'FeatureCollection', features: others });
    }
  }

  function handleMapClick(e) {
    if (!state || state.mode === 'flight') return;
    const clickedLngLat = { lng: e.lngLat.lng, lat: e.lngLat.lat };

    if (clickMode === 'stop') {
      openQuickStopPopover(clickedLngLat);
    } else if (clickMode === 'route' && routeSubMode === 'tap') {
      handleTapRoad(clickedLngLat);
    }
  }

  function openQuickStopPopover(clickedLngLat) {
    const chosen = altRoutes[activeRouteIdx];
    if (!chosen || chosen.coords.length < 2) return;

    const line = turf.lineString(chosen.coords);
    const totalLen = turf.length(line, { units: 'kilometers' });
    const snapped = turf.nearestPointOnLine(line, turf.point([clickedLngLat.lng, clickedLngLat.lat]), {
      units: 'kilometers'
    });

    const distFromStart = snapped.properties.location || 0;
    const kmFromDest = Math.max(0.2, Math.round((totalLen - distFromStart) * 10) / 10);
    const [snapLng, snapLat] = snapped.geometry.coordinates;

    pendingStopDraft = {
      kmFromDest,
      lat: snapLat,
      lng: snapLng
    };

    els.popoverKm.textContent = `गंतव्य से ऑटो-दूरी: ${kmFromDest} km`;
    els.popoverName.value = '';
    els.popover.classList.remove('hidden');
    setTimeout(() => els.popoverName.focus(), 30);
  }

  function savePopoverStop() {
    if (!pendingStopDraft) return;
    const name = els.popoverName.value.trim();
    if (!name) {
      els.popoverName.focus();
      return;
    }

    state.stops.push({
      name,
      kmFromDest: pendingStopDraft.kmFromDest,
      lat: pendingStopDraft.lat,
      lng: pendingStopDraft.lng
    });
    state.stops.sort((a, b) => (Number(b.kmFromDest) || 0) - (Number(a.kmFromDest) || 0));

    pendingStopDraft = null;
    els.popover.classList.add('hidden');
    refreshAllMarkers();
    renderPreviewStopsSidebar();
  }

  function refreshAllMarkers() {
    if (!previewMap) return;

    if (startMarker) startMarker.remove();
    if (endMarker) endMarker.remove();
    stopMarkers.forEach((m) => m.remove());
    stopMarkers = [];

    startMarker = new maplibregl.Marker({ color: '#22c55e' })
      .setLngLat([state.start.lng, state.start.lat])
      .addTo(previewMap);

    endMarker = new maplibregl.Marker({ color: '#ef4444' })
      .setLngLat([state.end.lng, state.end.lat])
      .addTo(previewMap);

    const chosen = altRoutes[activeRouteIdx];
    if (chosen && chosen.coords.length >= 2 && state.mode !== 'flight') {
      const line = turf.lineString(chosen.coords);
      const totalLen = turf.length(line, { units: 'kilometers' });

      (state.stops || []).forEach((stop) => {
        if (!stop.name || !stop.name.trim()) return;
        const kmFromDest = Math.max(0.1, Math.min(totalLen - 0.1, Number(stop.kmFromDest) || 0));
        const distFromStart = Math.max(0.05, totalLen - kmFromDest);
        const pt = turf.along(line, distFromStart, { units: 'kilometers' });

        const badge = document.createElement('div');
        badge.style.cssText =
          'background:#0f172a;color:#fff;border:1.5px solid #22c55e;padding:3px 8px;border-radius:6px;font-size:11.5px;font-weight:700;font-family:"Noto Sans Devanagari",sans-serif;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.6);';
        badge.textContent = `🚩 ${stop.name.trim()}`;

        const m = new maplibregl.Marker({ element: badge, anchor: 'bottom' })
          .setLngLat(pt.geometry.coordinates)
          .addTo(previewMap);
        stopMarkers.push(m);
      });
    }
  }

  function renderPreviewStopsSidebar() {
    const validStops = (state.stops || []).filter((s) => s.name && s.name.trim());
    els.stopsCount.textContent = validStops.length;
    els.stopsList.innerHTML = '';

    if (state.mode === 'flight') {
      els.stopsList.innerHTML =
        '<p class="sub-hint" style="padding:8px;">✈️ Flight मोड में कोई बीच का स्टॉप नहीं होता।</p>';
      return;
    }

    if (!validStops.length) {
      els.stopsList.innerHTML =
        '<p class="sub-hint" style="padding:8px;">ऊपर <b>📍 Add Stop on Road</b> चुनें और मैप पर सड़क पर क्लिक करके स्टॉप्स जोड़ें।</p>';
      return;
    }

    state.stops.forEach((stop, idx) => {
      if (!stop.name || !stop.name.trim()) return;
      const card = document.createElement('div');
      card.className = 'preview-stop-card';
      card.innerHTML = `
        <div class="preview-stop-info">
          <span class="preview-stop-name">${stop.name}</span>
          <span class="preview-stop-km">गंतव्य से ${stop.kmFromDest} km दूर</span>
        </div>
        <button type="button" class="btn-remove-stop" data-idx="${idx}" title="Remove stop">✕</button>
      `;
      els.stopsList.appendChild(card);
    });

    els.stopsList.querySelectorAll('.btn-remove-stop').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const i = Number(e.target.dataset.idx);
        state.stops.splice(i, 1);
        refreshAllMarkers();
        renderPreviewStopsSidebar();
      });
    });
  }

  function updateToolbarUI() {
    document.querySelectorAll('#preview-click-mode .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.clickmode === clickMode);
    });

    document.querySelectorAll('#route-submode-kids .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.submode === routeSubMode);
    });

    if (els.subModeKids) {
      els.subModeKids.classList.toggle('hidden', clickMode !== 'route');
    }

    applyMapInteractionLock();

    if (clickMode === 'stop') {
      els.helperBanner.innerHTML =
        '📍 <b>Add Stop on Road</b>: रास्ते पर किसी भी बाज़ार या चौराहे पर क्लिक करें — दूरी अपने आप जुड़ जाएगी';
    } else if (routeSubMode === 'tap') {
      els.helperBanner.innerHTML =
        '🛣️ <b>Tap Road</b>: किसी भी बाहरी या वैकल्पिक सड़क पर टच/क्लिक करें — Start से End तक पूरा रास्ता अपने आप जुड़ जाएगा';
    } else if (routeSubMode === 'draw') {
      els.helperBanner.innerHTML =
        '✏️ <b>Draw Bypass</b>: नीली लाइन के एक बिंदु से खींचकर आगे जोड़ें — 150m तक की सड़क से खुद अलाइन होकर स्मूद हो जाएगा';
    } else {
      els.helperBanner.innerHTML =
        '✋ <b>Move Map</b>: मैप खिसकाकर जगह सेट करें, फिर <b>🛣️ Tap Road</b> या <b>✏️ Draw Bypass</b> से रास्ता मोड़ें';
    }
  }

  // Event Bindings
  document.querySelectorAll('#preview-click-mode .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      clickMode = btn.dataset.clickmode;
      els.popover.classList.add('hidden');
      updateToolbarUI();
    });
  });

  document.querySelectorAll('#route-submode-kids .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      routeSubMode = btn.dataset.submode;
      els.popover.classList.add('hidden');
      updateToolbarUI();
    });
  });

  els.btnUndoVia.addEventListener('click', () => {
    if (!routeHistory.length) return;
    const prevCoords = routeHistory.pop();
    const prevLine = turf.lineString(prevCoords);
    altRoutes[activeRouteIdx] = {
      coords: prevCoords,
      distanceKm: turf.length(prevLine, { units: 'kilometers' }),
      label: routeHistory.length > 0 ? 'Smart Bypass Route' : `Route ${activeRouteIdx + 1}`
    };
    applySelectedRoute(activeRouteIdx, false);
  });

  els.btnClearVia.addEventListener('click', () => {
    routeHistory = [];
    fetchAndRenderAutoRoutes(false);
  });

  els.btnPopoverCancel.addEventListener('click', () => {
    pendingStopDraft = null;
    els.popover.classList.add('hidden');
  });

  els.btnPopoverSave.addEventListener('click', savePopoverStop);
  els.popoverName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      savePopoverStop();
    }
  });

  els.btnBack.addEventListener('click', () => {
    els.screen.classList.add('hidden');
    document.getElementById('setup-screen').classList.remove('hidden');
  });

  els.btnConfirmGo.addEventListener('click', () => {
    els.screen.classList.add('hidden');
    if (typeof onConfirmCallback === 'function') {
      onConfirmCallback(state);
    }
  });

  window.RoutePreview = {
    open
  };
})();
