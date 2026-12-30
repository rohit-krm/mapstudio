import crypto from 'node:crypto';
import { verifySession, signSession, buildSetCookie, buildClearCookie } from './_authUtil.js';

const ALL_CHANNELS = ['jaunpur', 'up', 'bharat', 'routemath'];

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

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function safeEqualStr(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function verifyPassword(inputPassword, storedHash) {
  const pw = String(inputPassword || '');
  const st = String(storedHash || '');
  if (!pw || !st) return false;

  // 1. Salted scrypt format: scrypt$<salt>$<hex>
  if (st.startsWith('scrypt$')) {
    const parts = st.split('$');
    if (parts.length !== 3) return false;
    try {
      const derived = crypto.scryptSync(pw, parts[1], 32).toString('hex');
      return safeEqualStr(derived, parts[2]);
    } catch {
      return false;
    }
  }

  // 2. 64-char SHA-256 hex digest
  if (/^[a-f0-9]{64}$/i.test(st)) {
    const sha = crypto.createHash('sha256').update(pw).digest('hex');
    if (safeEqualStr(sha.toLowerCase(), st.toLowerCase())) return true;
  }

  // 3. Direct match fallback (e.g. SQL-seeded plaintext password_hash)
  return safeEqualStr(pw, st);
}

function normalizeChannels(raw, role) {
  if (role === 'admin') return [...ALL_CHANNELS];
  const arr = Array.isArray(raw) ? raw : ['jaunpur'];
  const clean = arr.filter((c) => ALL_CHANNELS.includes(c));
  return clean.length ? clean : ['jaunpur'];
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const cfg = supaConfig();

  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', buildClearCookie());
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'GET') {
    const check = verifySession(req);
    if (!check.ok) {
      return res.status(200).json({
        authenticated: false,
        configured: Boolean(cfg),
        supabaseConfigured: Boolean(cfg),
        reason: check.reason
      });
    }

    let user = {
      id: check.payload.id || null,
      email: check.payload.email || '',
      full_name: check.payload.full_name || check.payload.email || 'Creator',
      role: check.payload.role === 'admin' ? 'admin' : 'user',
      allowed_channels: normalizeChannels(check.payload.allowed_channels, check.payload.role)
    };

    // Refresh live status / role / allowed_channels from studio_users if id exists
    if (cfg && user.id) {
      try {
        const r = await fetch(
          `${cfg.url}/rest/v1/studio_users?select=id,full_name,email,role,status,allowed_channels&id=eq.${encodeURIComponent(user.id)}&limit=1`,
          { headers: supaHeaders(cfg.key) }
        );
        const rows = await r.json();
        const row = Array.isArray(rows) ? rows[0] : null;
        if (row) {
          if (row.status !== 'approved') {
            res.setHeader('Set-Cookie', buildClearCookie());
            return res.status(200).json({
              authenticated: false,
              configured: true,
              supabaseConfigured: true,
              reason: row.status === 'blocked' ? 'BLOCKED' : 'PENDING'
            });
          }
          user = {
            id: row.id,
            email: row.email,
            full_name: row.full_name || row.email,
            role: row.role === 'admin' ? 'admin' : 'user',
            allowed_channels: normalizeChannels(row.allowed_channels, row.role)
          };
        }
      } catch {}
    }

    return res.status(200).json({
      authenticated: true,
      configured: Boolean(cfg),
      supabaseConfigured: Boolean(cfg),
      user
    });
  }

  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    const action = String(body?.action || 'login').toLowerCase();

    if (action === 'logout') {
      res.setHeader('Set-Cookie', buildClearCookie());
      return res.status(200).json({ ok: true });
    }

    if (!cfg) {
      return res.status(503).json({
        ok: false,
        error: 'Supabase not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing).'
      });
    }

    const usersUrl = `${cfg.url}/rest/v1/studio_users`;

    if (action === 'register') {
      const full_name = String(body?.full_name || '').trim().slice(0, 80);
      const email = String(body?.email || '').trim().toLowerCase().slice(0, 120);
      const password = String(body?.password || '');

      if (!full_name || !email || !email.includes('@')) {
        return res.status(400).json({ ok: false, error: 'Valid Full Name aur Email daalein.' });
      }
      if (password.length < 6) {
        return res.status(400).json({ ok: false, error: 'Password kam se kam 6 characters ka hona chahiye.' });
      }

      try {
        const checkR = await fetch(
          `${usersUrl}?select=id&email=eq.${encodeURIComponent(email)}&limit=1`,
          { headers: supaHeaders(cfg.key) }
        );
        const existing = await checkR.json();
        if (Array.isArray(existing) && existing.length > 0) {
          return res.status(409).json({ ok: false, error: 'Is email se account pehle se registered hai.' });
        }

        const insertR = await fetch(usersUrl, {
          method: 'POST',
          headers: supaHeaders(cfg.key),
          body: JSON.stringify({
            full_name,
            email,
            password_hash: hashPassword(password),
            role: 'user',
            status: 'pending',
            allowed_channels: ['jaunpur']
          })
        });
        const inserted = await insertR.json();
        if (!insertR.ok) {
          return res.status(insertR.status).json({ ok: false, error: inserted?.message || 'Registration failed' });
        }
        return res.status(201).json({
          ok: true,
          message: 'Request submitted! Wait for Admin approval.'
        });
      } catch (err) {
        return res.status(500).json({ ok: false, error: err?.message || 'Registration error' });
      }
    }

    // Default action: login
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');
    if (!email || !password) {
      return res.status(400).json({ ok: false, error: 'Email aur Password dono daalein.' });
    }

    try {
      const r = await fetch(
        `${usersUrl}?select=id,full_name,email,password_hash,role,status,allowed_channels&email=eq.${encodeURIComponent(email)}&limit=1`,
        { headers: supaHeaders(cfg.key) }
      );
      const rows = await r.json();
      if (!r.ok) {
        return res.status(r.status).json({ ok: false, error: rows?.message || 'Database login lookup failed' });
      }
      const userRow = Array.isArray(rows) ? rows[0] : null;
      if (!userRow || !verifyPassword(password, userRow.password_hash)) {
        return res.status(401).json({ ok: false, error: 'Invalid email or password.' });
      }

      if (userRow.status === 'pending') {
        return res.status(403).json({ ok: false, error: 'Account pending admin approval' });
      }
      if (userRow.status === 'blocked' || userRow.status !== 'approved') {
        return res.status(403).json({ ok: false, error: 'Account blocked' });
      }

      // Update last_login_at (non-blocking)
      try {
        await fetch(`${usersUrl}?id=eq.${encodeURIComponent(userRow.id)}`, {
          method: 'PATCH',
          headers: supaHeaders(cfg.key),
          body: JSON.stringify({ last_login_at: new Date().toISOString() })
        });
      } catch {}

      const role = userRow.role === 'admin' ? 'admin' : 'user';
      const allowed_channels = normalizeChannels(userRow.allowed_channels, role);
      const sessionPayload = {
        id: userRow.id,
        email: userRow.email,
        full_name: userRow.full_name || userRow.email,
        role,
        allowed_channels,
        iat: Date.now(),
        exp: Date.now() + 1000 * 60 * 60 * 24 * 90
      };
      const token = signSession(sessionPayload);
      res.setHeader('Set-Cookie', buildSetCookie(token));
      return res.status(200).json({
        ok: true,
        user: {
          id: sessionPayload.id,
          email: sessionPayload.email,
          full_name: sessionPayload.full_name,
          role: sessionPayload.role,
          allowed_channels: sessionPayload.allowed_channels
        }
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err?.message || 'Login failed' });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
