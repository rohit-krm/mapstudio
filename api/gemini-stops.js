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

    const exactCount = Math.max(1, Math.min(10, Number(maxStops) || 5));
    const isTrain = mode === 'train';

    const routeTypeInstruction = isTrain
      ? 'This is a RAILWAY journey. Search Google for the exact railway line, stations, and halts between Start and Destination.'
      : 'This is a ROAD / HIGHWAY journey. Search Google Maps / highway route details for the exact towns, markets (bazaars), crossings (chaurahas), and villages falling directly on the road route between Start and Destination.';

    const prompt = `Use Google Search to verify the real route and exact road/rail distances between:
Start: "${startName}" (${startCoords?.lat || ''}, ${startCoords?.lng || ''})
Destination: "${endName}" (${endCoords?.lat || ''}, ${endCoords?.lng || ''})
Total Route Distance: ${Number(totalDistanceKm).toFixed(1)} km
Transport Mode: ${mode.toUpperCase()}

${routeTypeInstruction}

CRITICAL REQUIREMENTS:
1. You MUST provide EXACTLY ${exactCount} intermediate stops along the route (do NOT return fewer than ${exactCount} stops). Space them evenly along the actual route from Start towards Destination so every ${exactCount} slot is filled with a real place on this path.
2. Order the ${exactCount} stops strictly from Start towards Destination so "kmFromDest" decreases monotonically from the first stop down to the last stop.
3. Every "name" MUST be in pure Hindi (Devanagari script) and MUST be ONLY ONE SHORT WORD (1 word only — e.g. "सतहरिया", "मछलीशहर", "सिकरारा", "बरसठी", "मड़ियाहूं"). Do NOT write two words or suffixes like "स्टेशन", "चौराहा", "बाजार".
4. "kmFromDest" MUST be the accurate remaining distance in kilometers from that stop to "${endName}" (strictly between 0.5 and ${(Number(totalDistanceKm) - 0.5).toFixed(1)}).
5. Output ONLY a valid JSON object (no markdown fences, no explanation):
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
        tools: [{ google_search: {} }],
        generationConfig: {
          temperature: 0.15
        }
      })
    });

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || 'Gemini API request failed'
      });
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const rawText = parts.map((p) => p.text || '').join('\n').trim();

    // Extract JSON safely even if grounded response wraps it in markdown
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
