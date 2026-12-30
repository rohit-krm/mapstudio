// Unified High-Res 3D GLB Engine for MapStudio Pro (Phase 1 Upgrade)
// Uses 1 single shared 512x512 WebGLRenderer (cuts WebGL contexts from 4 down to 2),
// 3-point studio lighting + rim light + soft contact shadow, and full GPU .dispose() cleanup.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const RENDER_SIZE = 512;

export function disposeObject3D(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry && typeof obj.geometry.dispose === 'function') {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        const texKeys = [
          'map', 'normalMap', 'roughnessMap', 'metalnessMap',
          'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'envMap'
        ];
        for (const k of texKeys) {
          if (m[k] && typeof m[k].dispose === 'function') {
            m[k].dispose();
          }
        }
        if (typeof m.dispose === 'function') m.dispose();
      }
    }
  });
}

function createContactShadowMesh(radius = 1.15) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0.85
  });
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = -1;
  return mesh;
}

function createStudioScene(withContactShadow = true) {
  const scene = new THREE.Scene();
  // 1. Soft sky/ground fill
  scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.35));
  // 2. Warm key light
  const keyLight = new THREE.DirectionalLight(0xfffaf0, 2.15);
  keyLight.position.set(3.5, 6.5, 4.5);
  scene.add(keyLight);
  // 3. Cool back rim light for crisp 3D edge separation against satellite map
  const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.95);
  rimLight.position.set(-4.0, 3.2, -5.0);
  scene.add(rimLight);

  let shadowMesh = null;
  if (withContactShadow) {
    shadowMesh = createContactShadowMesh(1.1);
    shadowMesh.position.y = -0.85;
    scene.add(shadowMesh);
  }
  return { scene, shadowMesh };
}

function normalizeModelIntoWrapper(model, targetMaxDim, shadowMesh = null) {
  const wrapper = new THREE.Group();
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const normScale = targetMaxDim / maxDim;

  model.scale.setScalar(normScale);
  model.position.sub(center.multiplyScalar(normScale));
  wrapper.add(model);

  if (shadowMesh) {
    const halfH = (size.y * normScale) * 0.5;
    shadowMesh.position.y = -halfH - 0.03;
    const footprint = Math.max(0.75, Math.min(1.35, Math.max(size.x, size.z) * normScale * 0.62));
    shadowMesh.scale.set(footprint, footprint, 1);
  }
  return wrapper;
}


function createDefault3DSUV() {
  const root = new THREE.Group();
  const wheels = [];
  const headlights = [];
  const taillights = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.22,
    metalness: 0.36
  });
  const silverTrimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.28,
    metalness: 0.65
  });
  const skirtMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
    metalness: 0.2
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.1,
    metalness: 0.82
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f19,
    roughness: 0.85,
    metalness: 0.08
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.22,
    metalness: 0.85
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xfff5cc),
    emissiveIntensity: 0.2,
    roughness: 0.15
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: new THREE.Color(0xff1e1e),
    emissiveIntensity: 0.2,
    roughness: 0.2
  });
  headlights.push(headMat);
  taillights.push(tailMat);

  // 1. Lower dark chassis skirt & bumpers (front = -Z, rear = +Z)
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.16, 2.08), skirtMat);
  skirt.position.set(0, 0.22, 0);
  root.add(skirt);

  // 2. Main glossy pearl-white SUV body shell
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.34, 2.02), bodyMat);
  lowerBody.position.set(0, 0.44, 0);
  root.add(lowerBody);

  // Subtle sculpted hood slope at front (-Z)
  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.10, 0.66), bodyMat);
  hood.position.set(0, 0.62, -0.62);
  hood.rotation.x = 0.09;
  root.add(hood);

  // Front mesh grille + chrome accent bar
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.05), skirtMat);
  grille.position.set(0, 0.42, -1.015);
  root.add(grille);
  const chromeBar = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.035, 0.06), silverTrimMat);
  chromeBar.position.set(0, 0.45, -1.02);
  root.add(chromeBar);

  // 3. Upper SUV cabin & beveled roof
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.34, 1.18), bodyMat);
  cabin.position.set(0, 0.76, 0.14);
  root.add(cabin);

  // Panoramic dark sunroof panel on top
  const sunroof = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.03, 0.72), glassMat);
  sunroof.position.set(0, 0.935, 0.12);
  root.add(sunroof);

  // Twin sleek roof rails
  [-0.38, 0.38].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 1.02), silverTrimMat);
    rail.position.set(rx, 0.95, 0.14);
    root.add(rail);
  });

  // 4. Dark tinted windshield, rear glass & side windows (clearly visible in 3D side view!)
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.28, 0.06), glassMat);
  windshield.position.set(0, 0.75, -0.45);
  windshield.rotation.x = -0.34;
  root.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.26, 0.05), glassMat);
  rearGlass.position.set(0, 0.75, 0.73);
  rearGlass.rotation.x = 0.22;
  root.add(rearGlass);

  // Side windows (left & right — front & rear panes)
  [-0.455, 0.455].forEach((sx) => {
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.23, 0.98), glassMat);
    sideWin.position.set(sx, 0.76, 0.14);
    root.add(sideWin);
    // B-pillar divider for realistic SUV profile
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.07), skirtMat);
    pillar.position.set(sx, 0.76, 0.02);
    root.add(pillar);
  });

  // Side wing mirrors
  [-0.57, 0.57].forEach((mx) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.09), bodyMat);
    mirror.position.set(mx, 0.65, -0.32);
    root.add(mirror);
  });

  // 5. Four 3D Wheels + Alloy Rims + Dark Wheel Arches
  const wheelPositions = [
    [-0.54, 0.22, -0.62],
    [0.54, 0.22, -0.62],
    [-0.54, 0.22, 0.62],
    [0.54, 0.22, 0.62]
  ];
  const tireGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.16, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.175, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const archGeo = new THREE.BoxGeometry(0.12, 0.24, 0.52);

  wheelPositions.forEach(([wx, wy, wz]) => {
    const wGroup = new THREE.Group();
    wGroup.position.set(wx, wy, wz);
    wGroup.add(new THREE.Mesh(tireGeo, tireMat));
    wGroup.add(new THREE.Mesh(rimGeo, rimMat));
    root.add(wGroup);
    wheels.push(wGroup);

    const arch = new THREE.Mesh(archGeo, skirtMat);
    arch.position.set(wx * 0.94, 0.31, wz);
    root.add(arch);
  });

  // 6. Glowing Front LED Headlights (-Z) & Rear Crimson Taillights (+Z)
  [-0.36, 0.36].forEach((lx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.10, 0.05), headMat);
    hl.position.set(lx, 0.48, -1.015);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.10, 0.05), tailMat);
    tl.position.set(lx, 0.49, 1.015);
    root.add(tl);
  });

  return { root, wheels, lights: { headlights, taillights } };
}


function createProceduralSedan() {
  const root = new THREE.Group();
  const wheels = [], headlights = [], taillights = [];
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, metalness: 0.45 });
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6, metalness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0b1222, roughness: 0.08, metalness: 0.85 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0b0f19, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.85 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(0xfff5cc), emissiveIntensity: 0.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: new THREE.Color(0xff1e1e), emissiveIntensity: 0.2 });
  headlights.push(headMat); taillights.push(tailMat);

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.28, 2.18), bodyMat);
  chassis.position.set(0, 0.34, 0);
  root.add(chassis);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.03, 0.10, 2.22), skirtMat);
  skirt.position.set(0, 0.19, 0);
  root.add(skirt);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.28, 1.02), bodyMat);
  cabin.position.set(0, 0.60, 0.05);
  root.add(cabin);

  const frontWind = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.24, 0.06), glassMat);
  frontWind.position.set(0, 0.59, -0.47); frontWind.rotation.x = -0.45;
  root.add(frontWind);

  const rearWind = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.24, 0.06), glassMat);
  rearWind.position.set(0, 0.59, 0.56); rearWind.rotation.x = 0.42;
  root.add(rearWind);

  [-0.425, 0.425].forEach((sx) => {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.20, 0.84), glassMat);
    sw.position.set(sx, 0.60, 0.05);
    root.add(sw);
  });

  const tireGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.14, 16); tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.155, 10); rimGeo.rotateZ(Math.PI / 2);
  [[-0.51, 0.19, -0.66], [0.51, 0.19, -0.66], [-0.51, 0.19, 0.66], [0.51, 0.19, 0.66]].forEach(([x, y, z]) => {
    const wg = new THREE.Group(); wg.position.set(x, y, z);
    wg.add(new THREE.Mesh(tireGeo, tireMat)); wg.add(new THREE.Mesh(rimGeo, rimMat));
    root.add(wg); wheels.push(wg);
  });

  [-0.34, 0.34].forEach((lx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.05), headMat);
    hl.position.set(lx, 0.38, -1.09); root.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.05), tailMat);
    tl.position.set(lx, 0.39, 1.09); root.add(tl);
  });

  return { root, wheels, rotors: [], tailRotors: [], strobes: [], lights: { headlights, taillights } };
}

function createProceduralAuto() {
  // Iconic Indian Yellow-Green 3D Auto-Rickshaw
  const root = new THREE.Group();
  const wheels = [], headlights = [], taillights = [];
  const greenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.32, metalness: 0.25 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.18 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.12, metalness: 0.75 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.88 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(0xfff5cc), emissiveIntensity: 0.25 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: new THREE.Color(0xff1e1e), emissiveIntensity: 0.2 });
  headlights.push(headMat); taillights.push(tailMat);

  const lower = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.44, 1.55), greenMat);
  lower.position.set(0, 0.38, 0.05);
  root.add(lower);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.42), greenMat);
  nose.position.set(0, 0.37, -0.78);
  root.add(nose);

  const band = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.12, 1.57), yellowMat);
  band.position.set(0, 0.56, 0.05);
  root.add(band);

  // Yellow canopy roof + pillars
  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.16, 1.48), yellowMat);
  roof.position.set(0, 1.04, 0.02);
  root.add(roof);

  const wind = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.42, 0.06), glassMat);
  wind.position.set(0, 0.80, -0.68); wind.rotation.x = -0.18;
  root.add(wind);

  [[-0.41, 0.80, 0.70], [0.41, 0.80, 0.70], [-0.41, 0.80, -0.58], [0.41, 0.80, -0.58]].forEach(([px, py, pz]) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.06), darkMat);
    p.position.set(px, py, pz); root.add(p);
  });

  // 3 Wheels: 1 front center, 2 rear
  const tireGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.13, 14); tireGeo.rotateZ(Math.PI / 2);
  [[0, 0.17, -0.74], [-0.46, 0.17, 0.54], [0.46, 0.17, 0.54]].forEach(([x, y, z]) => {
    const wg = new THREE.Group(); wg.position.set(x, y, z);
    wg.add(new THREE.Mesh(tireGeo, tireMat));
    root.add(wg); wheels.push(wg);
  });

  // Center front round headlight + twin rear taillights
  const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 12), headMat);
  hl.rotation.x = Math.PI / 2; hl.position.set(0, 0.46, -0.99);
  root.add(hl);
  [-0.32, 0.32].forEach((lx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.05), tailMat);
    tl.position.set(lx, 0.42, 0.83); root.add(tl);
  });

  return { root, wheels, rotors: [], tailRotors: [], strobes: [], lights: { headlights, taillights } };
}

function createProceduralTrain(variant = 'express', isEngine = true) {
  const root = new THREE.Group();
  const headlights = [], taillights = [];
  const palette = variant === 'vande_bharat'
    ? { body: 0xf8fafc, stripe: 0x2563eb, accent: 0xf97316, roof: 0xe2e8f0 }
    : variant === 'metro'
      ? { body: 0xcbd5e1, stripe: 0x06b6d4, accent: 0x0f172a, roof: 0x94a3b8 }
      : { body: 0x1d4ed8, stripe: 0xdc2626, accent: 0xf8fafc, roof: 0x64748b };

  const bodyMat = new THREE.MeshStandardMaterial({ color: palette.body, roughness: 0.28, metalness: 0.4 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: palette.stripe, roughness: 0.32, metalness: 0.3 });
  const roofMat = new THREE.MeshStandardMaterial({ color: palette.roof, roughness: 0.35, metalness: 0.5 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: new THREE.Color(0xfef08a), emissiveIntensity: 0.12, roughness: 0.12, metalness: 0.7 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(0xfff5cc), emissiveIntensity: 0.25 });
  headlights.push(headMat);
  headlights.push(winMat); // Warm passenger windows glow softly at night too!

  const bodyLen = isEngine ? 1.85 : 1.80;
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.58, bodyLen), bodyMat);
  mainBody.position.set(0, 0.42, 0);
  root.add(mainBody);

  // Under-carriage bogie frame
  const bogie = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.18, bodyLen + 0.08), darkMat);
  bogie.position.set(0, 0.12, 0);
  root.add(bogie);

  // Livery side stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.14, bodyLen - 0.04), stripeMat);
  stripe.position.set(0, 0.36, 0);
  root.add(stripe);

  // Curved bevel roof + AC pods
  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.12, bodyLen - 0.06), roofMat);
  roof.position.set(0, 0.74, 0);
  root.add(roof);

  [-0.55, 0.55].forEach((az) => {
    const ac = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.44), darkMat);
    ac.position.set(0, 0.82, az); root.add(ac);
  });

  // Side window strip
  [-0.438, 0.438].forEach((sx) => {
    const ws = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.16, bodyLen - 0.34), winMat);
    ws.position.set(sx, 0.52, 0); root.add(ws);
  });

  if (isEngine) {
    // Aerodynamic sloped front nose (-Z)
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.46, 0.34), bodyMat);
    nose.position.set(0, 0.36, -1.14);
    nose.rotation.x = 0.22;
    root.add(nose);

    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.24, 0.08), darkMat);
    cabGlass.position.set(0, 0.56, -1.08); cabGlass.rotation.x = -0.35;
    root.add(cabGlass);

    [-0.24, 0.24].forEach((lx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.06), headMat);
      hl.position.set(lx, 0.32, -1.30); root.add(hl);
    });
  }

  return { root, wheels: [], rotors: [], tailRotors: [], strobes: [], lights: { headlights, taillights } };
}

function createProceduralAirliner() {
  const root = new THREE.Group();
  const strobes = [], headlights = [], taillights = [];
  const fuseMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.38 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.55 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.3, metalness: 0.35 });
  const engMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.7 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.85 });
  const redStrobe = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: new THREE.Color(0xff2222), emissiveIntensity: 3.0 });
  const greenStrobe = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: new THREE.Color(0x22ff55), emissiveIntensity: 3.0 });
  strobes.push(redStrobe, greenStrobe);

  // Cylindrical fuselage oriented along Z (front = -Z)
  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 1.85, 16), fuseMat);
  fuse.rotation.x = Math.PI / 2; fuse.position.set(0, 0.38, 0);
  root.add(fuse);

  // Tapered nose cone (-Z) & tail cone (+Z)
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 16), fuseMat);
  nose.rotation.x = -Math.PI / 2; nose.position.set(0, 0.38, -1.13);
  root.add(nose);

  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.46, 16), fuseMat);
  tailCone.rotation.x = Math.PI / 2; tailCone.position.set(0, 0.40, 1.15);
  root.add(tailCone);

  // Cockpit windshield
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 0.22), glassMat);
  cockpit.position.set(0, 0.46, -0.92);
  root.add(cockpit);

  // Swept Main Wings (left & right)
  [-1, 1].forEach((side) => {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.045, 0.38), wingMat);
    wing.position.set(side * 0.58, 0.34, 0.06);
    wing.rotation.y = side * -0.34;
    root.add(wing);

    // Under-wing Turbofan Engine
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.36, 12), engMat);
    eng.rotation.x = Math.PI / 2;
    eng.position.set(side * 0.46, 0.26, -0.05);
    root.add(eng);

    // Wingtip Nav Light (Left = Red, Right = Green)
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), side < 0 ? redStrobe : greenStrobe);
    nav.position.set(side * 1.10, 0.36, 0.25);
    root.add(nav);
  });

  // Horizontal stabilizers + Vertical Tail Fin
  const hStab = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.035, 0.22), wingMat);
  hStab.position.set(0, 0.40, 0.96);
  root.add(hStab);

  const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.44, 0.34), tailMat);
  vFin.position.set(0, 0.62, 0.96);
  vFin.rotation.x = -0.28;
  root.add(vFin);

  return { root, wheels: [], rotors: [], tailRotors: [], strobes, lights: { headlights, taillights }, isAircraft: true };
}

function createProceduralHelicopter() {
  const root = new THREE.Group();
  const rotors = [], tailRotors = [], strobes = [], headlights = [], taillights = [];
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25, metalness: 0.45 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.3 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.85 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6 });
  const strobeMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: new THREE.Color(0xff2222), emissiveIntensity: 3.0 });
  strobes.push(strobeMat);

  // Rounded cabin pod
  const pod = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.46, 1.05), cabinMat);
  pod.position.set(0, 0.44, -0.18);
  root.add(pod);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.11, 1.06), accentMat);
  stripe.position.set(0, 0.40, -0.18);
  root.add(stripe);

  const noseGlass = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.32, 0.34), glassMat);
  noseGlass.position.set(0, 0.47, -0.66); noseGlass.rotation.x = 0.25;
  root.add(noseGlass);

  // Landing skids
  [-0.32, 0.32].forEach((sx) => {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.15, 8), darkMat);
    skid.rotation.x = Math.PI / 2; skid.position.set(sx, 0.12, -0.16);
    root.add(skid);
  });

  // Tail boom + fin + tail beacon
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.10, 1.15, 10), cabinMat);
  boom.rotation.x = Math.PI / 2; boom.position.set(0, 0.48, 0.85);
  root.add(boom);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.22), accentMat);
  fin.position.set(0, 0.56, 1.38);
  root.add(fin);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), strobeMat);
  beacon.position.set(0, 0.74, 1.38);
  root.add(beacon);

  // Spinning Top Main Rotor Hub (4 blades)
  const rotorHub = new THREE.Group();
  rotorHub.position.set(0, 0.76, -0.16);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.16, 8), darkMat);
  mast.position.set(0, -0.06, 0);
  rotorHub.add(mast);
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.02, 0.08), darkMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 2.15), darkMat);
  rotorHub.add(b1, b2);
  root.add(rotorHub);
  rotors.push(rotorHub);

  // Spinning Tail Rotor
  const tailHub = new THREE.Group();
  tailHub.position.set(0.06, 0.56, 1.40);
  const tb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.38, 0.05), darkMat);
  tailHub.add(tb);
  root.add(tailHub);
  tailRotors.push(tailHub);

  return { root, wheels: [], rotors, tailRotors, strobes, lights: { headlights, taillights }, isAircraft: true };
}

export function createGlbEngine({ onToast = () => {} } = {}) {
  // Single shared high-res WebGLRenderer for Vehicle, Happy Kids, Flags & Props
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(1);
  renderer.setSize(RENDER_SIZE, RENDER_SIZE, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const sharedLoader = new GLTFLoader();
  const sharedCamera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);

  // Auto-detect emissive headlights & taillights in any uploaded .glb
  function detectLightMaterials(root) {
    const headlights = [];
    const taillights = [];
    if (!root) return { headlights, taillights };
    const seen = new Set();
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const meshName = String(obj.name || '').toLowerCase();
      for (const m of mats) {
        if (!m || seen.has(m) || !m.emissive) continue;
        const matName = String(m.name || '').toLowerCase();
        const tag = `${meshName} ${matName}`;
        const c = m.emissive;
        const hasEmissiveColor = (c.r + c.g + c.b) > 0.05;
        const isHeadByName = /head|front|beam|foglight|drl/.test(tag);
        const isTailByName = /tail|brake|rear|stop_light|stoplight/.test(tag);
        const isRed = c.r > 0.45 && c.r > c.g * 1.55 && c.r > c.b * 1.55;
        if (isTailByName || (hasEmissiveColor && isRed)) {
          if (!hasEmissiveColor) m.emissive.setHex(0xff1e1e);
          taillights.push(m);
          seen.add(m);
        } else if (isHeadByName || hasEmissiveColor) {
          if (!hasEmissiveColor) m.emissive.setHex(0xfff4cc);
          headlights.push(m);
          seen.add(m);
        }
      }
    });
    return { headlights, taillights };
  }

  function applyAutoLights(lights, isNight, braking) {
    if (!lights) return;
    const headIntensity = isNight ? 3.2 : 0.2;
    const tailIntensity = braking ? 3.4 : (isNight ? 2.6 : 0.2);
    for (const m of lights.headlights) m.emissiveIntensity = headIntensity;
    for (const m of lights.taillights) m.emissiveIntensity = tailIntensity;
  }

  // Main Vehicle Scene + Per-Stage .GLB Registry
  const mainStudio = createStudioScene(true);
  let mainRoot = null;
  let mainMixer = null;
  let mainLights = null;
  let mainClockPrev = 0;
  const stageGlbs = new Map(); // stageKey -> { studio, root, mixer, lights, clockPrev, name }

  // Built-in Default Procedural 3D SUV Scene (used automatically in Road mode when no custom .GLB is uploaded!)
  const defaultSuvStudio = createStudioScene(true);
  const defaultSuvObj = createDefault3DSUV();
  const defaultSuvWrapper = normalizeModelIntoWrapper(defaultSuvObj.root, 2.08, defaultSuvStudio.shadowMesh);
  defaultSuvStudio.scene.add(defaultSuvWrapper);
  let defaultSuvPrevSec = 0;

  // Happy Kids Scene
  const kidsStudio = createStudioScene(true);
  let kidsRoot = null;
  let kidsMixer = null;
  let kidsClockPrev = 0;

  function loadMainGlb(file, onLoaded) {
    const url = URL.createObjectURL(file);
    sharedLoader.load(
      url,
      (gltf) => {
        if (mainRoot) {
          mainStudio.scene.remove(mainRoot);
          disposeObject3D(mainRoot);
          mainRoot = null;
        }
        const model = gltf.scene;
        const wrapper = normalizeModelIntoWrapper(model, 2.05, mainStudio.shadowMesh);
        mainStudio.scene.add(wrapper);
        mainRoot = wrapper;
        mainLights = detectLightMaterials(model);

        mainMixer = null;
        if (gltf.animations && gltf.animations.length > 0) {
          mainMixer = new THREE.AnimationMixer(model);
          gltf.animations.forEach((clip) => {
            try { mainMixer.clipAction(clip).play(); } catch {}
          });
        }
        mainClockPrev = 0;
        URL.revokeObjectURL(url);
        if (onLoaded) onLoaded({ hasAnim: Boolean(mainMixer) });
      },
      undefined,
      () => {
        onToast('GLB लोड नहीं हो सका — valid .glb/.gltf फ़ाइल चुनें।');
        URL.revokeObjectURL(url);
      }
    );
  }

  function loadKidsGlb(file, onLoaded) {
    const url = URL.createObjectURL(file);
    sharedLoader.load(
      url,
      (gltf) => {
        if (kidsRoot) {
          kidsStudio.scene.remove(kidsRoot);
          disposeObject3D(kidsRoot);
          kidsRoot = null;
        }
        const model = gltf.scene;
        const wrapper = normalizeModelIntoWrapper(model, 2.15, kidsStudio.shadowMesh);
        kidsStudio.scene.add(wrapper);
        kidsRoot = wrapper;

        kidsMixer = null;
        if (gltf.animations && gltf.animations.length > 0) {
          kidsMixer = new THREE.AnimationMixer(model);
          gltf.animations.forEach((clip) => {
            try { kidsMixer.clipAction(clip).play(); } catch {}
          });
        }
        kidsClockPrev = 0;
        URL.revokeObjectURL(url);
        if (onLoaded) onLoaded({ hasAnim: Boolean(kidsMixer) });
      },
      undefined,
      () => {
        onToast('Happy Kids GLB लोड नहीं हो सका।');
        URL.revokeObjectURL(url);
      }
    );
  }

  function loadPropAsset(file, onReady, { withShadow = true } = {}) {
    const lower = file.name.toLowerCase();
    const url = URL.createObjectURL(file);
    if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
      sharedLoader.load(
        url,
        (gltf) => {
          const studio = createStudioScene(withShadow);
          const model = gltf.scene;
          const wrapper = normalizeModelIntoWrapper(model, 2.1, studio.shadowMesh);
          studio.scene.add(wrapper);

          let mixer = null;
          if (gltf.animations && gltf.animations.length > 0) {
            mixer = new THREE.AnimationMixer(model);
            gltf.animations.forEach((clip) => {
              try { mixer.clipAction(clip).play(); } catch {}
            });
          }

          onReady({
            type: 'glb',
            name: file.name,
            scene: studio.scene,
            shadowMesh: studio.shadowMesh,
            root: wrapper,
            mixer,
            img: null,
            clockPrev: 0
          });
          URL.revokeObjectURL(url);
        },
        undefined,
        () => {
          onToast('3D .GLB लोड नहीं हो सका।');
          URL.revokeObjectURL(url);
        }
      );
    } else {
      const im = new Image();
      im.onload = () => {
        onReady({
          type: 'image',
          name: file.name,
          scene: null,
          shadowMesh: null,
          root: null,
          mixer: null,
          img: im,
          imgUrl: url,
          clockPrev: 0
        });
      };
      im.onerror = () => {
        onToast('इमेज लोड नहीं हो सकी।');
        URL.revokeObjectURL(url);
      };
      im.src = url;
    }
  }

  function disposeProp(prop) {
    if (!prop) return;
    if (prop.root) disposeObject3D(prop.root);
    if (prop.shadowMesh) disposeObject3D(prop.shadowMesh);
    if (prop.imgUrl) {
      try { URL.revokeObjectURL(prop.imgUrl); } catch {}
    }
  }

  function loadStageGlb(stageKey, file, onLoaded) {
    if (!stageKey || !file) return;
    const url = URL.createObjectURL(file);
    sharedLoader.load(
      url,
      (gltf) => {
        clearStageGlb(stageKey);
        const studio = createStudioScene(true);
        const model = gltf.scene;
        const wrapper = normalizeModelIntoWrapper(model, 2.05, studio.shadowMesh);
        studio.scene.add(wrapper);
        const lights = detectLightMaterials(model);
        let mixer = null;
        if (gltf.animations && gltf.animations.length > 0) {
          mixer = new THREE.AnimationMixer(model);
          gltf.animations.forEach((clip) => {
            try { mixer.clipAction(clip).play(); } catch {}
          });
        }
        stageGlbs.set(stageKey, { studio, root: wrapper, mixer, lights, clockPrev: 0, name: file.name || 'model.glb' });
        URL.revokeObjectURL(url);
        if (onLoaded) onLoaded({ hasAnim: Boolean(mixer), name: file.name || 'model.glb' });
      },
      undefined,
      () => {
        onToast('Stage GLB लोड नहीं हो सका — valid .glb/.gltf फ़ाइल चुनें।');
        URL.revokeObjectURL(url);
      }
    );
  }

  function clearStageGlb(stageKey) {
    const entry = stageGlbs.get(stageKey);
    if (!entry) return;
    try {
      entry.studio.scene.remove(entry.root);
      disposeObject3D(entry.root);
    } catch {}
    stageGlbs.delete(stageKey);
  }

  function hasStageGlb(stageKey) {
    return Boolean(stageKey && stageGlbs.has(stageKey));
  }

  function getStageGlbName(stageKey) {
    return stageGlbs.get(stageKey)?.name || '';
  }

  function renderMainSnapshot({ angRad, sec, tiltDeg, rotOffset, animOn, animSpeed, spdFactor, isStopped, isNight = false, braking = false, stageKey = null }) {
    const stEntry = stageKey ? stageGlbs.get(stageKey) : null;
    const activeRoot = stEntry ? stEntry.root : mainRoot;
    const activeStudio = stEntry ? stEntry.studio : mainStudio;
    const activeMixer = stEntry ? stEntry.mixer : mainMixer;
    const activeLights = stEntry ? stEntry.lights : mainLights;
    if (!activeRoot) return null;

    activeRoot.rotation.set(0, -angRad + rotOffset, 0);
    applyAutoLights(activeLights, Boolean(isNight), Boolean(braking));

    // Exact MapLibre pitch sync (0° top-down -> 65° low oblique)
    const clampedTilt = Math.max(0, Math.min(65, Number(tiltDeg) || 0));
    const tiltRad = THREE.MathUtils.degToRad(Math.max(2, clampedTilt));
    const dist = 3.7;
    sharedCamera.position.set(0, Math.cos(tiltRad) * dist, Math.sin(tiltRad) * dist);
    sharedCamera.lookAt(0, 0, 0);

    const prevT = stEntry ? stEntry.clockPrev : mainClockPrev;
    if (activeMixer && animOn) {
      const dt = Math.min(0.1, Math.max(0, sec - prevT));
      if (isStopped || spdFactor < 0.04) {
        activeMixer.setTime(0);
      } else {
        const speedMul = Math.max(0.18, spdFactor);
        activeMixer.update(dt * animSpeed * speedMul);
      }
    }
    if (stEntry) stEntry.clockPrev = sec;
    else mainClockPrev = sec;

    renderer.clear();
    renderer.render(activeStudio.scene, sharedCamera);
    return renderer.domElement;
  }

  function renderDefaultSuvSnapshot({ angRad, sec, tiltDeg, spdFactor = 1, isStopped = false, isNight = false, braking = false }) {
    defaultSuvWrapper.rotation.set(0, -angRad, 0);
    applyAutoLights(defaultSuvObj.lights, Boolean(isNight), Boolean(braking));

    const dt = Math.min(0.1, Math.max(0, (sec || 0) - defaultSuvPrevSec));
    defaultSuvPrevSec = sec || 0;
    if (!isStopped && spdFactor > 0.03) {
      const spin = dt * 11 * Math.max(0.25, spdFactor);
      for (const w of defaultSuvObj.wheels) w.rotation.x -= spin;
    }

    const clampedTilt = Math.max(0, Math.min(65, Number(tiltDeg) || 0));
    const tiltRad = THREE.MathUtils.degToRad(Math.max(2, clampedTilt));
    const dist = 3.65;
    sharedCamera.position.set(0, Math.cos(tiltRad) * dist, Math.sin(tiltRad) * dist);
    sharedCamera.lookAt(0, 0, 0);

    renderer.clear();
    renderer.render(defaultSuvStudio.scene, sharedCamera);
    return renderer.domElement;
  }

  const procCache = new Map();
  function getProceduralEntry(kind = 'suv') {
    const k = String(kind || 'suv').toLowerCase();
    if (procCache.has(k)) return procCache.get(k);
    const studio = createStudioScene(true);
    let obj;
    if (k === 'sedan') obj = createProceduralSedan();
    else if (k === 'auto') obj = createProceduralAuto();
    else if (k === 'airliner') obj = createProceduralAirliner();
    else if (k === 'helicopter') obj = createProceduralHelicopter();
    else if (k.startsWith('vande_bharat')) obj = createProceduralTrain('vande_bharat', !k.endsWith('_coach'));
    else if (k.startsWith('metro')) obj = createProceduralTrain('metro', !k.endsWith('_coach'));
    else if (k.startsWith('express')) obj = createProceduralTrain('express', !k.endsWith('_coach'));
    else {
      const suv = createDefault3DSUV();
      obj = { ...suv, rotors: [], tailRotors: [], strobes: [] };
    }
    const targetSpan = obj.isAircraft ? 2.25 : 2.08;
    const wrapper = normalizeModelIntoWrapper(obj.root, targetSpan, studio.shadowMesh);
    studio.scene.add(wrapper);
    const entry = { studio, obj, wrapper, prevSec: 0 };
    procCache.set(k, entry);
    return entry;
  }

  function renderProceduralVehicleSnapshot({ kind = 'suv', angRad = 0, sec = 0, tiltDeg = 50, spdFactor = 1, isStopped = false, isNight = false, braking = false, altFrac = 0.5 }) {
    const entry = getProceduralEntry(kind);
    const { studio, obj, wrapper } = entry;
    wrapper.rotation.set(0, -angRad, 0);
    applyAutoLights(obj.lights, Boolean(isNight), Boolean(braking));

    const dt = Math.min(0.1, Math.max(0, (sec || 0) - entry.prevSec));
    entry.prevSec = sec || 0;

    if (obj.wheels?.length && !isStopped && spdFactor > 0.03) {
      const spin = dt * 11 * Math.max(0.25, spdFactor);
      for (const w of obj.wheels) w.rotation.x -= spin;
    }
    if (obj.rotors?.length) {
      for (const r of obj.rotors) r.rotation.y = (sec || 0) * 26;
    }
    if (obj.tailRotors?.length) {
      for (const tr of obj.tailRotors) tr.rotation.x = (sec || 0) * 34;
    }
    if (obj.strobes?.length) {
      const blink = Math.sin((sec || 0) * 14) > 0.2 ? 3.5 : 0.35;
      for (const sm of obj.strobes) sm.emissiveIntensity = blink;
    }
    if (obj.isAircraft && studio.shadowMesh) {
      const af = Math.max(0, Math.min(1, Number(altFrac) || 0));
      studio.shadowMesh.position.set(af * 0.55, 0.01, af * 0.55);
      if (studio.shadowMesh.material) studio.shadowMesh.material.opacity = 0.42 - af * 0.22;
    }

    const clampedTilt = Math.max(0, Math.min(65, Number(tiltDeg) || 0));
    const tiltRad = THREE.MathUtils.degToRad(Math.max(2, clampedTilt));
    const dist = obj.isAircraft ? 3.85 : 3.65;
    sharedCamera.position.set(0, Math.cos(tiltRad) * dist, Math.sin(tiltRad) * dist);
    sharedCamera.lookAt(0, 0, 0);

    renderer.clear();
    renderer.render(studio.scene, sharedCamera);
    return renderer.domElement;
  }

  function renderKidsSnapshot({ sec, tiltDeg, rotOffset, animOn, animSpeed }) {
    if (!kidsRoot) return null;
    kidsRoot.rotation.set(0, rotOffset, 0);

    const tiltRad = THREE.MathUtils.degToRad(Math.max(22, Math.min(70, tiltDeg)));
    const dist = 3.5;
    sharedCamera.position.set(0, Math.cos(tiltRad) * dist * 0.85, Math.sin(tiltRad) * dist);
    sharedCamera.lookAt(0, 0, 0);

    if (kidsMixer && animOn) {
      const dt = Math.min(0.1, Math.max(0, sec - kidsClockPrev));
      kidsMixer.update(dt * animSpeed);
    }
    kidsClockPrev = sec;

    renderer.clear();
    renderer.render(kidsStudio.scene, sharedCamera);
    return renderer.domElement;
  }

  function renderPropSnapshot(prop, sec, tiltDeg = 42, spinY = 0, straightFront = false) {
    if (!prop || prop.type !== 'glb' || !prop.scene) return null;
    if (prop.root) prop.root.rotation.set(0, spinY, 0);
    if (prop.shadowMesh) prop.shadowMesh.visible = !straightFront;

    if (straightFront) {
      sharedCamera.position.set(0, 0, 3.15);
      sharedCamera.lookAt(0, 0, 0);
    } else {
      const tiltRad = THREE.MathUtils.degToRad(Math.max(18, Math.min(72, tiltDeg)));
      const dist = 3.5;
      sharedCamera.position.set(0, Math.cos(tiltRad) * dist * 0.85, Math.sin(tiltRad) * dist);
      sharedCamera.lookAt(0, 0, 0);
    }

    if (prop.mixer) {
      const dt = Math.min(0.1, Math.max(0, sec - (prop.clockPrev || 0)));
      prop.mixer.update(dt);
    }
    prop.clockPrev = sec;

    renderer.clear();
    renderer.render(prop.scene, sharedCamera);
    return renderer.domElement;
  }

  return {
    loadMainGlb,
    loadStageGlb,
    clearStageGlb,
    hasStageGlb,
    getStageGlbName,
    loadKidsGlb,
    loadPropAsset,
    disposeProp,
    renderMainSnapshot,
    renderDefaultSuvSnapshot,
    renderProceduralVehicleSnapshot,
    renderKidsSnapshot,
    renderPropSnapshot,
    hasMainGlb: () => Boolean(mainRoot),
    hasKidsGlb: () => Boolean(kidsRoot)
  };
}
