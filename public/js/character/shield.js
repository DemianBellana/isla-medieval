// Escudo medieval redondo de madera de roble con aro metálico envejecido, cruceta remachada,
// umbo central forjado, empuñadura interior y correa de antebrazo (enarme).
// Orientación canónica: cara frontal (+Z), cara trasera y empuñadura (-Z), radio 0.34 m.
import * as THREE from 'three';

const geoCache = new Map();
const texCache = new Map();
const cached = (k, fn) => (geoCache.has(k) ? geoCache.get(k) : (geoCache.set(k, fn()), geoCache.get(k)));

function prng(seed) {
  let s = seed | 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return ((s >>> 0) % 10000) / 10000; };
}

// Textura artesanal de tablones de roble con vetas naturales, uniones, marcas de uso y desgaste en bordes
function oakPlankTexture(isIron) {
  const key = isIron ? 'oak_shield_iron' : 'oak_shield_wood';
  if (texCache.has(key)) return texCache.get(key);
  const N = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  const rng = prng(isIron ? 9137 : 4219);

  // 6 tablones verticales de roble con variaciones naturales de tono marrón
  const planks = 6;
  const pw = N / planks;
  const tones = isIron
    ? [[74, 62, 52], [64, 54, 46], [82, 68, 56], [68, 57, 48], [78, 65, 53], [62, 52, 44]]
    : [[132, 82, 42], [116, 70, 34], [144, 92, 48], [108, 64, 31], [138, 86, 44], [122, 74, 37]];

  for (let p = 0; p < planks; p++) {
    const x0 = Math.floor(p * pw);
    const x1 = Math.ceil((p + 1) * pw);
    const [br, bg, bb] = tones[p];
    g.fillStyle = `rgb(${br},${bg},${bb})`;
    g.fillRect(x0, 0, x1 - x0, N);

    // Vetas orgánicas verticales a lo largo de cada tablón
    for (let x = x0; x < x1; x++) {
      const wave = Math.sin(x * 0.45 + p * 1.9) * 9 + (rng() - 0.5) * 10;
      const shade = Math.round(wave);
      g.fillStyle = shade >= 0 ? `rgba(255,215,165,${Math.min(0.16, shade * 0.009)})` : `rgba(25,12,4,${Math.min(0.24, -shade * 0.013)})`;
      g.fillRect(x, 0, 1, N);
    }
    // Anillos y nudos sutiles de madera de roble
    for (let k = 0; k < 3; k++) {
      const kx = x0 + 6 + rng() * Math.max(4, pw - 12);
      const ky = 18 + rng() * (N - 36);
      const rx = 2.5 + rng() * 3.5;
      const ry = 8 + rng() * 14;
      g.strokeStyle = 'rgba(34,18,7,0.34)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.ellipse(kx, ky, rx, ry, (rng() - 0.5) * 0.15, 0, Math.PI * 2);
      g.stroke();
    }
    // Junta oscura y bisel entre tablones unidos
    g.fillStyle = 'rgba(20,10,4,0.78)';
    g.fillRect(x0, 0, 2, N);
    g.fillStyle = 'rgba(220,170,110,0.14)';
    g.fillRect(x0 + 2, 0, 1, N);
  }

  // Pequeñas marcas, rayaduras diagonales y golpes de batalla
  for (let i = 0; i < 24; i++) {
    const sx = 24 + rng() * (N - 48);
    const sy = 24 + rng() * (N - 48);
    const len = 8 + rng() * 24;
    const ang = (rng() - 0.5) * 1.4;
    g.strokeStyle = i % 3 === 0 ? 'rgba(210,165,112,0.22)' : 'rgba(22,12,5,0.42)';
    g.lineWidth = 0.8 + rng() * 1.1;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    g.stroke();
  }

  // Oscurecimiento natural por desgaste y suciedad hacia el aro metálico y detrás del umbo
  const grad = g.createRadialGradient(N / 2, N / 2, N * 0.12, N / 2, N / 2, N * 0.50);
  grad.addColorStop(0, 'rgba(18,10,4,0.22)');
  grad.addColorStop(0.32, 'rgba(0,0,0,0)');
  grad.addColorStop(0.76, 'rgba(22,12,5,0.14)');
  grad.addColorStop(1, 'rgba(16,9,4,0.52)');
  g.fillStyle = grad;
  g.fillRect(0, 0, N, N);

  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

// Textura de hierro forjado y envejecido con martillado y pátina oscura
function agedIronTexture() {
  if (texCache.has('aged_iron')) return texCache.get('aged_iron');
  const N = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  const rng = prng(7731);
  g.fillStyle = '#47433f';
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 320; i++) {
    const x = rng() * N, y = rng() * N, r = 1.5 + rng() * 5;
    const lum = 48 + Math.floor(rng() * 46);
    g.fillStyle = `rgba(${lum + 4},${lum + 1},${lum - 3},0.32)`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // Pátina sutil de óxido viejo
  for (let i = 0; i < 45; i++) {
    g.fillStyle = 'rgba(92,58,32,0.16)';
    g.beginPath();
    g.arc(rng() * N, rng() * N, 2 + rng() * 6, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  texCache.set('aged_iron', t);
  return t;
}

export function buildMedievalRoundShield(item, makeMat, hd = false) {
  const g = new THREE.Group();
  const isIron = item === 'escudo_hierro';
  const R = isIron ? 0.35 : 0.335;
  const segs = 28;

  const oakTex = oakPlankTexture(isIron);
  const ironTex = agedIronTexture();

  const oakFrontMat = makeMat('#ffffff', {
    map: oakTex,
    roughness: hd ? 0.80 : 0.90,
    metalness: 0.04,
  });
  const oakBackMat = makeMat(isIron ? '#948678' : '#b89d82', {
    map: oakTex,
    roughness: 0.86,
    metalness: 0.03,
  });
  const ironMat = makeMat(isIron ? '#9a9ea4' : '#7c756d', {
    map: ironTex,
    roughness: hd ? 0.48 : 0.62,
    metalness: hd ? 0.72 : 0.45,
  });
  const bossMat = makeMat(isIron ? '#b6bac2' : '#8f877d', {
    map: ironTex,
    roughness: hd ? 0.38 : 0.55,
    metalness: hd ? 0.80 : 0.55,
  });
  const rivetMat = makeMat(isIron ? '#d2b474' : '#a49b8f', {
    roughness: 0.40,
    metalness: hd ? 0.82 : 0.5,
  });
  const leatherMat = makeMat('#754a2b', { roughness: 0.84, metalness: 0.05 });

  // 1) Cuerpo circular de tablones de roble (cara frontal con ligero bisel + respaldo trasero)
  const diskFront = new THREE.Mesh(
    cached(`sh_disk_f_${isIron ? 'i' : 'w'}`, () => {
      const geo = new THREE.CylinderGeometry(R - 0.008, R, 0.018, segs);
      geo.rotateX(Math.PI / 2);
      return geo;
    }),
    oakFrontMat,
  );
  diskFront.position.z = 0.004;

  const diskBack = new THREE.Mesh(
    cached(`sh_disk_b_${isIron ? 'i' : 'w'}`, () => {
      const geo = new THREE.CylinderGeometry(R - 0.004, R - 0.01, 0.014, segs);
      geo.rotateX(Math.PI / 2);
      return geo;
    }),
    oakBackMat,
  );
  diskBack.position.z = -0.008;
  g.add(diskFront, diskBack);

  // 2) Aro perimetral reforzado de hierro envejecido + 16 remaches alrededor del borde
  const rim = new THREE.Mesh(
    cached(`sh_rim_round_${isIron ? 'i' : 'w'}`, () => new THREE.TorusGeometry(R, 0.019, 8, segs)),
    ironMat,
  );
  rim.position.z = 0.002;
  g.add(rim);

  const rivetGeo = cached('sh_rivet', () => new THREE.SphereGeometry(0.0085, 6, 5));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rv = new THREE.Mesh(rivetGeo, rivetMat);
    rv.position.set(Math.cos(a) * R, Math.sin(a) * R, 0.018);
    g.add(rv);
  }

  // 3) Bandas metálicas de refuerzo en cruz (aspecto medieval artesanal con remaches)
  const strapLen = (R - 0.012) * 2;
  const strapH = new THREE.Mesh(cached(`sh_str_h_${isIron ? 'i' : 'w'}`, () => new THREE.BoxGeometry(strapLen, 0.044, 0.010)), ironMat);
  const strapV = new THREE.Mesh(cached(`sh_str_v_${isIron ? 'i' : 'w'}`, () => new THREE.BoxGeometry(0.044, strapLen, 0.010)), ironMat);
  strapH.position.z = 0.014;
  strapV.position.z = 0.0145;
  g.add(strapH, strapV);

  for (const d of [-0.25, -0.175, 0.175, 0.25]) {
    const rH = new THREE.Mesh(rivetGeo, rivetMat);
    rH.position.set(d, 0, 0.020);
    const rV = new THREE.Mesh(rivetGeo, rivetMat);
    rV.position.set(0, d, 0.020);
    g.add(rH, rV);
  }

  // 4) Collar metálico central y umbo (cúpula forjada medieval) con 6 remaches
  const collar = new THREE.Mesh(
    cached('sh_collar', () => new THREE.CylinderGeometry(0.112, 0.122, 0.014, 16).rotateX(Math.PI / 2)),
    ironMat,
  );
  collar.position.z = 0.016;
  const bossRing = new THREE.Mesh(
    cached('sh_boss_ring', () => new THREE.TorusGeometry(0.072, 0.009, 6, 18)),
    ironMat,
  );
  bossRing.position.z = 0.024;
  const boss = new THREE.Mesh(
    cached('sh_umbo', () => new THREE.SphereGeometry(0.068, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.54).rotateX(Math.PI / 2)),
    bossMat,
  );
  boss.position.z = 0.022;
  g.add(collar, bossRing, boss);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const rv = new THREE.Mesh(rivetGeo, rivetMat);
    rv.position.set(Math.cos(a) * 0.095, Math.sin(a) * 0.095, 0.023);
    g.add(rv);
  }

  // 5) Herrajes traseros reales (-Z): empuñadura central de madera para la mano + correa de cuero (enarme) para el antebrazo
  const gripBar = new THREE.Mesh(
    cached('sh_grip_bar', () => new THREE.CylinderGeometry(0.017, 0.017, 0.17, 8)),
    leatherMat,
  );
  gripBar.position.set(0, -0.015, -0.048);
  const gripPostTop = new THREE.Mesh(cached('sh_grip_post', () => new THREE.BoxGeometry(0.026, 0.024, 0.040)), ironMat);
  gripPostTop.position.set(0, 0.062, -0.028);
  const gripPostBot = gripPostTop.clone();
  gripPostBot.position.set(0, -0.092, -0.028);

  // Refuerzo metálico trasero horizontal donde ancla la empuñadura
  const backBrace = new THREE.Mesh(cached('sh_back_brace', () => new THREE.BoxGeometry(R * 1.45, 0.036, 0.008)), ironMat);
  backBrace.position.set(0, -0.015, -0.016);

  // Correa curva de cuero superior para sujetar el antebrazo izquierdo (siempre hacia -Z, detrás del escudo)
  const strapArc = new THREE.Mesh(
    cached('sh_arm_strap', () => new THREE.TorusGeometry(0.048, 0.011, 6, 12, Math.PI)),
    leatherMat,
  );
  strapArc.rotation.set(-Math.PI / 2, 0, 0);
  strapArc.position.set(0, 0.125, -0.016);

  g.add(backBrace, gripBar, gripPostTop, gripPostBot, strapArc);
  return g;
}
