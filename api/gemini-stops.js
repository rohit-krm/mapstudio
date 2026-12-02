export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: 'GEMINI_API_KEY is not configured in Vercel Environment Variables.'
    });
  }

  try {
    const {
      startName,
      endName,
      startCoords,
      endCoords,
      mode = 'car',
      totalDistanceKm = 0,
      maxStops = 5
    } = req.body || {};

    if (!startName || !endName || mode === 'flight') {
      return res.status(400).json({ error: 'Valid start, destination, and non-flight mode required.' });
    }

    const exactCount = Math.max(1, Math.min(10, Number(maxStops) || 5));
    const isTrain = mode === 'train';

    const routeTypeInstruction = isTrain
      ? 'This is a RAILWAY journey. Identify the real railway stations / halts along the track between Start and Destination.'
      : 'This is a ROAD / HIGHWAY journey. Identify the real towns, markets, and major road crossings along the highway between Start and Destination.';

    const prompt = `Identify the real route and remaining distances between:
Start: "${startName}" (${startCoords?.lat || ''}, ${startCoords?.lng || ''})
Destination: "${endName}" (${endCoords?.lat || ''}, ${endCoords?.lng || ''})
Total Route Distance: ${Number(totalDistanceKm).toFixed(1)} km
Transport Mode: ${mode.toUpperCase()}

${routeTypeInstruction}

STRICT RULES:
1. Return EXACTLY ${exactCount} intermediate stops ordered chronologically from Start towards Destination (so "kmFromDest" decreases strictly from first stop to last stop).
2. Every "name" MUST be written in HINDI (Devanagari script ONLY, NEVER English letters) and MUST be ONLY ONE SHORT WORD (e.g. "पँवार", "सतहरिया", "मछलीशहर", "गुलज़ारगंज", "सिकरारा").
3. "kmFromDest" MUST be the remaining distance in kilometers from that stop to "${endName}" (between 0.5 and ${(Number(totalDistanceKm) - 0.5).toFixed(1)}).
4. Return ONLY valid JSON:
{
  "stops": [
    { "name": "हिंदीनाम", "kmFromDest": 24.5 }
  ]
}`;

    const models = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
    let rawText = '';
    let lastError = 'Gemini API request failed';

    for (const model of models) {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const response = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          tools: [{ google_search: {} }],
          generationConfig: { temperature: 0.15 }
        })
      });

      const data = await response.json();
      if (response.ok) {
        const parts = data?.candidates?.[0]?.content?.parts || [];
        rawText = parts.map((p) => p.text || '').join('\n').trim();
        if (rawText) break;
      } else {
        lastError = data?.error?.message || lastError;
      }
    }

    if (!rawText) {
      return res.status(502).json({ error: lastError });
    }

    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : { stops: [] };
    const rawStops = Array.isArray(parsed.stops) ? parsed.stops : [];

    const cleanStops = rawStops
      .slice(0, exactCount)
      .map((item) => {
        const singleWord = String(item.name || '')
          .trim()
          .split(/\s+/)[0]
          .replace(/[,।.]/g, '');
        const km = Math.round((parseFloat(item.kmFromDest) || 0) * 10) / 10;
        return { name: singleWord, kmFromDest: km };
      })
      .filter((s) => s.name && s.kmFromDest > 0 && s.kmFromDest < totalDistanceKm)
      .sort((a, b) => b.kmFromDest - a.kmFromDest);

    return res.status(200).json({ stops: cleanStops });
  } catch (err) {
    return res.status(500).json({
      error: 'Failed to generate stops via Gemini AI',
      details: err.message
    });
  }
}
