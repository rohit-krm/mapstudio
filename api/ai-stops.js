import { verifySession } from './_authUtil.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const session = verifySession(req);
  if (!session.ok) return res.status(401).json({ error: 'Unauthorized' });

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'Vercel ENV me GEMINI_API_KEY set nahi hai.'
    });
  }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  const mode = String(body?.mode || 'train');
  const query = String(body?.query || '').trim();
  const startName = String(body?.start || '').trim();
  const endName = String(body?.end || '').trim();

  const prompt = mode === 'train'
    ? `List 4 to 8 major real intermediate railway station stops for Indian train "${query}" between "${startName}" and "${endName}" in exact travel order. Return ONLY a JSON array of objects: [{"name":"Station Name","lat":25.32,"lng":82.98}]. No markdown, no extra text.`
    : `List 3 to 6 real major intermediate cities/landmarks along the route from "${startName}" to "${endName}"${query ? ` matching: ${query}` : ''}. Return ONLY a JSON array of objects: [{"name":"Place Name","lat":25.32,"lng":82.98}]. No markdown, no extra text.`;

  try {
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2 }
      })
    });
    const d = await r.json();
    const rawText = d?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
    const cleaned = rawText.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(cleaned);
    const stops = Array.isArray(parsed)
      ? parsed.filter((s) => s && s.name && Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lng)))
          .map((s) => ({ name: String(s.name).trim(), lat: Number(s.lat), lng: Number(s.lng), isPromo: false }))
      : [];
    return res.status(200).json({ ok: true, stops });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'AI stop lookup failed' });
  }
}
