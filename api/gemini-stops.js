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

    const clampedMax = Math.max(1, Math.min(10, Number(maxStops) || 5));
    const isTrain = mode === 'train';

    const routeTypeInstruction = isTrain
      ? 'This is a RAILWAY journey. List ONLY real, major railway stations / junctions that fall along the train line between Start and Destination.'
      : 'This is a ROAD / HIGHWAY journey. List ONLY real, well-known towns, markets (bazaars), or major highway crossings/chaurahas that fall along the road route between Start and Destination.';

    const prompt = `You are an expert Indian geography and transport route assistant.
Start Location: "${startName}" (${startCoords?.lat || ''}, ${startCoords?.lng || ''})
Destination Location: "${endName}" (${endCoords?.lat || ''}, ${endCoords?.lng || ''})
Total Route Distance: ${Number(totalDistanceKm).toFixed(1)} km
Transport Mode: ${mode.toUpperCase()}
Maximum Stops Requested: Up to ${clampedMax} stops (return fewer if the distance is short, never invent fake places).

${routeTypeInstruction}

STRICT RULES:
1. Order the stops chronologically from Start towards Destination (so kmFromDest decreases strictly from first stop to last stop).
2. Every "name" MUST be in pure Hindi (Devanagari script) and MUST be ONLY ONE SHORT WORD (1 word only — e.g. "सतहरिया", "मछलीशहर", "सिकरारा", "प्रयागराज", "वाराणसी", "जंघई"). Never include "Station", "Junction", "Chauraha", "Bazaar", or two words.
3. "kmFromDest" MUST be a realistic number representing remaining distance in kilometers from that stop to the Destination ("${endName}"), strictly between 1 and ${(Number(totalDistanceKm) - 1).toFixed(1)}.
4. Return ONLY valid JSON matching this exact schema:
{
  "stops": [
    { "name": "हिंदीनाम", "kmFromDest": 24.5 }
  ]
}`;

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json'
        }
      })
    });

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || 'Gemini API request failed'
      });
    }

    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(rawText);
    const rawStops = Array.isArray(parsed.stops) ? parsed.stops : [];

    // Enforce 1-word Hindi label & valid distance range
    const cleanStops = rawStops
      .slice(0, clampedMax)
      .map((item) => {
        const singleWord = String(item.name || '')
          .trim()
          .split(/\s+/)[0]
          .replace(/[,।.]/g, '');
        const km = Math.round((parseFloat(item.kmFromDest) || 0) * 10) / 10;
        return { name: singleWord, kmFromDest: km };
      })
      .filter((s) => s.name && s.kmFromDest > 0 && s.kmFromDest < totalDistanceKm);

    return res.status(200).json({ stops: cleanStops });
  } catch (err) {
    return res.status(500).json({
      error: 'Failed to generate stops via Gemini AI',
      details: err.message
    });
  }
}
