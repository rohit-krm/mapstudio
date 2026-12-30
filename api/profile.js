import { verifySession } from './_authUtil.js';

function supaConfig() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) return null;
  return { url, key };
}

function supaHeaders(key) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates,return=representation'
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const session = verifySession(req);
  if (!session.ok) return res.status(401).json({ error: 'Unauthorized' });

  const cfg = supaConfig();
  if (!cfg) return res.status(503).json({ configured: false, error: 'Supabase not configured.' });

  const tableUrl = `${cfg.url}/rest/v1/channel_profiles`;

  try {
    if (req.method === 'GET') {
      const channel = String(req.query?.channel || '').trim();
      const filter = channel ? `&channel=eq.${encodeURIComponent(channel)}` : '';
      const r = await fetch(`${tableUrl}?select=channel,display_name,watermark,logo_url,accent,updated_at${filter}`, {
        headers: supaHeaders(cfg.key)
      });
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ error: data?.message || 'Fetch error' });
      return res.status(200).json({ ok: true, profiles: data });
    }

    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
      const record = {
        channel: String(body?.channel || 'jaunpur'),
        display_name: String(body?.display_name || '').slice(0, 80),
        watermark: String(body?.watermark || '').slice(0, 80),
        logo_url: String(body?.logo_url || ''),
        accent: String(body?.accent || '#f59e0b').slice(0, 20),
        updated_at: new Date().toISOString()
      };
      const r = await fetch(`${tableUrl}?on_conflict=channel`, {
        method: 'POST',
        headers: supaHeaders(cfg.key),
        body: JSON.stringify(record)
      });
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ error: data?.message || 'Save error' });
      return res.status(200).json({ ok: true, profile: Array.isArray(data) ? data[0] : data });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
