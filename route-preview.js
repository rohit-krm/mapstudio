(function () {
  let previewMap = null;
  let state = null;
  let viaWaypoints = []; // [{ lng, lat }]
  let viaMarkers = [];
  let stopMarkers = [];
  let startMarker = null;
  let endMarker = null;
  let clickMode = 'route';   // 'route' | 'stop'
  let routingType = 'auto';  // 'auto' (OSRM) | 'draw' (Direct Point-to-Point without loops)
  let altRoutes = [];
  let activeRouteIdx = 0;
  let pendingStopDraft = null;
  let onConfirmCallback = null;

  const els = {
    screen: document.getElementById('route-preview-screen'),
    title: document.getElementById('preview-route-title'),
    distPill: document.getElementById('preview-dist-pill'),
    routingEngineWrap: document.getElementById('routing-engine-wrap'),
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
    stopsList: document.getElementById('preview-stops-list')
  };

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
    viaWaypoints = [];
    altRoutes = [];
    activeRouteIdx = 0;
    clickMode = 'route';
    routingType = 'auto';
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
        await fetchAndRenderRoutes(true);
      });

      previewMap.on('click', handleMapClick);
    } else {
      setTimeout(async () => {
        previewMap.resize();
        await fetchAndRenderRoutes(true);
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
  }

  async function fetchAndRenderRoutes(fitCamera = false) {
    if (!state) return;

    const startPt = [state.start.lng, state.start.lat];
    const endPt = [state.end.lng, state.end.lat];

    // Flight mode
    if (state.mode === 'flight') {
      const line = turf.greatCircle(turf.point(startPt), turf.point(endPt), { npoints: 180 });
      const distKm = turf.length(line, { units: 'kilometers' });
      altRoutes = [{ coords: line.geometry.coordinates, distanceKm: distKm, label: 'Direct Flight' }];
      activeRouteIdx = 0;
      applySelectedRoute(0, fitCamera);
      return;
    }

    const allPoints = [startPt, ...viaWaypoints.map((w) => [w.lng, w.lat]), endPt];

    // Direct Freehand Draw Mode (No OSRM loops / jalebi — connects clicked points directly along village road)
    if (routingType === 'draw') {
      const directLine = turf.lineString(allPoints);
      const distKm = turf.length(directLine, { units: 'kilometers' });
      altRoutes = [{ coords: allPoints, distanceKm: distKm, label: 'Custom Drawn Path' }];
      activeRouteIdx = 0;
      applySelectedRoute(0, fitCamera);
      return;
    }

    // Auto Road Mode (OSRM)
    const profile = state.mode === 'bike' ? 'bike' : 'driving';
    const coordParam = allPoints.map((p) => `${p[0]},${p[1]}`).join(';');
    const allowAlternatives = viaWaypoints.length === 0 ? 'true' : 'false';
    const url = `https://router.project-osrm.org/route/v1/${profile}/${coordParam}?overview=full&geometries=geojson&alternatives=${allowAlternatives}`;

    els.distPill.textContent = 'Calculating...';

    try {
      const res = await fetch(url);
      const data = await res.json();

      if (data.routes && data.routes.length > 0) {
        altRoutes = data.routes.map((r, idx) => ({
          coords: r.geometry.coordinates,
          distanceKm: r.distance / 1000,
          label: viaWaypoints.length > 0 ? 'Custom Road' : `Route ${idx + 1}`
        }));
        activeRouteIdx = 0;
        applySelectedRoute(0, fitCamera);
        return;
      }
    } catch (err) {
      console.warn('Preview route fetch error:', err);
    }

    const fallbackLine = turf.lineString(allPoints);
    const distKm = turf.length(fallbackLine, { units: 'kilometers' });
    altRoutes = [{ coords: allPoints, distanceKm: distKm, label: 'Direct Path' }];
    activeRouteIdx = 0;
    applySelectedRoute(0, fitCamera);
  }

  // Automatically remove stops that no longer lie on the newly selected/drawn route (> 150m away)
  // and recalculate kmFromDest for stops that still sit on the route!
  function pruneAndSyncStopsWithRoute(coords) {
    if (!state || !Array.isArray(state.stops) || state.stops.length === 0 || coords.length < 2) {
      return;
    }

    const line = turf.lineString(coords);
    const totalLen = turf.length(line, { units: 'kilometers' });
    const maxToleranceKm = 0.15; // 150 meters tolerance from route centerline

    const keptStops = [];
    for (const stop of state.stops) {
      if (!stop.name || !stop.name.trim()) continue;

      // If stop has saved GPS coordinates (from map click), check distance to new route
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
      } else {
        // Legacy manual/AI stop without lat/lng: keep if within total distance
        if (Number(stop.kmFromDest) > 0 && Number(stop.kmFromDest) < totalLen) {
          keptStops.push(stop);
        }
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

    // Auto-remove off-route stops & update distances on the new route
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
    if (altRoutes.length <= 1 || routingType === 'draw') return;

    altRoutes.forEach((r, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `alt-route-chip ${idx === activeRouteIdx ? 'active' : ''}`;
      btn.textContent = `${r.label} (${Math.round(r.distanceKm)} km)`;
      btn.addEventListener('click', () => applySelectedRoute(idx, false));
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
      const others =
        routingType === 'draw'
          ? []
          : altRoutes.filter((_, i) => i !== activeRouteIdx).map((r) => turf.lineString(r.coords));
      altSrc.setData({ type: 'FeatureCollection', features: others });
    }
  }

  function handleMapClick(e) {
    if (!state || state.mode === 'flight') return;
    const clickedLngLat = { lng: e.lngLat.lng, lat: e.lngLat.lat };

    if (clickMode === 'route') {
      viaWaypoints.push(clickedLngLat);
      fetchAndRenderRoutes(false);
    } else if (clickMode === 'stop') {
      openQuickStopPopover(clickedLngLat);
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
    viaMarkers.forEach((m) => m.remove());
    viaMarkers = [];
    stopMarkers.forEach((m) => m.remove());
    stopMarkers = [];

    // 1. Start Marker (Green)
    startMarker = new maplibregl.Marker({ color: '#22c55e' })
      .setLngLat([state.start.lng, state.start.lat])
      .addTo(previewMap);

    // 2. Destination Marker (Red)
    endMarker = new maplibregl.Marker({ color: '#ef4444' })
      .setLngLat([state.end.lng, state.end.lat])
      .addTo(previewMap);

    // 3. Draggable Path / Bend Points
    viaWaypoints.forEach((wp, idx) => {
      const el = document.createElement('div');
      el.style.cssText =
        'width:16px;height:16px;border-radius:50%;background:#f59e0b;border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.65);cursor:grab;';
      el.title = 'Drag to adjust path';

      const marker = new maplibregl.Marker({ element: el, draggable: true })
        .setLngLat([wp.lng, wp.lat])
        .addTo(previewMap);

      marker.on('dragend', () => {
        const pos = marker.getLngLat();
        viaWaypoints[idx] = { lng: pos.lng, lat: pos.lat };
        fetchAndRenderRoutes(false);
      });

      viaMarkers.push(marker);
    });

    // 4. Stop Pin Markers along selected route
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

    document.querySelectorAll('#preview-routing-type .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.routetype === routingType);
    });

    if (els.routingEngineWrap) {
      els.routingEngineWrap.classList.toggle('hidden', clickMode !== 'route');
    }

    if (clickMode === 'stop') {
      els.helperBanner.textContent =
        '📍 Add Stop मोड: रास्ते पर किसी भी बाज़ार या चौराहे पर क्लिक करें — दूरी अपने आप जुड़ जाएगी';
    } else if (routingType === 'draw') {
      els.helperBanner.textContent =
        '✏️ Draw Path (Direct): गाँव की सड़क के मोड़ों पर बिंदु क्लिक करते जाएं — बिना किसी चक्कर के सीधी लाइन बनेगी';
    } else {
      els.helperBanner.textContent =
        '🛣️ Auto Road: मेन रोड मोड़ने के लिए क्लिक करें, या गाँव की गली के लिए ऊपर ✏️ Draw Path चुनें';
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

  document.querySelectorAll('#preview-routing-type .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      routingType = btn.dataset.routetype;
      els.popover.classList.add('hidden');
      updateToolbarUI();
      fetchAndRenderRoutes(false);
    });
  });

  els.btnUndoVia.addEventListener('click', () => {
    if (!viaWaypoints.length) return;
    viaWaypoints.pop();
    fetchAndRenderRoutes(false);
  });

  els.btnClearVia.addEventListener('click', () => {
    viaWaypoints = [];
    fetchAndRenderRoutes(false);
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
