// Sistema de pesca estilo Albion Online:
// - Texturas detalladas de peces por especie (escamas, manchas, rayas, branquias, ojos)
// - Peces 3D nadando en el agua cercana + pez saltando con su textura real al pescarlo
// - Boya 3D flotante, sedal y ondas de agua al esperar y al picar
// - Minijuego de tensión (mantener / soltar clic izquierdo para mantener la boya en zona verde)
import * as THREE from 'three';
import { WATER, waterDepth } from '/shared/world.js';
import { ITEMS } from '/shared/data.js';
import { HD, mat } from './models.js';
import { iconOf } from './icons.js';

const FISH_STYLES = {
  sardina:          { top: '#4a6882', mid: '#9db8cf', belly: '#e8f1f7', fin: '#6a849c', pattern: 'stripes', len: 0.42, wid: 0.12 },
  carpa:            { top: '#6d5836', mid: '#a88a56', belly: '#e3d5b2', fin: '#8a6434', pattern: 'stripes', len: 0.52, wid: 0.16 },
  trucha:           { top: '#3c5e44', mid: '#6f9670', belly: '#e3dbc8', fin: '#8a6c4e', pattern: 'spots',   len: 0.56, wid: 0.16 },
  lubina:           { top: '#2b5466', mid: '#568c9e', belly: '#d8e8ed', fin: '#3c6a7a', pattern: 'bars',    len: 0.68, wid: 0.19 },
  salmon:           { top: '#3a5d6e', mid: '#7ba2b0', belly: '#e8c4b8', fin: '#b8685c', pattern: 'spots',   len: 0.72, wid: 0.19 },
  atun:             { top: '#1a2f57', mid: '#3a6296', belly: '#c8d9eb', fin: '#d4b84a', pattern: 'tuna',    len: 0.92, wid: 0.25 },
  bacalao:          { top: '#445242', mid: '#7d8a75', belly: '#dfe5d8', fin: '#5f6e59', pattern: 'spots',   len: 0.84, wid: 0.23 },
  pez_espada:       { top: '#1d3a6b', mid: '#4876b5', belly: '#dce8f5', fin: '#274d8c', pattern: 'tuna',    len: 1.05, wid: 0.22, sword: true },
  anguila_nocturna: { top: '#1d1c36', mid: '#3b3c6e', belly: '#7ee6c4', fin: '#52bfa8', pattern: 'gold',    len: 0.96, wid: 0.11 },
  pez_dorado:       { top: '#c97810', mid: '#f2b82e', belly: '#fff2a8', fin: '#e88b18', pattern: 'gold',    len: 0.74, wid: 0.21 },
};

const texCache = new Map();
export function fishTexture(species = 'sardina') {
  if (texCache.has(species)) return texCache.get(species);
  const st = FISH_STYLES[species] ?? FISH_STYLES.sardina;
  const W = HD ? 128 : 32, H = HD ? 64 : 16;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');

  // Degradado dorso -> costado -> vientre
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, st.top);
  grad.addColorStop(0.45, st.mid);
  grad.addColorStop(0.75, st.belly);
  grad.addColorStop(1, st.belly);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // Escamas imbricadas
  const stepX = HD ? 8 : 3, stepY = HD ? 7 : 3;
  g.strokeStyle = 'rgba(20, 28, 36, 0.22)';
  g.lineWidth = HD ? 1.2 : 0.8;
  for (let row = 0; row * stepY < H * 0.82; row++) {
    const off = (row % 2) * (stepX * 0.5);
    for (let x = -stepX; x < W + stepX; x += stepX) {
      g.beginPath();
      g.arc(x + off, row * stepY + 2, stepX * 0.52, 0.15, Math.PI - 0.15);
      g.stroke();
    }
  }

  // Patrones propios de cada especie
  if (st.pattern === 'spots') {
    g.fillStyle = '#253322aa';
    for (let i = 0; i < (HD ? 28 : 9); i++) {
      const x = W * (0.22 + ((i * 37) % 68) / 100);
      const y = H * (0.14 + ((i * 53) % 42) / 100);
      g.beginPath(); g.arc(x, y, HD ? 2.2 : 1, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#e07a6877';
    g.fillRect(W * 0.18, H * 0.44, W * 0.68, H * 0.09);
  } else if (st.pattern === 'bars') {
    g.fillStyle = 'rgba(18, 36, 46, 0.30)';
    for (let i = 0; i < 6; i++) g.fillRect(W * (0.24 + i * 0.11), 0, W * 0.045, H * 0.62);
  } else if (st.pattern === 'tuna') {
    g.fillStyle = '#d4b84aaa';
    g.fillRect(W * 0.18, H * 0.38, W * 0.7, H * 0.08);
  } else if (st.pattern === 'gold') {
    g.fillStyle = 'rgba(255, 252, 200, 0.45)';
    for (let i = 0; i < 5; i++) g.fillRect(W * (0.22 + i * 0.13), H * 0.2, W * 0.05, H * 0.38);
  } else {
    g.fillStyle = 'rgba(255, 255, 255, 0.32)';
    g.fillRect(W * 0.15, H * 0.42, W * 0.72, H * 0.10);
  }

  // Branquia + ojo realista cerca del frente (x = 0.14..0.24)
  g.strokeStyle = 'rgba(20, 18, 16, 0.55)';
  g.lineWidth = HD ? 2.4 : 1;
  g.beginPath(); g.arc(W * 0.27, H * 0.48, H * 0.24, -0.7, 0.7); g.stroke();
  g.fillStyle = '#f5efe0';
  g.beginPath(); g.arc(W * 0.14, H * 0.38, H * 0.12, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#101216';
  g.beginPath(); g.arc(W * 0.13, H * 0.38, H * 0.07, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(W * 0.12, H * 0.34, H * 0.028, 0, Math.PI * 2); g.fill();

  const tex = new THREE.CanvasTexture(cv);
  if (!HD) { tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; }
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(species, tex);
  return tex;
}

const fishGeoCache = new Map();
function bodyGeo() {
  if (fishGeoCache.has('body')) return fishGeoCache.get('body');
  const g = new THREE.SphereGeometry(0.5, 14, 10);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // Elongar a lo largo de Z (-0.5 frente, +0.5 cola), afinar cola y aplanar costados
    const t = z + 0.5; // 0 cabeza -> 1 cola
    const taper = t < 0.25 ? 0.55 + t * 1.8 : Math.max(0.16, 1.0 - (t - 0.25) * 1.05);
    x *= 0.36 * taper;
    y *= 0.58 * taper;
    z *= 1.0;
    p.setXYZ(i, x, y, z);
    uv.setXY(i, t, 0.5 + y / 0.62);
  }
  g.computeVertexNormals();
  fishGeoCache.set('body', g);
  return g;
}

export function buildFishMesh(species = 'sardina') {
  const st = FISH_STYLES[species] ?? FISH_STYLES.sardina;
  const root = new THREE.Group();
  const bodyM = mat('#ffffff', { map: fishTexture(species), ...(HD ? { roughness: 0.38, metalness: 0.12 } : {}) });
  const finM = mat(st.fin, { side: THREE.DoubleSide });

  const body = new THREE.Mesh(bodyGeo(), bodyM);
  body.scale.set(st.wid * 2.4, st.wid * 2.1, st.len);
  root.add(body);

  if (st.sword) {
    const bill = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.42, 5), finM);
    bill.rotation.x = -Math.PI / 2;
    bill.position.set(0, 0.01, -st.len * 0.64);
    root.add(bill);
  }

  // Aleta dorsal
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(st.wid * 0.45, st.len * 0.36, 3), finM);
  dorsal.rotation.x = -Math.PI / 2 - 0.35;
  dorsal.scale.set(0.22, 1, 1);
  dorsal.position.set(0, st.wid * 0.62, st.len * 0.04);
  root.add(dorsal);

  // Aletas pectorales
  for (const s of [-1, 1]) {
    const pf = new THREE.Mesh(new THREE.ConeGeometry(st.wid * 0.32, st.len * 0.24, 3), finM);
    pf.position.set(s * st.wid * 0.42, -st.wid * 0.12, -st.len * 0.08);
    pf.rotation.set(0.4, s * 0.5, s * 1.15);
    pf.scale.set(0.25, 1, 1);
    root.add(pf);
  }

  // Cola articulada que colea
  const tail = new THREE.Group();
  tail.position.set(0, 0, st.len * 0.46);
  const fin = new THREE.Mesh(new THREE.ConeGeometry(st.wid * 0.72, st.len * 0.36, 3), finM);
  fin.rotation.x = -Math.PI / 2;
  fin.scale.set(0.18, 1, 1);
  fin.position.z = st.len * 0.16;
  tail.add(fin);
  root.add(tail);

  root.userData = { tail, species, len: st.len };
  return root;
}

export function createFishingController(scene, send, note) {
  const group = new THREE.Group();
  scene.add(group);

  // Boya bicolor roja y blanca flotante
  const bobber = new THREE.Group();
  bobber.add(new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#d93829')));
  bobber.add(new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#f2ede0')));
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 6), mat('#f2ede0'));
  pin.position.y = 0.10;
  bobber.add(pin);
  bobber.visible = false;
  group.add(bobber);

  // Ondas de agua alrededor de la boya
  const ringGeo = new THREE.RingGeometry(0.10, 0.16, 18);
  ringGeo.rotateX(-Math.PI / 2);
  const ripples = [0, 1].map(() => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#e8f6ff', transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false }));
    m.visible = false;
    group.add(m);
    return m;
  });

  // Sedal 3D desde el jugador hasta la boya
  const linePts = new Float32Array(24); // 8 puntos en catenaria suave
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePts, 3));
  const lineMesh = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#eef0e6', transparent: true, opacity: 0.85 }));
  lineMesh.frustumCulled = false;
  lineMesh.visible = false;
  group.add(lineMesh);

  // Peces 3D nadando en el agua cercana al jugador (cardumen ambiental)
  const SPECIES = Object.keys(FISH_STYLES);
  const ambientFish = [];
  for (let i = 0; i < 12; i++) {
    const sp = SPECIES[i % SPECIES.length];
    const mesh = buildFishMesh(sp);
    mesh.visible = false;
    group.add(mesh);
    ambientFish.push({
      mesh, sp, x: 0, z: 0, cx: 0, cz: 0, r: 1.4 + (i % 4) * 0.65,
      ang: i * 1.1, spd: 0.55 + (i % 3) * 0.22, dir: i % 2 ? 1 : -1, active: false,
    });
  }

  // Pez saltando fuera del agua al pescarlo
  let jumpFish = null;

  // Estado del minijuego Albion Online
  const st = {
    phase: 'idle', // idle | wait | bite | reel
    x: 0, z: 0, fishId: 'sardina', diff: 1, reelBonus: 0,
    holding: false,
    tension: 0.5,    // 0 (flojo) .. 1 (muy tenso), zona verde: 0.24..0.76
    progress: 0.16,  // 0 .. 1 captura completa
    danger: 0,       // tiempo acumulado en zona roja
    biteT: 0,
    rippleT: 0,
    fishScanT: 0,
    sentCatch: false,
  };

  function uiEl() { return document.getElementById('fishbar'); }

  function renderUI() {
    const el = uiEl();
    if (!el) return;
    if (st.phase === 'idle') { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const title = el.querySelector('#fishtitle');
    const sub = el.querySelector('#fishsub');
    const track = el.querySelector('#fishtrack');
    const marker = el.querySelector('#fishmarker');
    const progWrap = el.querySelector('#fishprogwrap');
    const progFill = el.querySelector('#fishprog');
    const img = el.querySelector('#fishicon');

    if (st.phase === 'wait') {
      el.classList.remove('bite', 'reel');
      el.classList.add('wait');
      title.textContent = 'Esperando que pique…';
      sub.textContent = 'Mantené la calma · Cuando pique hacé clic izquierdo';
      track.classList.add('hidden');
      progWrap.classList.add('hidden');
      if (img) img.src = iconOf('cana');
    } else if (st.phase === 'bite') {
      el.classList.remove('wait', 'reel');
      el.classList.add('bite');
      title.textContent = '¡PICÓ! ¡CLAVÁ EL ANZUELO!';
      sub.textContent = 'Hacé CLIC IZQUIERDO ahora para enganchar el pez';
      track.classList.add('hidden');
      progWrap.classList.add('hidden');
      if (img) img.src = iconOf(st.fishId);
    } else if (st.phase === 'reel') {
      el.classList.remove('wait', 'bite');
      el.classList.add('reel');
      const inSafe = st.tension >= 0.24 && st.tension <= 0.76;
      title.textContent = inSafe ? '¡Mantenelo en la zona verde!' : st.tension > 0.76 ? '¡SOLTÁ EL CLIC! Se corta el hilo' : '¡MANTENÉ CLIC! Se escapa';
      sub.textContent = 'Mantené clic izq. para tirar (→) · Soltá para aflojar (←)';
      track.classList.remove('hidden');
      progWrap.classList.remove('hidden');
      if (marker) marker.style.left = `${(st.tension * 100).toFixed(1)}%`;
      if (progFill) progFill.style.width = `${Math.max(0, Math.min(100, st.progress * 100)).toFixed(1)}%`;
      if (img) img.src = iconOf(st.fishId);
    }
  }

  function spawnJumpFish(fishId, x, z, playerPos) {
    if (jumpFish) group.remove(jumpFish.mesh);
    const mesh = buildFishMesh(fishId);
    mesh.scale.setScalar(1.35);
    group.add(mesh);
    jumpFish = {
      mesh, t: 0, dur: 1.35,
      sx: x, sz: z,
      ex: playerPos ? (x * 0.35 + playerPos.x * 0.65) : x,
      ez: playerPos ? (z * 0.35 + playerPos.z * 0.65) : z,
    };
  }

  function onState(m, playerPos) {
    if (m.phase === 'wait') {
      Object.assign(st, { phase: 'wait', x: m.x, z: m.z, fishId: m.fishId ?? 'sardina', diff: m.diff ?? 1, holding: false, sentCatch: false });
      bobber.visible = true;
      lineMesh.visible = true;
      note?.('Lanzaste la boya… esperá a que pique.');
    } else if (m.phase === 'bite') {
      Object.assign(st, { phase: 'bite', x: m.x ?? st.x, z: m.z ?? st.z, fishId: m.fishId ?? st.fishId, diff: m.diff ?? st.diff, biteT: 0 });
      note?.('¡PICÓ! Hacé clic izquierdo para clavar!');
    } else if (m.phase === 'reel') {
      Object.assign(st, { phase: 'reel', fishId: m.fishId ?? st.fishId, diff: m.diff ?? st.diff, reelBonus: m.reelBonus ?? st.reelBonus ?? 0, tension: 0.50, progress: 0.16, danger: 0, sentCatch: false });
    } else if (m.phase === 'caught') {
      spawnJumpFish(m.fishId ?? st.fishId, m.x ?? st.x, m.z ?? st.z, playerPos);
      st.phase = 'idle'; st.holding = false;
      bobber.visible = false; lineMesh.visible = false;
      ripples.forEach(r => (r.visible = false));
    } else {
      st.phase = 'idle'; st.holding = false;
      bobber.visible = false; lineMesh.visible = false;
      ripples.forEach(r => (r.visible = false));
    }
    renderUI();
  }

  function onMouseDown() {
    if (st.phase === 'bite') {
      st.holding = true;
      send({ t: 'fish', op: 'hook' });
      return true;
    }
    if (st.phase === 'reel') {
      st.holding = true;
      return true;
    }
    if (st.phase === 'wait') {
      send({ t: 'fish', op: 'cast' }); // cancela si clic antes de picar
      return true;
    }
    return false;
  }

  function onMouseUp() {
    st.holding = false;
  }

  function populateNearbyFish(px, pz) {
    for (const f of ambientFish) {
      if (f.active && Math.hypot(f.cx - px, f.cz - pz) < 28 && waterDepth(f.cx, f.cz) > 0.35) continue;
      f.active = false;
      f.mesh.visible = false;
      for (let tries = 0; tries < 10; tries++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 4 + Math.random() * 19;
        const cx = px + Math.cos(ang) * dist, cz = pz + Math.sin(ang) * dist;
        const d = waterDepth(cx, cz);
        if (d > 0.45) {
          const sp = d > 3.2 ? (Math.random() < 0.25 ? 'pez_dorado' : 'atun')
            : d > 1.5 ? (Math.random() < 0.5 ? 'lubina' : 'trucha')
            : (Math.random() < 0.5 ? 'sardina' : 'trucha');
          if (f.sp !== sp) {
            group.remove(f.mesh);
            f.mesh = buildFishMesh(sp);
            f.sp = sp;
            group.add(f.mesh);
          }
          f.cx = cx; f.cz = cz; f.x = cx; f.z = cz;
          f.r = Math.min(2.2, Math.max(0.8, d * 0.7));
          f.active = true; f.mesh.visible = true;
          break;
        }
      }
    }
  }

  function update(playerPos, yaw, t, dt) {
    const safeDt = Math.min(0.1, dt || 0.016);
    st.fishScanT += safeDt;
    if (st.fishScanT > 1.2 && playerPos) {
      st.fishScanT = 0;
      populateNearbyFish(playerPos.x, playerPos.z);
    }

    // Animar cardúmenes 3D en el agua
    for (let i = 0; i < ambientFish.length; i++) {
      const f = ambientFish[i];
      if (!f.active) continue;
      // Si estamos esperando pique o picando, el pez #0 se acerca a la boya
      if (i === 0 && (st.phase === 'wait' || st.phase === 'bite' || st.phase === 'reel')) {
        const tx = st.x + Math.cos(t * 2.2) * (st.phase === 'wait' ? 0.55 : 0.15);
        const tz = st.z + Math.sin(t * 2.2) * (st.phase === 'wait' ? 0.55 : 0.15);
        const dx = tx - f.x, dz = tz - f.z;
        f.x += dx * Math.min(1, safeDt * 2.8);
        f.z += dz * Math.min(1, safeDt * 2.8);
        f.mesh.position.set(f.x, WATER - 0.18, f.z);
        f.mesh.rotation.y = Math.atan2(-dx, -dz);
        f.mesh.userData.tail.rotation.y = Math.sin(t * (st.phase === 'wait' ? 9 : 18)) * 0.45;
        f.mesh.visible = true;
        continue;
      }
      f.ang += f.spd * f.dir * safeDt;
      const nx = f.cx + Math.cos(f.ang) * f.r;
      const nz = f.cz + Math.sin(f.ang) * f.r;
      if (waterDepth(nx, nz) > 0.25) {
        const dx = nx - f.x, dz = nz - f.z;
        f.x = nx; f.z = nz;
        f.mesh.position.set(f.x, WATER - 0.22 + Math.sin(t * 1.8 + i) * 0.04, f.z);
        f.mesh.rotation.y = Math.atan2(-dx, -dz);
        f.mesh.userData.tail.rotation.y = Math.sin(t * 8 + i) * 0.32;
      } else {
        f.dir *= -1;
      }
    }

    // Animar pez saltando fuera del agua al atraparlo
    if (jumpFish) {
      jumpFish.t += safeDt;
      const p = jumpFish.t / jumpFish.dur;
      if (p >= 1) {
        group.remove(jumpFish.mesh);
        jumpFish = null;
      } else {
        const x = jumpFish.sx + (jumpFish.ex - jumpFish.sx) * p;
        const z = jumpFish.sz + (jumpFish.ez - jumpFish.sz) * p;
        const y = WATER + Math.sin(p * Math.PI) * 2.1;
        jumpFish.mesh.position.set(x, y, z);
        jumpFish.mesh.rotation.y = Math.atan2(jumpFish.sx - jumpFish.ex, jumpFish.sz - jumpFish.ez);
        jumpFish.mesh.rotation.x = (0.5 - p) * 1.4;
        jumpFish.mesh.userData.tail.rotation.y = Math.sin(t * 28) * 0.6;
      }
    }

    if (st.phase === 'idle') return;

    // Boya 3D + ondas + sedal
    st.rippleT += safeDt;
    const waveY = WATER + Math.sin(t * 2.4 + st.x * 0.3) * 0.05;
    let bobY = waveY;
    if (st.phase === 'bite') {
      st.biteT += safeDt;
      bobY = waveY - 0.16 - Math.abs(Math.sin(t * 16)) * 0.10;
    } else if (st.phase === 'reel') {
      const pullOff = (st.tension - 0.5) * 0.35;
      bobY = waveY - 0.09 + Math.sin(t * 14) * 0.05;
      bobber.position.set(st.x + Math.cos(t * 6) * 0.18 + pullOff, bobY, st.z + Math.sin(t * 5) * 0.18);
    }
    if (st.phase !== 'reel') bobber.position.set(st.x, bobY, st.z);
    bobber.rotation.z = Math.sin(t * (st.phase === 'wait' ? 2.5 : 14)) * (st.phase === 'wait' ? 0.15 : 0.45);

    ripples.forEach((rp, idx) => {
      const speed = st.phase === 'wait' ? 0.45 : 1.5;
      const ph = (st.rippleT * speed + idx * 0.5) % 1;
      rp.visible = true;
      rp.position.set(bobber.position.x, WATER + 0.03, bobber.position.z);
      const sc = 0.8 + ph * (st.phase === 'wait' ? 4.5 : 8.5);
      rp.scale.set(sc, sc, 1);
      rp.material.opacity = (1 - ph) * (st.phase === 'wait' ? 0.45 : 0.85);
    });

    if (playerPos) {
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const sx = playerPos.x + fx * 1.15 + rx * 0.35;
      const sy = playerPos.y + 1.55;
      const sz = playerPos.z + fz * 1.15 + rz * 0.35;
      const posArr = lineGeo.attributes.position.array;
      for (let i = 0; i < 8; i++) {
        const u = i / 7;
        const sag = st.phase === 'reel' ? Math.sin(u * Math.PI) * 0.05 : Math.sin(u * Math.PI) * 0.35;
        posArr[i * 3] = sx + (bobber.position.x - sx) * u;
        posArr[i * 3 + 1] = sy + (bobber.position.y + 0.14 - sy) * u - sag;
        posArr[i * 3 + 2] = sz + (bobber.position.z - sz) * u;
      }
      lineGeo.attributes.position.needsUpdate = true;
    }

    // Física del minijuego de tensión estilo Albion Online (responsiva y justa)
    if (st.phase === 'reel' && !st.sentCatch) {
      const rb = st.reelBonus ?? 0;
      const surge = Math.sin(t * (2.6 + st.diff * 1.1)) * 0.10 * st.diff * Math.max(0.55, 1 - rb * 0.8);
      const fishPull = Math.max(0.24, (0.34 + 0.11 * st.diff) * (1 - rb * 0.45)) + Math.max(0, surge);
      const playerPull = st.holding ? (0.92 + rb * 0.25) : 0;
      st.tension = Math.max(0, Math.min(1, st.tension + (playerPull - fishPull) * safeDt));

      const pad = Math.min(0.08, rb * 0.18);
      const inGreen = st.tension >= (0.24 - pad) && st.tension <= (0.76 + pad);
      if (inGreen) {
        const centerBonus = 1 - Math.abs(st.tension - 0.5) * 1.2;
        st.progress = Math.min(1, st.progress + (0.25 + rb * 0.18 + centerBonus * 0.14) * safeDt);
        st.danger = Math.max(0, st.danger - safeDt * 1.4);
      } else {
        st.progress = Math.max(0, st.progress - 0.07 * safeDt);
        if (st.tension <= 0.03 || st.tension >= 0.97) st.danger += safeDt;
      }

      renderUI();

      if (st.progress >= 1) {
        st.sentCatch = true;
        send({ t: 'fish', op: 'catch', ok: true });
      } else if (st.danger >= 0.85) {
        st.sentCatch = true;
        const reason = st.tension >= 0.97 ? '¡Demasiada tensión! Se cortó el hilo.' : '¡Hilo demasiado flojo! Se escapó el pez.';
        send({ t: 'fish', op: 'catch', ok: false, reason });
      }
    }
  }

  return {
    get active() { return st.phase !== 'idle'; },
    get phase() { return st.phase; },
    onState, onMouseDown, onMouseUp, update, renderUI,
    spawnJumpFish,
    setDebugState(patch) { Object.assign(st, patch); bobber.visible = st.phase !== 'idle'; lineMesh.visible = st.phase !== 'idle'; renderUI(); },
  };
}
