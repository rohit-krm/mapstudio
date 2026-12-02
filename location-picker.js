(function () {
  let pickerMap = null;
  let pickerMarker = null;
  let pickerTargetType = 'start';
  let pickerSelectedCoords = { lat: 25.7464, lng: 82.6837 };
  let pickerDetectedName = '';
  let onPinConfirmedCb = null;
  let notifyFn = null;

  const els = {
    modal: document.getElementById('map-picker-modal'),
    title: document.getElementById('picker-modal-title'),
    placeName: document.getElementById('picker-place-name'),
    coordsReadout: document.getElementById('picker-coords-readout'),
    searchInput: document.getElementById('picker-search-input'),
    btnSearch: document.getElementById('btn-picker-search'),
    btnCancel: document.getElementById('btn-cancel-picker'),
    btnConfirm: document.getElementById('btn-confirm-picker')
  };

  function isDirectLinkOrCoords(text) {
    return (
      /^https?:\/\//i.test(text) ||
      /maps\.app\.goo\.gl|google\.com\/maps|goo\.gl\/maps/i.test(text) ||
      /^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/.test(text) ||
      /\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,4}\b/i.test(text)
    );
  }

  // Jumps to an approximate town/block/village center so user can drag pin to exact spot
  async function findApproximateLocation(rawQuery, biasCenter = { lat: 25.75, lng: 82.68 }) {
    const q = (rawQuery || '').trim();
    if (!q) return null;

    // 1. Direct Google Maps URL, Plus Code, or Coordinates via /api/resolve
    if (isDirectLinkOrCoords(q)) {
      try {
        const res = await fetch('/api/resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: q })
        });
        const data = await res.json();
        if (res.ok && Number.isFinite(data.lat) && Number.isFinite(data.lng)) {
          return { lat: data.lat, lng: data.lng, zoom: 16, source: data.source || 'exact' };
        }
      } catch {}
    }

    // 2. Smart Approx Text Lookup (biased to UP / current map center, trying full text then town/district)
    const words = q.split(/[\s,]+/).filter(Boolean);
    const candidates = [q];
    if (words.length > 1) {
      candidates.push(words.slice(-2).join(' ')); // e.g. "sikrara jaunpur" or "jaunpur"
      candidates.push(words[words.length - 1]);
    }

    for (const term of candidates) {
      try {
        const viewbox = `${biasCenter.lng - 1.2},${biasCenter.lat + 1.2},${biasCenter.lng + 1.2},${biasCenter.lat - 1.2}`;
        const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&viewbox=${viewbox}&limit=3&q=${encodeURIComponent(term)}`;
        const res = await fetch(url);
        const arr = await res.json();
        if (Array.isArray(arr) && arr.length > 0) {
          // Pick result closest to biasCenter (Jaunpur/UP)
          arr.sort(
            (a, b) =>
              Math.hypot(parseFloat(a.lat) - biasCenter.lat, parseFloat(a.lon) - biasCenter.lng) -
              Math.hypot(parseFloat(b.lat) - biasCenter.lat, parseFloat(b.lon) - biasCenter.lng)
          );
          const best = arr[0];
          const lat = parseFloat(best.lat);
          const lng = parseFloat(best.lon);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            return {
              lat,
              lng,
              zoom: term === q ? 14.5 : 13,
              source: 'approx'
            };
          }
        }
      } catch {}
    }

    return null;
  }

  async function updatePickerLocationDetails(lat, lng) {
    pickerSelectedCoords = { lat, lng };
    els.coordsReadout.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    els.placeName.textContent = 'स्थान का नाम खोजा जा रहा है...';

    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1`;
      const res = await fetch(url);
      const data = await res.json();
      const addr = data.address || {};
      const localName =
        addr.village ||
        addr.hamlet ||
        addr.suburb ||
        addr.town ||
        addr.city ||
        addr.county ||
        '';
      const district = addr.state_district || addr.county || '';
      const shortDisplay = [localName, district !== localName ? district : '']
        .filter(Boolean)
        .join(', ');

      pickerDetectedName = localName;
      els.placeName.textContent = shortDisplay
        ? `📍 चुना गया स्थान: ${shortDisplay}`
        : `📍 Pin: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    } catch {
      pickerDetectedName = '';
      els.placeName.textContent = `📍 Pin: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    }
  }

  function switchPickerLayer(layerType) {
    if (!pickerMap) return;
    if (pickerMap.getLayer('google-hybrid')) {
      pickerMap.setLayoutProperty(
        'google-hybrid',
        'visibility',
        layerType === 'hybrid' ? 'visible' : 'none'
      );
    }
    if (pickerMap.getLayer('google-street')) {
      pickerMap.setLayoutProperty(
        'google-street',
        'visibility',
        layerType === 'street' ? 'visible' : 'none'
      );
    }
  }

  function open(type, appState, onConfirm, notify) {
    pickerTargetType = type;
    onPinConfirmedCb = onConfirm;
    notifyFn = notify;
    pickerDetectedName = '';

    els.title.textContent =
      type === 'start' ? '📍 Pick Starting Pin on Map' : '📍 Pick Destination Pin on Map';

    const existing = appState[type];
    const other = type === 'start' ? appState.end : appState.start;
    const initLat = existing.lat || other.lat || 25.7464;
    const initLng = existing.lng || other.lng || 82.6837;

    els.searchInput.value = '';
    els.modal.classList.remove('hidden');
    updatePickerLocationDetails(initLat, initLng);

    if (!pickerMap) {
      pickerMap = new maplibregl.Map({
        container: 'picker-map-canvas',
        style: {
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
            },
            googleStreet: {
              type: 'raster',
              tiles: [
                'https://mt0.google.com/vt/lyrs=m&hl=hi&x={x}&y={y}&z={z}',
                'https://mt1.google.com/vt/lyrs=m&hl=hi&x={x}&y={y}&z={z}'
              ],
              tileSize: 256
            }
          },
          layers: [
            {
              id: 'google-hybrid',
              type: 'raster',
              source: 'googleHybrid',
              layout: { visibility: 'visible' }
            },
            {
              id: 'google-street',
              type: 'raster',
              source: 'googleStreet',
              layout: { visibility: 'none' }
            }
          ]
        },
        center: [initLng, initLat],
        zoom: 14
      });

      pickerMap.addControl(new maplibregl.NavigationControl(), 'top-right');

      pickerMarker = new maplibregl.Marker({ draggable: true, color: '#00e5ff' })
        .setLngLat([initLng, initLat])
        .addTo(pickerMap);

      pickerMarker.on('dragend', () => {
        const pos = pickerMarker.getLngLat();
        updatePickerLocationDetails(pos.lat, pos.lng);
      });

      pickerMap.on('click', (e) => {
        pickerMarker.setLngLat([e.lngLat.lng, e.lngLat.lat]);
        updatePickerLocationDetails(e.lngLat.lat, e.lngLat.lng);
      });
    } else {
      setTimeout(() => {
        pickerMap.resize();
        pickerMap.jumpTo({ center: [initLng, initLat], zoom: 14 });
        pickerMarker.setLngLat([initLng, initLat]);
      }, 30);
    }
  }

  async function handlePickerSearch() {
    const q = els.searchInput.value.trim();
    if (!q || !pickerMap) return;

    els.btnSearch.disabled = true;
    els.btnSearch.textContent = '⏳...';

    try {
      const c = pickerMap.getCenter();
      const found = await findApproximateLocation(q, { lat: c.lat, lng: c.lng });
      if (found) {
        pickerMap.flyTo({ center: [found.lng, found.lat], zoom: found.zoom });
        pickerMarker.setLngLat([found.lng, found.lat]);
        updatePickerLocationDetails(found.lat, found.lng);
        if (found.source === 'approx' && notifyFn) {
          notifyFn('नज़दीकी इलाके पर मैप आ गया है — अब पिन को खिसकाकर सटीक जगह सेट करें');
        }
      } else if (notifyFn) {
        notifyFn('यह नाम नहीं मिला — कृपया तहसील/बाज़ार (जैसे: सिकरारा, मछलीशहर) या Google Maps लिंक डालें');
      }
    } finally {
      els.btnSearch.disabled = false;
      els.btnSearch.textContent = '🔍 Find';
    }
  }

  document.querySelectorAll('#picker-layer-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#picker-layer-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      switchPickerLayer(btn.dataset.layer);
    });
  });

  els.btnSearch.addEventListener('click', handlePickerSearch);
  els.searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handlePickerSearch();
    }
  });

  // Auto-jump immediately when user pastes a Google Maps link or Plus Code into picker search
  els.searchInput.addEventListener('paste', () => {
    setTimeout(() => {
      if (isDirectLinkOrCoords(els.searchInput.value.trim())) {
        handlePickerSearch();
      }
    }, 30);
  });

  els.btnCancel.addEventListener('click', () => {
    els.modal.classList.add('hidden');
  });

  els.btnConfirm.addEventListener('click', () => {
    els.modal.classList.add('hidden');
    if (typeof onPinConfirmedCb === 'function') {
      onPinConfirmedCb({
        type: pickerTargetType,
        lat: pickerSelectedCoords.lat,
        lng: pickerSelectedCoords.lng,
        detectedName: pickerDetectedName
      });
    }
  });

  window.LocationPicker = {
    open,
    isDirectLinkOrCoords,
    findApproximateLocation
  };
})();
