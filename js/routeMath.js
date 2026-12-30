// Pure Geographic, Curve Smoothing & Old-App Driving Physics Engine
export const toRad = (d) => (d * Math.PI) / 180;
export const toDeg = (r) => (r * 180) / Math.PI;

export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bearingDeg(lng1, lat1, lng2, lat2) {
  const p1 = toRad(lat1), p2 = toRad(lat2), l = toRad(lng2 - lng1);
  return (toDeg(Math.atan2(Math.sin(l) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(l))) + 360) % 360;
}

export function angleDiff(a, b) {
  return Math.abs(((b - a + 540) % 360) - 180);
}

export function lerpAngle(a, b, t) {
  return (a + (((b - a + 540) % 360) - 180) * t + 360) % 360;
}

export function parseGoogleCoords(str) {
  const m = String(str || '').trim().match(/(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

// Exact Old-App 65m Resample + 3-Pass Chaikin Corner-Cutting (silky sweeping turns, zero sharp cuts)
function simplifyDouglasPeucker(pts, tol = 0.0018) {
  if (!Array.isArray(pts) || pts.length <= 2) return pts;
  const sqTol = tol * tol;
  const sqSegDist = (p, a, b) => {
    let x = a[0], y = a[1];
    let dx = b[0] - x, dy = b[1] - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) { x = b[0]; y = b[1]; }
      else if (t > 0) { x += dx * t; y += dy * t; }
    }
    dx = p[0] - x; dy = p[1] - y;
    return dx * dx + dy * dy;
  };
  const simplifyStep = (arr, first, last, out) => {
    let maxSq = sqTol;
    let idx = -1;
    for (let i = first + 1; i < last; i++) {
      const sq = sqSegDist(arr[i], arr[first], arr[last]);
      if (sq > maxSq) { maxSq = sq; idx = i; }
    }
    if (idx !== -1) {
      if (idx - first > 1) simplifyStep(arr, first, idx, out);
      out.push(arr[idx]);
      if (last - idx > 1) simplifyStep(arr, idx, last, out);
    }
  };
  const out = [pts[0]];
  simplifyStep(pts, 0, pts.length - 1, out);
  out.push(pts[pts.length - 1]);
  return out;
}

export function smoothRoadCoords(raw, mode = 'road') {
  if (!Array.isArray(raw) || raw.length < 3) return raw;
  const isTrain = mode === 'train';
  const sourcePts = isTrain ? simplifyDouglasPeucker(raw, 0.0018) : raw;
  const minStepKm = isTrain ? 0.30 : 0.16;
  const passes = isTrain ? 5 : 4;
  const maxPts = isTrain ? 5600 : 4800;

  const resampled = [sourcePts[0]];
  let last = sourcePts[0];
  for (let i = 1; i < sourcePts.length - 1; i++) {
    if (haversineKm(last[1], last[0], sourcePts[i][1], sourcePts[i][0]) >= minStepKm) {
      resampled.push(sourcePts[i]);
      last = sourcePts[i];
    }
  }
  resampled.push(sourcePts[sourcePts.length - 1]);
  let pts = resampled;
  for (let pass = 0; pass < passes; pass++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
    if (pts.length > maxPts) break;
  }
  return pts;
}

export function buildFlightArc(start, end, steps = 110) {
  const pts = [];
  const dLat = end.lat - start.lat, dLng = end.lng - start.lng;
  const dist = Math.hypot(dLat, dLng) || 0.01;
  const perpLng = -dLat / dist, perpLat = dLng / dist;
  const arcAmp = Math.min(dist * 0.14, 3.5);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const arch = Math.sin(t * Math.PI) * arcAmp;
    pts.push([start.lng + dLng * t + perpLng * arch, start.lat + dLat * t + perpLat * arch]);
  }
  return pts;
}

export function buildWalkPath(start, end, steps = 40) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push([start.lng + (end.lng - start.lng) * t, start.lat + (end.lat - start.lat) * t]);
  }
  return pts;
}

const routeCoordsCache = new Map();

export async function fetchRouteCoords(start, end, mode = 'road') {
  const key = `${mode}|${Number(start?.lat || 0).toFixed(5)},${Number(start?.lng || 0).toFixed(5)}|${Number(end?.lat || 0).toFixed(5)},${Number(end?.lng || 0).toFixed(5)}`;
  if (routeCoordsCache.has(key)) {
    return routeCoordsCache.get(key).map((pt) => [pt[0], pt[1]]);
  }
  let result;
  if (mode === 'flight' || mode === 'heli') {
    result = buildFlightArc(start, end, 110);
  } else {
    try {
      const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${start.lng},${start.lat};${end.lng},${end.lat}?overview=full&geometries=geojson`);
      const j = await r.json();
      const coords = j?.routes?.[0]?.geometry?.coordinates;
      if (Array.isArray(coords) && coords.length >= 2) result = smoothRoadCoords(coords, mode);
    } catch {}
    if (!result) result = buildFlightArc(start, end, 60);
  }
  routeCoordsCache.set(key, result);
  if (routeCoordsCache.size > 120) {
    const firstKey = routeCoordsCache.keys().next().value;
    routeCoordsCache.delete(firstKey);
  }
  return result.map((pt) => [pt[0], pt[1]]);
}

export function buildRouteTable(coords) {
  const cumKm = [0];
  for (let i = 1; i < coords.length; i++) {
    cumKm.push(cumKm[i - 1] + haversineKm(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]));
  }
  const bearings = coords.map((_, i) =>
    i < coords.length - 1 ? bearingDeg(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1]) : 0
  );
  bearings[coords.length - 1] = bearings[coords.length - 2] || 0;
  const totalKm = Math.max(0.05, cumKm[cumKm.length - 1]);

  // Detect turns >= 24 deg for automatic realistic turn-braking & dynamic zoom!
  const turns = [];
  const step = Math.max(1, Math.floor(coords.length / 200));
  for (let i = step; i < coords.length - step; i += step) {
    const b1 = bearingDeg(coords[i - step][0], coords[i - step][1], coords[i][0], coords[i][1]);
    const b2 = bearingDeg(coords[i][0], coords[i][1], coords[i + step][0], coords[i + step][1]);
    const diff = angleDiff(b1, b2);
    if (diff >= 24) turns.push({ km: cumKm[i], sev: Math.min(1, (diff - 24) / 60) });
  }
  return { coords, cumKm, bearings, totalKm, turns, speedProfile: null };
}

// Exact Old-App Physics Speed Curve (Slow Pickup + Turn Braking + Smooth Arrival)
export function buildSpeedCurve(table, durationSec = 22, { slowStart = true, pickupSec = 1.5, turnSlow = true } = {}) {
  const N = 320;
  const weights = new Float64Array(N + 1);
  const pickupFrac = slowStart ? Math.min(0.24, pickupSec / Math.max(1, durationSec)) : 0;

  for (let i = 0; i <= N; i++) {
    const u = i / N;
    let spd = 1.0;

    if (pickupFrac > 0.01 && u < pickupFrac) {
      const p = u / pickupFrac;
      spd *= 0.22 + 0.78 * (0.5 - 0.5 * Math.cos(p * Math.PI));
    }
    if (turnSlow && u > 0.92) {
      const p = (1 - u) / 0.08;
      spd *= 0.14 + 0.86 * Math.sin(p * (Math.PI / 2));
    }
    if (turnSlow && table && table.turns.length) {
      const approxKm = u * table.totalKm;
      for (const t of table.turns) {
        const d = approxKm - t.km;
        if (d >= -0.65 && d <= 0) {
          const p = 1 - Math.abs(d) / 0.65;
          spd *= Math.max(0.42, 1 - Math.sin(p * Math.PI * 0.5) * (0.24 + 0.28 * t.sev));
          break;
        } else if (d > 0 && d <= 0.22) {
          const p = d / 0.22;
          spd *= Math.max(0.42, 1 - (1 - p) * (0.24 + 0.28 * t.sev));
          break;
        }
      }
    }
    weights[i] = Math.max(0.08, spd);
  }

  const cum = new Float64Array(N + 1);
  cum[0] = 0;
  for (let i = 1; i <= N; i++) cum[i] = cum[i - 1] + (weights[i - 1] + weights[i]) * 0.5;
  const sum = cum[N] || 1;
  for (let i = 0; i <= N; i++) cum[i] /= sum;
  return { cum, weights };
}

export function mapTimeToDistAndSpeed(table, u) {
  if (!table || !table.speedProfile) return { distFrac: Math.min(1, Math.max(0, u)), speedFactor: 1.0 };
  const { cum, weights } = table.speedProfile;
  const n = cum.length - 1;
  const clamped = Math.min(1, Math.max(0, u));
  const f = clamped * n;
  const lo = Math.floor(f);
  const hi = Math.min(n, lo + 1);
  const t = f - lo;
  return {
    distFrac: cum[lo] + (cum[hi] - cum[lo]) * t,
    speedFactor: weights[lo] + (weights[hi] - weights[lo]) * t
  };
}

export function sampleAtKm(table, km) {
  const { coords, cumKm, bearings, totalKm } = table;
  if (km <= 0) return { lng: coords[0][0], lat: coords[0][1], bearing: bearings[0], km: 0, idx: 0 };
  if (km >= totalKm) {
    const n = coords.length - 1;
    return { lng: coords[n][0], lat: coords[n][1], bearing: bearings[n], km: totalKm, idx: n };
  }
  let lo = 0, hi = cumKm.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cumKm[mid] <= km) lo = mid; else hi = mid;
  }
  const t = (km - cumKm[lo]) / Math.max(1e-8, cumKm[hi] - cumKm[lo]);
  return {
    lng: coords[lo][0] + (coords[hi][0] - coords[lo][0]) * t,
    lat: coords[lo][1] + (coords[hi][1] - coords[lo][1]) * t,
    bearing: lerpAngle(bearings[lo], bearings[hi], t),
    km,
    idx: lo
  };
}

export function sampleRouteAt(table, frac) {
  const f = Math.max(0, Math.min(1, frac));
  return sampleAtKm(table, f * table.totalKm);
}

// Exact Old-App Look-Ahead Bearing (0.24 - 0.65 km ahead for butter-smooth camera flow)
export function getLookAheadBearing(table, km) {
  const lookKm = Math.min(1.1, Math.max(0.45, table.totalKm * 0.055));
  const pNow = sampleAtKm(table, km);
  const samples = [
    { dist: lookKm * 0.45, w: 0.25 },
    { dist: lookKm * 0.85, w: 0.45 },
    { dist: lookKm * 1.25, w: 0.30 }
  ];
  let sumSin = 0;
  let sumCos = 0;
  let totalW = 0;
  for (const sp of samples) {
    const pTarget = sampleAtKm(table, Math.min(table.totalKm, km + sp.dist));
    const d = haversineKm(pNow.lat, pNow.lng, pTarget.lat, pTarget.lng);
    const b = d < 0.01 ? pNow.bearing : bearingDeg(pNow.lng, pNow.lat, pTarget.lng, pTarget.lat);
    const rad = (b * Math.PI) / 180;
    sumSin += Math.sin(rad) * sp.w;
    sumCos += Math.cos(rad) * sp.w;
    totalW += sp.w;
  }
  if (totalW <= 0) return pNow.bearing;
  return ((Math.atan2(sumSin, sumCos) * 180) / Math.PI + 360) % 360;
}

export function computeFitZoom(start, end, viewportW = 340, viewportH = 600) {
  const dLng = Math.max(0.015, Math.abs(start.lng - end.lng));
  const dLat = Math.max(0.015, Math.abs(start.lat - end.lat));
  const midLatRad = toRad((start.lat + end.lat) / 2);
  const zLng = Math.log2((viewportW * 0.56 * 360) / (dLng * 512));
  const zLat = Math.log2((viewportH * 0.52 * 360 * Math.cos(midLatRad)) / (dLat * 512));
  return Math.max(5.5, Math.min(13.2, Number(Math.min(zLng, zLat).toFixed(1))));
}

export function findNearestKmOnRoute(table, lat, lng) {
  if (!table || !table.coords.length) return 0;
  let best = 0, bestD = Infinity;
  for (let i = 0; i < table.coords.length; i++) {
    const c = table.coords[i];
    const d = (c[1] - lat) ** 2 + (c[0] - lng) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return table.cumKm[best];
}
