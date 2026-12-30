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
    Prefer: 'return=representation'
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const session = verifySession(req);
  if (!session.ok) {
    return res.status(401).json({ error: 'Unauthorized', reason: session.reason });
  }

  const cfg = supaConfig();
  if (!cfg) {
    return res.status(503).json({
      configured: false,
      error: 'Supabase not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing).'
    });
  }

  const tableUrl = `${cfg.url}/rest/v1/studio_routes`;

  try {
    if (req.method === 'GET') {
      const channel = String(req.query?.channel || '').trim();
      const filter = channel ? `&channel=eq.${encodeURIComponent(channel)}` : '';
      const r = await fetch(
        `${tableUrl}?select=id,channel,name,summary_meta,payload,updated_at&order=updated_at.desc&limit=100${filter}`,
        { headers: supaHeaders(cfg.key) }
      );
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ error: data?.message || 'Supabase fetch error' });
      return res.status(200).json({ ok: true, routes: data });
    }

    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') {
        try { body = JSON.parse(body); } catch { body = {}; }
      }
      const id = body?.id || null;
      const channel = String(body?.channel || 'jaunpur');
      const name = String(body?.name || 'Untitled Route').slice(0, 120);
      const payload = body?.payload || {};
      const summary_meta = body?.summary_meta || {};

      const baseRecord = {
        channel,
        name,
        summary_meta,
        payload,
        updated_at: new Date().toISOString()
      };
      const extendedRecord = {
        ...baseRecord,
        stage_count: Number(body?.stage_count ?? summary_meta?.stages ?? 1) || 1,
        total_cost: Number(body?.total_cost ?? summary_meta?.totalCost ?? 0) || 0,
        total_distance_km: Number(body?.total_distance_km ?? summary_meta?.totalDistanceKm ?? 0) || 0,
        priority: String(body?.priority || summary_meta?.priority || 'normal'),
        stages_summary: String(body?.stages_summary || summary_meta?.stagesSummary || '')
      };

      const doWrite = async (recObj) => {
        if (id) {
          return fetch(`${tableUrl}?id=eq.${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: supaHeaders(cfg.key),
            body: JSON.stringify(recObj)
          });
        }
        return fetch(tableUrl, {
          method: 'POST',
          headers: supaHeaders(cfg.key),
          body: JSON.stringify(recObj)
        });
      };

      let r = await doWrite(extendedRecord);
      let data = await r.json();
      // Safe fallback if structured columns are not yet added in Supabase schema
      if (!r.ok && r.status === 400 && /column|schema/i.test(String(data?.message || data?.details || ''))) {
        r = await doWrite(baseRecord);
        data = await r.json();
      }
      if (!r.ok) return res.status(r.status).json({ error: data?.message || 'Supabase save error' });
      return res.status(200).json({ ok: true, route: Array.isArray(data) ? data[0] : data });
    }

    if (req.method === 'DELETE') {
      const id = String(req.query?.id || '').trim();
      if (!id) return res.status(400).json({ error: 'id required' });
      const r = await fetch(`${tableUrl}?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: supaHeaders(cfg.key)
      });
      if (!r.ok) return res.status(r.status).json({ error: 'Delete failed' });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
