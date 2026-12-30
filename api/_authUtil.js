import crypto from 'node:crypto';

export const COOKIE_NAME = 'ms_session';
const MAX_AGE_SEC = 60 * 60 * 24 * 90; // 90 days auto-login on trusted browser

function getSecret() {
  return process.env.SESSION_SECRET || process.env.STUDIO_PASSWORD || 'change-me-in-vercel-env';
}

export function signSession(payloadObj) {
  const data = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function parseCookies(req) {
  const raw = req.headers?.cookie || '';
  const out = {};
  raw.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  });
  return out;
}

export function verifySession(req) {
  // If STUDIO_PASSWORD is not configured on Vercel yet, warn instead of silently opening
  if (!process.env.STUDIO_PASSWORD) {
    return { ok: false, reason: 'STUDIO_PASSWORD_NOT_SET' };
  }
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token || !token.includes('.')) return { ok: false, reason: 'NO_SESSION' };

  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', getSecret()).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, reason: 'BAD_SIG' };
  }
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!payload.exp || Date.now() > payload.exp) return { ok: false, reason: 'EXPIRED' };
    return { ok: true, payload };
  } catch {
    return { ok: false, reason: 'BAD_PAYLOAD' };
  }
}

export function buildSetCookie(token) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${MAX_AGE_SEC}`
  ];
  if (isProd) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
