import { verifySession } from './_authUtil.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const session = verifySession(req);
  if (!session.ok) return res.status(401).json({ error: 'Unauthorized' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'Vercel ENV me GEMINI_API_KEY set nahi hai.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const userPrompt = String(body?.prompt || '').trim();
  if (!userPrompt) return res.status(400).json({ error: 'Prompt required' });

  const sysPrompt = `You are a precision travel-reel route planner specializing in India, Uttar Pradesh (especially Lucknow, Jaunpur, Varanasi, Ayodhya, Prayagraj, and Indian highways/railways).
Convert the user's Hindi/Hinglish/English trip description into a strict JSON object for a multi-stage animated 9:16 map reel.

CRITICAL GPS ACCURACY RULE:
- Every single "lat" and "lng" MUST be an exact, verified real-world GPS coordinate in India up to 5 decimal places (e.g., Lucknow Charbagh = 26.83180, 80.91910; Hazratganj = 26.84670, 80.94620; Gomti Nagar = 26.85000, 80.99600; Jaunpur Shahi Pul = 25.74944, 82.68494; Ayodhya Dham Jn = 26.79960, 82.19980).
- NEVER guess generic city centers when a specific railway station, landmark, market, or locality is named.

Return ONLY valid JSON matching this EXACT schema (no markdown fences, no commentary):
{
  "journeyName": "Short Journey Title in Hindi or English",
  "hookTitle": "Catchy 2-line Hindi hook with \\n line break",
  "endingCta": "अगला रूट कौन सा? 👇 कमेंट करें",
  "startTime": "06:30",
  "stages": [
    {
      "startName": "Start place name",
      "startLat": 26.83180,
      "startLng": 80.91910,
      "endName": "End place name",
      "endLat": 26.85000,
      "endLng": 80.99600,
      "mode": "road",
      "cost": 120,
      "realMins": 35,
      "haltMins": 0,
      "haltEffect": "clock_spin",
      "durSec": 14,
      "mapZoom": 14.5,
      "stops": [
        { "name": "Hazratganj", "lat": 26.84670, "lng": 80.94620, "fx": "confetti" }
      ]
    }
  ],
  "shops": [
    { "name": "Sponsor Shop Name if mentioned", "offer": "Offer text", "lat": 26.84670, "lng": 80.94620 }
  ]
}

STRICT FIELD RULES:
- "mode" MUST be one of: "road", "walk", "train", "flight".
- "realMins" MUST be a pure positive integer (minutes, e.g. 45, 95 — NEVER a string like "45m").
- "haltMins" MUST be a non-negative integer (waiting minutes before this stage starts; 0 for stage 1).
- "haltEffect" MUST be one of: "clock_spin", "zoom_swap", "title_cut".
- "durSec" MUST be a whole integer between 4 and 45 seconds (Walk: 5-8, City Car: 10-16, Highway/Train: 14-24).
- "mapZoom" MUST be auto-selected smartly by mode/distance: Walk = 16.0, City Car = 14.5, Highway Car = 13.0, Train = 12.0, Flight = 7.5.
- For stage 2+, "startName/startLat/startLng" MUST match the previous stage's "endName/endLat/endLng".
- Place intermediate stops mentioned for a stage inside that stage's "stops[]" array (each with exact 5-decimal lat/lng and fx: "confetti"|"sparkles"|"balloons"|"none"). If none, use [].
- If no sponsor shop is mentioned, return "shops": [].`;

  try {
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${sysPrompt}\n\nUser Trip Request:\n${userPrompt}` }] }],
        generationConfig: { temperature: 0.15, responseMimeType: 'application/json' }
      })
    });
    const d = await r.json();
    if (!r.ok) {
      const apiErr = d?.error?.message || `Gemini API HTTP ${r.status}`;
      return res.status(r.status).json({ error: apiErr });
    }
    const rawText = d?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const cleaned = rawText.replace(/```json|```/g, '').trim();
    const plan = JSON.parse(cleaned);
    if (!plan || !Array.isArray(plan.stages) || !plan.stages.length) {
      return res.status(422).json({ error: 'AI valid stages nahi bana paaya — thoda aur clear likhein.' });
    }
    return res.status(200).json({ ok: true, plan });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'AI Trip generation failed' });
  }
}
