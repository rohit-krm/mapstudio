(function () {
  const STORAGE_KEY = 'mapstudio_pro_state_v9';

  const defaultState = {
    start: { query: '', label: '', lat: null, lng: null },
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

  const els = {
    setupScreen: document.getElementById('setup-screen'),
    previewScreen: document.getElementById('route-preview-screen'),
    studioScreen: document.getElementById('studio-screen'),
    startQuery: document.getElementById('start-query'),
    startLabel: document.getElementById('start-label'),
    startStatus: document.getElementById('start-coords-status'),
    btnPickStart: document.getElementById('btn-pick-start'),
    endQuery: document.getElementById('end-query'),
    endLabel: document.getElementById('end-label'),
    endStatus: document.getElementById('end-coords-status'),
    endPinPhotoInput: document.getElementById('end-pin-photo-input'),
    btnClearPinPhoto: document.getElementById('btn-clear-pin-photo'),
    endPhotoStatus: document.getElementById('end-photo-status'),
    btnPickEnd: document.getElementById('btn-pick-end'),
    btnCalcDistance: document.getElementById('btn-calc-distance'),
    distanceResult: document.getElementById('distance-result'),
    stopsSection: document.getElementById('stops-section'),
    stopsModeHint: document.getElementById('stops-mode-hint'),
    aiMaxStops: document.getElementById('ai-max-stops'),
    btnAiStops: document.getElementById('btn-ai-stops'),
    btnPasteStops: document.getElementById('btn-paste-stops'),
    btnAddStop: document.getElementById('btn-add-stop'),
    stopsContainer: document.getElementById('stops-container'),
    pasteModal: document.getElementById('paste-modal'),
    pasteTextarea: document.getElementById('paste-textarea'),
    btnCancelPaste: document.getElementById('btn-cancel-paste'),
    btnApplyPaste: document.getElementById('btn-apply-paste'),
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
    liveEarthIn: document.getElementById('live-earth-in'),
    liveEarthOut: document.getElementById('live-earth-out'),
    liveTurnZoom: document.getElementById('live-turn-zoom'),
    liveTurnZoomVal: document.getElementById('live-turn-zoom-val'),
    liveTurnSlow: document.getElementById('live-turn-slow'),
    liveTurnSlowVal: document.getElementById('live-turn-slow-val'),
    liveStopBehavior: document.getElementById('live-stop-behavior'),
    liveHaltWrap: document.getElementById('live-halt-wrap'),
    liveHaltSeconds: document.getElementById('live-halt-seconds'),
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

  function showToast(msg, duration = 3200) {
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
          : '🛣️ Road मोड: अगले स्टेप में सीधे सैटलाइट मैप पर क्लिक करके भी स्टॉप जोड़ सकेंगे';
    }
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

    document.querySelectorAll('#mode-selector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === appState.mode);
    });
    document.querySelectorAll('#ratio-selector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ratio === appState.ratio);
    });
    document.querySelectorAll('#theme-selector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.theme === appState.theme);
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

  function handlePinConfirmed({ type, lat, lng, detectedName }) {
    const coordStr = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    appState[type].lat = lat;
    appState[type].lng = lng;
    appState[type].query = coordStr;

    const inputEl = type === 'start' ? els.startQuery : els.endQuery;
    const labelEl = type === 'start' ? els.startLabel : els.endLabel;
    const statusEl = type === 'start' ? els.startStatus : els.endStatus;

    inputEl.value = coordStr;
    if (detectedName && !labelEl.value.trim()) {
      labelEl.value = detectedName;
      appState[type].label = detectedName;
    }
    statusEl.textContent = detectedName
      ? `Pin (${detectedName}): ${coordStr}`
      : `Map Pin Locked: ${coordStr}`;

    saveState();
    showToast('Exact map pin selected!');
    if (appState.start.lat && appState.end.lat) {
      computeRouteAndDistance();
    }
  }

  els.btnPickStart.addEventListener('click', () => {
    window.LocationPicker.open('start', appState, handlePinConfirmed, showToast);
  });

  els.btnPickEnd.addEventListener('click', () => {
    window.LocationPicker.open('end', appState, handlePinConfirmed, showToast);
  });

  async function resolveEndpoint(type) {
    const inputEl = type === 'start' ? els.startQuery : els.endQuery;
    const statusEl = type === 'start' ? els.startStatus : els.endStatus;
    const text = inputEl.value.trim();
    if (!text) return false;

    if (appState[type].lat && appState[type].lng && appState[type].query === text) {
      return true;
    }

    statusEl.textContent = 'Resolving location...';
    const found = await window.LocationPicker.findApproximateLocation(text);
    if (found) {
      appState[type].lat = found.lat;
      appState[type].lng = found.lng;
      appState[type].query = text;
      statusEl.textContent =
        found.source === 'approx'
          ? `Approx (${found.lat.toFixed(4)}, ${found.lng.toFixed(4)}) — सटीक के लिए Pick दबाएं`
          : `Exact Pin: ${found.lat.toFixed(5)}, ${found.lng.toFixed(5)}`;
      saveState();
      return true;
    }

    statusEl.textContent = 'Not found — कृपया 📍 Pick on Map से पिन लगाएं';
    showToast('सटीक स्थान के लिए 📍 Pick on Map का उपयोग करें या Google Maps लिंक पेस्ट करें');
    return false;
  }

  function bindCleanLocationInput(inputEl, statusEl, type) {
    inputEl.addEventListener('input', () => {
      const val = inputEl.value.trim();
      appState[type].query = val;
      appState[type].lat = null;
      appState[type].lng = null;
      statusEl.textContent = val ? 'Ready (Pick on Map या Calculate दबाएं)' : 'Location not set';
    });

    inputEl.addEventListener('paste', () => {
      setTimeout(() => {
        if (window.LocationPicker.isDirectLinkOrCoords(inputEl.value.trim())) {
          resolveEndpoint(type);
        }
      }, 30);
    });
  }

  bindCleanLocationInput(els.startQuery, els.startStatus, 'start');
  bindCleanLocationInput(els.endQuery, els.endStatus, 'end');

  // Stops Management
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
    if (!els.startQuery.value.trim() || !els.endQuery.value.trim()) {
      showToast('कृपया Starting और Destination location दोनों भरें');
      return false;
    }
    const okStart = await resolveEndpoint('start');
    const okEnd = await resolveEndpoint('end');
    return okStart && okEnd;
  }

  async function computeRouteAndDistance() {
    if (!(await ensureBothEndpointsResolved())) return false;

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

  // Setup Form Listeners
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

  els.btnResetAll.addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEY);
    appState = structuredClone(defaultState);
    hydrateUI();
    els.distanceResult.textContent = 'कुल दूरी: -- km';
    showToast('Settings reset to default');
  });

  // Studio Tab Switcher
  document.querySelectorAll('#studio-dock-tabs .dock-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('#studio-dock-tabs .dock-tab-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.tab === target);
      });
      document.querySelectorAll('.dock-tab-panel').forEach((panel) => {
        panel.classList.toggle('hidden', panel.id !== `tab-panel-${target}`);
      });
    });
  });

  // Studio & Export Controls
  function syncLiveControlsToState() {
    appState.maxSpeed = Number(els.liveSpeed.value) || appState.maxSpeed;
    appState.routeZoom = Number(els.liveZoom.value) || appState.routeZoom;
    appState.tilt = Number(els.liveTilt.value);
    appState.earthZoomIn = els.liveEarthIn.checked;
    appState.earthZoomOut = els.liveEarthOut.checked;
    appState.turnZoomIntensity = Number(els.liveTurnZoom.value);
    appState.turnSlowIntensity = Number(els.liveTurnSlow.value);
    appState.stopBehavior = els.liveStopBehavior.value || 'slow';
    appState.haltSeconds = Math.max(0.5, Math.min(5, parseFloat(els.liveHaltSeconds.value) || 1.5));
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
    els.liveEarthIn.checked = !!appState.earthZoomIn;
    els.liveEarthOut.checked = !!appState.earthZoomOut;
    els.liveTurnZoom.value = appState.turnZoomIntensity ?? 40;
    els.liveTurnZoomVal.textContent = `${appState.turnZoomIntensity ?? 40}%`;
    els.liveTurnSlow.value = appState.turnSlowIntensity ?? 55;
    els.liveTurnSlowVal.textContent = `${appState.turnSlowIntensity ?? 55}%`;
    els.liveStopBehavior.value = appState.stopBehavior || 'slow';
    els.liveHaltSeconds.value = appState.haltSeconds || 1.5;
    els.liveHaltWrap.classList.toggle('hidden', appState.stopBehavior !== 'halt');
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
    saveState();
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

  els.liveEarthIn.addEventListener('change', syncLiveControlsToState);
  els.liveEarthOut.addEventListener('change', syncLiveControlsToState);

  els.liveTurnZoom.addEventListener('input', () => {
    appState.turnZoomIntensity = Number(els.liveTurnZoom.value);
    els.liveTurnZoomVal.textContent = `${appState.turnZoomIntensity}%`;
    saveState();
  });

  els.liveTurnSlow.addEventListener('input', () => {
    appState.turnSlowIntensity = Number(els.liveTurnSlow.value);
    els.liveTurnSlowVal.textContent = `${appState.turnSlowIntensity}%`;
    saveState();
  });

  els.liveStopBehavior.addEventListener('change', () => {
    appState.stopBehavior = els.liveStopBehavior.value;
    els.liveHaltWrap.classList.toggle('hidden', appState.stopBehavior !== 'halt');
    saveState();
  });

  els.liveHaltSeconds.addEventListener('input', () => {
    appState.haltSeconds = Math.max(0.5, Math.min(5, parseFloat(els.liveHaltSeconds.value) || 1.5));
    saveState();
  });

  els.liveWmMode.addEventListener('change', syncLiveControlsToState);
  els.liveWmText.addEventListener('input', syncLiveControlsToState);
  els.livePathColor.addEventListener('input', syncLiveControlsToState);
  els.liveBorderColor.addEventListener('input', syncLiveControlsToState);

  els.btnExportVideo.addEventListener('click', () => {
    syncLiveControlsToState();
    if (window.VideoExporter) window.VideoExporter.startExport(appState);
  });

  hydrateUI();
})();
