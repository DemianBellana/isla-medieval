// Sistema visual realista de fuego: llamas multicapa con silueta orgánica, brasas incandescentes,
// chispas ascendentes, humo translúcido y parpadeo dinámico de luz. Compartido y optimizado para FPS.
import * as THREE from 'three';

let _cache = null;

function makeFlameTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 192;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, 128, 192);

  // Silueta orgánica de llama (lengüetas asimétricas)
  const drawTongue = (cx, baseY, w, h, colorInner, colorMid, colorOuter) => {
    const g = ctx.createRadialGradient(cx, baseY - h * 0.28, w * 0.08, cx, baseY - h * 0.45, h * 0.72);
    g.addColorStop(0.0, colorInner);
    g.addColorStop(0.35, colorMid);
    g.addColorStop(0.75, colorOuter);
    g.addColorStop(1.0, 'rgba(180,25,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx, baseY);
    ctx.bezierCurveTo(cx - w, baseY - h * 0.18, cx - w * 0.72, baseY - h * 0.72, cx, baseY - h);
    ctx.bezierCurveTo(cx + w * 0.72, baseY - h * 0.72, cx + w, baseY - h * 0.18, cx, baseY);
    ctx.closePath();
    ctx.fill();
  };

  drawTongue(64, 186, 54, 174, 'rgba(255,250,210,0.96)', 'rgba(255,155,32,0.88)', 'rgba(220,52,8,0.45)');
  drawTongue(44, 182, 34, 138, 'rgba(255,235,160,0.75)', 'rgba(255,122,18,0.68)', 'rgba(205,40,5,0.28)');
  drawTongue(86, 182, 32, 130, 'rgba(255,235,160,0.72)', 'rgba(255,118,16,0.64)', 'rgba(200,38,4,0.25)');
  // Núcleo incandescente blanco-amarillo en la base
  const core = ctx.createRadialGradient(64, 152, 4, 64, 148, 36);
  core.addColorStop(0, 'rgba(255,255,235,0.98)');
  core.addColorStop(0.55, 'rgba(255,215,95,0.75)');
  core.addColorStop(1, 'rgba(255,130,20,0)');
  ctx.fillStyle = core;
  ctx.beginPath(); ctx.arc(64, 150, 36, 0, Math.PI * 2); ctx.fill();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSmokeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 64;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(130,124,118,0.52)');
  g.addColorStop(0.55, 'rgba(98,94,90,0.26)');
  g.addColorStop(1, 'rgba(70,68,66,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeEmberBedTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#241814';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 65; i++) {
    const x = 16 + ((i * 53) % 96), y = 16 + ((i * 37) % 96);
    const r = 4 + (i % 7);
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, i % 3 === 0 ? '#ffe072' : '#ff7b1c');
    g.addColorStop(0.6, '#b82a08');
    g.addColorStop(1, 'rgba(40,18,12,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getAssets() {
  if (_cache) return _cache;
  const flameTex = makeFlameTexture();
  const smokeTex = makeSmokeTexture();
  const emberTex = makeEmberBedTexture();
  const flameGeo = new THREE.PlaneGeometry(1, 1);
  flameGeo.translate(0, 0.5, 0); // pivote en la base de la llama
  const smokeGeo = new THREE.PlaneGeometry(1, 1);
  const sparkGeo = new THREE.BoxGeometry(0.032, 0.055, 0.032);
  const emberGeo = new THREE.CylinderGeometry(0.5, 0.56, 0.14, 9);

  const flameMatOuter = new THREE.MeshBasicMaterial({
    map: flameTex,
    color: '#ff9638',
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flameMatInner = new THREE.MeshBasicMaterial({
    map: flameTex,
    color: '#fff0a8',
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sparkMat = new THREE.MeshBasicMaterial({
    color: '#ffcf5c',
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const emberMat = new THREE.MeshStandardMaterial({
    map: emberTex,
    emissive: '#ff5208',
    emissiveMap: emberTex,
    emissiveIntensity: 1.4,
    roughness: 0.85,
  });
  _cache = { flameGeo, smokeGeo, sparkGeo, emberGeo, flameMatOuter, flameMatInner, smokeTex, sparkMat, emberMat };
  return _cache;
}

const PRESETS = {
  fogata:       { scale: 0.82, layers: 4, sparks: 8, smoke: 4, embers: true,  light: true,  lightColor: '#ff8e30', lightInt: 4.8, lightDist: 16, smokeH: 1.9 },
  forja:        { scale: 0.72, layers: 4, sparks: 8, smoke: 3, embers: true,  light: true,  lightColor: '#ff7a22', lightInt: 4.2, lightDist: 14, smokeH: 1.7 },
  horno:        { scale: 0.56, layers: 3, sparks: 5, smoke: 3, embers: true,  light: true,  lightColor: '#ff7e24', lightInt: 3.4, lightDist: 11, smokeH: 2.3 },
  antorcha:     { scale: 0.42, layers: 3, sparks: 4, smoke: 2, embers: false, light: true,  lightColor: '#ffaa44', lightInt: 3.6, lightDist: 14, smokeH: 1.1 },
  muelle_farol: { scale: 0.30, layers: 2, sparks: 0, smoke: 0, embers: false, light: true,  lightColor: '#ffbb55', lightInt: 4.0, lightDist: 16, smokeH: 0.6 },
};

export function createFireRig(kind = 'fogata', { hd = true, x = 0, y = 0, z = 0, smokeOffsetY = 0, light = null } = {}) {
  const cfg = PRESETS[kind] ?? PRESETS.fogata;
  const A = getAssets();
  const group = new THREE.Group();
  group.name = 'fireRig';
  group.position.set(x, y, z);

  // 1. Base de brasas incandescentes (fogata, forja, horno)
  let emberBed = null;
  if (cfg.embers) {
    emberBed = new THREE.Mesh(A.emberGeo, A.emberMat.clone());
    emberBed.userData = { ownMat: true };
    emberBed.scale.set(cfg.scale * 1.15, 1, cfg.scale * 1.15);
    emberBed.position.y = 0.04;
    group.add(emberBed);
  }

  // 2. Llamas multicapa cruzadas (visibles desde cualquier ángulo, diferentes alturas e intensidades)
  const flamesGroup = new THREE.Group();
  flamesGroup.name = 'flame';
  group.add(flamesGroup);
  const flames = [];
  for (let i = 0; i < cfg.layers; i++) {
    const isCore = i >= cfg.layers - 1;
    const m = new THREE.Mesh(A.flameGeo, isCore ? A.flameMatInner : A.flameMatOuter);
    const ang = (i / Math.max(1, cfg.layers - (cfg.layers > 2 ? 1 : 0))) * Math.PI + i * 0.35;
    const sW = cfg.scale * (isCore ? 0.56 : 0.85 + (i % 2) * 0.18);
    const sH = cfg.scale * (isCore ? 0.82 : 1.05 + (i % 3) * 0.18);
    const offR = isCore ? 0 : cfg.scale * 0.09;
    m.position.set(Math.cos(ang) * offR, 0.03, Math.sin(ang) * offR);
    m.rotation.y = ang;
    m.scale.set(sW, sH, 1);
    flamesGroup.add(m);
    flames.push({ m, baseW: sW, baseH: sH, phase: i * 1.73, baseX: m.position.x, baseZ: m.position.z });
  }

  // 3. Chispas ascendentes (instanciadas o ligeras)
  const sparks = [];
  for (let i = 0; i < cfg.sparks; i++) {
    const sp = new THREE.Mesh(A.sparkGeo, A.sparkMat);
    sp.position.set(0, 0.1, 0);
    flamesGroup.add(sp);
    sparks.push({ m: sp, phase: i / cfg.sparks, ang: i * 2.399, radius: cfg.scale * (0.14 + (i % 3) * 0.12) });
  }

  // 4. Humo translúcido ascendente (dos planos cruzados suaves por voluta)
  const smokeGroup = new THREE.Group();
  smokeGroup.name = 'smoke';
  group.add(smokeGroup);
  const smokes = [];
  for (let i = 0; i < cfg.smoke; i++) {
    const sMat = new THREE.MeshBasicMaterial({
      map: A.smokeTex,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const holder = new THREE.Group();
    const p1 = new THREE.Mesh(A.smokeGeo, sMat);
    p1.userData = { ownMat: true };
    const p2 = new THREE.Mesh(A.smokeGeo, sMat);
    p2.rotation.y = Math.PI / 2;
    holder.add(p1, p2);
    holder.position.y = smokeOffsetY;
    smokeGroup.add(holder);
    smokes.push({ holder, mat: sMat, phase: i / cfg.smoke, driftA: i * 2.1, baseY: smokeOffsetY });
  }

  // 5. Luz dinámica parpadeante (solo HD para preservar FPS en móviles/PS1)
  let fireLight = light;
  if (!fireLight && hd && cfg.light) {
    fireLight = new THREE.PointLight(cfg.lightColor, cfg.lightInt, cfg.lightDist, 1.6);
    fireLight.position.set(0, cfg.scale * 0.95 + 0.18, 0);
    group.add(fireLight);
  }

  const rig = {
    group, kind, cfg, emberBed, flamesGroup, flames, sparks, smokeGroup, smokes, light: fireLight,
    baseLightInt: cfg.lightInt,
    phase: Math.random() * 10,
  };
  group.userData.fireRig = rig;
  return rig;
}

export function updateFireRig(rig, t, intensity = 1, { dyingSmoke = false } = {}) {
  if (!rig) return;
  const k = Math.max(0, Math.min(1.4, intensity));
  const lit = k > 0.02;
  const p = t + rig.phase;

  rig.flamesGroup.visible = lit;
  if (rig.emberBed) {
    const pulse = 0.85 + 0.2 * Math.sin(p * 6.4) + 0.1 * Math.sin(p * 11.2);
    rig.emberBed.material.emissiveIntensity = lit ? (1.15 * k + 0.35) * pulse : 0.08;
  }

  if (lit) {
    for (const fl of rig.flames) {
      const f1 = Math.sin(p * 11.5 + fl.phase);
      const f2 = Math.sin(p * 19.3 + fl.phase * 1.7) * 0.5;
      const sway = (f1 + f2) * 0.08;
      fl.m.scale.set(
        fl.baseW * (0.92 + f1 * 0.08) * (0.65 + 0.35 * k),
        fl.baseH * (0.86 + (f1 * 0.14 + f2 * 0.08)) * k,
        1
      );
      fl.m.rotation.z = sway;
      fl.m.position.x = fl.baseX + sway * 0.18;
    }

    for (const sp of rig.sparks) {
      const cyc = (t * 0.68 + sp.phase) % 1;
      const a = sp.ang + t * 1.6;
      const rad = sp.radius * (0.5 + cyc * 1.2);
      sp.m.position.set(Math.cos(a) * rad, 0.12 + cyc * rig.cfg.scale * 2.2 * k, Math.sin(a) * rad);
      const sc = (1 - cyc) * (0.7 + 0.3 * k);
      sp.m.scale.setScalar(Math.max(0.01, sc));
    }
  }

  // Humo visible cuando está encendido (y más denso cuando está muriendo)
  const showSmoke = lit || dyingSmoke;
  rig.smokeGroup.visible = showSmoke;
  if (showSmoke) {
    for (const sm of rig.smokes) {
      const cyc = (t * 0.34 + sm.phase) % 1;
      const sc = rig.cfg.scale * (0.45 + cyc * 1.25);
      sm.holder.position.set(
        Math.sin(t * 0.9 + sm.driftA) * (0.12 + cyc * 0.28),
        sm.baseY + rig.cfg.scale * 0.55 + cyc * rig.cfg.smokeH,
        Math.cos(t * 0.7 + sm.driftA) * (0.1 + cyc * 0.22)
      );
      sm.holder.scale.setScalar(sc);
      sm.holder.rotation.y = t * 0.35 + sm.driftA;
      const alphaPeak = dyingSmoke ? 0.44 : 0.24;
      sm.mat.opacity = Math.sin(cyc * Math.PI) * alphaPeak;
    }
  }

  if (rig.light) {
    rig.light.visible = lit;
    if (lit) {
      const flick = 0.86 + 0.10 * Math.sin(p * 13.7) + 0.06 * Math.sin(p * 23.1) + 0.04 * Math.cos(p * 7.3);
      rig.light.intensity = rig.baseLightInt * k * flick;
    } else {
      rig.light.intensity = 0;
    }
  }
}
