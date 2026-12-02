export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const rawQuery = (req.method === 'POST' ? req.body?.q : req.query?.q) || '';
  const query = String(rawQuery).trim();
  const biasLat = parseFloat((req.method === 'POST' ? req.body?.lat : req.query?.lat) || '25.75');
  const biasLng = parseFloat((req.method === 'POST' ? req.body?.lng : req.query?.lng) || '82.68');

  if (!query || query.length < 2) {
    return res.status(200).json({ results: [] });
  }

  // Generate smart fallback variants for Indian village/temple/landmark queries
  // e.g. "damarunath mandir jaunpur" -> ["damarunath mandir jaunpur", "damarunath jaunpur", "damaru jaunpur", "damaruwa jaunpur"]
  function buildQueryVariants(q) {
    const variants = new Set([q]);
    const lower = q.toLowerCase().trim();

    // Strip common local landmark suffixes that often aren't indexed in OSM
    const stripped = lower
      .replace(
        /\b(mandir|temple|masjid|inter college|degree college|pg college|primary school|school|hospital|clinic|chauraha|chowk|bazar|bazaar|market|gaon|village|gram|post|tehsil|block|thana|station|railway station|bus stand|petrol pump|dhaba|hotel)\b/gi,
        ' '
      )
      .replace(/\s+/g, ' ')
      .trim();

    if (stripped && stripped.length >= 3 && stripped !== lower) {
      variants.add(stripped);
    }

    // Handle Hindi-to-English suffix variations like "damarunath" -> "damaru" / "damaruwa"
    const baseWords = (stripped || lower).split(' ');
    const firstWord = baseWords[0] || '';
    const rest = baseWords.slice(1).join(' ');

    if (firstWord.length >= 5) {
      const root = firstWord
        .replace(/(nath|pur|ganj|garh|abad|nagar|dih|patti|kala|khurd)$/i, '')
        .trim();
      if (root.length >= 4 && root !== firstWord) {
        variants.add([root, rest].filter(Boolean).join(' '));
        variants.add([`${root}wa`, rest].filter(Boolean).join(' '));
        variants.add([`${root}a`, rest].filter(Boolean).join(' '));
      }
    }

    return Array.from(variants).slice(0, 4);
  }

  async function fetchPhoton(qText) {
    try {
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(qText)}&lat=${biasLat}&lon=${biasLng}&limit=6`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3200);
      const r = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!r.ok) return [];
      const data = await r.json();
      return (data.features || []).map((f) => {
        const p = f.properties || {};
        const [lng, lat] = f.geometry.coordinates;
        const name = p.name || '';
        const locality = p.locality || p.suburb || p.village || '';
        const district = p.county || p.city || '';
        const state = p.state || '';
        const country = p.country || '';
        const label = [
          name,
          locality && locality !== name ? locality : '',
          district && district !== name && district !== locality ? district : '',
          state
        ]
          .filter(Boolean)
          .join(', ');

        return {
          name: name || label.split(',')[0],
          label: label || name,
          lat,
          lng,
          type: p.osm_value || p.type || 'place',
          isIndia: (p.countrycode || '').toUpperCase() === 'IN' || /india/i.test(country)
        };
      });
    } catch {
      return [];
    }
  }

  async function fetchNominatim(qText) {
    try {
      const viewbox = `${biasLng - 0.65},${biasLat + 0.65},${biasLng + 0.65},${biasLat - 0.65}`;
      const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&accept-language=hi,en&addressdetails=1&viewbox=${viewbox}&limit=6&q=${encodeURIComponent(qText)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3200);
      const r = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'MapStudioPro/1.0' }
      });
      clearTimeout(timer);
      if (!r.ok) return [];
      const arr = await r.json();
      return (Array.isArray(arr) ? arr : []).map((item) => {
        const addr = item.address || {};
        const name =
          item.name ||
          addr.village ||
          addr.hamlet ||
          addr.suburb ||
          addr.town ||
          addr.city ||
          item.display_name.split(',')[0];
        const district = addr.state_district || addr.county || '';
        const state = addr.state || '';
        const label = [name, district && district !== name ? district : '', state]
          .filter(Boolean)
          .join(', ');

        return {
          name: name.trim(),
          label: label || item.display_name.split(',').slice(0, 3).join(', '),
          lat: parseFloat(item.lat),
          lng: parseFloat(item.lon),
          type: item.type || 'place',
          isIndia: true
        };
      });
    } catch {
      return [];
    }
  }

  const variants = buildQueryVariants(query);
  const combined = [];
  const seen = new Set();

  function addUnique(items, variantRank) {
    for (const item of items) {
      if (!item || !Number.isFinite(item.lat) || !Number.isFinite(item.lng) || !item.label) continue;
      const key = `${item.lat.toFixed(3)},${item.lng.toFixed(3)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const distFromBias = Math.hypot(item.lat - biasLat, item.lng - biasLng);
      combined.push({
        ...item,
        score: (item.isIndia ? 0 : 100) + variantRank * 1.5 + distFromBias
      });
    }
  }

  // Run primary query across both Photon and Nominatim in parallel
  const [pPrimary, nPrimary] = await Promise.all([
    fetchPhoton(variants[0]),
    fetchNominatim(variants[0])
  ]);
  addUnique(pPrimary, 0);
  addUnique(nPrimary, 0);

  // If fewer than 3 local results found, run smart village/landmark fallback variants
  if (combined.length < 3 && variants.length > 1) {
    const fallbackTasks = variants.slice(1).flatMap((v, idx) => [
      fetchPhoton(v).then((items) => addUnique(items, idx + 1)),
      fetchNominatim(v).then((items) => addUnique(items, idx + 1))
    ]);
    await Promise.all(fallbackTasks);
  }

  combined.sort((a, b) => a.score - b.score);

  return res.status(200).json({
    results: combined.slice(0, 7).map(({ name, label, lat, lng, type }) => ({
      name,
      label,
      lat,
      lng,
      type
    }))
  });
}
