(function () {
  const STORAGE_KEY = 'mapstudio_pro_state_v7';

  const defaultState = {
    start: {
      query: '',
      label: '',
      lat: null,
      lng: null
    },
    end: {
      query: 'Jaunpur, Uttar Pradesh',
      label: 'जौनपुर',
      lat: 25.7464,
      lng: 82.6837,
      pinPhotoDataUrl: null
    },
    stops: [],
    mode: 'car',
    ratio: '9:16',
    theme: 'day',
    stopBehavior: 'slow',
    haltSeconds: 1.5,
    maxSpeed: 60,
    routeZoom: 14,
    tilt: 48,
    turnZoomIntensity: 40,
    turnSlowIntensity: 55,
    watermarkMode: 'off',
    watermarkText: '',
    earthZoomIn: true,
    earthZoomOut: false,
    pathColor: '#22c55e',
    borderColor: '#1e293b',
    totalDistanceKm: 0,
    routeCoords: []
  };

  let appState = loadSavedState();

  // Map Pin Picker state
  let pickerMap = null;
  let pickerMarker = null;
  let pickerTargetType = 'start';
  let pickerSelectedCoords = { lat: 25.7464, lng: 82.6837 };
  let pickerDetectedName = '';
  let pickerSuggestionsEl = null;

  const els = {
    setupScreen: document.getElementById('setup-screen'),
    previewScreen: document.getElementById('route-preview-screen'),
    studioScreen: document.getElementById('studio-screen'),
    startQuery: document.getElementById('start-query'),
    startLabel: document.getElementById('start-label'),
    startSuggestions: document.getElementById('start-suggestions'),
    startStatus: document.getElementById('start-coords-status'),
    btnPickStart: document.getElementById('btn-pick-start'),
    endQuery: document.getElementById('end-query'),
    endLabel: document.getElementById('end-label'),
    endSuggestions: document.getElementById('end-suggestions'),
    endStatus: document.getElementById('end-coords-status'),
    endPinPhotoInput: document.getElementById('end-pin-photo-input'),
    btnClearPinPhoto: document.getElementById('btn-clear-pin-photo'),
    endPhotoStatus: document.getElementById('end-photo-status'),
    btnPickEnd: document.getElementById('btn-pick-end'),
    mapPickerModal: document.getElementById('map-picker-modal'),
    pickerModalTitle: document.getElementById('picker-modal-title'),
    pickerPlaceName: document.getElementById('picker-place-name'),
    pickerCoordsReadout: document.getElementById('picker-coords-readout'),
    pickerSearchInput: document.getElementById('picker-search-input'),
    btnPickerSearch: document.getElementById('btn-picker-search'),
    btnCancelPicker: document.getElementById('btn-cancel-picker'),
    btnConfirmPicker: document.getElementById('btn-confirm-picker'),
    btnCalcDistance: document.getElementById('btn-calc-distance'),
    distanceResult: document.getElementById('distance-result'),
    stopsSection: document.getElementById('stops-section'),
    stopsModeHint: document.getElementById('stops-mode-hint'),
    aiMaxStops: document.getElementById('ai-max-stops'),
    btnAiStops: document.getElementById('btn-ai-stops'),
    btnPasteStops: document.getElementById('btn-paste-stops'),
    btnAddStop: document.getElementById('btn-add-stop'),
    haltSecondsWrap: document.getElementById('halt-seconds-wrap'),
    haltSeconds: document.getElementById('halt-seconds'),
    stopsContainer: document.getElementById('stops-container'),
    pasteModal: document.getElementById('paste-modal'),
    pasteTextarea: document.getElementById('paste-textarea'),
    btnCancelPaste: document.getElementById('btn-cancel-paste'),
    btnApplyPaste: document.getElementById('btn-apply-paste'),
    setupSpeed: document.getElementById('setup-speed'),
    setupSpeedVal: document.getElementById('setup-speed-val'),
    setupZoom: document.getElementById('setup-zoom'),
    setupZoomVal: document.getElementById('setup-zoom-val'),
    setupTilt: document.getElementById('setup-tilt'),
    setupTiltVal: document.getElementById('setup-tilt-val'),
    setupTurnZoom: document.getElementById('setup-turn-zoom'),
    setupTurnZoomVal: document.getElementById('setup-turn-zoom-val'),
    setupTurnSlow: document.getElementById('setup-turn-slow'),
    setupTurnSlowVal: document.getElementById('setup-turn-slow-val'),
    setupWmText: document.getElementById('setup-wm-text'),
    toggleEarthIn: document.getElementById('toggle-earth-in'),
    toggleEarthOut: document.getElementById('toggle-earth-out'),
    setupPathColor: document.getElementById('setup-path-color'),
    setupBorderColor: document.getElementById('setup-border-color'),
    btnLaunchStudio: document.getElementById('btn-launch-studio'),
    btnBackSetup: document.getElementById('btn-back-setup'),
    btnResetAll: document.getElementById('btn-reset-all'),
    studioHeading: document.getElementById('studio-route-heading'),
    videoFrame: document.getElementById('video-frame-container'),
    btnPlayPause: document.getElementById('btn-play-pause'),
    btnReplay: document.getElementById('btn-replay'),
    scrubber: document.getElementById('timeline-scrubber'),
    btnLiveTheme: document.getElementById('btn-live-theme'),
    liveSpeed: document.getElementById('live-speed'),
    liveSpeedVal: document.getElementById('live-speed-val'),
    liveZoom: document.getElementById('live-zoom'),
    liveZoomVal: document.getElementById('live-zoom-val'),
    liveTilt: document.getElementById('live-tilt'),
    liveTiltVal: document.getElementById('live-tilt-val'),
    liveTurnZoom: document.getElementById('live-turn-zoom'),
    liveTurnZoomVal: document.getElementById('live-turn-zoom-val'),
    liveTurnSlow: document.getElementById('live-turn-slow'),
    liveTurnSlowVal: document.getElementById('live-turn-slow-val'),
    liveWmMode: document.getElementById('live-wm-mode'),
    liveWmText: document.getElementById('live-wm-text'),
    livePathColor: document.getElementById('live-path-color'),
    liveBorderColor: document.getElementById('live-border-color'),
    btnExportVideo: document.getElementById('btn-export-video'),
    toastBox: document.getElementById('toast-box')
  };

  function loadSavedState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultState);
      return { ...structuredClone(defaultState), ...JSON.parse(raw) };
    } catch {
      return structuredClone(defaultState);
    }
  }

  function saveState() {
    try {
      const toSave = {
        ...appState,
        routeCoords: [],
        end: { ...appState.end, pinPhotoDataUrl: null }
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
    } catch {}
  }

  function showToast(msg, duration = 3000) {
    els.toastBox.textContent = msg;
    els.toastBox.classList.remove('hidden');
    clearTimeout(els.toastBox._timer);
    els.toastBox._timer = setTimeout(() => {
      els.toastBox.classList.add('hidden');
    }, duration);
  }

  function updateModeDependentUI() {
    const isFlight = appState.mode === 'flight';
    els.stopsSection.classList.toggle('hidden', isFlight);

    if (!isFlight) {
      els.stopsModeHint.textContent =
        appState.mode === 'train'
          ? '🚆 Train मोड: मुख्य रेलवे स्टेशनों के 1-शब्द हिंदी नाम और दूरी डालें'
          : '🛣️ Road मोड: अगले स्टेप में सीधे मैप पर क्लिक करके भी स्टॉप जोड़ सकेंगे';
    }

    els.haltSecondsWrap.classList.toggle('hidden', appState.stopBehavior !== 'halt');
  }

  function hydrateUI() {
    els.startQuery.value = appState.start.query || '';
    els.startLabel.value = appState.start.label || '';
    els.startStatus.textContent = appState.start.lat
      ? `${appState.start.lat.toFixed(5)}, ${appState.start.lng.toFixed(5)}`
      : 'Location not set';

    els.endQuery.value = appState.end.query || 'Jaunpur, Uttar Pradesh';
    els.endLabel.value = appState.end.label || 'जौनपुर';
    els.endStatus.textContent = appState.end.lat
      ? `${appState.end.lat.toFixed(5)}, ${appState.end.lng.toFixed(5)}`
      : 'Location not set';

    if (appState.end.pinPhotoDataUrl) {
      els.endPhotoStatus.textContent = '🖼️ Photo Attached';
      els.btnClearPinPhoto.classList.remove('hidden');
    } else {
      els.endPhotoStatus.textContent = '';
      els.btnClearPinPhoto.classList.add('hidden');
    }

    els.haltSeconds.value = appState.haltSeconds || 1.5;

    els.setupSpeed.value = appState.maxSpeed;
    els.setupSpeedVal.textContent = `${appState.maxSpeed} km/h`;
    els.setupZoom.value = appState.routeZoom;
    els.setupZoomVal.textContent = `${appState.routeZoom.toFixed(1)}x`;
    els.setupTilt.value = appState.tilt;
    els.setupTiltVal.textContent = `${appState.tilt}°`;

    els.setupTurnZoom.value = appState.turnZoomIntensity ?? 40;
    els.setupTurnZoomVal.textContent = `${appState.turnZoomIntensity ?? 40}%`;
    els.setupTurnSlow.value = appState.turnSlowIntensity ?? 55;
    els.setupTurnSlowVal.textContent = `${appState.turnSlowIntensity ?? 55}%`;

    els.setupWmText.value = appState.watermarkText || '';
    document.querySelectorAll('#watermark-mode-selector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.wmmode === (appState.watermarkMode || 'off'));
    });

    els.toggleEarthIn.checked = !!appState.earthZoomIn;
    els.toggleEarthOut.checked = !!appState.earthZoomOut;
    els.setupPathColor.value = appState.pathColor;
    els.setupBorderColor.value = appState.borderColor;

    document.querySelectorAll('#mode-selector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === appState.mode);
    });
    document.querySelectorAll('#ratio-selector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ratio === appState.ratio);
    });
    document.querySelectorAll('#theme-selector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.theme === appState.theme);
    });
    document.querySelectorAll('#stop-behavior-selector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.behavior === appState.stopBehavior);
    });

    updateModeDependentUI();
    renderStopsList();
  }

  // Destination Pin Photo Upload
  els.endPinPhotoInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      appState.end.pinPhotoDataUrl = reader.result;
      els.endPhotoStatus.textContent = '🖼️ Photo Attached';
      els.btnClearPinPhoto.classList.remove('hidden');
      showToast('Destination Pin Photo attached!');
    };
    reader.readAsDataURL(file);
  });

  els.btnClearPinPhoto.addEventListener('click', () => {
    appState.end.pinPhotoDataUrl = null;
    els.endPinPhotoInput.value = '';
    els.endPhotoStatus.textContent = '';
    els.btnClearPinPhoto.classList.add('hidden');
  });

  // Map Pin Picker
  async function updatePickerLocationDetails(lat, lng) {
    pickerSelectedCoords = { lat, lng };
    els.pickerCoordsReadout.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    els.pickerPlaceName.textContent = 'स्थान का नाम खोजा जा रहा है...';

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
      els.pickerPlaceName.textContent = shortDisplay
        ? `📍 चुना गया स्थान: ${shortDisplay}`
        : data.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    } catch {
      pickerDetectedName = '';
      els.pickerPlaceName.textContent = `📍 Pin: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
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

  function jumpPickerTo(lat, lng, zoom = 15) {
    if (!pickerMap) return;
    pickerMap.flyTo({ center: [lng, lat], zoom });
    pickerMarker.setLngLat([lng, lat]);
    updatePickerLocationDetails(lat, lng);
    if (pickerSuggestionsEl) pickerSuggestionsEl.classList.add('hidden');
  }

  function openMapPicker(type) {
    pickerTargetType = type;
    pickerDetectedName = '';
    els.pickerModalTitle.textContent =
      type === 'start' ? '📍 Pick Starting Pin on Map' : '📍 Pick Destination Pin on Map';

    const existing = appState[type];
    const other = type === 'start' ? appState.end : appState.start;
    const initLat = existing.lat || other.lat || 25.7464;
    const initLng = existing.lng || other.lng || 82.6837;

    els.mapPickerModal.classList.remove('hidden');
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

      // Attach smart autocomplete inside Map Picker search bar
      const bar = els.pickerSearchInput.parentElement;
      pickerSuggestionsEl = document.createElement('div');
      pickerSuggestionsEl.className = 'suggestions-list hidden';
      bar.appendChild(pickerSuggestionsEl);

      window.PlaceSearch.attachAutocomplete({
        inputEl: els.pickerSearchInput,
        listEl: pickerSuggestionsEl,
        getBiasCoords: () => {
          const c = pickerMap ? pickerMap.getCenter() : { lat: 25.75, lng: 82.68 };
          return { lat: c.lat, lng: c.lng };
        },
        onSelect: (item) => {
          els.pickerSearchInput.value = item.label;
          jumpPickerTo(item.lat, item.lng, 16);
        }
      });
    } else {
      setTimeout(() => {
        pickerMap.resize();
        pickerMap.jumpTo({ center: [initLng, initLat], zoom: 14 });
        pickerMarker.setLngLat([initLng, initLat]);
      }, 30);
    }
  }

  async function searchInsidePicker() {
    const q = els.pickerSearchInput.value.trim();
    if (!q || !pickerMap) return;

    els.btnPickerSearch.disabled = true;
    els.btnPickerSearch.textContent = '⏳...';
    try {
      if (window.PlaceSearch.hasSpecialFormat(q)) {
        const res = await fetch('/api/resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: q })
        });
        const data = await res.json();
        if (res.ok && Number.isFinite(data.lat) && Number.isFinite(data.lng)) {
          jumpPickerTo(data.lat, data.lng, 16);
          return;
        }
      }

      const c = pickerMap.getCenter();
      const places = await window.PlaceSearch.searchPlaces(q, { lat: c.lat, lng: c.lng });
      if (places.length > 0) {
        jumpPickerTo(places[0].lat, places[0].lng, 16);
      } else {
        showToast('यह स्थान नहीं मिला, कृपया नज़दीकी गाँव या बाज़ार का नाम लिखें');
      }
    } catch {
      showToast('Search failed');
    } finally {
      els.btnPickerSearch.disabled = false;
      els.btnPickerSearch.textContent = '🔍 Find';
    }
  }

  document.querySelectorAll('#picker-layer-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#picker-layer-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      switchPickerLayer(btn.dataset.layer);
    });
  });

  els.btnPickerSearch.addEventListener('click', searchInsidePicker);
  els.pickerSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      searchInsidePicker();
    }
  });

  els.btnPickStart.addEventListener('click', () => openMapPicker('start'));
  els.btnPickEnd.addEventListener('click', () => openMapPicker('end'));
  els.btnCancelPicker.addEventListener('click', () => els.mapPickerModal.classList.add('hidden'));

  els.btnConfirmPicker.addEventListener('click', () => {
    const { lat, lng } = pickerSelectedCoords;
    const coordStr = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    appState[pickerTargetType].lat = lat;
    appState[pickerTargetType].lng = lng;
    appState[pickerTargetType].query = coordStr;

    const inputEl = pickerTargetType === 'start' ? els.startQuery : els.endQuery;
    const labelEl = pickerTargetType === 'start' ? els.startLabel : els.endLabel;
    const statusEl = pickerTargetType === 'start' ? els.startStatus : els.endStatus;

    inputEl.value = coordStr;
    if (pickerDetectedName && !labelEl.value.trim()) {
      labelEl.value = pickerDetectedName;
      appState[pickerTargetType].label = pickerDetectedName;
    }
    statusEl.textContent = pickerDetectedName
      ? `Pin (${pickerDetectedName}): ${coordStr}`
      : `Map Pin Locked: ${coordStr}`;

    els.mapPickerModal.classList.add('hidden');
    saveState();
    showToast('Exact map pin selected!');
    if (appState.start.lat && appState.end.lat) {
      computeRouteAndDistance();
    }
  });

  async function resolveLocationInput(rawText, type) {
    const text = rawText.trim();
    if (!text) return null;

    const statusEl = type === 'start' ? els.startStatus : els.endStatus;
    statusEl.textContent = 'Locking exact coordinates...';

    try {
      if (window.PlaceSearch.hasSpecialFormat(text)) {
        const res = await fetch('/api/resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: text })
        });
        const data = await res.json();
        if (res.ok && Number.isFinite(data.lat) && Number.isFinite(data.lng)) {
          appState[type].lat = data.lat;
          appState[type].lng = data.lng;
          appState[type].query = text;
          statusEl.textContent = `Exact Pin (${data.source || 'pin'}): ${data.lat.toFixed(5)}, ${data.lng.toFixed(5)}`;
          saveState();
          return { lat: data.lat, lng: data.lng };
        }
      }

      const bias =
        type === 'end' && appState.start.lat
          ? { lat: appState.start.lat, lng: appState.start.lng }
          : { lat: 25.75, lng: 82.68 };
      const places = await window.PlaceSearch.searchPlaces(text, bias);
      if (places.length > 0) {
        const best = places[0];
        appState[type].lat = best.lat;
        appState[type].lng = best.lng;
        appState[type].query = best.label;
        statusEl.textContent = `${best.lat.toFixed(5)}, ${best.lng.toFixed(5)}`;
        saveState();
        return { lat: best.lat, lng: best.lng };
      }

      statusEl.textContent = 'Location not found — Pick on Map का उपयोग करें';
      return null;
    } catch {
      statusEl.textContent = 'Network error resolving location';
      return null;
    }
  }

  function setupMainLocationAutocomplete(inputEl, listEl, type) {
    const statusEl = type === 'start' ? els.startStatus : els.endStatus;
    const labelEl = type === 'start' ? els.startLabel : els.endLabel;

    window.PlaceSearch.attachAutocomplete({
      inputEl,
      listEl,
      getBiasCoords: () =>
        type === 'end' && appState.start.lat
          ? { lat: appState.start.lat, lng: appState.start.lng }
          : { lat: 25.75, lng: 82.68 },
      onRawInput: (val) => {
        appState[type].query = val;
        appState[type].lat = null;
        appState[type].lng = null;
        statusEl.textContent = val ? 'Pending selection...' : 'Location not set';
      },
      onSpecialFormat: (val) => {
        resolveLocationInput(val, type);
      },
      onSelect: (item) => {
        appState[type].query = item.label;
        appState[type].lat = item.lat;
        appState[type].lng = item.lng;
        inputEl.value = item.label;
        if (!labelEl.value.trim() && item.name) {
          labelEl.value = item.name;
          appState[type].label = item.name;
        }
        statusEl.textContent = `${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}`;
        saveState();
      }
    });

    inputEl.addEventListener('blur', () => {
      if (inputEl.value.trim() && (!appState[type].lat || !appState[type].lng)) {
        resolveLocationInput(inputEl.value, type);
      }
    });
  }

  function renderStopsList() {
    els.stopsContainer.innerHTML = '';
    appState.stops.forEach((stop, idx) => {
      const row = document.createElement('div');
      row.className = 'stop-row';
      row.innerHTML = `
        <input type="text" placeholder="स्टॉप (1 शब्द हिंदी) — जैसे: सतहरिया" value="${stop.name || ''}" data-idx="${idx}" class="stop-name-input" />
        <input type="number" step="0.5" min="0.5" placeholder="गंतव्य से दूरी (km)" value="${stop.kmFromDest || ''}" data-idx="${idx}" class="stop-km-input" />
        <button type="button" class="btn-remove-stop" data-idx="${idx}">✕</button>
      `;
      els.stopsContainer.appendChild(row);
    });

    els.stopsContainer.querySelectorAll('.stop-name-input').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        appState.stops[Number(e.target.dataset.idx)].name = e.target.value;
        saveState();
      });
    });

    els.stopsContainer.querySelectorAll('.stop-km-input').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        appState.stops[Number(e.target.dataset.idx)].kmFromDest = parseFloat(e.target.value) || 0;
        saveState();
      });
    });

    els.stopsContainer.querySelectorAll('.btn-remove-stop').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        appState.stops.splice(Number(e.target.dataset.idx), 1);
        renderStopsList();
        saveState();
      });
    });
  }

  function parseAndApplyStopsTable(rawText) {
    if (!rawText || !rawText.trim()) return 0;
    const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parsed = [];

    for (const line of lines) {
      if (/^(stop|name|place|स्टॉप)/i.test(line) && /(distance|km|दूरी)/i.test(line)) continue;
      let parts = line.split(/\t|\|/).map((s) => s.trim()).filter(Boolean);
      if (parts.length < 2) {
        const match = line.match(/^(.+?)[\s,\-–—:]+(\d+(?:\.\d+)?)\s*(?:km|किलोमीटर|किमी)?$/i);
        if (match) parts = [match[1].trim(), match[2]];
      }
      if (parts.length >= 2) {
        const name = parts[0].replace(/^[\d.)\-•]+\s*/, '').trim();
        const km = parseFloat(parts[1].replace(/[^\d.]/g, ''));
        if (name && !Number.isNaN(km)) parsed.push({ name, kmFromDest: km });
      }
    }

    if (parsed.length > 0) {
      appState.stops = parsed;
      renderStopsList();
      saveState();
      showToast(`${parsed.length} stops pasted from table!`);
    } else {
      showToast('No valid "Stop Name + Distance (km)" rows found');
    }
    return parsed.length;
  }

  els.btnPasteStops.addEventListener('click', async () => {
    try {
      const clipText = await navigator.clipboard.readText();
      if (clipText && clipText.trim() && parseAndApplyStopsTable(clipText) > 0) return;
    } catch {}
    els.pasteTextarea.value = '';
    els.pasteModal.classList.remove('hidden');
    els.pasteTextarea.focus();
  });

  els.btnCancelPaste.addEventListener('click', () => els.pasteModal.classList.add('hidden'));
  els.btnApplyPaste.addEventListener('click', () => {
    parseAndApplyStopsTable(els.pasteTextarea.value);
    els.pasteModal.classList.add('hidden');
  });

  async function ensureBothEndpointsResolved() {
    const startText = els.startQuery.value.trim();
    const endText = els.endQuery.value.trim();
    if (!startText || !endText) {
      showToast('कृपया Starting और Destination location दोनों भरें');
      return false;
    }
    if (!appState.start.lat || !appState.start.lng || appState.start.query !== startText) {
      await resolveLocationInput(startText, 'start');
    }
    if (!appState.end.lat || !appState.end.lng || appState.end.query !== endText) {
      await resolveLocationInput(endText, 'end');
    }
    return Boolean(appState.start.lat && appState.end.lat);
  }

  async function computeRouteAndDistance() {
    const ok = await ensureBothEndpointsResolved();
    if (!ok) return false;

    const startPt = [appState.start.lng, appState.start.lat];
    const endPt = [appState.end.lng, appState.end.lat];

    if (appState.mode === 'flight') {
      const line = turf.greatCircle(turf.point(startPt), turf.point(endPt), { npoints: 180 });
      appState.routeCoords = line.geometry.coordinates;
      appState.totalDistanceKm = turf.length(line, { units: 'kilometers' });
      els.distanceResult.textContent = `कुल हवाई दूरी: ${Math.round(appState.totalDistanceKm)} km`;
      saveState();
      return true;
    }

    const profile = appState.mode === 'bike' ? 'bike' : 'driving';
    const url = `https://router.project-osrm.org/route/v1/${profile}/${startPt[0]},${startPt[1]};${endPt[0]},${endPt[1]}?overview=full&geometries=geojson`;

    try {
      els.distanceResult.textContent = 'Calculating...';
      const res = await fetch(url);
      const data = await res.json();
      if (data.routes && data.routes.length > 0) {
        appState.routeCoords = data.routes[0].geometry.coordinates;
        appState.totalDistanceKm = data.routes[0].distance / 1000;
        els.distanceResult.textContent = `कुल दूरी: ${Math.round(appState.totalDistanceKm)} km`;
        saveState();
        return true;
      }
    } catch {}

    const fallbackLine = turf.lineString([startPt, endPt]);
    appState.routeCoords = [startPt, endPt];
    appState.totalDistanceKm = turf.length(fallbackLine, { units: 'kilometers' });
    els.distanceResult.textContent = `कुल दूरी: ${Math.round(appState.totalDistanceKm)} km`;
    saveState();
    return true;
  }

  els.btnAiStops.addEventListener('click', async () => {
    if (appState.mode === 'flight') return;
    if (!(await computeRouteAndDistance())) return;

    const startName = appState.start.label.trim() || appState.start.query.split(',')[0] || 'Start';
    const endName = appState.end.label.trim() || appState.end.query.split(',')[0] || 'Jaunpur';
    const maxStops = Number(els.aiMaxStops.value) || 5;

    els.btnAiStops.disabled = true;
    const origText = els.btnAiStops.textContent;
    els.btnAiStops.textContent = '⏳ Searching...';

    try {
      const res = await fetch('/api/gemini-stops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startName,
          endName,
          startCoords: { lat: appState.start.lat, lng: appState.start.lng },
          endCoords: { lat: appState.end.lat, lng: appState.end.lng },
          mode: appState.mode,
          totalDistanceKm: appState.totalDistanceKm,
          maxStops
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI stops generation failed');

      const aiStops = data.stops || [];
      if (!aiStops.length) {
        showToast('इस रूट पर कोई प्रमुख स्टॉप नहीं मिला');
      } else {
        appState.stops = aiStops;
        renderStopsList();
        saveState();
        showToast(`✨ AI ने ${aiStops.length} हिंदी स्टॉप्स जोड़ दिए हैं!`);
      }
    } catch (err) {
      showToast(err.message || 'AI quota exceeded — अगले स्टेप में मैप पर क्लिक करके स्टॉप्स जोड़ें');
    } finally {
      els.btnAiStops.disabled = false;
      els.btnAiStops.textContent = origText;
    }
  });

  setupMainLocationAutocomplete(els.startQuery, els.startSuggestions, 'start');
  setupMainLocationAutocomplete(els.endQuery, els.endSuggestions, 'end');

  els.startLabel.addEventListener('input', () => {
    appState.start.label = els.startLabel.value;
    saveState();
  });

  els.endLabel.addEventListener('input', () => {
    appState.end.label = els.endLabel.value;
    saveState();
  });

  els.btnCalcDistance.addEventListener('click', computeRouteAndDistance);
  els.btnAddStop.addEventListener('click', () => {
    appState.stops.push({ name: '', kmFromDest: '' });
    renderStopsList();
    saveState();
  });

  document.querySelectorAll('#mode-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#mode-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      appState.mode = btn.dataset.mode;
      updateModeDependentUI();
      saveState();
    });
  });

  document.querySelectorAll('#ratio-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#ratio-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      appState.ratio = btn.dataset.ratio;
      saveState();
    });
  });

  document.querySelectorAll('#theme-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#theme-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      appState.theme = btn.dataset.theme;
      saveState();
    });
  });

  document.querySelectorAll('#stop-behavior-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#stop-behavior-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      appState.stopBehavior = btn.dataset.behavior;
      updateModeDependentUI();
      saveState();
    });
  });

  document.querySelectorAll('#watermark-mode-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#watermark-mode-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      appState.watermarkMode = btn.dataset.wmmode;
      saveState();
    });
  });

  els.setupWmText.addEventListener('input', () => {
    appState.watermarkText = els.setupWmText.value;
    saveState();
  });

  els.haltSeconds.addEventListener('input', () => {
    appState.haltSeconds = Math.max(0.5, Math.min(5, parseFloat(els.haltSeconds.value) || 1.5));
    saveState();
  });

  els.setupSpeed.addEventListener('input', () => {
    appState.maxSpeed = Number(els.setupSpeed.value);
    els.setupSpeedVal.textContent = `${appState.maxSpeed} km/h`;
    saveState();
  });

  els.setupZoom.addEventListener('input', () => {
    appState.routeZoom = Number(els.setupZoom.value);
    els.setupZoomVal.textContent = `${appState.routeZoom.toFixed(1)}x`;
    saveState();
  });

  els.setupTilt.addEventListener('input', () => {
    appState.tilt = Number(els.setupTilt.value);
    els.setupTiltVal.textContent = `${appState.tilt}°`;
    saveState();
  });

  els.setupTurnZoom.addEventListener('input', () => {
    appState.turnZoomIntensity = Number(els.setupTurnZoom.value);
    els.setupTurnZoomVal.textContent = `${appState.turnZoomIntensity}%`;
    saveState();
  });

  els.setupTurnSlow.addEventListener('input', () => {
    appState.turnSlowIntensity = Number(els.setupTurnSlow.value);
    els.setupTurnSlowVal.textContent = `${appState.turnSlowIntensity}%`;
    saveState();
  });

  els.toggleEarthIn.addEventListener('change', () => {
    appState.earthZoomIn = els.toggleEarthIn.checked;
    saveState();
  });

  els.toggleEarthOut.addEventListener('change', () => {
    appState.earthZoomOut = els.toggleEarthOut.checked;
    saveState();
  });

  els.setupPathColor.addEventListener('input', () => {
    appState.pathColor = els.setupPathColor.value;
    saveState();
  });

  els.setupBorderColor.addEventListener('input', () => {
    appState.borderColor = els.setupBorderColor.value;
    saveState();
  });

  els.btnResetAll.addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEY);
    appState = structuredClone(defaultState);
    hydrateUI();
    els.distanceResult.textContent = 'कुल दूरी: -- km';
    showToast('Settings reset to default');
  });

  function syncLiveControlsToState() {
    appState.maxSpeed = Number(els.liveSpeed.value) || appState.maxSpeed;
    appState.routeZoom = Number(els.liveZoom.value) || appState.routeZoom;
    appState.tilt = Number(els.liveTilt.value);
    appState.turnZoomIntensity = Number(els.liveTurnZoom.value);
    appState.turnSlowIntensity = Number(els.liveTurnSlow.value);
    appState.watermarkMode = els.liveWmMode.value || 'off';
    appState.watermarkText = els.liveWmText.value || '';
    appState.pathColor = els.livePathColor.value;
    appState.borderColor = els.liveBorderColor.value;
    saveState();
    if (window.MapEngine) window.MapEngine.updateConfig(appState);
  }

  function launchVideoStudioWithState(confirmedState) {
    appState = confirmedState;
    renderStopsList();
    saveState();

    els.studioHeading.textContent = `${appState.start.displayLabel} → ${appState.end.displayLabel}`;
    els.videoFrame.className = 'video-frame';
    if (appState.ratio === '9:16') els.videoFrame.classList.add('ratio-9-16');
    else if (appState.ratio === '16:9') els.videoFrame.classList.add('ratio-16-9');
    else els.videoFrame.classList.add('ratio-1-1');

    els.btnLiveTheme.textContent = appState.theme === 'night' ? '☀️ Day' : '🌙 Night';
    els.liveSpeed.value = appState.maxSpeed;
    els.liveSpeedVal.textContent = appState.maxSpeed;
    els.liveZoom.value = appState.routeZoom;
    els.liveZoomVal.textContent = appState.routeZoom.toFixed(1);
    els.liveTilt.value = appState.tilt;
    els.liveTiltVal.textContent = `${appState.tilt}°`;
    els.liveTurnZoom.value = appState.turnZoomIntensity ?? 40;
    els.liveTurnZoomVal.textContent = `${appState.turnZoomIntensity ?? 40}%`;
    els.liveTurnSlow.value = appState.turnSlowIntensity ?? 55;
    els.liveTurnSlowVal.textContent = `${appState.turnSlowIntensity ?? 55}%`;
    els.liveWmMode.value = appState.watermarkMode || 'off';
    els.liveWmText.value = appState.watermarkText || '';
    els.livePathColor.value = appState.pathColor;
    els.liveBorderColor.value = appState.borderColor;

    els.setupScreen.classList.add('hidden');
    els.previewScreen.classList.add('hidden');
    els.studioScreen.classList.remove('hidden');

    if (window.MapEngine) window.MapEngine.init(appState);
  }

  els.btnLaunchStudio.addEventListener('click', async () => {
    els.btnLaunchStudio.disabled = true;
    els.btnLaunchStudio.textContent = 'Loading Route Map...';

    const ok = await ensureBothEndpointsResolved();
    els.btnLaunchStudio.disabled = false;
    els.btnLaunchStudio.textContent = 'Preview Route & Mark Stops →';
    if (!ok) return;

    appState.start.displayLabel = appState.start.label.trim() || appState.start.query.split(',')[0] || 'Start';
    appState.end.displayLabel = appState.end.label.trim() || appState.end.query.split(',')[0] || 'जौनपुर';

    els.setupScreen.classList.add('hidden');
    if (window.RoutePreview) {
      window.RoutePreview.open(appState, (confirmedState) => launchVideoStudioWithState(confirmedState));
    } else {
      await computeRouteAndDistance();
      launchVideoStudioWithState(appState);
    }
  });

  els.btnBackSetup.addEventListener('click', () => {
    if (window.MapEngine) window.MapEngine.pause();
    els.studioScreen.classList.add('hidden');
    if (window.RoutePreview) {
      window.RoutePreview.open(appState, (confirmedState) => launchVideoStudioWithState(confirmedState));
    } else {
      els.setupScreen.classList.remove('hidden');
    }
  });

  els.btnPlayPause.addEventListener('click', () => {
    if (!window.MapEngine) return;
    const isPlaying = window.MapEngine.togglePlay();
    els.btnPlayPause.textContent = isPlaying ? '❚❚' : '▶';
  });

  els.btnReplay.addEventListener('click', () => {
    if (!window.MapEngine) return;
    syncLiveControlsToState();
    window.MapEngine.replay();
    els.btnPlayPause.textContent = '❚❚';
  });

  els.scrubber.addEventListener('input', () => {
    if (!window.MapEngine) return;
    window.MapEngine.seek(Number(els.scrubber.value) / 1000);
  });

  els.btnLiveTheme.addEventListener('click', () => {
    appState.theme = appState.theme === 'day' ? 'night' : 'day';
    els.btnLiveTheme.textContent = appState.theme === 'night' ? '☀️ Day' : '🌙 Night';
    saveState();
    if (window.MapEngine) window.MapEngine.updateConfig(appState);
  });

  els.liveSpeed.addEventListener('input', () => {
    appState.maxSpeed = Number(els.liveSpeed.value);
    els.liveSpeedVal.textContent = appState.maxSpeed;
    if (window.MapEngine) window.MapEngine.updateConfig(appState);
  });

  els.liveZoom.addEventListener('input', () => {
    appState.routeZoom = Number(els.liveZoom.value);
    els.liveZoomVal.textContent = appState.routeZoom.toFixed(1);
    if (window.MapEngine) window.MapEngine.updateConfig(appState);
  });

  els.liveTilt.addEventListener('input', () => {
    appState.tilt = Number(els.liveTilt.value);
    els.liveTiltVal.textContent = `${appState.tilt}°`;
    if (window.MapEngine) window.MapEngine.updateConfig(appState);
  });

  els.liveTurnZoom.addEventListener('input', () => {
    appState.turnZoomIntensity = Number(els.liveTurnZoom.value);
    els.liveTurnZoomVal.textContent = `${appState.turnZoomIntensity}%`;
    if (window.MapEngine) window.MapEngine.updateConfig(appState);
  });

  els.liveTurnSlow.addEventListener('input', () => {
    appState.turnSlowIntensity = Number(els.liveTurnSlow.value);
    els.liveTurnSlowVal.textContent = `${appState.turnSlowIntensity}%`;
    if (window.MapEngine) window.MapEngine.updateConfig(appState);
  });

  els.liveWmMode.addEventListener('change', () => {
    appState.watermarkMode = els.liveWmMode.value;
    saveState();
    if (window.MapEngine) window.MapEngine.updateConfig(appState);
  });

  els.liveWmText.addEventListener('input', () => {
    appState.watermarkText = els.liveWmText.value;
    saveState();
    if (window.MapEngine) window.MapEngine.updateConfig(appState);
  });

  els.livePathColor.addEventListener('input', () => {
    appState.pathColor = els.livePathColor.value;
    if (window.MapEngine) window.MapEngine.updateConfig(appState);
  });

  els.liveBorderColor.addEventListener('input', () => {
    appState.borderColor = els.liveBorderColor.value;
    if (window.MapEngine) window.MapEngine.updateConfig(appState);
  });

  els.btnExportVideo.addEventListener('click', () => {
    syncLiveControlsToState();
    if (window.VideoExporter) window.VideoExporter.startExport(appState);
  });

  hydrateUI();
})();
