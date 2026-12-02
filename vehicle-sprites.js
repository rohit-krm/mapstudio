(function () {
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawBrakeGlow(c, leftX, rightX, rearY, width, isBraking) {
    if (!isBraking) return;
    c.save();
    c.shadowColor = '#ff1e1e';
    c.shadowBlur = 16;
    c.fillStyle = '#ff2a2a';
    c.fillRect(leftX, rearY, width, 3.4);
    c.fillRect(rightX, rearY, width, 3.4);

    const rearGlow = c.createRadialGradient(0, rearY + 6, 1, 0, rearY + 6, 22);
    rearGlow.addColorStop(0, 'rgba(239, 68, 68, 0.78)');
    rearGlow.addColorStop(1, 'rgba(239, 68, 68, 0)');
    c.fillStyle = rearGlow;
    c.beginPath();
    c.arc(0, rearY + 6, 22, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  // 2.5D Isometric Car: Extrudes rear bumper, side skirts & raised roof cabin as 3D Tilt increases
  function drawCarSprite(c, opts) {
    const { phase, isMoving, isBraking, isNight, steerAngle = 0, pitch = 45 } = opts;
    const tiltFactor = Math.max(0, Math.min(1, pitch / 65)); // 0 (flat 2D) -> 1 (deep 3D tilt)
    const bodyHeightZ = tiltFactor * 7.5; // Apparent 3D vertical height of car body
    const roofHeightZ = tiltFactor * 5.0; // Extra height of passenger cabin roof
    const tiltSquash = 1 - tiltFactor * 0.16;

    const vibX = isMoving ? Math.sin(phase * 14) * 0.2 : 0;
    const bodyShiftX = steerAngle * 4.5;

    c.save();
    c.scale(1, tiltSquash);
    c.translate(vibX, 0);

    // 1. Headlight Beams on Ground
    const beamLen = isNight ? -94 : -58;
    const beamSpread = isNight ? 28 : 18;
    const beamAlpha = isNight ? 0.85 : 0.48;
    const beamGrad = c.createLinearGradient(0, -21, 0, beamLen);
    beamGrad.addColorStop(0, `rgba(254, 249, 195, ${beamAlpha})`);
    beamGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    c.fillStyle = beamGrad;
    c.beginPath();
    c.moveTo(-8 + steerAngle * 4, -21);
    c.lineTo(-beamSpread + steerAngle * 18, beamLen);
    c.lineTo(beamSpread + steerAngle * 18, beamLen);
    c.lineTo(8 + steerAngle * 4, -21);
    c.closePath();
    c.fill();

    // 2. Ground Contact Drop Shadow
    c.fillStyle = 'rgba(0, 0, 0, 0.52)';
    roundRect(c, -11.5 - bodyShiftX * 0.4, -20 + tiltFactor * 3, 23, 44, 7);
    c.fill();

    // 3. Front Steering Wheels + Rear Wheels with Rolling Treads
    const treadY = (phase * 14) % 6;
    const wheels = [
      { x: -11, y: -11, front: true },
      { x: 11, y: -11, front: true },
      { x: -11, y: 11, front: false },
      { x: 11, y: 11, front: false }
    ];

    wheels.forEach((w) => {
      c.save();
      c.translate(w.x, w.y);
      if (w.front) c.rotate(steerAngle * 0.65);
      c.fillStyle = '#090d16';
      roundRect(c, -2.3, -4.8, 4.6, 9.6, 1.8);
      c.fill();
      c.fillStyle = '#64748b';
      c.fillRect(-1.5, -3.5 + treadY, 3, 1.5);
      c.restore();
    });

    // 4. 3D Lower Chassis Skirt & Rear Bumper Depth (visible when tilted)
    if (bodyHeightZ > 0.5) {
      c.fillStyle = '#64748b';
      roundRect(c, -10.5 + bodyShiftX * 0.7, -21 + bodyHeightZ * 0.35, 21, 42, 6.5);
      c.fill();
      c.strokeStyle = '#334155';
      c.lineWidth = 1;
      c.stroke();
    }

    // Shift upper body upward in screen-Y to create true 3D elevation
    c.translate(bodyShiftX, -bodyHeightZ * 0.55);

    // Side Mirrors
    c.fillStyle = '#e2e8f0';
    roundRect(c, -13.2, -9, 3.6, 2.6, 1);
    c.fill();
    roundRect(c, 9.6, -9, 3.6, 2.6, 1);
    c.fill();

    // Main Upper Body Shell
    const bodyGrad = c.createLinearGradient(-10, -21, 10, 21);
    bodyGrad.addColorStop(0, '#ffffff');
    bodyGrad.addColorStop(0.55, '#f1f5f9');
    bodyGrad.addColorStop(1, '#cbd5e1');
    c.fillStyle = bodyGrad;
    roundRect(c, -10.5, -21, 21, 42, 6.5);
    c.fill();
    c.lineWidth = 1.2;
    c.strokeStyle = '#475569';
    c.stroke();

    // Headlights
    c.fillStyle = '#fef08a';
    c.fillRect(-8.5, -20.8, 4.5, 2.2);
    c.fillRect(4, -20.8, 4.5, 2.2);

    // Rear Brake Lights on Rear Bumper Face
    drawBrakeGlow(c, -9, 4, 18.4, 5, isBraking);

    // 5. Elevated 3D Cabin Greenhouse (Windshields + Raised Roof)
    c.save();
    c.translate(bodyShiftX * 0.35, -roofHeightZ * 0.55);

    // Front Windshield (sloped)
    c.fillStyle = '#0f172a';
    c.beginPath();
    c.moveTo(-8.2, -11.5);
    c.lineTo(8.2, -11.5);
    c.lineTo(7, -4);
    c.lineTo(-7, -4);
    c.closePath();
    c.fill();

    // Rear Glass (sloped)
    c.beginPath();
    c.moveTo(-7, 9.5);
    c.lineTo(7, 9.5);
    c.lineTo(8.2, 16);
    c.lineTo(-8.2, 16);
    c.closePath();
    c.fill();

    // Side Windows
    c.fillStyle = '#1e293b';
    c.fillRect(-8.6, -9, 1.5, 22);
    c.fillRect(7.1, -9, 1.5, 22);

    // Roof Panel + Sunroof
    c.fillStyle = '#f8fafc';
    roundRect(c, -7.2, -4, 14.4, 13.5, 2.8);
    c.fill();
    c.strokeStyle = '#94a3b8';
    c.lineWidth = 0.9;
    c.stroke();

    c.fillStyle = '#0f172a';
    roundRect(c, -5, -2, 10, 5.5, 1.5);
    c.fill();

    c.restore();
    c.restore();
  }

  // 2.5D Isometric Touring Bus with Tall 3D Sidewall, AC Pods & Steering Front Wheels
  function drawBusSprite(c, opts) {
    const { phase, isMoving, isBraking, isNight, steerAngle = 0, pitch = 45 } = opts;
    const tiltFactor = Math.max(0, Math.min(1, pitch / 65));
    const busHeightZ = tiltFactor * 11; // Buses are taller in 3D!
    const tiltSquash = 1 - tiltFactor * 0.16;

    const vibX = isMoving ? Math.sin(phase * 12) * 0.2 : 0;
    const bodyRoll = steerAngle * 5.5;

    c.save();
    c.scale(1, tiltSquash);
    c.translate(vibX, 0);

    // Headlight Beams
    const beamLen = isNight ? -106 : -68;
    const beamSpread = isNight ? 32 : 22;
    const beamAlpha = isNight ? 0.85 : 0.48;
    const beamGrad = c.createLinearGradient(0, -32, 0, beamLen);
    beamGrad.addColorStop(0, `rgba(254, 249, 195, ${beamAlpha})`);
    beamGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    c.fillStyle = beamGrad;
    c.beginPath();
    c.moveTo(-10 + steerAngle * 5, -32);
    c.lineTo(-beamSpread + steerAngle * 20, beamLen);
    c.lineTo(beamSpread + steerAngle * 20, beamLen);
    c.lineTo(10 + steerAngle * 5, -32);
    c.closePath();
    c.fill();

    // Ground Shadow
    c.fillStyle = 'rgba(0, 0, 0, 0.52)';
    roundRect(c, -13.5 - bodyRoll * 0.4, -31 + tiltFactor * 4, 27, 66, 6.5);
    c.fill();

    // 6 Wheels
    const treadY = (phase * 14) % 5;
    const wheels = [
      { x: -12.6, y: -19, front: true },
      { x: 12.6, y: -19, front: true },
      { x: -12.6, y: 15, front: false },
      { x: 12.6, y: 15, front: false },
      { x: -12.6, y: 24, front: false },
      { x: 12.6, y: 24, front: false }
    ];

    wheels.forEach((w) => {
      c.save();
      c.translate(w.x, w.y);
      if (w.front) c.rotate(steerAngle * 0.6);
      c.fillStyle = '#090d16';
      roundRect(c, -2.3, -4.4, 4.6, 8.8, 1.6);
      c.fill();
      c.fillStyle = '#64748b';
      c.fillRect(-1.5, -3.2 + treadY, 3, 1.4);
      c.restore();
    });

    // 3D Lower Body & Rear Wall Extrusion
    if (busHeightZ > 0.5) {
      c.fillStyle = '#475569';
      roundRect(c, -12.5 + bodyRoll * 0.7, -32 + busHeightZ * 0.35, 25, 64, 6);
      c.fill();
    }

    // Elevate Roof Deck in 3D
    c.translate(bodyRoll, -busHeightZ * 0.55);

    c.fillStyle = '#f8fafc';
    roundRect(c, -12.5, -32, 25, 64, 6);
    c.fill();
    c.lineWidth = 1.4;
    c.strokeStyle = '#334155';
    c.stroke();

    // Side Touring Stripes
    c.fillStyle = '#f97316';
    c.fillRect(-12, -22, 2.5, 48);
    c.fillRect(9.5, -22, 2.5, 48);

    // Front Panoramic Windshield
    c.fillStyle = '#0f172a';
    roundRect(c, -10.5, -29.5, 21, 7.5, 2.5);
    c.fill();

    // Raised 3D Roof AC Pods
    c.save();
    c.translate(0, -tiltFactor * 2.2);
    c.fillStyle = '#cbd5e1';
    roundRect(c, -7, -14, 14, 13, 2.5);
    c.fill();
    roundRect(c, -7, 6, 14, 13, 2.5);
    c.fill();
    c.restore();

    // Rear Window
    c.fillStyle = '#0f172a';
    roundRect(c, -9.5, 26, 19, 3.5, 1.5);
    c.fill();

    // Headlights
    c.fillStyle = '#fef08a';
    c.fillRect(-10.5, -31.8, 5, 2);
    c.fillRect(5.5, -31.8, 5, 2);

    // Brake Lights
    drawBrakeGlow(c, -11, 5.5, 29.8, 5.5, isBraking);
    c.restore();
  }

  function drawTrainSprite(c, opts) {
    const { phase, isNight, pitch = 45 } = opts;
    const tiltFactor = Math.max(0, Math.min(1, pitch / 65));
    const trainHeightZ = tiltFactor * 9.5;
    const tiltSquash = 1 - tiltFactor * 0.16;

    c.save();
    c.scale(1, tiltSquash);

    const beamLen = isNight ? -115 : -72;
    const beamAlpha = isNight ? 0.85 : 0.48;
    const grad = c.createLinearGradient(0, -36, 0, beamLen);
    grad.addColorStop(0, `rgba(224, 242, 254, ${beamAlpha})`);
    grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(-6, -36);
    c.lineTo(-22, beamLen);
    c.lineTo(22, beamLen);
    c.lineTo(6, -36);
    c.closePath();
    c.fill();

    if (trainHeightZ > 0.5) {
      c.fillStyle = '#1e293b';
      roundRect(c, -9.5, -36 + trainHeightZ * 0.35, 19, 72, 7.5);
      c.fill();
    }

    c.translate(0, -trainHeightZ * 0.5);

    c.fillStyle = '#f8fafc';
    roundRect(c, -9.5, -36, 19, 72, 7.5);
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = '#0284c7';
    c.stroke();

    c.fillStyle = '#0284c7';
    c.fillRect(-9, -25, 3, 56);
    c.fillRect(6, -25, 3, 56);

    c.fillStyle = '#0f172a';
    roundRect(c, -6.5, -31, 13, 6.5, 3);
    c.fill();

    const pulse = Math.sin(phase * 4) * 1;
    c.fillStyle = '#94a3b8';
    roundRect(c, -5, -15, 10, 12, 2);
    c.fill();
    roundRect(c, -5, 9, 10, 15, 2);
    c.fill();

    c.strokeStyle = '#38bdf8';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-6, 2 + pulse);
    c.lineTo(6, 2 + pulse);
    c.stroke();
    c.restore();
  }

  function drawBikeSprite(c, opts) {
    const { phase, isMoving, isBraking, isNight, steerAngle = 0, pitch = 45 } = opts;
    const tiltFactor = Math.max(0, Math.min(1, pitch / 65));
    const lean = steerAngle * 0.45 + (isMoving ? Math.sin(phase * 6) * 0.03 : 0);

    c.save();
    c.scale(1, 1 - tiltFactor * 0.14);
    c.rotate(lean);

    const beamLen = isNight ? -85 : -54;
    const beamAlpha = isNight ? 0.85 : 0.52;
    const beamGrad = c.createLinearGradient(0, -21, 0, beamLen);
    beamGrad.addColorStop(0, `rgba(254, 249, 195, ${beamAlpha})`);
    beamGrad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    c.fillStyle = beamGrad;
    c.beginPath();
    c.moveTo(-4, -21);
    c.lineTo(-20, beamLen);
    c.lineTo(20, beamLen);
    c.lineTo(4, -21);
    c.closePath();
    c.fill();

    c.fillStyle = 'rgba(0, 0, 0, 0.46)';
    roundRect(c, -6, -18 + tiltFactor * 2, 14, 38, 6);
    c.fill();

    const treadY = (phase * 16) % 7;
    c.fillStyle = '#090d16';
    roundRect(c, -3.4, -21, 6.8, 11, 2.5);
    c.fill();
    roundRect(c, -3.4, 10, 6.8, 11, 2.5);
    c.fill();

    c.fillStyle = '#64748b';
    c.fillRect(-2.4, -20 + treadY, 4.8, 1.6);
    c.fillRect(-2.4, 11 + treadY, 4.8, 1.6);

    c.translate(0, -tiltFactor * 3.5);

    c.strokeStyle = '#cbd5e1';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-12, -9);
    c.lineTo(12, -9);
    c.stroke();

    c.fillStyle = '#f97316';
    roundRect(c, -6, -13, 12, 24, 5);
    c.fill();
    c.strokeStyle = '#9a3412';
    c.lineWidth = 1.2;
    c.stroke();

    c.fillStyle = '#1e293b';
    roundRect(c, -9.5, -4, 19, 11, 5);
    c.fill();

    c.strokeStyle = '#334155';
    c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(-8, -2);
    c.lineTo(-10.5, -9);
    c.moveTo(8, -2);
    c.lineTo(10.5, -9);
    c.stroke();

    c.beginPath();
    c.arc(0, -tiltFactor * 1.5, 6.2, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    c.strokeStyle = '#0f172a';
    c.lineWidth = 1.5;
    c.stroke();

    c.beginPath();
    c.arc(0, -1.5 - tiltFactor * 1.5, 5, Math.PI * 1.15, Math.PI * 1.85);
    c.strokeStyle = '#0284c7';
    c.lineWidth = 2.5;
    c.stroke();

    if (isBraking) {
      c.save();
      c.shadowColor = '#ff1e1e';
      c.shadowBlur = 14;
      c.fillStyle = '#ff2a2a';
      c.fillRect(-3, 19.2, 6, 2.8);
      c.restore();
    }
    c.restore();
  }

  function drawPlaneSprite(c, opts) {
    const { altitude = 0.5, steerAngle = 0 } = opts;
    const scale = 1 + altitude * 0.42;
    const shadowOffsetX = 18 + altitude * 48;
    const shadowOffsetY = 18 + altitude * 48;
    const shadowAlpha = Math.max(0.14, 0.36 - altitude * 0.18);

    c.save();
    c.translate(shadowOffsetX, shadowOffsetY);
    c.scale(0.85, 0.85);
    c.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
    c.beginPath();
    c.moveTo(0, -24);
    c.lineTo(28, 7);
    c.lineTo(28, 11);
    c.lineTo(0, 3);
    c.lineTo(-28, 11);
    c.lineTo(-28, 7);
    c.closePath();
    c.fill();
    c.restore();

    c.save();
    c.scale(scale, scale);
    c.rotate(steerAngle * 0.35);

    c.fillStyle = '#e2e8f0';
    c.beginPath();
    c.moveTo(0, -11);
    c.lineTo(30, 7);
    c.lineTo(30, 11);
    c.lineTo(0, 3);
    c.lineTo(-30, 11);
    c.lineTo(-30, 7);
    c.closePath();
    c.fill();
    c.strokeStyle = '#94a3b8';
    c.lineWidth = 1;
    c.stroke();

    c.fillStyle = '#475569';
    roundRect(c, -14, -2, 4, 8, 1.5);
    c.fill();
    roundRect(c, 10, -2, 4, 8, 1.5);
    c.fill();

    c.fillStyle = '#cbd5e1';
    c.beginPath();
    c.moveTo(0, 15);
    c.lineTo(11, 24);
    c.lineTo(0, 21);
    c.lineTo(-11, 24);
    c.closePath();
    c.fill();

    c.fillStyle = '#ffffff';
    roundRect(c, -4, -26, 8, 50, 4);
    c.fill();
    c.strokeStyle = '#64748b';
    c.lineWidth = 1;
    c.stroke();

    c.fillStyle = '#0284c7';
    roundRect(c, -2.4, -22, 4.8, 4.5, 1.8);
    c.fill();

    c.fillStyle = '#ef4444';
    c.beginPath();
    c.arc(-29.5, 8.5, 1.5, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#22c55e';
    c.beginPath();
    c.arc(29.5, 8.5, 1.5, 0, Math.PI * 2);
    c.fill();

    c.restore();
  }

  window.VehicleSprites = {
    drawCarSprite,
    drawBusSprite,
    drawTrainSprite,
    drawBikeSprite,
    drawPlaneSprite
  };
})();
