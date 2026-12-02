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

  async function resolveViaBackend(queryText) {
    try {
      const res = await fetch('/api/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: queryText })
      });
      const data = await res.json();
      if (res.ok && Number.isFinite(data.lat) && Number.isFinite(data.lng)) {
        return { lat: data.lat, lng: data.lng, source: data.source || 'resolve' };
      }
    } catch {}
    return null;
  }

  // Jumps to exact pin (for Google Maps link/Plus Code) or approximate town/district center via /api/resolve
  async function findApproximateLocation(rawQuery) {
    const q = (rawQuery || '').trim();
    if (!q) return null;

    // 1. Try direct resolution first (handles Google Maps links, Plus Codes, coordinates, and known place names)
    const direct = await resolveViaBackend(q);
    if (direct) {
      return {
        lat: direct.lat,
        lng: direct.lng,
        zoom: isDirectLinkOrCoords(q) ? 16 : 14,
        source: isDirectLinkOrCoords(q) ? 'exact' : 'approx'
      };
    }

    // 2. Fallback to broader town/district name if specific village/temple wasn't in OSM
    const words = q.split(/[\s,]+/).filter(Boolean);
    if (words.length > 1) {
      const broaderTerms = [words.slice(-2).join(' '), words[words.length - 1]];
      for (const term of broaderTerms) {
        if (term.toLowerCase() === q.toLowerCase()) continue;
        const approx = await resolveViaBackend(term);
        if (approx) {
          return {
            lat: approx.lat,
            lng: approx.lng,
            zoom: 13,
            source: 'approx'
          };
        }
      }
    }

    return null;
  }

  function updatePickerCoordinatesOnly(lat, lng) {
    pickerSelectedCoords = { lat, lng };
    els.coordsReadout.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    els.placeName.textContent = `📍 Pin Locked: ${lat.toFixed(5)}, ${lng.toFixed(5)} (Confirm दबाएं)`;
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
    updatePickerCoordinatesOnly(initLat, initLng);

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
        updatePickerCoordinatesOnly(pos.lat, pos.lng);
      });

      pickerMap.on('click', (e) => {
        pickerMarker.setLngLat([e.lngLat.lng, e.lngLat.lat]);
        updatePickerCoordinatesOnly(e.lngLat.lat, e.lngLat.lng);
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
      const found = await findApproximateLocation(q);
      if (found) {
        pickerMap.flyTo({ center: [found.lng, found.lat], zoom: found.zoom });
        pickerMarker.setLngLat([found.lng, found.lat]);
        updatePickerCoordinatesOnly(found.lat, found.lng);
        if (found.source === 'approx' && notifyFn) {
          notifyFn('नज़दीकी इलाके पर मैप आ गया है — अब पिन खिसकाकर सटीक जगह लॉक करें');
        }
      } else if (notifyFn) {
        notifyFn('यह नाम नहीं मिला — कृपया शहर/बाज़ार (जैसे: Varanasi, Sikrara) या Google Maps लिंक डालें');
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
