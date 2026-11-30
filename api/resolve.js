// Pure JS Open Location Code (Google Plus Code) Decoder
const OLC_ALPHABET = '23456789CFGHJMPQRVWX';
const PAIR_RESOLUTIONS = [20.0, 1.0, 0.05, 0.0025, 0.000125];

function decodePlusCode(shortOrFullCode, refLat, refLng) {
  if (!shortOrFullCode) return null;
  let code = shortOrFullCode.toUpperCase().trim();
  const plusIdx = code.indexOf('+');
  if (plusIdx === -1) return null;

  if (plusIdx < 8) {
    if (!Number.isFinite(refLat) || !Number.isFinite(refLng)) return null;
    const padLen = 8 - plusIdx;
    const fullPrefix = encodePlusCode(refLat, refLng, 8).slice(0, padLen);
    code = fullPrefix + code;
  }

  const clean = code.replace('+', '');
  if (clean.length < 8) return null;

  let lat = -90.0;
  let lng = -180.0;

  for (let i = 0; i < Math.min(10, clean.length); i += 2) {
    const latVal = OLC_ALPHABET.indexOf(clean[i]);
    const lngVal = OLC_ALPHABET.indexOf(clean[i + 1]);
    if (latVal === -1 || lngVal === -1) return null;
    const res = PAIR_RESOLUTIONS[i / 2];
    lat += latVal * res;
    lng += lngVal * res;
  }

  const finalRes = PAIR_RESOLUTIONS[Math.min(4, Math.floor(clean.length / 2) - 1)];
  let finalLat = lat + finalRes / 2;
  let finalLng = lng + finalRes / 2;

  if (plusIdx < 8 && Number.isFinite(refLat) && Number.isFinite(refLng)) {
    const cellSpan = PAIR_RESOLUTIONS[plusIdx / 2 - 1] || 1.0;
    while (finalLat - refLat > cellSpan / 2) finalLat -= cellSpan;
    while (refLat - finalLat > cellSpan / 2) finalLat += cellSpan;
    while (finalLng - refLng > cellSpan / 2) finalLng -= cellSpan;
    while (refLng - finalLng > cellSpan / 2) finalLng += cellSpan;
  }

  return { lat: finalLat, lng: finalLng };
}

function encodePlusCode(lat, lng, codeLength = 8) {
  let adjLat = Math.min(90, Math.max(-90, lat)) + 90;
  let adjLng = Math.min(180, Math.max(-180, lng)) + 180;
  let code = '';

  for (let i = 0; i < codeLength; i += 2) {
    const res = PAIR_RESOLUTIONS[i / 2];
    const latDigit = Math.floor(adjLat / res);
    const lngDigit = Math.floor(adjLng / res);
    adjLat -= latDigit * res;
    adjLng -= lngDigit * res;
    code += OLC_ALPHABET[latDigit] + OLC_ALPHABET[lngDigit];
  }
  return code;
}

async function geocodeLocalityText(localityText) {
  const cleaned = localityText.trim();
  if (!cleaned) return null;

  try {
    const pUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(cleaned)}&lat=25.75&lon=82.68&limit=5`;
    const pRes = await fetch(pUrl);
    const pData = await pRes.json();
    const features = pData.features || [];
    if (features.length > 0) {
      features.sort((a, b) => {
        const [lngA, latA] = a.geometry.coordinates;
        const [lngB, latB] = b.geometry.coordinates;
        const distA = Math.hypot(latA - 25.75, lngA - 82.68);
        const distB = Math.hypot(latB - 25.75, lngB - 82.68);
        return distA - distB;
      });
      const [lng, lat] = features[0].geometry.coordinates;
      return { lat, lng };
    }
  } catch {
    // Fallback to Nominatim
  }

  try {
    const nUrl = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=3&q=${encodeURIComponent(cleaned)}`;
    const nRes = await fetch(nUrl, {
      headers: { 'User-Agent': 'MapStudioPro/1.0' }
    });
    const nData = await nRes.json();
    if (Array.isArray(nData) && nData.length > 0) {
      return { lat: parseFloat(nData[0].lat), lng: parseFloat(nData[0].lon) };
    }
  } catch {
    // ignore
  }
  return null;
}

async function resolvePlusCodeAndText(rawText) {
  const plusMatch = rawText.match(/\b([23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,4})\b/i);
  if (plusMatch) {
    const plusCode = plusMatch[1].toUpperCase();
    const localityOnly = rawText.replace(plusMatch[0], '').replace(/^[\s,]+/, '').trim();

    if (plusCode.indexOf('+') >= 8) {
      const decoded = decodePlusCode(plusCode);
      if (decoded) return { ...decoded, source: 'full_plus_code' };
    }

    const refLoc = await geocodeLocalityText(localityOnly || 'Jaunpur, Uttar Pradesh');
    if (refLoc) {
      const exactPin = decodePlusCode(plusCode, refLoc.lat, refLoc.lng);
      if (exactPin) return { ...exactPin, source: 'plus_code' };
      return { ...refLoc, source: 'locality' };
    }
  }

  const textLoc = await geocodeLocalityText(rawText);
  if (textLoc) return { ...textLoc, source: 'address' };
  return null;
}

// Extract exact pin coordinates from URL (prioritizing exact !3d...!4d... pin over viewport @lat,lng)
function extractCoordsFromUrl(urlStr) {
  if (!urlStr) return null;
  const decoded = decodeURIComponent(urlStr);

  // 1. Exact Place Pin (!3dLAT!4dLNG) — most accurate in Google Maps URLs
  const dataMatch = decoded.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (dataMatch) return { lat: parseFloat(dataMatch[1]), lng: parseFloat(dataMatch[2]) };

  // 2. Query param (?q=LAT,LNG or ?ll=LAT,LNG)
  const queryMatch = decoded.match(/[?&](?:q|ll|center)=(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/i);
  if (queryMatch) return { lat: parseFloat(queryMatch[1]), lng: parseFloat(queryMatch[2]) };

  // 3. Viewport center (@LAT,LNG) in URL
  const atMatch = decoded.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) return { lat: parseFloat(atMatch[1]), lng: parseFloat(atMatch[2]) };

  // 4. Plain "LAT, LNG"
  const plainMatch = decoded.trim().match(/^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/);
  if (plainMatch) return { lat: parseFloat(plainMatch[1]), lng: parseFloat(plainMatch[2]) };

  return null;
}

// Extract exact pin from Google Maps HTML page (ignoring generic India viewport @28.59,78.16)
function extractCoordsFromHtml(html) {
  if (!html) return null;

  // 1. Exact !3dLAT!4dLNG embedded in page state
  const dataMatch = html.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (dataMatch) return { lat: parseFloat(dataMatch[1]), lng: parseFloat(dataMatch[2]) };

  // 2. og:image staticmap preview center=LAT%2CLNG
  const ogMatch = html.match(/maps\/api\/staticmap\?[^"']*center=(-?\d+\.\d+)(?:%2C|,) (-?\d+\.\d+)/i);
  if (ogMatch) return { lat: parseFloat(ogMatch[1]), lng: parseFloat(ogMatch[2]) };

  return null;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { url } = req.body || {};
    if (!url || typeof url !== 'string') {
      return res.status(400).json({ error: 'Valid location or URL is required' });
    }

    const input = url.trim();

    // 1. Direct coordinates
    const directCoords = extractCoordsFromUrl(input);
    if (directCoords && !/^https?:\/\//i.test(input)) {
      return res.status(200).json({ ...directCoords, source: 'coordinates' });
    }

    // 2. Google Maps URL (full or short link maps.app.goo.gl)
    if (/^https?:\/\//i.test(input) || /maps\.app\.goo\.gl|google\.com\/maps|goo\.gl\/maps/i.test(input)) {
      const response = await fetch(input, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });

      const finalUrl = response.url || input;
      let coords = extractCoordsFromUrl(finalUrl);

      if (!coords) {
        const html = await response.text();
        coords = extractCoordsFromHtml(html);

        // If URL had a Plus Code / place query (e.g. ?q=PFGC%2BH2+Damaruwa...)
        if (!coords) {
          const decodedUrl = decodeURIComponent(finalUrl);
          const qParam = decodedUrl.match(/[?&]q=([^&]+)/);
          if (qParam) {
            const resolvedFromQuery = await resolvePlusCodeAndText(qParam[1].replace(/\+/g, ' '));
            if (resolvedFromQuery) {
              return res.status(200).json(resolvedFromQuery);
            }
          }
        }
      }

      if (!coords) {
        return res.status(404).json({ error: 'Coordinates could not be extracted from this link' });
      }
      return res.status(200).json({ ...coords, source: 'maps_url' });
    }

    // 3. Plus Code or Plain Text Address
    const resolved = await resolvePlusCodeAndText(input);
    if (resolved) {
      return res.status(200).json(resolved);
    }

    return res.status(404).json({ error: 'Location not found — paste Google Maps Share Link' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to resolve location', details: err.message });
  }
}
