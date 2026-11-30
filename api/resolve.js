export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { url } = req.body || {};
    if (!url || typeof url !== 'string') {
      return res.status(400).json({ error: 'Valid URL is required' });
    }

    let targetUrl = url.trim();

    // Direct lat,lng check first
    const directCoords = extractCoords(targetUrl);
    if (directCoords) {
      return res.status(200).json({ ...directCoords, resolvedUrl: targetUrl });
    }

    // Follow redirects for short links (maps.app.goo.gl / goo.gl/maps)
    const response = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    const finalUrl = response.url || targetUrl;
    let coords = extractCoords(finalUrl);

    if (!coords) {
      const html = await response.text();
      coords = extractCoords(html);
    }

    if (!coords) {
      return res.status(404).json({ error: 'Coordinates could not be extracted from this link' });
    }

    return res.status(200).json({
      lat: coords.lat,
      lng: coords.lng,
      resolvedUrl: finalUrl
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to resolve map link', details: err.message });
  }
}

function extractCoords(text) {
  if (!text) return null;

  // Pattern 1: @25.7464,82.6837
  const atMatch = text.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) {
    return { lat: parseFloat(atMatch[1]), lng: parseFloat(atMatch[2]) };
  }

  // Pattern 2: !3d25.7464!4d82.6837
  const dataMatch = text.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (dataMatch) {
    return { lat: parseFloat(dataMatch[1]), lng: parseFloat(dataMatch[2]) };
  }

  // Pattern 3: q=25.7464,82.6837 or ll=25.7464,82.6837 or center=25.7464%2C82.6837
  const queryMatch = text.match(/[?&](?:q|ll|center)=(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/i);
  if (queryMatch) {
    return { lat: parseFloat(queryMatch[1]), lng: parseFloat(queryMatch[2]) };
  }

  // Pattern 4: Plain "25.7464, 82.6837"
  const plainMatch = text.trim().match(/^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/);
  if (plainMatch) {
    return { lat: parseFloat(plainMatch[1]), lng: parseFloat(plainMatch[2]) };
  }

  return null;
}
