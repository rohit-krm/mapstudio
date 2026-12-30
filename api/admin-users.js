import { verifySession } from './_authUtil.js';

const ALL_CHANNELS = ['jaunpur', 'up', 'bharat', 'routemath'];
const VALID_STATUSES = ['approved', 'pending', 'blocked'];
const VALID_ROLES = ['user', 'admin'];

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
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }
  if (session.payload?.role !== 'admin') {
    return res.status(403).json({ ok: false, error: 'Admin access required' });
  }

  const cfg = supaConfig();
  if (!cfg) {
    return res.status(503).json({ ok: false, error: 'Supabase not configured' });
  }

  const usersUrl = `${cfg.url}/rest/v1/studio_users`;

  try {
    if (req.method === 'GET') {
      const r = await fetch(
        `${usersUrl}?select=id,full_name,email,role,status,allowed_channels,created_at,last_login_at&order=created_at.desc&limit=200`,
        { headers: supaHeaders(cfg.key) }
      );
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ ok: false, error: data?.message || 'Failed to load users' });

      // Sort pending first, then newest created_at
      const rank = { pending: 0, approved: 1, blocked: 2 };
      const users = (Array.isArray(data) ? data : []).sort((a, b) => {
        const ra = rank[a.status] ?? 9;
        const rb = rank[b.status] ?? 9;
        if (ra !== rb) return ra - rb;
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      });
      return res.status(200).json({ ok: true, users });
    }

    if (req.method === 'PATCH') {
      let body = req.body;
      if (typeof body === 'string') {
        try { body = JSON.parse(body); } catch { body = {}; }
      }
      const id = String(body?.id || '').trim();
      if (!id) return res.status(400).json({ ok: false, error: 'User id required' });

      const patch = {};
      if (body?.status !== undefined) {
        if (!VALID_STATUSES.includes(body.status)) {
          return res.status(400).json({ ok: false, error: 'Invalid status' });
        }
        if (id === session.payload.id && body.status !== 'approved') {
          return res.status(400).json({ ok: false, error: 'Cannot block or pend your own admin account' });
        }
        patch.status = body.status;
      }
      if (body?.role !== undefined) {
        if (!VALID_ROLES.includes(body.role)) {
          return res.status(400).json({ ok: false, error: 'Invalid role' });
        }
        if (id === session.payload.id && body.role !== 'admin') {
          return res.status(400).json({ ok: false, error: 'Cannot demote your own admin account' });
        }
        patch.role = body.role;
      }
      if (Array.isArray(body?.allowed_channels)) {
        const clean = body.allowed_channels.filter((c) => ALL_CHANNELS.includes(c));
        patch.allowed_channels = clean.length ? clean : ['jaunpur'];
      }
      if (!Object.keys(patch).length) {
        return res.status(400).json({ ok: false, error: 'No valid fields to update' });
      }

      const r = await fetch(`${usersUrl}?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: supaHeaders(cfg.key),
        body: JSON.stringify(patch)
      });
      const data = await r.json();
      if (!r.ok) return res.status(r.status).json({ ok: false, error: data?.message || 'Update failed' });
      return res.status(200).json({ ok: true, user: Array.isArray(data) ? data[0] : data });
    }

    if (req.method === 'DELETE') {
      const id = String(req.query?.id || '').trim();
      if (!id) return res.status(400).json({ ok: false, error: 'User id required' });
      if (id === session.payload.id) {
        return res.status(400).json({ ok: false, error: 'Cannot delete your own admin account' });
      }

      // Prevent deleting any admin user
      const checkR = await fetch(
        `${usersUrl}?select=id,role&id=eq.${encodeURIComponent(id)}&limit=1`,
        { headers: supaHeaders(cfg.key) }
      );
      const rows = await checkR.json();
      const target = Array.isArray(rows) ? rows[0] : null;
      if (target && target.role === 'admin') {
        return res.status(403).json({ ok: false, error: 'Admin user cannot be deleted' });
      }

      const r = await fetch(`${usersUrl}?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: supaHeaders(cfg.key)
      });
      if (!r.ok) return res.status(r.status).json({ ok: false, error: 'Delete failed' });
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || 'Admin users API error' });
  }
}
