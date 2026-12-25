// Animales domésticos ambientales con anatomía orgánica, texturas de pelaje/plumaje y estados de animación realistas.
// Perros (3 razas), Gatos (3 pelajes) y Gallinas (4 plumajes). Solo visual/ambiental, 0 impacto en economía/combate.
import * as THREE from 'three';
import { height } from '/shared/world.js';
import { HD } from './models.js';

// ---- Generador procedural de texturas de pelaje y plumaje ----
const texCache = new Map();
function makeCoatTex(key, baseHex, patchHex, style = 'fur') {
  if (texCache.has(key)) return texCache.get(key);
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);

  if (style === 'pinto') {
    // Manchas orgánicas tipo perro pinto (como marrón y blanco)
    ctx.fillStyle = patchHex;
    const spots = [[28, 36, 32, 24], [96, 48, 28, 34], [54, 96, 36, 22], [108, 104, 20, 18]];
    for (const [x, y, rx, ry] of spots) {
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0.35, 0, Math.PI * 2); ctx.fill();
    }
  } else if (style === 'tabby') {
    // Rayas suaves atigradas para gatos
    ctx.fillStyle = patchHex;
    for (let y = 6; y < 128; y += 16) {
      ctx.globalAlpha = 0.42;
      ctx.fillRect(0, y, 128, 6);
    }
    ctx.globalAlpha = 1;
  } else if (style === 'speckled') {
    // Plumaje moteado
    ctx.fillStyle = patchHex;
    for (let i = 0; i < 110; i++) {
      const x = (i * 53) % 128, y = (i * 37) % 128;
      ctx.beginPath(); ctx.ellipse(x, y, 4, 2.2, 0.2, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Fibras finas de pelo / pluma
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % 128, y = (i * 41) % 128;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 2, 5);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  texCache.set(key, tex);
  return tex;
}

const stdMat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0.02, ...opts });
const addPart = (geo, material, x, y, z, parent, sx = 1, sy = 1, sz = 1) => {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  // Solo proyectan sombra las partes principales del cuerpo (evita 200+ micro-sombras de ojos/narices/crestas)
  m.castShadow = HD && Math.max(sx, sy, sz) >= 0.10;
  m.receiveShadow = HD;
  parent.add(m);
  return m;
};

// Geometrías orgánicas compartidas (suaves, sin bloques cuadrados)
const G = {
  sph10: new THREE.SphereGeometry(1, 12, 10),
  sph8:  new THREE.SphereGeometry(1, 9, 8),
  cap:   new THREE.CapsuleGeometry(0.5, 1.0, 5, 8),
  cyl8:  new THREE.CylinderGeometry(1, 1, 1, 8),
  cone8: new THREE.ConeGeometry(1, 1, 8),
};

// ============================================================
// 1. PERRO ORGÁNICO (anatomía natural, 3 variantes de raza/pelaje)
// ============================================================
function createDog(variant = 0) {
  const palettes = [
    { key: 'dog_pinto',  base: '#e5ddd0', patch: '#7c4c30', style: 'pinto', head: '#7c4c30', ear: '#5c3420', belly: '#efe8dc', scale: 1.04 }, // Pinto marrón/blanco
    { key: 'dog_gold',   base: '#c99756', patch: '#a87638', style: 'fur',   head: '#c4904d', ear: '#8e5e2e', belly: '#e2c494', scale: 0.98 }, // Sabueso dorado
    { key: 'dog_shep',   base: '#5a4332', patch: '#2f241c', style: 'pinto', head: '#3d2c20', ear: '#291e16', belly: '#b58d60', scale: 1.08 }, // Pastor oscuro/canela
  ];
  const p = palettes[variant % palettes.length];
  const bodyMat = stdMat('#ffffff', { map: makeCoatTex(p.key, p.base, p.patch, p.style), roughness: 0.88 });
  const headMat = stdMat('#ffffff', { map: makeCoatTex(p.key + '_h', p.head, p.base, 'fur'), roughness: 0.86 });
  const earMat = stdMat(p.ear, { roughness: 0.9 });
  const muzzleMat = stdMat(p.belly, { roughness: 0.88 });
  const noseMat = stdMat('#1c1918', { roughness: 0.25, metalness: 0.1 });
  const eyeMat = stdMat('#181310', { roughness: 0.12, metalness: 0.2 });
  const eyeSpec = stdMat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.4, roughness: 0.1 });
  const collarMat = stdMat(variant === 0 ? '#6e2c22' : '#4a3520', { roughness: 0.7 });

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.56, 0);
  root.add(bodyPivot);

  // Tórax profundo + abdomen estilizado + grupa redondeada (anatomía canina real)
  addPart(G.sph10, bodyMat, 0, 0.03, 0.18, bodyPivot, 0.21, 0.23, 0.30);
  addPart(G.sph10, bodyMat, 0, 0.01, -0.06, bodyPivot, 0.17, 0.18, 0.26);
  addPart(G.sph10, bodyMat, 0, 0.03, -0.26, bodyPivot, 0.19, 0.20, 0.24);
  // Pecho claro frontal
  addPart(G.sph8, muzzleMat, 0, -0.02, 0.35, bodyPivot, 0.15, 0.17, 0.14);

  // Cuello musculoso + collar de cuero + cabeza articulada
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.14, 0.35);
  bodyPivot.add(neckPivot);
  const neck = addPart(G.cap, headMat, 0, 0.12, 0.07, neckPivot, 0.20, 0.14, 0.22);
  neck.rotation.x = 0.55;
  const collar = addPart(G.cyl8, collarMat, 0, 0.10, 0.06, neckPivot, 0.135, 0.06, 0.135);
  collar.rotation.x = 0.55;

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.24, 0.15);
  neckPivot.add(headPivot);
  // Cráneo redondeado + frente + mejillas
  addPart(G.sph10, headMat, 0, 0.04, 0.0, headPivot, 0.15, 0.145, 0.17);
  // Hocico definido y ligeramente cónico + franja nasal clara
  addPart(G.sph8, muzzleMat, 0, -0.015, 0.16, headPivot, 0.085, 0.072, 0.13);
  addPart(G.sph8, headMat, 0, 0.02, 0.13, headPivot, 0.072, 0.055, 0.10);
  // Trufa negra húmeda + mandíbula inferior
  addPart(G.sph8, noseMat, 0, 0.005, 0.275, headPivot, 0.038, 0.03, 0.028);
  addPart(G.sph8, stdMat('#6b3b38', { roughness: 0.6 }), 0, -0.055, 0.15, headPivot, 0.058, 0.028, 0.085);
  // Ojos oscuros con brillo natural
  for (const s of [-1, 1]) {
    addPart(G.sph8, eyeMat, s * 0.088, 0.065, 0.115, headPivot, 0.026, 0.026, 0.022);
    addPart(G.sph8, eyeSpec, s * 0.094, 0.074, 0.132, headPivot, 0.008, 0.008, 0.008);
    // Orejas semicaídas orgánicas (no rígidas)
    const ear = addPart(G.sph8, earMat, s * 0.145, 0.08, -0.02, headPivot, 0.045, 0.115, 0.068);
    ear.rotation.z = s * 0.36;
    ear.rotation.x = 0.18;
  }

  // 4 patas articuladas (hombro/muslo + caña + pata redondeada)
  const makeLeg = (x, y, z, back = false) => {
    const hip = new THREE.Group();
    hip.position.set(x, y, z);
    bodyPivot.add(hip);
    // Muslo/hombro superior
    const upper = addPart(G.cap, bodyMat, 0, -0.14, back ? -0.02 : 0.0, hip, back ? 0.145 : 0.125, 0.15, back ? 0.16 : 0.125);
    upper.rotation.x = back ? -0.18 : 0.06;
    // Rodilla/codo + caña inferior
    const knee = new THREE.Group();
    knee.position.set(0, -0.27, back ? -0.04 : 0.01);
    hip.add(knee);
    addPart(G.cap, muzzleMat, 0, -0.13, back ? 0.02 : 0.0, knee, 0.088, 0.14, 0.092);
    // Pata/almohadilla apoyada en el suelo
    addPart(G.sph8, muzzleMat, 0, -0.26, 0.04, knee, 0.056, 0.036, 0.075);
    return { hip, knee };
  };
  const legs = {
    fl: makeLeg(-0.14, -0.02,  0.24, false),
    fr: makeLeg( 0.14, -0.02,  0.24, false),
    bl: makeLeg(-0.14, -0.02, -0.27, true),
    br: makeLeg( 0.14, -0.02, -0.27, true),
  };

  // Cola curvada articulada en 2 tramos
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.10, -0.44);
  bodyPivot.add(tailPivot);
  const t1 = addPart(G.cap, bodyMat, 0, 0.06, -0.12, tailPivot, 0.07, 0.12, 0.07);
  t1.rotation.x = 1.05;
  const t2 = addPart(G.cap, muzzleMat, 0, 0.16, -0.25, tailPivot, 0.055, 0.11, 0.055);
  t2.rotation.x = 0.65;

  root.scale.setScalar(p.scale);
  return { root, bodyPivot, neckPivot, headPivot, tailPivot, legs, baseY: 0.56 };
}

// ============================================================
// 2. GATO ORGÁNICO (silueta esbelta, 3 pelajes, cola en S)
// ============================================================
function createCat(variant = 0) {
  const palettes = [
    { key: 'cat_tabby', base: '#cf8a46', patch: '#8a4c1d', style: 'tabby',  belly: '#f0dec2', eye: '#6da844', scale: 0.98 },
    { key: 'cat_smoke', base: '#6c7078', patch: '#43464d', style: 'tabby',  belly: '#b8bcc2', eye: '#d6aa38', scale: 0.94 },
    { key: 'cat_tux',   base: '#2b2c30', patch: '#e8e4dc', style: 'pinto',  belly: '#ece8e0', eye: '#72b852', scale: 0.96 },
  ];
  const p = palettes[variant % palettes.length];
  const furMat = stdMat('#ffffff', { map: makeCoatTex(p.key, p.base, p.patch, p.style), roughness: 0.85 });
  const bellyMat = stdMat(p.belly, { roughness: 0.88 });
  const noseMat = stdMat('#d48688', { roughness: 0.5 });
  const eyeMat = stdMat(p.eye, { emissive: p.eye, emissiveIntensity: 0.15, roughness: 0.12 });
  const pupilMat = stdMat('#111111', { roughness: 0.1 });

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.34, 0);
  root.add(bodyPivot);

  // Cuerpo flexible esbelto
  addPart(G.sph10, furMat, 0, 0.01, 0.10, bodyPivot, 0.115, 0.125, 0.21);
  addPart(G.sph10, furMat, 0, 0.02, -0.12, bodyPivot, 0.11, 0.12, 0.19);
  addPart(G.sph8, bellyMat, 0, -0.04, 0.04, bodyPivot, 0.085, 0.07, 0.18);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.14, 0.28);
  bodyPivot.add(headPivot);
  addPart(G.sph10, furMat, 0, 0.0, 0.0, headPivot, 0.115, 0.105, 0.11);
  addPart(G.sph8, bellyMat, 0, -0.025, 0.09, headPivot, 0.055, 0.042, 0.055);
  addPart(G.sph8, noseMat, 0, -0.01, 0.135, headPivot, 0.018, 0.014, 0.014);
  for (const s of [-1, 1]) {
    // Orejas triangulares erguidas con interior rosado
    const ear = addPart(G.cone8, furMat, s * 0.072, 0.105, -0.01, headPivot, 0.042, 0.095, 0.036);
    ear.rotation.z = -s * 0.22;
    const earIn = addPart(G.cone8, noseMat, s * 0.072, 0.10, 0.008, headPivot, 0.024, 0.06, 0.018);
    earIn.rotation.z = -s * 0.22;
    // Ojos felinos con pupila
    addPart(G.sph8, eyeMat, s * 0.055, 0.022, 0.092, headPivot, 0.022, 0.022, 0.016);
    addPart(G.sph8, pupilMat, s * 0.056, 0.022, 0.105, headPivot, 0.007, 0.018, 0.008);
  }

  // 4 patas finas articuladas
  const makeCatLeg = (x, z) => {
    const hip = new THREE.Group();
    hip.position.set(x, -0.03, z);
    bodyPivot.add(hip);
    addPart(G.cap, furMat, 0, -0.14, 0, hip, 0.068, 0.17, 0.068);
    addPart(G.sph8, bellyMat, 0, -0.29, 0.025, hip, 0.038, 0.024, 0.048);
    return { hip };
  };
  const legs = {
    fl: makeCatLeg(-0.075,  0.16),
    fr: makeCatLeg( 0.075,  0.16),
    bl: makeCatLeg(-0.075, -0.18),
    br: makeCatLeg( 0.075, -0.18),
  };

  // Cola larga elegante en curva S
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.06, -0.28);
  bodyPivot.add(tailPivot);
  const t1 = addPart(G.cap, furMat, 0, 0.09, -0.08, tailPivot, 0.045, 0.14, 0.045);
  t1.rotation.x = 0.65;
  const t2 = addPart(G.cap, furMat, 0, 0.25, -0.14, tailPivot, 0.04, 0.13, 0.04);
  t2.rotation.x = 0.15;

  root.scale.setScalar(p.scale);
  return { root, bodyPivot, headPivot, tailPivot, legs, baseY: 0.34 };
}

// ============================================================
// 3. GALLINA ORGÁNICA (plumaje variado, alas articuladas, cresta)
// ============================================================
function createChicken(variant = 0) {
  const palettes = [
    { key: 'chk_white', base: '#ece5d6', patch: '#d8ceb8', style: 'fur',      wing: '#e0d6c2', scale: 1.0 },
    { key: 'chk_red',   base: '#9c4b28', patch: '#6d3018', style: 'speckled', wing: '#7c381c', scale: 1.04 },
    { key: 'chk_speck', base: '#2f2d2c', patch: '#e4dfd4', style: 'speckled', wing: '#3a3836', scale: 0.96 },
    { key: 'chk_gold',  base: '#c98e3a', patch: '#8e5a22', style: 'speckled', wing: '#ad7228', scale: 1.02 },
  ];
  const p = palettes[variant % palettes.length];
  const bodyMat = stdMat('#ffffff', { map: makeCoatTex(p.key, p.base, p.patch, p.style), roughness: 0.88 });
  const wingMat = stdMat(p.wing, { roughness: 0.9 });
  const combMat = stdMat('#b82622', { roughness: 0.6 });
  const beakMat = stdMat('#d99b26', { roughness: 0.65 });
  const eyeMat = stdMat('#141210', { roughness: 0.1 });

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.26, 0);
  root.add(bodyPivot);

  // Cuerpo ovoidal plumoso + abanico de plumas de la cola
  addPart(G.sph10, bodyMat, 0, 0.0, 0.0, bodyPivot, 0.145, 0.145, 0.21);
  for (let i = -1; i <= 1; i++) {
    const f = addPart(G.sph8, wingMat, i * 0.045, 0.09, -0.19, bodyPivot, 0.032, 0.11, 0.065);
    f.rotation.x = -0.55; f.rotation.z = -i * 0.2;
  }

  // Alas articuladas a ambos costados
  const wingL = new THREE.Group(); wingL.position.set(-0.13, 0.02, 0.0); bodyPivot.add(wingL);
  addPart(G.sph8, wingMat, -0.02, -0.01, -0.01, wingL, 0.042, 0.095, 0.145);
  const wingR = new THREE.Group(); wingR.position.set( 0.13, 0.02, 0.0); bodyPivot.add(wingR);
  addPart(G.sph8, wingMat,  0.02, -0.01, -0.01, wingR, 0.042, 0.095, 0.145);

  // Cuello y cabeza articulados para picotear
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.08, 0.15);
  bodyPivot.add(neckPivot);
  addPart(G.cap, bodyMat, 0, 0.07, 0.02, neckPivot, 0.09, 0.07, 0.09);
  addPart(G.sph8, bodyMat, 0, 0.15, 0.04, neckPivot, 0.075, 0.072, 0.08);
  // Cresta roja (3 lóbulos) + barbilla + pico + ojos
  addPart(G.sph8, combMat, 0, 0.23, 0.055, neckPivot, 0.018, 0.042, 0.032);
  addPart(G.sph8, combMat, 0, 0.22, 0.02,  neckPivot, 0.018, 0.036, 0.03);
  addPart(G.sph8, combMat, 0, 0.11, 0.095, neckPivot, 0.018, 0.028, 0.018);
  const beak = addPart(G.cone8, beakMat, 0, 0.145, 0.135, neckPivot, 0.024, 0.068, 0.024);
  beak.rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) addPart(G.sph8, eyeMat, s * 0.062, 0.165, 0.068, neckPivot, 0.014, 0.014, 0.014);

  // 2 patas amarillas articuladas
  const makeFoot = x => {
    const leg = new THREE.Group();
    leg.position.set(x, -0.09, 0.0);
    bodyPivot.add(leg);
    addPart(G.cyl8, beakMat, 0, -0.08, 0, leg, 0.014, 0.16, 0.014);
    addPart(G.sph8, beakMat, 0, -0.16, 0.03, leg, 0.038, 0.012, 0.055);
    return leg;
  };
  const legs = { l: makeFoot(-0.065), r: makeFoot(0.065) };

  root.scale.setScalar(p.scale);
  return { root, bodyPivot, neckPivot, wingL, wingR, legs, baseY: 0.26 };
}

// ============================================================
// CONSTRUCCIÓN Y MÁQUINA DE ESTADOS DE ANIMALES DE LA CIUDAD
// ============================================================
export function buildCityAnimals(scene) {
  const root = new THREE.Group();
  root.name = 'cityAnimals';
  scene.add(root);

  const animals = [];
  const spawn = (kind, variant, cx, cz, radius, speed, phase, forcedState = null) => {
    const rig = kind === 'dog' ? createDog(variant) : kind === 'cat' ? createCat(variant) : createChicken(variant);
    rig.root.position.set(cx, height(cx, cz), cz);
    root.add(rig.root);
    animals.push({
      kind, rig, cx, cz, radius, speed, phase,
      x: cx, z: cz, yaw: phase,
      state: forcedState || 'walk',
      timer: 4 + (phase % 5),
      forcedState,
    });
  };

  // 4 perros de ciudad (varias razas/tamaños, visibles junto a la plaza, mercado y talleres)
  spawn('dog', 0,   8.0,   8.6, 2.2, 1.05, 0.4);   // Pinto marrón/blanco cerca de la plaza SE
  spawn('dog', 1,  15.2,  -5.5, 2.5, 1.15, 2.1);   // Sabueso dorado en zona comercial NE
  spawn('dog', 2, -13.5,  -2.2, 2.3, 1.0,  4.0);   // Pastor en acceso Oeste/Herrería
  spawn('dog', 0,  23.2, -10.2, 1.8, 0.95, 1.3);   // Perro junto a la carnicería de Tomás

  // 3 gatos con pelajes distintos
  spawn('cat', 0,  -8.2,   9.8, 1.4, 0.65, 0.9);   // Atigrado naranja en borde SO de la plaza
  spawn('cat', 1,   3.4, -31.2, 1.3, 0.58, 2.6);   // Gris humo junto al atrio de la iglesia
  spawn('cat', 2,  23.6,  21.8, 1.4, 0.62, 4.5);   // Bicolor junto a la carpintería de Bruno

  // 7 gallinas variadas picoteando en zona agrícola y carpintería
  spawn('chicken', 0, -22.2, 17.5, 1.5, 0.55, 0.2);
  spawn('chicken', 1, -20.8, 18.8, 1.3, 0.62, 1.7);
  spawn('chicken', 2, -23.8, 18.4, 1.2, 0.52, 3.1);
  spawn('chicken', 3, -18.5, 18.2, 1.4, 0.58, 4.4);
  spawn('chicken', 1, -22.8, 20.1, 1.1, 0.50, 5.3);
  spawn('chicken', 0,  23.2, 16.5, 1.3, 0.54, 2.4);
  spawn('chicken', 3,  24.8, 17.4, 1.2, 0.60, 0.8);

  const statesByKind = {
    dog:     ['walk', 'walk', 'sit', 'walk', 'lie', 'sniff'],
    cat:     ['walk', 'sit', 'stretch', 'walk', 'lie'],
    chicken: ['walk', 'peck', 'walk', 'peck', 'flap'],
  };

  return {
    group: root,
    animals,
    update(t, dt, distPlaza = 0) {
      root.visible = distPlaza < 85;
      if (distPlaza >= 55) return;
      const stepDt = Math.min(dt || 0.016, 0.1);
      for (let i = 0; i < animals.length; i++) {
        const a = animals[i];
        const r = a.rig;

        // Transición natural de estados cada varios segundos
        if (!a.forcedState) {
          a.timer -= stepDt;
          if (a.timer <= 0) {
            const list = statesByKind[a.kind];
            const idx = Math.floor((t * 0.37 + i * 1.7) % list.length);
            a.state = list[idx];
            a.timer = a.state === 'walk' ? 6.5 : a.state === 'flap' ? 1.8 : 4.2;
          }
        }

        const moving = a.state === 'walk';
        if (moving) {
          const ang = t * (a.speed / Math.max(1, a.radius)) + a.phase;
          const tx = a.cx + Math.cos(ang) * a.radius;
          const tz = a.cz + Math.sin(ang * 0.85) * a.radius;
          const dx = tx - a.x, dz = tz - a.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.001) {
            const step = Math.min(dist, a.speed * stepDt);
            a.x += (dx / dist) * step;
            a.z += (dz / dist) * step;
            const targetYaw = Math.atan2(dx, dz);
            let diff = targetYaw - a.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            a.yaw += diff * Math.min(1, stepDt * 6);
          }
        }

        r.root.position.set(a.x, height(a.x, a.z), a.z);
        r.root.rotation.y = a.yaw;

        // ---- Animación anatómica por especie ----
        if (a.kind === 'dog') {
          const cyc = t * 7.2 + a.phase;
          if (a.state === 'walk') {
            r.bodyPivot.position.y = r.baseY + Math.abs(Math.sin(cyc)) * 0.025;
            r.bodyPivot.rotation.x = 0;
            r.neckPivot.rotation.x = Math.sin(cyc * 0.5) * 0.06;
            r.headPivot.rotation.y = Math.sin(t * 1.1 + a.phase) * 0.16;
            const sw = Math.sin(cyc) * 0.52;
            r.legs.fl.hip.rotation.x =  sw; r.legs.fl.knee.rotation.x = Math.max(0, -sw) * 0.55;
            r.legs.br.hip.rotation.x =  sw; r.legs.br.knee.rotation.x = Math.max(0, -sw) * 0.5;
            r.legs.fr.hip.rotation.x = -sw; r.legs.fr.knee.rotation.x = Math.max(0,  sw) * 0.55;
            r.legs.bl.hip.rotation.x = -sw; r.legs.bl.knee.rotation.x = Math.max(0,  sw) * 0.5;
            r.tailPivot.rotation.z = Math.sin(t * 8.5 + a.phase) * 0.35;
          } else if (a.state === 'sit') {
            r.bodyPivot.position.y = r.baseY - 0.13;
            r.bodyPivot.rotation.x = -0.34;
            r.neckPivot.rotation.x = 0.24;
            r.headPivot.rotation.y = Math.sin(t * 1.4 + a.phase) * 0.28;
            r.legs.fl.hip.rotation.x = 0.32; r.legs.fl.knee.rotation.x = 0;
            r.legs.fr.hip.rotation.x = 0.32; r.legs.fr.knee.rotation.x = 0;
            r.legs.bl.hip.rotation.x = -1.05; r.legs.bl.knee.rotation.x = 1.15;
            r.legs.br.hip.rotation.x = -1.05; r.legs.br.knee.rotation.x = 1.15;
            r.tailPivot.rotation.z = Math.sin(t * 6.5 + a.phase) * 0.42;
          } else if (a.state === 'lie') {
            r.bodyPivot.position.y = r.baseY - 0.30;
            r.bodyPivot.rotation.x = 0.04;
            r.neckPivot.rotation.x = 0.08;
            r.headPivot.rotation.y = Math.sin(t * 0.8 + a.phase) * 0.22;
            r.legs.fl.hip.rotation.x = -1.25; r.legs.fl.knee.rotation.x = 0.2;
            r.legs.fr.hip.rotation.x = -1.25; r.legs.fr.knee.rotation.x = 0.2;
            r.legs.bl.hip.rotation.x = -1.2;  r.legs.bl.knee.rotation.x = 1.25;
            r.legs.br.hip.rotation.x = -1.2;  r.legs.br.knee.rotation.x = 1.25;
            r.tailPivot.rotation.z = Math.sin(t * 3.5 + a.phase) * 0.22;
          } else { // sniff
            r.bodyPivot.position.y = r.baseY - 0.03;
            r.bodyPivot.rotation.x = 0.16;
            r.neckPivot.rotation.x = 0.65 + Math.sin(t * 6.0) * 0.08;
            r.headPivot.rotation.y = Math.sin(t * 2.4 + a.phase) * 0.32;
            r.legs.fl.hip.rotation.x = -0.15; r.legs.fr.hip.rotation.x = -0.15;
            r.legs.bl.hip.rotation.x = 0; r.legs.br.hip.rotation.x = 0;
            r.tailPivot.rotation.z = Math.sin(t * 9.5 + a.phase) * 0.45;
          }
        } else if (a.kind === 'cat') {
          const cyc = t * 6.4 + a.phase;
          if (a.state === 'walk') {
            r.bodyPivot.position.y = r.baseY + Math.abs(Math.sin(cyc)) * 0.015;
            r.bodyPivot.rotation.x = 0;
            r.headPivot.rotation.y = Math.sin(t * 1.2 + a.phase) * 0.18;
            const sw = Math.sin(cyc) * 0.46;
            r.legs.fl.hip.rotation.x =  sw; r.legs.br.hip.rotation.x =  sw;
            r.legs.fr.hip.rotation.x = -sw; r.legs.bl.hip.rotation.x = -sw;
            r.tailPivot.rotation.z = Math.sin(t * 4.2 + a.phase) * 0.28;
          } else if (a.state === 'stretch') {
            r.bodyPivot.position.y = r.baseY - 0.06;
            r.bodyPivot.rotation.x = 0.38;
            r.legs.fl.hip.rotation.x = -0.85; r.legs.fr.hip.rotation.x = -0.85;
            r.legs.bl.hip.rotation.x = -0.2;  r.legs.br.hip.rotation.x = -0.2;
            r.tailPivot.rotation.z = Math.sin(t * 2.5) * 0.2;
          } else if (a.state === 'sit') {
            r.bodyPivot.position.y = r.baseY - 0.08;
            r.bodyPivot.rotation.x = -0.35;
            r.headPivot.rotation.y = Math.sin(t * 1.0 + a.phase) * 0.32;
            r.legs.fl.hip.rotation.x = 0.32; r.legs.fr.hip.rotation.x = 0.32;
            r.legs.bl.hip.rotation.x = -1.1; r.legs.br.hip.rotation.x = -1.1;
            r.tailPivot.rotation.z = Math.sin(t * 2.8 + a.phase) * 0.35;
          } else { // lie
            r.bodyPivot.position.y = r.baseY - 0.19;
            r.bodyPivot.rotation.x = 0;
            r.legs.fl.hip.rotation.x = -1.2; r.legs.fr.hip.rotation.x = -1.2;
            r.legs.bl.hip.rotation.x = -1.2; r.legs.br.hip.rotation.x = -1.2;
            r.tailPivot.rotation.z = Math.sin(t * 1.8) * 0.18;
          }
        } else {
          // Gallina: caminar con cabeceo, picotear el suelo o aletear
          const cyc = t * 9.0 + a.phase;
          if (a.state === 'walk') {
            r.bodyPivot.position.y = r.baseY + Math.abs(Math.sin(cyc)) * 0.015;
            r.bodyPivot.rotation.x = 0;
            r.neckPivot.rotation.x = Math.sin(cyc) * 0.16;
            r.wingL.rotation.z = 0; r.wingR.rotation.z = 0;
            r.legs.l.rotation.x =  Math.sin(cyc) * 0.55;
            r.legs.r.rotation.x = -Math.sin(cyc) * 0.55;
          } else if (a.state === 'peck') {
            const pck = Math.max(0, Math.sin(t * 7.5 + a.phase));
            r.bodyPivot.position.y = r.baseY - pck * 0.04;
            r.bodyPivot.rotation.x = pck * 0.42;
            r.neckPivot.rotation.x = 0.45 + pck * 0.72;
            r.wingL.rotation.z = 0; r.wingR.rotation.z = 0;
            r.legs.l.rotation.x = 0; r.legs.r.rotation.x = 0;
          } else { // flap
            const flp = Math.abs(Math.sin(t * 18.0 + a.phase));
            r.bodyPivot.position.y = r.baseY + flp * 0.07;
            r.bodyPivot.rotation.x = -0.15;
            r.neckPivot.rotation.x = -0.1;
            r.wingL.rotation.z =  0.35 + flp * 0.85;
            r.wingR.rotation.z = -0.35 - flp * 0.85;
            r.legs.l.rotation.x = 0; r.legs.r.rotation.x = 0;
          }
        }
      }
    },
  };
}
