import { HOOK_GRADIENTS } from './config.js';

export function easeOutBack(x) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function parseTimeToMinutes(label) {
  const s = String(label || '').trim().toLowerCase();
  if (!s) return 0;
  let total = 0;
  const hM = s.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours|घं)/);
  const mM = s.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes|मि)/);
  if (hM) total += parseFloat(hM[1]) * 60;
  if (mM) total += parseFloat(mM[1]);
  if (!hM && !mM) {
    const n = parseFloat(s);
    if (Number.isFinite(n)) total = n;
  }
  return Math.max(0, total);
}

export function formatMinutesLive(mins) {
  const m = Math.max(0, Math.round(mins));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

// ==============================================================================
// 1. 3D TEARDROP MAP PIN WITH EMBEDDED PHOTO + ZOOM + SURVEILLANCE RADAR
//    - Anchored cleanly at (x, y) tip
//    - Label sits cleanly ABOVE the pin head (NEVER covers pin/photo, NEVER detaches)
// ==============================================================================
export function drawRadarPin(ctx, x, y, baseRadius, label, color, mediaEl, scale = 1, sec = 0, bigText = '', w = 360, opts = {}) {
  if (scale <= 0.02 || !Number.isFinite(x) || !Number.isFinite(y)) return;
  // Never render detached labels if the pin itself is off-screen
  if (x < -80 || x > w + 80 || y < -90 || y > 1600) return;

  const {
    photoZoom = 1.0,
    boldCreative = false,
    showSurveillance = true
  } = opts;

  const r = baseRadius * scale * (boldCreative ? 1.25 : 1);
  const headY = -(r * 1.48); // Circular head sits cleanly above the ground tip (0,0)

  ctx.save();
  ctx.translate(x, y);

  // 1. Sharp High-Frequency Surveillance / Radar Ripples on the ground around pin tip
  if (showSurveillance) {
    ctx.save();
    ctx.scale(1, 0.52);
    for (let i = 0; i < 4; i++) {
      const phase = ((sec * 1.45) + i / 4) % 1;
      const waveR = r * 0.35 + phase * (r * 2.15 + 20);
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.6, 3.4 * (1 - phase));
      ctx.globalAlpha = Math.pow(1 - phase, 0.85) * 0.92;
      ctx.beginPath();
      ctx.arc(0, 0, waveR, 0, Math.PI * 2);
      ctx.stroke();
    }
    const sweepAng = (sec * 3.4) % (Math.PI * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = 0.82;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, sweepAng, sweepAng + Math.PI * 0.5);
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // Ground contact shadow ellipse
  ctx.fillStyle = 'rgba(0,0,0,0.48)';
  ctx.beginPath();
  ctx.ellipse(0, 2, r * 0.62, r * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. 3D Teardrop Pin Body (Tip at 0,0 -> Smooth curves up around headY)
  ctx.save();
  ctx.shadowColor = boldCreative ? color : 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = boldCreative ? 22 : 14;
  ctx.shadowOffsetY = 4;

  const pinGrad = ctx.createLinearGradient(-r, headY - r, r, 0);
  pinGrad.addColorStop(0, '#ffffff');
  pinGrad.addColorStop(0.18, color);
  pinGrad.addColorStop(0.82, color);
  pinGrad.addColorStop(1, '#090d16');

  ctx.fillStyle = pinGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-r * 0.55, headY + r * 0.78, -r * 1.08, headY + r * 0.32, -r * 1.06, headY);
  ctx.arc(0, headY, r * 1.06, Math.PI, 0, false);
  ctx.bezierCurveTo(r * 1.08, headY + r * 0.32, r * 0.55, headY + r * 0.78, 0, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Crisp 3D rim highlight around teardrop
  ctx.strokeStyle = 'rgba(255,255,255,0.82)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, headY, r * 0.96, 0, Math.PI * 2);
  ctx.stroke();

  // 3. Inner Circular Photo / 3D Core inside Pin Head
  const innerR = Math.max(4, r * 0.84);
  const iw = mediaEl ? (mediaEl.videoWidth || mediaEl.naturalWidth || mediaEl.width || 0) : 0;
  const ih = mediaEl ? (mediaEl.videoHeight || mediaEl.naturalHeight || mediaEl.height || 0) : 0;

  if (mediaEl && iw > 0 && ih > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, headY, innerR, 0, Math.PI * 2);
    ctx.clip();
    const z = Math.max(1, Math.min(3.5, photoZoom || 1));
    const sc = Math.max((innerR * 2) / iw, (innerR * 2) / ih) * z;
    ctx.drawImage(mediaEl, -(iw * sc) / 2, headY - (ih * sc) / 2, iw * sc, ih * sc);
    // Subtle 3D glass sheen over photo
    const gloss = ctx.createLinearGradient(0, headY - innerR, 0, headY + innerR * 0.3);
    gloss.addColorStop(0, 'rgba(255,255,255,0.28)');
    gloss.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gloss;
    ctx.fillRect(-innerR, headY - innerR, innerR * 2, innerR * 2);
    ctx.restore();
  } else if (bigText) {
    ctx.fillStyle = '#0b1220';
    ctx.beginPath();
    ctx.arc(0, headY, innerR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.round(innerR * 0.72)}px "Inter", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bigText.slice(0, 5), 0, headY + 1);
  } else {
    // Sleek empty 3D metallic glossy pin core (no flat black dot!)
    const coreGrad = ctx.createRadialGradient(-innerR * 0.3, headY - innerR * 0.3, innerR * 0.1, 0, headY, innerR);
    coreGrad.addColorStop(0, '#ffffff');
    coreGrad.addColorStop(0.45, '#e2e8f0');
    coreGrad.addColorStop(1, '#334155');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, headY, innerR * 0.72, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, headY, innerR * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Clean 3D Floating Shadow Label BELOW the Pin Tip (NO Black Box!)
  if (label) {
    const fSize = boldCreative
      ? Math.max(15, Math.min(20, Math.round(w * 0.048)))
      : Math.max(13, Math.min(16, Math.round(w * 0.040)));
    ctx.font = `900 ${fSize}px "Noto Sans Devanagari", "Inter", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const tw = ctx.measureText(label).width;
    const ly = 10; // Directly below pin tip (never covers pin or photo!)

    let offsetX = 0;
    if (x - tw / 2 < 10) offsetX = Math.min(34, 10 - (x - tw / 2));
    else if (x + tw / 2 > w - 10) offsetX = Math.max(-34, (w - 10) - (x + tw / 2));

    ctx.save();
    // 3D Extruded Depth Shadow
    ctx.fillStyle = 'rgba(2, 6, 18, 0.85)';
    ctx.fillText(label, offsetX + 1.5, ly + 3);
    ctx.fillText(label, offsetX + 0.8, ly + 1.8);

    // Crisp Dark Outline + Soft Ambient Glow
    ctx.lineWidth = boldCreative ? 5.2 : 4.2;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(3, 7, 18, 0.95)';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 10;
    ctx.strokeText(label, offsetX, ly);

    // Bright High-Contrast Foreground Fill
    ctx.shadowColor = boldCreative ? color : 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = boldCreative ? 10 : 4;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, offsetX, ly);
    ctx.restore();
  }
  ctx.restore();
}

// ==============================================================================
// 2. NEON LASER + PROGRESSIVE FLIGHT TRAIL + MINI HOOK VEHICLE
// ==============================================================================
export function drawNeonLaser(ctx, map, coords, progress = 1, glowColor = '#00f0ff', w = 420, h = 750) {
  if (!coords || coords.length < 2 || progress <= 0.002) return null;
  const exactIdx = (coords.length - 1) * Math.min(1, progress);
  const endIdx = Math.max(1, Math.floor(exactIdx));
  const frac = exactIdx - Math.floor(exactIdx);
  const pts = [];
  for (let i = 0; i <= endIdx; i++) {
    const p = map.project(coords[i]);
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) pts.push(p);
  }
  if (endIdx < coords.length - 1 && frac > 0.001) {
    const a = coords[endIdx], b = coords[endIdx + 1];
    const p = map.project([a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac]);
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) pts.push(p);
  }
  if (pts.length < 2) return null;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const strokePath = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  };

  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 22;
  ctx.strokeStyle = glowColor;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = 10;
  strokePath();

  ctx.shadowBlur = 10;
  ctx.globalAlpha = 0.92;
  ctx.lineWidth = 4.6;
  strokePath();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffffff';
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2.0;
  strokePath();

  const tip = pts[pts.length - 1];
  const prev = pts[Math.max(0, pts.length - 2)];
  const ang = Math.atan2(tip.y - prev.y, tip.x - prev.x) + Math.PI / 2;

  const g = ctx.createRadialGradient(tip.x, tip.y, 1, tip.x, tip.y, 12);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.45, glowColor);
  g.addColorStop(1, 'rgba(0,240,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return { x: tip.x, y: tip.y, ang };
}

export function drawMiniHookVehicle(ctx, tip, mode = 'road') {
  if (!tip || !Number.isFinite(tip.x) || !Number.isFinite(tip.y)) return;
  if (mode === 'flight') {
    drawAirplane(ctx, tip.x, tip.y, tip.ang, 0.55, 0.5);
  } else if (mode === 'train') {
    drawTrainCoach(ctx, tip.x, tip.y, tip.ang, 0.48, true, false);
  } else {
    drawSleekSUV(ctx, tip.x, tip.y, tip.ang, 0.48, 0, false, 0, false);
  }
}

// ==============================================================================
// 3. DAY / NIGHT GRADING & VOLUMETRIC VEHICLE HEADLIGHTS
// ==============================================================================
export function drawNightAtmosphere(ctx, w, h, enabled = false) {
  if (!enabled) return;
  ctx.save();
  // Deep cinematic midnight tint over satellite imagery
  ctx.fillStyle = 'rgba(5, 13, 34, 0.56)';
  ctx.fillRect(0, 0, w, h);
  // Subtle edge vignette
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.55, w * 0.15, w * 0.5, h * 0.5, h * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(2,6,18,0.48)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

export function drawVehicleHeadlights(ctx, x, y, angRad, scale = 1, isTrain = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angRad);
  ctx.globalCompositeOperation = 'screen';

  const beamLen = (isTrain ? 190 : 155) * scale;
  const spread = (isTrain ? 64 : 52) * scale;
  const frontY = (isTrain ? -26 : -22) * scale;

  // Dual overlapping xenon headlight cones illuminating the road ahead
  [-6 * scale, 6 * scale].forEach((ox) => {
    const grad = ctx.createLinearGradient(ox, frontY, ox, frontY - beamLen);
    grad.addColorStop(0, 'rgba(255, 250, 220, 0.88)');
    grad.addColorStop(0.28, 'rgba(224, 242, 254, 0.46)');
    grad.addColorStop(0.7, 'rgba(186, 230, 253, 0.16)');
    grad.addColorStop(1, 'rgba(186, 230, 253, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(ox - 2.5 * scale, frontY);
    ctx.lineTo(ox - spread * 0.72, frontY - beamLen);
    ctx.lineTo(ox + spread * 0.72, frontY - beamLen);
    ctx.lineTo(ox + 2.5 * scale, frontY);
    ctx.closePath();
    ctx.fill();
  });

  // Grounded warm asphalt contact wash right ahead of bumper
  const roadWash = ctx.createRadialGradient(0, frontY - 26 * scale, 4 * scale, 0, frontY - 34 * scale, 42 * scale);
  roadWash.addColorStop(0, 'rgba(254, 249, 195, 0.34)');
  roadWash.addColorStop(0.55, 'rgba(224, 242, 254, 0.14)');
  roadWash.addColorStop(1, 'rgba(224, 242, 254, 0)');
  ctx.fillStyle = roadWash;
  ctx.beginPath();
  ctx.ellipse(0, frontY - 32 * scale, 26 * scale, 38 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bright headlight lens flares
  ctx.fillStyle = 'rgba(255,255,235,0.95)';
  ctx.shadowColor = '#fef08a';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(-6.5 * scale, frontY, 3.0 * scale, 0, Math.PI * 2);
  ctx.arc(6.5 * scale, frontY, 3.0 * scale, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

// ==============================================================================
// 4. PREMIUM VEHICLES (SLEEK SUV, REALISTIC 3D INDIAN EXPRESS TRAIN, AIRPLANE)
// ==============================================================================
export function drawSleekSUV(ctx, x, y, angRad, scale = 1, tiltDeg = 50, braking = false, wheelSteer = 0, nightMode = false) {
  if (nightMode) drawVehicleHeadlights(ctx, x, y, angRad, scale, false);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angRad);
  const s = scale * (1 + (tiltDeg / 65) * 0.10);
  ctx.scale(s, s);

  // Grounded dual-layer contact shadow (soft ambient + tight under-chassis occlusion)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.ellipse(0.8, 1.8, 13.2, 24.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.beginPath();
  ctx.ellipse(0, 0.7, 11.4, 22.6, 0, 0, Math.PI * 2);
  ctx.fill();

  const wAng = Math.max(-0.42, Math.min(0.42, wheelSteer * 1.4));
  [[-11.5, -13], [11.5, -13]].forEach(([wx, wy]) => {
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(wAng);
    ctx.fillStyle = '#0b0f19';
    ctx.beginPath();
    ctx.roundRect(-2.2, -4.5, 4.4, 9, 1.5);
    ctx.fill();
    ctx.restore();
  });

  const bodyG = ctx.createLinearGradient(-12, -23, 12, 23);
  bodyG.addColorStop(0, '#ffffff');
  bodyG.addColorStop(0.55, '#e2e8f0');
  bodyG.addColorStop(1, '#94a3b8');
  ctx.fillStyle = bodyG;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(-11.5, -23, 23, 46, 7.5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.roundRect(-8.8, -11.5, 17.6, 22, 4);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.roundRect(-7.2, -5.5, 14.4, 13, 3);
  ctx.fill();

  ctx.fillStyle = nightMode ? '#ffffff' : '#fef08a';
  ctx.fillRect(-8.5, -23, 5.5, 2.5);
  ctx.fillRect(3, -23, 5.5, 2.5);

  if (braking || nightMode) {
    ctx.shadowColor = '#ff1e42';
    ctx.shadowBlur = braking ? 16 : 9;
    ctx.fillStyle = braking ? '#ff1e42' : '#ef4444';
  } else {
    ctx.fillStyle = '#dc2626';
  }
  ctx.fillRect(-8.5, 20.8, 5.5, 2.6);
  ctx.fillRect(3, 20.8, 5.5, 2.6);
  ctx.restore();
}

// REALISTIC 3D-SHADED INDIAN EXPRESS / VANDE BHARAT TRAIN ENGINE & COACHES
export function drawTrainCoach(ctx, x, y, angRad, scale = 1, isEngine = false, nightMode = false, tiltDeg = 50) {
  if (isEngine && nightMode) drawVehicleHeadlights(ctx, x, y, angRad, scale, true);

  const depth = Math.max(2.6, Math.min(9.5, ((Number(tiltDeg) || 48) / 60) * 8.4));
  const liftX = Math.sin(angRad) * depth * 0.42;
  const liftY = -Math.cos(angRad) * depth * 0.42;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angRad);
  ctx.scale(scale, scale);

  // 1. Tight dark rail contact shadow directly under wheels
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.roundRect(-10.8, -25.5, 22.8, 52.5, 5.5);
  ctx.fill();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
  ctx.beginPath();
  ctx.roundRect(-9.6, -24.0, 19.2, 49.0, 4.5);
  ctx.fill();

  // 2. Dark Flexible Accordion Vestibule / Coupler (locks coaches tightly end-to-end!)
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.9;
  if (isEngine) {
    ctx.fillRect(-6.8, 21.5, 13.6, 5.5);
    ctx.strokeRect(-6.8, 21.5, 13.6, 5.5);
  } else {
    ctx.fillRect(-6.8, -27.0, 13.6, 5.5);
    ctx.strokeRect(-6.8, -27.0, 13.6, 5.5);
    ctx.fillRect(-6.8, 21.5, 13.6, 5.5);
    ctx.strokeRect(-6.8, 21.5, 13.6, 5.5);
  }

  // 3. 3D Extruded Lower Body / Side Walls (gives real 3D height & perspective depth!)
  const wallGrad = ctx.createLinearGradient(-10, 0, 10, 0);
  wallGrad.addColorStop(0, '#0f172a');
  wallGrad.addColorStop(0.18, '#1e3a8a');
  wallGrad.addColorStop(0.5, '#1d4ed8');
  wallGrad.addColorStop(0.82, '#1e3a8a');
  wallGrad.addColorStop(1, '#0b132b');
  ctx.fillStyle = wallGrad;
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  if (isEngine) {
    ctx.moveTo(-9.8, 23.5);
    ctx.lineTo(-9.8, -13.5);
    ctx.quadraticCurveTo(-9.8, -26.5, 0, -29.5);
    ctx.quadraticCurveTo(9.8, -26.5, 9.8, -13.5);
    ctx.lineTo(9.8, 23.5);
    ctx.closePath();
  } else {
    ctx.roundRect(-9.6, -23.5, 19.2, 47.0, 3.2);
  }
  ctx.fill();
  ctx.stroke();

  // Glowing side windows along extruded 3D side walls
  ctx.fillStyle = nightMode ? '#fde047' : '#93c5fd';
  if (nightMode) {
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 5;
  }
  for (let wy = -17.5; wy <= 16; wy += 6.2) {
    ctx.fillRect(-9.5, wy, 1.5, 3.8);
    ctx.fillRect(8.0, wy, 1.5, 3.8);
  }
  ctx.shadowBlur = 0;

  // 4. Elevated 3D Beveled Metallic Roof (shifted slightly by tilt depth for true 3D volume!)
  ctx.save();
  ctx.translate(liftX * 0.45, liftY * 0.45 - depth * 0.35);

  if (isEngine) {
    const roofGrad = ctx.createLinearGradient(-9.2, 0, 9.2, 0);
    roofGrad.addColorStop(0, '#64748b');
    roofGrad.addColorStop(0.24, '#f8fafc');
    roofGrad.addColorStop(0.5, '#ffffff');
    roofGrad.addColorStop(0.76, '#e2e8f0');
    roofGrad.addColorStop(1, '#475569');

    ctx.fillStyle = roofGrad;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-9.0, 22.5);
    ctx.lineTo(-9.0, -13.5);
    ctx.quadraticCurveTo(-9.0, -25.2, 0, -28.2);
    ctx.quadraticCurveTo(9.0, -25.2, 9.0, -13.5);
    ctx.lineTo(9.0, 22.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Indian Express Saffron + Royal Blue aerodynamic racing stripes
    ctx.fillStyle = '#f97316';
    ctx.fillRect(-8.8, -12.5, 2.2, 34);
    ctx.fillRect(6.6, -12.5, 2.2, 34);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(-6.6, -11.5, 1.2, 33);
    ctx.fillRect(5.4, -11.5, 1.2, 33);

    // Curved reflective driver cab windshield
    const glassG = ctx.createLinearGradient(0, -22.5, 0, -12.5);
    glassG.addColorStop(0, '#0f172a');
    glassG.addColorStop(0.5, '#1e3a8a');
    glassG.addColorStop(1, '#38bdf8');
    ctx.fillStyle = glassG;
    ctx.beginPath();
    ctx.moveTo(-6.6, -13.5);
    ctx.quadraticCurveTo(0, -23.5, 6.6, -13.5);
    ctx.lineTo(5.6, -11.0);
    ctx.quadraticCurveTo(0, -15.5, -5.6, -11.0);
    ctx.closePath();
    ctx.fill();

    // Rooftop AC Pod with 3D drop shadow
    ctx.fillStyle = 'rgba(15,23,42,0.45)';
    ctx.beginPath(); ctx.roundRect(-4.1, -7.2, 9.2, 7.2, 2); ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.roundRect(-4.5, -8.2, 9.0, 7.0, 2); ctx.fill(); ctx.stroke();

    // Rooftop Pantograph
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-5, 2.5); ctx.lineTo(5, 2.5);
    ctx.moveTo(-4, 7.5); ctx.lineTo(4, 7.5);
    ctx.moveTo(-3, 2.5); ctx.lineTo(0, 12.5); ctx.lineTo(3, 2.5);
    ctx.stroke();

    // Twin LED Nose Headlights
    ctx.fillStyle = '#fef9c3';
    ctx.shadowColor = '#fde047';
    ctx.shadowBlur = nightMode ? 16 : 7;
    ctx.beginPath();
    ctx.arc(-4.1, -21.8, 2.1, 0, Math.PI * 2);
    ctx.arc(4.1, -21.8, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  } else {
    const roofGrad = ctx.createLinearGradient(-8.8, 0, 8.8, 0);
    roofGrad.addColorStop(0, '#475569');
    roofGrad.addColorStop(0.22, '#f8fafc');
    roofGrad.addColorStop(0.5, '#ffffff');
    roofGrad.addColorStop(0.78, '#e2e8f0');
    roofGrad.addColorStop(1, '#334155');

    ctx.fillStyle = roofGrad;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.roundRect(-8.8, -22.5, 17.6, 45.0, 3.0);
    ctx.fill();
    ctx.stroke();

    // Saffron + Blue Roof-Edge Livery Stripes
    ctx.fillStyle = '#f97316';
    ctx.fillRect(-8.6, -21, 2.0, 42);
    ctx.fillRect(6.6, -21, 2.0, 42);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(-6.6, -20.5, 1.0, 41);
    ctx.fillRect(5.6, -20.5, 1.0, 41);

    // Twin 3D Rooftop AC Pods with drop shadows
    ctx.fillStyle = 'rgba(15,23,42,0.42)';
    ctx.beginPath();
    ctx.roundRect(-4.2, -14.2, 9.2, 10.2, 2);
    ctx.roundRect(-4.2, 5.8, 9.2, 10.2, 2);
    ctx.fill();

    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.roundRect(-4.6, -15.2, 9.2, 10.0, 2);
    ctx.roundRect(-4.6, 4.8, 9.2, 10.0, 2);
    ctx.fill();
    ctx.stroke();

    // Subtle metallic roof seam
    ctx.strokeStyle = 'rgba(15,23,42,0.22)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(0, -21); ctx.lineTo(0, 21);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

export function drawAirplane(ctx, x, y, angRad, scale = 1, altFrac = 0.5) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angRad);
  const s = scale * (0.95 + altFrac * 0.25);
  ctx.scale(s, s);

  ctx.save();
  ctx.translate(16 + altFrac * 20, 18 + altFrac * 22);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.moveTo(0, -24); ctx.lineTo(4, -6); ctx.lineTo(24, 6); ctx.lineTo(24, 11);
  ctx.lineTo(4, 4); ctx.lineTo(3, 18); ctx.lineTo(10, 23); ctx.lineTo(10, 26);
  ctx.lineTo(0, 23); ctx.lineTo(-10, 26); ctx.lineTo(-10, 23); ctx.lineTo(-3, 18);
  ctx.lineTo(-4, 4); ctx.lineTo(-24, 11); ctx.lineTo(-24, 6); ctx.lineTo(-4, -6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(0, -26);
  ctx.quadraticCurveTo(4.2, -20, 4, -7);
  ctx.lineTo(26, 6); ctx.lineTo(26, 11);
  ctx.lineTo(4, 4); ctx.lineTo(3.5, 18);
  ctx.lineTo(11, 23); ctx.lineTo(11, 26);
  ctx.lineTo(0, 23);
  ctx.lineTo(-11, 26); ctx.lineTo(-11, 23);
  ctx.lineTo(-3.5, 18); ctx.lineTo(-4, 4);
  ctx.lineTo(-26, 11); ctx.lineTo(-26, 6);
  ctx.lineTo(-4, -7);
  ctx.quadraticCurveTo(-4.2, -20, 0, -26);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0284c7';
  ctx.fillRect(-1.8, -16, 3.6, 36);
  ctx.restore();
}

// ==============================================================================
// 5. HOOK TITLE (Supports Custom Color + Custom Font Size + Premium Gradients)
// ==============================================================================
export function drawHookTitle(ctx, w, h, title, {
  gradKey = 'blue_gold',
  customColor = '',
  fontSize = 30,
  boxStyle = 'clean',
  yPct = 10,
  alpha = 1,
  popScale = 1
} = {}) {
  if (!title || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const fSize = Math.max(15, Math.min(48, Math.round((fontSize / 24) * (w * 0.068) * Math.max(0.5, Math.min(1.25, popScale)))));
  ctx.font = `900 ${fSize}px "Noto Sans Devanagari", "Inter", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const maxW = w * 0.88;
  const rawParagraphs = String(title).split(/\r?\n/);
  const lines = [];
  for (const para of rawParagraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let cur = '';
    for (const word of words) {
      const test = cur ? `${cur} ${word}` : word;
      if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = word; }
      else cur = test;
    }
    if (cur) lines.push(cur);
  }

  const lineH = fSize * 1.28;
  const totalH = lines.length * lineH;
  const boxW = Math.min(w - 24, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 30);
  const boxH = totalH + 18;
  const cx = w / 2;
  const cy = Math.max(boxH / 2 + 10, (yPct / 100) * h);

  if (boxStyle === 'frosted' || boxStyle === 'frosted_glass') {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    const bgG = ctx.createLinearGradient(cx - boxW / 2, cy - boxH / 2, cx + boxW / 2, cy + boxH / 2);
    bgG.addColorStop(0, 'rgba(10, 18, 38, 0.84)');
    bgG.addColorStop(1, 'rgba(5, 10, 24, 0.72)');
    ctx.fillStyle = bgG;
    ctx.beginPath();
    ctx.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, 18);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    const borderG = ctx.createLinearGradient(cx - boxW / 2, cy, cx + boxW / 2, cy);
    borderG.addColorStop(0, 'rgba(56, 189, 248, 0.65)');
    borderG.addColorStop(0.5, 'rgba(250, 204, 21, 0.75)');
    borderG.addColorStop(1, 'rgba(56, 189, 248, 0.65)');
    ctx.strokeStyle = borderG;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  } else if (boxStyle === 'minimal_pill' || boxStyle === 'ribbon') {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = 'rgba(4, 9, 22, 0.88)';
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, 999);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.stroke();
    ctx.restore();
  }

  let fillVal;
  if (customColor && customColor !== 'gradient') {
    fillVal = customColor;
  } else {
    const stops = HOOK_GRADIENTS[gradKey] || HOOK_GRADIENTS.blue_gold;
    const tg = ctx.createLinearGradient(cx - boxW * 0.45, cy - totalH / 2, cx + boxW * 0.45, cy + totalH / 2);
    tg.addColorStop(0, stops[0]);
    tg.addColorStop(0.5, stops[1]);
    tg.addColorStop(1, stops[2]);
    fillVal = tg;
  }

  lines.forEach((line, i) => {
    const ly = cy - totalH / 2 + lineH * (i + 0.5);
    ctx.lineWidth = Math.max(4, fSize * 0.22);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(2, 6, 18, 0.94)';
    ctx.strokeText(line, cx, ly);

    ctx.shadowColor = (customColor && customColor !== 'gradient') ? 'rgba(0,0,0,0.65)' : (gradKey === 'electric_blue' ? 'rgba(56,189,248,0.65)' : 'rgba(250,204,21,0.45)');
    ctx.shadowBlur = 14;
    ctx.fillStyle = fillVal;
    ctx.fillText(line, cx, ly);
    ctx.shadowBlur = 0;
  });
  ctx.restore();
}

// ==============================================================================
// 6. STOP BANNERS & PROMO BILLBOARDS (Smooth Viewport Fade-In)
// ==============================================================================
export function drawHighwayStopBoard(ctx, x, y, name, color = 'green', passed = false, alpha = 1) {
  if (!name || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.font = '800 12px "Noto Sans Devanagari", "Inter", sans-serif';
  const tw = ctx.measureText(name).width;
  const bw = Math.max(66, tw + 20), bh = 25;
  const bg = color === 'blue' ? '#1d4ed8' : (color === 'gold' ? '#b45309' : '#047857');

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-bw * 0.24, 0); ctx.lineTo(-bw * 0.24, -14);
  ctx.moveTo(bw * 0.24, 0); ctx.lineTo(bw * 0.24, -14);
  ctx.stroke();

  ctx.fillStyle = bg;
  ctx.strokeStyle = passed ? '#facc15' : '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(-bw / 2, -14 - bh, bw, bh, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 0, -14 - bh / 2 + 1);
  ctx.restore();
}

export function drawPromoBillboard(ctx, x, y, text, accent = '#facc15', alpha = 1) {
  if (!text || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.font = '800 12px "Noto Sans Devanagari", "Inter", sans-serif';
  const tw = ctx.measureText(text).width;
  const bw = Math.max(82, tw + 24), bh = 28;

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(0, -16);
  ctx.stroke();

  ctx.shadowColor = accent;
  ctx.shadowBlur = 10;
  ctx.fillStyle = 'rgba(15,23,42,0.92)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-bw / 2, -16 - bh, bw, bh, 8);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#fef08a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, -16 - bh / 2 + 1);
  ctx.restore();
}

// ==============================================================================
// 7. DRAGGABLE CIRCLE LOGO
// ==============================================================================
export function drawDraggableCircleLogo(ctx, w, h, brand, logoImg) {
  const mode = brand.mode || brand.watermarkMode || 'logo_text';
  if (mode === 'none') return null;

  const size = Math.max(18, Math.min(84, brand.size || brand.logoSize || 40));
  const cx = Math.max(size / 2 + 6, Math.min(w - size / 2 - 6, ((brand.xPct ?? brand.logoX ?? 24) / 100) * w));
  const cy = Math.max(size / 2 + 6, Math.min(h - size / 2 - 6, ((brand.yPct ?? brand.logoY ?? 88) / 100) * h));
  const opacity = Math.max(0.08, Math.min(1, brand.opacity ?? 0.65));

  ctx.save();
  ctx.globalAlpha = opacity;

  let hitW = size, hitH = size;
  let hitX = cx - size / 2, hitY = cy - size / 2;

  if ((mode === 'logo_only' || (mode === 'logo_text' || (mode === 'logo_text' || mode === 'logo_and_text'))) && logoImg && logoImg.naturalWidth > 0) {
    const r = size / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    const sc = Math.max(size / logoImg.naturalWidth, size / logoImg.naturalHeight);
    ctx.drawImage(logoImg, cx - (logoImg.naturalWidth * sc) / 2, cy - (logoImg.naturalHeight * sc) / 2, logoImg.naturalWidth * sc, logoImg.naturalHeight * sc);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  } else if (mode === 'logo_only') {
    const text = brand.display_name || brand.display_name || brand.name || 'Jaunpur Ki Life';
    ctx.font = '800 11px "Inter", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width;
    hitW = tw + 16; hitH = 22;
    hitX = cx - hitW / 2; hitY = cy - hitH / 2;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
    ctx.beginPath();
    ctx.roundRect(hitX, hitY, hitW, hitH, 999);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, cx, cy + 0.5);
  }

  if ((mode === 'logo_text' || (mode === 'logo_text' || mode === 'logo_and_text'))) {
    const text = brand.display_name || brand.display_name || brand.name || 'Jaunpur Ki Life';
    ctx.font = '800 11px "Inter", sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.85)'; ctx.shadowBlur = 5;
    ctx.fillStyle = '#ffffff';
    const tx = cx + size / 2 + 7;
    ctx.fillText(text, tx, cy);
    hitW = size + 10 + ctx.measureText(text).width;
  }

  ctx.restore();
  return { x: hitX, y: hitY, w: hitW, h: hitH };
}

// ==============================================================================
// 8. SCREENSHOT-STYLE ROUTE PROGRESS HUD (Optional Title, Start/End Pins, Draggable!)
// ==============================================================================
export function drawLiveHud(ctx, w, h, kmDone, totalKm, timeLabel, totalCost, frac, routeMode = 'road', hudCfg = {}, milestones = []) {
  if (hudCfg.enabled === false) return null;

  const pad = 12;
  const bw = w - pad * 2;
  const showTitle = hudCfg.showTitle !== false && Boolean(hudCfg.title);
  const showTime = hudCfg.showTime === true;
  const showCost = hudCfg.showCost === true;
  const showBg = hudCfg.showBg !== false;
  const titleFontSize = Math.max(12, Math.min(28, hudCfg.titleFontSize || 16));
  const titleColor = hudCfg.titleColor || '#facc15';

  const bh = (showTitle ? (titleFontSize + 20) : 14) + 46 + ((showTime || showCost) ? 16 : 0);
  const bx = pad;
  const by = Math.max(8, Math.min(h - bh - 8, ((hudCfg.yPct ?? 3) / 100) * h));

  ctx.save();
  if (showBg) {
    ctx.fillStyle = 'rgba(7, 13, 28, 0.86)';
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 14);
    ctx.fill();
    ctx.stroke();
  }

  let cursorY = by + 12;

  // Optional Customizable Header Title (Color + Font Size)
  if (showTitle) {
    ctx.font = `900 ${titleFontSize}px "Noto Sans Devanagari", "Inter", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.strokeText(hudCfg.title, bx + bw / 2, cursorY, bw - 20);
    const htg = ctx.createLinearGradient(bx + 24, cursorY, bx + bw - 24, cursorY);
    htg.addColorStop(0, '#fef08a');
    htg.addColorStop(0.5, titleColor || '#facc15');
    htg.addColorStop(1, '#7dd3fc');
    ctx.shadowColor = 'rgba(250, 204, 21, 0.35)';
    ctx.shadowBlur = 8;
    ctx.fillStyle = htg;
    ctx.fillText(hudCfg.title, bx + bw / 2, cursorY, bw - 20);
    ctx.shadowBlur = 0;
    cursorY += titleFontSize + 14;
  } else {
    cursorY += 4;
  }

  // Progress Track with Green Start Pin -> Moving Vehicle -> Red End Pin
  const barX = bx + 26;
  const barW = bw - 52;
  const barY = cursorY + 12;
  const clampedFrac = Math.max(0, Math.min(1, frac));
  const fillW = barW * clampedFrac;

  // Unfilled dashed highway track
  ctx.strokeStyle = 'rgba(148,163,184,0.45)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(barX, barY);
  ctx.lineTo(barX + barW, barY);
  ctx.stroke();

  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(barX + fillW, barY);
  ctx.lineTo(barX + barW, barY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Filled vibrant green progress bar
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(barX, barY);
  ctx.lineTo(barX + Math.max(4, fillW), barY);
  ctx.stroke();

  // Left Green Teardrop Start Pin & Right Red Teardrop End Pin
  const drawMiniPin = (px, py, col) => {
    ctx.save();
    ctx.translate(px, py);
    ctx.fillStyle = col;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.bezierCurveTo(-6, -5, -7, -14, 0, -14);
    ctx.bezierCurveTo(7, -14, 6, -5, 0, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -9, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  // Subtle 3.5px Milestone Dots for Intermediate Stage Junctions ONLY
  if (Array.isArray(milestones) && milestones.length) {
    milestones.forEach((m) => {
      const df = Number(m?.frac);
      if (!Number.isFinite(df) || df <= 0.025 || df >= 0.975) return;
      const mx = barX + barW * df;
      const crossed = clampedFrac >= df;
      const rDot = 3.5;
      ctx.save();
      if (crossed) {
        ctx.shadowColor = '#facc15';
        ctx.shadowBlur = 7;
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.3;
      } else {
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
        ctx.lineWidth = 1.3;
      }
      ctx.beginPath();
      ctx.arc(mx, barY, rDot, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });
  }

  drawMiniPin(barX, barY - 2, '#22c55e');
  drawMiniPin(barX + barW, barY - 2, '#ef4444');

  // Moving Right-Facing White Vehicle Icon on Progress Bar
  const vx = barX + fillW;
  ctx.save();
  ctx.translate(vx, barY - 5);
  if (routeMode === 'flight') {
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('✈️', 0, -2);
  } else if (routeMode === 'train') {
    // Sleek mini white/orange side-profile train facing right
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-12, -6, 22, 9, 3);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f97316';
    ctx.fillRect(-11, -1, 20, 2.2);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(3, -5, 5, 3);
  } else {
    // Sleek white side-profile car facing right (matching screenshot!)
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-11, 2); ctx.lineTo(-10, -3); ctx.lineTo(-5, -7);
    ctx.lineTo(4, -7); ctx.lineTo(9, -2); ctx.lineTo(12, -1);
    ctx.lineTo(12, 3); ctx.lineTo(-11, 3); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-4, -5.5, 7, 3);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-6, 3.5, 2.4, 0, Math.PI * 2);
    ctx.arc(6.5, 3.5, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Distance Labels Below Bar: 0 | Live km | Total km
  const numY = barY + 17;
  ctx.font = '900 12px "Inter", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#86efac';
  ctx.fillText('0', barX - 4, numY);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText(`${Math.round(kmDone)} km`, bx + bw / 2, numY);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#fde047';
  ctx.fillText(`${Math.round(totalKm)} km`, barX + barW + 4, numY);

  // Optional Time & Cost row (only if user enables checkboxes)
  if (showTime || showCost) {
    const extraY = numY + 16;
    const totalMins = parseTimeToMinutes(timeLabel);
    const liveTime = totalMins > 0 ? formatMinutesLive(totalMins * clampedFrac) : (timeLabel || '');
    const liveCost = Math.round((Number(totalCost) || 0) * clampedFrac);
    ctx.font = '800 11px "Inter", sans-serif';
    ctx.textAlign = 'center';
    const parts = [];
    if (showTime && liveTime) parts.push(`⏱️ ${liveTime}`);
    if (showCost && totalCost > 0) parts.push(`💰 ₹${liveCost}`);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(parts.join('   •   '), bx + bw / 2, extraY);
  }

  ctx.restore();
  return { x: bx, y: by, w: bw, h: bh };
}

// ==============================================================================
// 9. CUSTOM TIMELINE ANIMATED OVERLAYS (Counters & Text — Draggable Anywhere!)
// ==============================================================================
export function drawCustomOverlays(ctx, w, h, overlays, currentSec) {
  const rects = [];
  if (!Array.isArray(overlays) || !overlays.length) return rects;

  for (const ov of overlays) {
    if (ov.enabled === false) continue;
    const t0 = Number(ov.startSec) || 0;
    const t1 = Number(ov.endSec) || 9999;
    if (currentSec < t0 || currentSec > t1) continue;

    const span = Math.max(0.01, t1 - t0);
    const u = Math.max(0, Math.min(1, (currentSec - t0) / span));

    let displayStr = '';
    if (ov.type === 'counter') {
      const sv = Number(ov.startVal) || 0;
      const ev = Number(ov.endVal) || 0;
      const val = sv + (ev - sv) * u;
      const dec = Math.max(0, Math.min(2, Number(ov.decimals) || 0));
      const formatted = dec > 0 ? val.toFixed(dec) : String(Math.round(val));
      displayStr = `${ov.prefix || ''}${formatted}${ov.suffix || ''}`;
    } else {
      displayStr = ov.text || 'Custom Text';
    }

    const fSize = Math.max(12, Math.min(48, Number(ov.fontSize) || 20));
    const cx = Math.max(20, Math.min(w - 20, ((ov.xPct ?? 50) / 100) * w));
    const cy = Math.max(20, Math.min(h - 20, ((ov.yPct ?? 24) / 100) * h));

    ctx.save();
    // Smooth 0.25s fade in & out
    const fadeIn = Math.min(1, (currentSec - t0) / 0.22);
    const fadeOut = Math.min(1, (t1 - currentSec) / 0.22);
    ctx.globalAlpha = Math.max(0.05, Math.min(fadeIn, fadeOut));

    ctx.font = `900 ${fSize}px "Noto Sans Devanagari", "Inter", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(displayStr).width;
    const padX = 14, padY = 8;
    const bw = tw + padX * 2;
    const bh = fSize + padY * 2;

    if (ov.showBg !== false) {
      ctx.fillStyle = 'rgba(7, 13, 28, 0.84)';
      ctx.strokeStyle = ov.color || '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, 10);
      ctx.fill();
      ctx.stroke();
    }

    ctx.lineWidth = Math.max(3, fSize * 0.16);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(2, 6, 18, 0.92)';
    ctx.strokeText(displayStr, cx, cy + 1);
    ctx.fillStyle = ov.color || '#facc15';
    ctx.fillText(displayStr, cx, cy + 1);
    ctx.restore();

    rects.push({ id: ov.id, x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh });
  }
  return rects;
}

export function drawActiveZoneBadge(ctx, w, zoneName) {
  if (!zoneName) return;
  ctx.save();
  ctx.font = '800 11px "Noto Sans Devanagari", "Inter", sans-serif';
  const label = `📍 ${zoneName}`;
  const bw = ctx.measureText(label).width + 20;
  ctx.fillStyle = 'rgba(7, 13, 28, 0.84)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect((w - bw) / 2, 104, bw, 22, 999);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e0f2fe';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, 115);
  ctx.restore();
}

export function drawMinimalEnding(ctx, w, h, totalKm, timeLabel, totalCost, ctaText, alpha = 1, summaryCfg = {}) {
  if (alpha <= 0.01) return null;
  ctx.save();
  ctx.globalAlpha = alpha;
  const bw = w - 28, bh = 74, bx = 14;
  const rawY = Number.isFinite(Number(summaryCfg?.yPct)) ? (Number(summaryCfg.yPct) / 100) * h : (h - bh - 18);
  const by = Math.max(8, Math.min(h - bh - 8, rawY));
  ctx.fillStyle = 'rgba(7, 13, 28, 0.9)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 16);
  ctx.fill();
  ctx.stroke();

  const customTxt = String(summaryCfg?.customSummary || '').trim();
  const showKm = summaryCfg?.showKm !== false;
  const showTime = summaryCfg?.showTime !== false;
  const showCost = summaryCfg?.showCost !== false;
  const stats = customTxt || [
    showKm ? `${Math.round(totalKm)} km` : '',
    showTime ? timeLabel : '',
    (showCost && totalCost > 0) ? `₹${Math.round(totalCost)}` : ''
  ].filter(Boolean).join('  •  ');

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 15px "Noto Sans Devanagari", "Inter", sans-serif';
  ctx.textAlign = 'center';
  if (stats) ctx.fillText(stats, w / 2, by + 26, bw - 20);

  ctx.fillStyle = '#facc15';
  ctx.font = '800 13px "Noto Sans Devanagari", "Inter", sans-serif';
  ctx.fillText(ctaText || 'अगला रूट कौन सा? 👇 कमेंट करें', w / 2, stats ? (by + 53) : (by + 40), bw - 20);
  ctx.restore();
  return { x: bx, y: by, w: bw, h: bh };
}


// ==============================================================================
// 10. REAL-TIME DIRECTIONAL SUNLIGHT ENGINE (North/South Bearing-Aware!)
//     - Computes sun direction (East at Sunrise -> Overhead -> West at Sunset -> Colorful Night)
//     - Returns { isNight, darkness, warmth } so vehicles & shops auto-light at dusk/night
// ==============================================================================
export function computeSolarState(hourFloat) {
  const h = ((hourFloat % 24) + 24) % 24;
  // Sunrise: 5.5 -> 9.0 (East = 90 deg)
  // Midday:  9.0 -> 16.0 (Overhead)
  // Sunset: 16.0 -> 19.0 (West = 270 deg)
  // Night:  19.0 -> 5.5 (Darkness + colorful lights + headlights)
  let darkness = 0;
  let warmth = 0;
  let sunAzimuthDeg = 90; // 90 = East, 270 = West
  let rayAlpha = 0;

  if (h >= 5.5 && h < 9.0) {
    const t = (h - 5.5) / 3.5; // 0 at 5:30am -> 1 at 9:00am
    darkness = Math.max(0, (1 - t * 2.2) * 0.45);
    warmth = Math.sin(t * Math.PI) * 0.85;
    sunAzimuthDeg = 90; // East
    rayAlpha = Math.sin(t * Math.PI) * 0.42;
  } else if (h >= 9.0 && h < 16.0) {
    darkness = 0;
    warmth = 0.08;
    sunAzimuthDeg = 90 + ((h - 9.0) / 7.0) * 180; // East -> South -> West
    rayAlpha = 0.12;
  } else if (h >= 16.0 && h < 19.25) {
    const t = (h - 16.0) / 3.25; // 0 at 4:00pm -> 1 at 7:15pm
    warmth = Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.95;
    darkness = t > 0.55 ? ((t - 0.55) / 0.45) * 0.54 : 0;
    sunAzimuthDeg = 270; // West
    rayAlpha = Math.sin(t * Math.PI) * 0.48;
  } else {
    // Full Night (7:15 PM to 5:30 AM)
    darkness = 0.54;
    warmth = 0;
    rayAlpha = 0;
  }
  return { hour: h, darkness, warmth, sunAzimuthDeg, rayAlpha, isNight: darkness >= 0.28 };
}

let _nightMaskCv = null;

export function drawDirectionalSunlight(ctx, w, h, hourFloat, mapBearingDeg = 0, headlight = null) {
  const solar = computeSolarState(hourFloat);

  // 1. Directional Sunbeams from true East (morning) or West (evening) relative to camera bearing!
  if (solar.rayAlpha > 0.02) {
    const screenRad = ((solar.sunAzimuthDeg - mapBearingDeg - 90) * Math.PI) / 180;
    const sunX = w * 0.5 + Math.cos(screenRad) * (Math.max(w, h) * 0.65);
    const sunY = h * 0.5 + Math.sin(screenRad) * (Math.max(w, h) * 0.65);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const g = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, Math.max(w, h) * 1.05);
    if (solar.warmth > 0.35) {
      g.addColorStop(0, `rgba(255, 220, 120, ${solar.rayAlpha * 1.15})`);
      g.addColorStop(0.4, `rgba(251, 146, 60, ${solar.rayAlpha * 0.65})`);
      g.addColorStop(1, 'rgba(251, 146, 60, 0)');
    } else {
      g.addColorStop(0, `rgba(255, 252, 230, ${solar.rayAlpha})`);
      g.addColorStop(1, 'rgba(255, 252, 230, 0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // 2. Evening / Night atmospheric grading WITH REAL HEADLIGHT GROUND ILLUMINATION CUTOUT!
  if (solar.darkness > 0.01) {
    if (headlight && Number.isFinite(headlight.x) && Number.isFinite(headlight.y) && typeof document !== 'undefined') {
      if (!_nightMaskCv) _nightMaskCv = document.createElement('canvas');
      if (_nightMaskCv.width !== Math.round(w) || _nightMaskCv.height !== Math.round(h)) {
        _nightMaskCv.width = Math.max(1, Math.round(w));
        _nightMaskCv.height = Math.max(1, Math.round(h));
      }
      const mctx = _nightMaskCv.getContext('2d');
      mctx.clearRect(0, 0, _nightMaskCv.width, _nightMaskCv.height);
      mctx.globalCompositeOperation = 'source-over';
      mctx.fillStyle = `rgba(4, 11, 30, ${Math.min(0.68, solar.darkness + 0.08)})`;
      mctx.fillRect(0, 0, _nightMaskCv.width, _nightMaskCv.height);

      // Literally ERASE the dark night tint along the headlight cone so the real road & terrain shine brightly!
      const sc = headlight.scale || 1;
      const beamLen = (headlight.isTrain ? 235 : 195) * sc;
      const spread = (headlight.isTrain ? 88 : 74) * sc;
      const frontY = (headlight.isTrain ? -22 : -18) * sc;

      mctx.save();
      mctx.translate(headlight.x, headlight.y);
      mctx.rotate(headlight.angRad || 0);
      mctx.globalCompositeOperation = 'destination-out';

      const cutG = mctx.createLinearGradient(0, frontY, 0, frontY - beamLen);
      cutG.addColorStop(0, 'rgba(0,0,0,1)');
      cutG.addColorStop(0.58, 'rgba(0,0,0,0.92)');
      cutG.addColorStop(1, 'rgba(0,0,0,0)');
      mctx.fillStyle = cutG;
      mctx.beginPath();
      mctx.moveTo(-10 * sc, frontY);
      mctx.lineTo(-spread, frontY - beamLen);
      mctx.lineTo(spread, frontY - beamLen);
      mctx.lineTo(10 * sc, frontY);
      mctx.closePath();
      mctx.fill();

      // Soft lit halo directly around the vehicle
      const haloG = mctx.createRadialGradient(0, 0, 4, 0, 0, 48 * sc);
      haloG.addColorStop(0, 'rgba(0,0,0,0.75)');
      haloG.addColorStop(1, 'rgba(0,0,0,0)');
      mctx.fillStyle = haloG;
      mctx.beginPath();
      mctx.arc(0, 0, 48 * sc, 0, Math.PI * 2);
      mctx.fill();
      mctx.restore();

      ctx.drawImage(_nightMaskCv, 0, 0, w, h);

      // Subtle warm golden road-surface reflection inside the illuminated cone
      ctx.save();
      ctx.translate(headlight.x, headlight.y);
      ctx.rotate(headlight.angRad || 0);
      ctx.globalCompositeOperation = 'screen';
      const warmG = ctx.createLinearGradient(0, frontY, 0, frontY - beamLen * 0.9);
      warmG.addColorStop(0, 'rgba(255, 248, 200, 0.36)');
      warmG.addColorStop(0.45, 'rgba(254, 240, 138, 0.16)');
      warmG.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = warmG;
      ctx.beginPath();
      ctx.moveTo(-8 * sc, frontY);
      ctx.lineTo(-spread * 0.85, frontY - beamLen * 0.9);
      ctx.lineTo(spread * 0.85, frontY - beamLen * 0.9);
      ctx.lineTo(8 * sc, frontY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      ctx.save();
      ctx.fillStyle = `rgba(4, 11, 30, ${solar.darkness})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }
  return solar;
}

// ==============================================================================
// 11. LIVE MOVING-NEEDLE ANALOG CLOCK + DIGITAL hh:mm AM/PM WIDGET (Draggable!)
// ==============================================================================
export function formatClockAmPm(totalMinutes) {
  const mDay = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(mDay / 60);
  const mins = mDay % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : (h24 % 12);
  return `${String(h12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${ampm}`;
}

export function drawLiveClock(ctx, w, h, totalMinutes, clockCfg = {}) {
  if (!clockCfg || clockCfg.enabled === false) return null;
  const style = clockCfg.style || 'both';
  const sc = Math.max(0.5, Math.min(1.8, Number(clockCfg.scale) || 1.0));
  const margin = Math.round(36 * sc);
  const cx = Math.max(margin, Math.min(w - margin, ((clockCfg.xPct ?? 84) / 100) * w));
  const cy = Math.max(margin, Math.min(h - margin, ((clockCfg.yPct ?? 20) / 100) * h));
  const mDay = ((totalMinutes % 1440) + 1440) % 1440;
  const h24 = mDay / 60;
  const mins = mDay % 60;
  const digitalStr = formatClockAmPm(totalMinutes);
  const isNight = h24 >= 19 || h24 < 5.75;
  const isGolden = (h24 >= 5.75 && h24 < 8.5) || (h24 >= 16.5 && h24 < 19);
  const rimCol = isNight ? '#38bdf8' : (isGolden ? '#fb923c' : '#facc15');

  ctx.save();
  let hitX = cx - 36, hitY = cy - 36, hitW = 72, hitH = 72;

  if (style === 'both' || style === 'analog') {
    const r = Math.round(28 * sc);
    // Dial background
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = 'rgba(7, 13, 28, 0.88)';
    ctx.strokeStyle = rimCol;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 12 hour ticks
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const major = i % 3 === 0;
      const r1 = r - (major ? 7 : 4.5);
      const r2 = r - 2;
      ctx.strokeStyle = major ? '#f8fafc' : 'rgba(148,163,184,0.65)';
      ctx.lineWidth = major ? 1.8 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }

    // Hour Needle (smoothly sweeps with minutes!)
    const hAng = (((h24 % 12) / 12) * Math.PI * 2) - Math.PI / 2;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(hAng) * (r * 0.52), cy + Math.sin(hAng) * (r * 0.52));
    ctx.stroke();

    // Minute Needle (smoothly sweeps!)
    const mAng = ((mins / 60) * Math.PI * 2) - Math.PI / 2;
    ctx.strokeStyle = rimCol;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(mAng) * (r * 0.76), cy + Math.sin(mAng) * (r * 0.76));
    ctx.stroke();

    // Center hub
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.8, 0, Math.PI * 2);
    ctx.fill();

    hitX = cx - r - 6; hitY = cy - r - 6; hitW = (r + 6) * 2; hitH = (r + 6) * 2;
  }

  if (style === 'both' || style === 'digital') {
    const dy = style === 'both' ? cy + Math.round(38 * sc) : cy;
    const fz = Math.max(9, Math.round(12 * sc));
    ctx.font = `900 ${fz}px "Inter", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(digitalStr).width;
    const bw = tw + Math.round(16 * sc), bh = Math.round(21 * sc);
    ctx.fillStyle = 'rgba(7, 13, 28, 0.88)';
    ctx.strokeStyle = rimCol;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, dy - bh / 2, bw, bh, 999);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(digitalStr, cx, dy + 0.5);

    if (style === 'digital') {
      hitX = cx - bw / 2; hitY = dy - bh / 2; hitW = bw; hitH = bh;
    } else {
      hitH += 26;
    }
  }

  ctx.restore();
  return { x: hitX, y: hitY, w: hitW, h: hitH };
}

// ==============================================================================
// 12. 3D ROADSIDE SPONSOR SHOP + GLOWING STOREFRONT SIGNBOARD (Promo Spotlight!)
// ==============================================================================
export function draw3DRoadsideShop(ctx, x, y, shop, { scale = 1, isNight = false, isSpotlight = false, sec = 0 } = {}) {
  if (!shop || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const col = shop.color || '#facc15';
  const s = scale * (isSpotlight ? 1.38 : 1.0);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  // 1. Spotlight / Evening colorful ground glow
  if (isSpotlight || isNight) {
    const pulse = 1 + Math.sin(sec * 5) * 0.08;
    const g = ctx.createRadialGradient(0, -8, 4, 0, -8, 52 * pulse);
    g.addColorStop(0, col);
    g.addColorStop(0.45, isNight ? 'rgba(250,204,21,0.32)' : 'rgba(250,204,21,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = isSpotlight ? 0.85 : 0.55;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, -4, 48 * pulse, 24 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Ground Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.48)';
  ctx.beginPath();
  ctx.ellipse(3, 3, 28, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. 3D Isometric Shop Building (Front Wall + Right Side Wall + Roof)
  // Front wall
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.rect(-20, -24, 30, 24);
  ctx.fill();
  ctx.stroke();

  // Right 3D extruded wall (darker shaded)
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(10, -24);
  ctx.lineTo(22, -31);
  ctx.lineTo(22, -7);
  ctx.lineTo(10, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Slanted 3D Roof Slab
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(-22, -24);
  ctx.lineTo(-10, -32);
  ctx.lineTo(24, -32);
  ctx.lineTo(12, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 4. Striped Shop Awning (Dukaan Canopy!)
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 === 0 ? col : '#ffffff';
    ctx.fillRect(-20 + i * 6, -24, 6, 7);
  }
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(-20, -24, 30, 7);

  // 5. Warm Lit Shopfront Window & Doorway
  ctx.fillStyle = isNight || isSpotlight ? '#fef08a' : '#38bdf8';
  ctx.fillRect(-16, -14, 12, 9);
  ctx.strokeStyle = '#0f172a';
  ctx.strokeRect(-16, -14, 12, 9);

  ctx.fillStyle = '#334155';
  ctx.fillRect(-1, -14, 8, 14);

  // 6. Glowing Rooftop Shop Signboard with Sponsor Name & Offer!
  const title = shop.name || 'Sponsor Shop';
  const offer = shop.offer || '';
  ctx.font = '900 12px "Noto Sans Devanagari", "Inter", sans-serif';
  const tw = ctx.measureText(title).width;
  const bw = Math.max(82, tw + 24);
  const bh = offer ? 38 : 24;
  const by = -38 - bh;

  // Signboard poles
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-10, -30); ctx.lineTo(-10, by + bh);
  ctx.moveTo(10, -30); ctx.lineTo(10, by + bh);
  ctx.stroke();

  ctx.shadowColor = col;
  ctx.shadowBlur = isSpotlight ? 18 : 10;
  ctx.fillStyle = 'rgba(7, 13, 28, 0.94)';
  ctx.strokeStyle = col;
  ctx.lineWidth = isSpotlight ? 2.4 : 1.8;
  ctx.beginPath();
  ctx.roundRect(-bw / 2, by, bw, bh, 8);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 0, by + (offer ? 13 : bh / 2 + 1));

  if (offer) {
    ctx.font = '800 10px "Noto Sans Devanagari", "Inter", sans-serif';
    ctx.fillStyle = col;
    ctx.fillText(offer, 0, by + 28);
  }

  if (isSpotlight) {
    drawBouncingSpotlightArrow(ctx, 0, by - 18, sec);
  }

  ctx.restore();
}

function drawBouncingSpotlightArrow(ctx, x, y, sec = 0) {
  const bounce = Math.abs(Math.sin((sec || 0) * 6.2)) * 11;
  const ay = y - bounce;
  ctx.save();
  ctx.translate(x, ay);
  ctx.shadowColor = '#facc15';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 12);
  ctx.lineTo(-11, -5);
  ctx.lineTo(-4.5, -5);
  ctx.lineTo(-4.5, -16);
  ctx.lineTo(4.5, -16);
  ctx.lineTo(4.5, -5);
  ctx.lineTo(11, -5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}



// ==============================================================================
// 13. DRAGGABLE LIVE STAT CHIPS (💰 Cost & 📍 KM — Drag Anywhere on Preview!)
// ==============================================================================
export function drawStatChip(ctx, w, h, emoji, valueText, cfg = {}, fallbackAccent = '#facc15') {
  if (!cfg || cfg.enabled === false) return null;
  const label = `${emoji} ${valueText}`;
  const accent = cfg.color || fallbackAccent;
  const fz = Math.max(10, Math.min(28, Number(cfg.fontSize) || 16));
  const showBg = cfg.showBg !== false;
  const cx = Math.max(46, Math.min(w - 46, ((cfg.xPct ?? 20) / 100) * w));
  const cy = Math.max(24, Math.min(h - 24, ((cfg.yPct ?? 20) / 100) * h));

  ctx.save();
  ctx.font = `900 ${fz}px "Inter", "Noto Sans Devanagari", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(label).width;
  const bw = tw + 22, bh = fz + 14;

  if (showBg) {
    ctx.shadowColor = 'rgba(0,0,0,0.68)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = 'rgba(7, 13, 28, 0.88)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, 999);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, cx, cy + 0.5);
  } else {
    // Crisp 3D Floating Shadow Text (No Box!)
    ctx.lineWidth = Math.max(3.5, fz * 0.22);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(2, 6, 18, 0.94)';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 10;
    ctx.strokeText(label, cx, cy + 0.5);
    ctx.fillStyle = accent;
    ctx.fillText(label, cx, cy + 0.5);
  }

  ctx.restore();
  return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
}


// ==============================================================================
// 14. SHORT EXPLOSIVE CELEBRATION BURSTS (1.6s — Confetti, Balloons, Gold Sparkles)
//     Deterministic physics -> identical in Live Preview & 30/60 FPS MP4 Export!
// ==============================================================================
export function drawCelebrationBurst(ctx, x, y, elapsedSec, type = 'confetti', intensity = 'med') {
  if (!type || type === 'none' || elapsedSec < 0 || elapsedSec > 1.75) return;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;

  const mult = intensity === 'mega' ? 2.1 : (intensity === 'high' ? 1.45 : (intensity === 'low' ? 0.65 : 1.0));
  const count = Math.round((type === 'balloons' ? 14 : 34) * mult);
  const t = elapsedSec / 1.75; // 0 -> 1
  const alpha = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);
  const colors = ['#facc15', '#38bdf8', '#22c55e', '#f43f5e', '#a855f7', '#fb923c', '#ffffff'];

  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;

  // Initial explosive flash ring (first 0.32s)
  if (elapsedSec < 0.32) {
    const f = elapsedSec / 0.32;
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = Math.max(1, (1 - f) * 5 * mult);
    ctx.globalAlpha = (1 - f) * 0.85;
    ctx.beginPath();
    ctx.arc(0, 0, 12 + f * 75 * mult, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = alpha;
  }

  for (let i = 0; i < count; i++) {
    // Deterministic pseudo-random per particle
    const seed = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    const r1 = seed - Math.floor(seed);
    const seed2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
    const r2 = seed2 - Math.floor(seed2);
    const col = colors[i % colors.length];

    if (type === 'balloons') {
      const spreadX = (r1 - 0.5) * 140 * mult;
      const riseY = -(elapsedSec * (95 + r2 * 95) * mult) - 10;
      const sway = Math.sin(elapsedSec * 6 + i) * 8;
      const bx = spreadX * Math.min(1, elapsedSec * 2.2) + sway;
      const by = riseY;
      const br = (7 + r2 * 5) * (intensity === 'mega' ? 1.25 : 1);

      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx, by + br);
      ctx.lineTo(bx - sway * 0.4, by + br + 14);
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(bx, by, br * 0.82, br, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(bx - br * 0.25, by - br * 0.3, br * 0.22, br * 0.35, -0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'sparkles') {
      const ang = (i / count) * Math.PI * 2 + r1 * 0.5;
      const spd = (70 + r2 * 130) * mult;
      const dist = spd * elapsedSec * (1 - elapsedSec * 0.35);
      const px = Math.cos(ang) * dist;
      const py = Math.sin(ang) * dist + 45 * elapsedSec * elapsedSec;
      const sz = (3.5 + r1 * 4.5) * (1 - t * 0.5);
      ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#38bdf8';
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(px, py, sz, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Explosive Confetti ribbons!
      const ang = -Math.PI / 2 + (r1 - 0.5) * Math.PI * 1.75;
      const spd = (95 + r2 * 145) * mult;
      const px = Math.cos(ang) * spd * elapsedSec;
      const py = Math.sin(ang) * spd * elapsedSec + 125 * elapsedSec * elapsedSec;
      const rot = elapsedSec * (6 + r1 * 10);
      const rw = (5 + r2 * 5) * (intensity === 'mega' ? 1.2 : 1);
      const rh = rw * 0.55;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.fillStyle = col;
      ctx.fillRect(-rw / 2, -rh / 2, rw, rh);
      ctx.restore();
    }
  }
  ctx.restore();
}

// 3D Floating Promo Media Pin (like Start/End Pin with gentle 3D hover + custom Image/Video/Offer!)
export function draw3DPromoPin(ctx, x, y, shop, { scale = 1, isSpotlight = false, sec = 0, w = 360 } = {}) {
  const col = shop.color || '#facc15';
  const r = (isSpotlight ? 28 : 21) * scale;
  drawRadarPin(ctx, x, y, r, shop.name || 'Sponsor', col, shop.mediaEl || null, 1, sec, '', w, {
    photoZoom: shop.photoZoom || 1.0,
    boldCreative: isSpotlight,
    showSurveillance: true
  });
  if (shop.offer) {
    ctx.save();
    ctx.translate(x, y - r * 2.75);
    ctx.font = `900 ${isSpotlight ? 13 : 11}px "Noto Sans Devanagari", "Inter", sans-serif`;
    const tw = ctx.measureText(shop.offer).width;
    const bw = tw + 18, bh = 22;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 999);
    ctx.fill();
    ctx.fillStyle = '#0b1220';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shop.offer, 0, 1);
    ctx.restore();
  }
  if (isSpotlight) {
    const topY = shop.offer ? (y - r * 2.75 - 24) : (y - r * 2.35 - 14);
    drawBouncingSpotlightArrow(ctx, x, topY, sec);
  }
}


// ==============================================================================
// 15. ANIMATED WALKING HUMAN (🚶 Walk Mode) + STRAIGHT FOOTPATH + HALT WAIT BADGE
// ==============================================================================
export function drawWalkFootpath(ctx, map, coords, progress = 1) {
  if (!coords || coords.length < 2) return;
  const pts = coords.map((c) => map.project(c)).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (pts.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.setLineDash([7, 7]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();

  const endIdx = Math.max(1, Math.floor((pts.length - 1) * Math.min(1, progress)));
  ctx.setLineDash([]);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i <= endIdx; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
  ctx.restore();
}

export function drawWalkingHuman(ctx, x, y, angRad, scale = 1, sec = 0, tiltDeg = 50) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angRad);
  ctx.scale(scale, scale);

  const stride = Math.sin(sec * 11) * 6;
  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 11, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Animated stepping feet
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(-4.5, -stride, 3.2, 5.2, 0, 0, Math.PI * 2);
  ctx.ellipse(4.5, stride, 3.2, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Swinging arms + Shoulders (bright jacket)
  ctx.fillStyle = '#f97316';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(-10, -5, 20, 10, 5);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(0, -1, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hair cap
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(0, 0.5, 5.6, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.fill();

  ctx.restore();
}

export function drawHaltBadge(ctx, w, h, text, prog = 0.5) {
  if (!text) return;
  const p = Math.max(0, Math.min(1, Number.isFinite(prog) ? prog : 0.5));
  let scale = 1;
  let alpha = 1;
  if (p < 0.2) {
    const t = p / 0.2;
    scale = 0.55 + 0.45 * easeOutBack(t);
    alpha = Math.min(1, t / 0.75);
  } else if (p > 0.8) {
    const t = (p - 0.8) / 0.2;
    scale = 1 - 0.45 * easeInOutCubic(t);
    alpha = Math.max(0, 1 - t);
  }
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  const cx = w / 2;
  const cy = h * 0.48;
  const ribbonH = Math.max(66, Math.round(h * 0.095));

  // Subtle dark theatrical vignette behind ribbon
  ctx.fillStyle = 'rgba(3, 7, 18, 0.42)';
  ctx.fillRect(0, 0, w, h);

  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);

  // Full-width cinematic ribbon banner with golden borders
  const grad = ctx.createLinearGradient(0, cy - ribbonH / 2, w, cy + ribbonH / 2);
  grad.addColorStop(0, 'rgba(6, 12, 28, 0.94)');
  grad.addColorStop(0.5, 'rgba(15, 23, 42, 0.97)');
  grad.addColorStop(1, 'rgba(6, 12, 28, 0.94)');
  ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = grad;
  ctx.fillRect(0, cy - ribbonH / 2, w, ribbonH);
  ctx.shadowBlur = 0;

  // Golden top & bottom cinematic accent rules
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, cy - ribbonH / 2, w, 2.5);
  ctx.fillRect(0, cy + ribbonH / 2 - 2.5, w, 2.5);

  // Bold ribbon title text
  const fontSize = Math.max(15, Math.min(20, Math.round(w * 0.044)));
  ctx.font = `900 ${fontSize}px "Noto Sans Devanagari", "Inter", sans-serif`;
  ctx.fillStyle = '#fef08a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(250, 204, 21, 0.35)';
  ctx.shadowBlur = 10;
  ctx.fillText(text, cx, cy + 1, w - 28);
  ctx.restore();
}


// ==============================================================================
// 16. CENTER FAST-FORWARD HALT CLOCK + MINI WAYPOINT DOTS (Intro/Outro)
// ==============================================================================
export function drawCenterHaltClock(ctx, w, h, fromMins, toMins, prog, label = '') {
  const p = Math.max(0, Math.min(1, prog));
  let scale = 1.0;
  let alpha = 1.0;
  if (p < 0.2) {
    const t = p / 0.2;
    scale = 0.4 + 0.6 * easeOutBack(t);
    alpha = Math.min(1, t / 0.75);
  } else if (p > 0.8) {
    const t = (p - 0.8) / 0.2;
    scale = 1.0 - 0.6 * easeInOutCubic(t);
    alpha = Math.max(0, 1 - t);
  }
  if (alpha <= 0.01) return;

  // Fast spin concentrated in the 20%–80% center hold window
  const spinNorm = p <= 0.2 ? 0 : p >= 0.8 ? 1 : (p - 0.2) / 0.6;
  const curMins = fromMins + (toMins - fromMins) * easeInOutCubic(spinNorm);
  const mDay = ((curMins % 1440) + 1440) % 1440;
  const h24 = mDay / 60;
  const mins = mDay % 60;
  const digitalStr = formatClockAmPm(curMins);
  const cx = w / 2, cy = h * 0.48;
  const r = Math.round(Math.min(w, h) * 0.155);

  ctx.save();
  ctx.globalAlpha = alpha;

  // Smooth dim backdrop so center clock commands 100% focus!
  ctx.fillStyle = 'rgba(4, 9, 22, 0.72)';
  ctx.fillRect(0, 0, w, h);

  // Zoom-in / Zoom-out transform around center clock
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);

  // Outer radial golden glow
  const glow = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 2.1);
  glow.addColorStop(0, 'rgba(250, 204, 21, 0.35)');
  glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 2.1, 0, Math.PI * 2);
  ctx.fill();

  // Big Center Analog Clock Dial
  ctx.shadowColor = '#facc15';
  ctx.shadowBlur = 22;
  ctx.fillStyle = 'rgba(7, 13, 28, 0.94)';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const major = i % 3 === 0;
    ctx.strokeStyle = major ? '#ffffff' : 'rgba(148,163,184,0.65)';
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - (major ? 12 : 7)), cy + Math.sin(a) * (r - (major ? 12 : 7)));
    ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
    ctx.stroke();
  }

  // Rapidly Spinning Hour & Minute Needles!
  const hAng = (((h24 % 12) / 12) * Math.PI * 2) - Math.PI / 2;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(hAng) * (r * 0.54), cy + Math.sin(hAng) * (r * 0.54));
  ctx.stroke();

  const mAng = ((mins / 60) * Math.PI * 2) - Math.PI / 2;
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3.0;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(mAng) * (r * 0.80), cy + Math.sin(mAng) * (r * 0.80));
  ctx.stroke();

  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Digital Live Time + Wait Label below big clock
  ctx.font = '900 18px "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(digitalStr, cx, cy + r + 24);

  if (label) {
    ctx.font = '800 13px "Noto Sans Devanagari", "Inter", sans-serif';
    ctx.fillStyle = '#fde047';
    ctx.fillText(label, cx, cy + r + 48);
  }
  ctx.restore();
}

export function drawMiniWaypointDot(ctx, x, y, color = '#facc15') {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  ctx.fillStyle = color;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(x, y, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}


// ==============================================================================
// 17. PICTURE-IN-PICTURE (PiP) IMAGE LAYER RENDERER (Draggable & Resizable!)
// ==============================================================================
export function drawPipLayers(ctx, w, h, pips, currentSec) {
  const rects = [];
  if (!Array.isArray(pips) || !pips.length) return rects;
  for (const p of pips) {
    if (p.enabled === false || !p.imgEl || !p.imgEl.naturalWidth) continue;
    const t0 = Number(p.startSec) || 0;
    const t1 = Number(p.endSec) || 9999;
    if (currentSec < t0 || currentSec > t1) continue;

    const fadeIn = Math.min(1, (currentSec - t0) / 0.22);
    const fadeOut = Math.min(1, (t1 - currentSec) / 0.22);
    const alpha = Math.max(0.05, Math.min(fadeIn, fadeOut));

    const pw = Math.round(Math.max(48, Math.min(w * 0.82, ((p.sizePct || 36) / 100) * w)));
    const ar = p.imgEl.naturalHeight / Math.max(1, p.imgEl.naturalWidth);
    const ph = Math.round(pw * Math.min(1.6, Math.max(0.45, ar)));
    const cx = Math.max(pw / 2 + 8, Math.min(w - pw / 2 - 8, ((p.xPct ?? 72) / 100) * w));
    const cy = Math.max(ph / 2 + 8, Math.min(h - ph / 2 - 8, ((p.yPct ?? 36) / 100) * h));
    const x = cx - pw / 2, y = cy - ph / 2;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0,0,0,0.72)';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.roundRect(x, y, pw, ph, 12);
    ctx.save();
    ctx.clip();
    ctx.drawImage(p.imgEl, x, y, pw, ph);
    ctx.restore();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = p.borderColor || '#f59e0b';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    rects.push({ id: p.id, x, y, w: pw, h: ph });
  }
  return rects;
}
