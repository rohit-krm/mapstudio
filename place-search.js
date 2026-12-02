(function () {
  const searchCache = new Map();

  function hasSpecialFormat(text) {
    return (
      /^https?:\/\//i.test(text) ||
      /maps\.app\.goo\.gl|google\.com\/maps|goo\.gl\/maps/i.test(text) ||
      /^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/.test(text) ||
      /\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,4}\b/i.test(text)
    );
  }

  async function searchPlaces(queryText, biasCoords = { lat: 25.75, lng: 82.68 }, signal = null) {
    const q = (queryText || '').trim();
    if (q.length < 2) return [];

    const lat = Number.isFinite(biasCoords?.lat) ? biasCoords.lat : 25.75;
    const lng = Number.isFinite(biasCoords?.lng) ? biasCoords.lng : 82.68;
    const cacheKey = `${q.toLowerCase()}|${lat.toFixed(2)},${lng.toFixed(2)}`;

    if (searchCache.has(cacheKey)) {
      return searchCache.get(cacheKey);
    }

    try {
      const url = `/api/place-search?q=${encodeURIComponent(q)}&lat=${lat}&lng=${lng}`;
      const res = await fetch(url, signal ? { signal } : undefined);
      if (res.ok) {
        const data = await res.json();
        const results = Array.isArray(data.results) ? data.results : [];
        if (results.length > 0) {
          searchCache.set(cacheKey, results);
          return results;
        }
      }
    } catch (err) {
      if (err.name === 'AbortError') throw err;
    }

    // Direct browser fallback if serverless endpoint is unavailable
    try {
      const pUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${lat}&lon=${lng}&limit=6`;
      const res = await fetch(pUrl, signal ? { signal } : undefined);
      const data = await res.json();
      const fallback = (data.features || []).map((f) => {
        const p = f.properties || {};
        const [fLng, fLat] = f.geometry.coordinates;
        const name = p.name || '';
        const district = p.county || p.city || '';
        const state = p.state || '';
        const label = [name, district !== name ? district : '', state].filter(Boolean).join(', ');
        return { name, label, lat: fLat, lng: fLng };
      });
      searchCache.set(cacheKey, fallback);
      return fallback;
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      return [];
    }
  }

  function renderSuggestions(items, listEl, onSelect) {
    if (!items || !items.length) {
      listEl.classList.add('hidden');
      return;
    }

    listEl.innerHTML = '';
    items.forEach((item) => {
      const div = document.createElement('div');
      div.className = 'suggestion-item';
      div.textContent = item.label;
      div.addEventListener('mousedown', (e) => {
        e.preventDefault();
        listEl.classList.add('hidden');
        onSelect(item);
      });
      listEl.appendChild(div);
    });

    listEl.classList.remove('hidden');
  }

  function attachAutocomplete({ inputEl, listEl, getBiasCoords, onSelect, onRawInput, onSpecialFormat }) {
    let debounceTimer = null;
    let activeController = null;

    inputEl.addEventListener('paste', () => {
      setTimeout(() => {
        const val = inputEl.value.trim();
        listEl.classList.add('hidden');
        if (onRawInput) onRawInput(val);
        if (hasSpecialFormat(val) && onSpecialFormat) {
          onSpecialFormat(val);
        }
      }, 25);
    });

    inputEl.addEventListener('input', () => {
      const val = inputEl.value.trim();
      if (onRawInput) onRawInput(val);
      clearTimeout(debounceTimer);

      if (!val || val.length < 2) {
        listEl.classList.add('hidden');
        return;
      }

      if (hasSpecialFormat(val)) {
        listEl.classList.add('hidden');
        if (onSpecialFormat) onSpecialFormat(val);
        return;
      }

      debounceTimer = setTimeout(async () => {
        if (activeController) activeController.abort();
        activeController = new AbortController();

        try {
          const bias = typeof getBiasCoords === 'function' ? getBiasCoords() : undefined;
          const results = await searchPlaces(val, bias, activeController.signal);
          renderSuggestions(results, listEl, onSelect);
        } catch (err) {
          if (err.name !== 'AbortError') {
            listEl.classList.add('hidden');
          }
        }
      }, 140);
    });

    inputEl.addEventListener('blur', () => {
      setTimeout(() => listEl.classList.add('hidden'), 180);
    });
  }

  window.PlaceSearch = {
    hasSpecialFormat,
    searchPlaces,
    attachAutocomplete
  };
})();
