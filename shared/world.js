// Mundo determinista compartido por cliente y servidor: ambos calculan el mismo terreno.
export const SECTOR = 64;
export const WORLD_HALF = 768;          // Ampliar el mundo = subir este valor
export const WATER = 0;
export const SPAWN = { x: 0, z: 0, r: 26 }; // plaza segura: sin PvP ni construcción
export const CAVES = [ { x: 250, z: -210 }, { x: -340, z: 180 }, { x: 120, z: 390 }, { x: -200, z: -380 } ];
export const CAVE_R = 14;
export const TOWN_R = 52;               // zona del pueblo: sin recursos ni construcciones
// Edificios sólidos [x, z, ancho, fondo, alto]
export const TOWN = {
  iglesia: [-4, -40, 16, 14, 13],
  // Muros perimetrales de la iglesia (interior 100% transitable con puerta sur abierta de 3.2 m en x=-5.6..-2.4, z=-33)
  iglesiaWalls: [
    [-4, -46.65, 16.0, 0.7, 13],   // muro norte (tras el altar)
    [-11.65, -40, 0.7, 14.0, 13],  // muro oeste
    [3.65, -40, 0.7, 14.0, 13],    // muro este
    [-8.8, -33.35, 6.4, 0.7, 13],  // muro sur izquierdo
    [0.8, -33.35, 6.4, 0.7, 13],   // muro sur derecho
    [-4, -44.8, 3.4, 1.3, 1.6],    // altar principal (sólido)
  ],
  banco: [4, 39, 14, 10, 6.5],
  // Muros perimetrales del Banco Real (interior transitable con puerta norte abierta x=2.4..5.6, z=34)
  bancoWalls: [
    [4, 43.65, 14.0, 0.7, 7],      // muro sur (fondo bóveda)
    [-2.65, 39, 0.7, 10.0, 7],     // muro oeste
    [10.65, 39, 0.7, 10.0, 7],     // muro este
    [-0.3, 34.35, 5.4, 0.7, 7],    // muro norte izquierdo
    [8.3, 34.35, 5.4, 0.7, 7],     // muro norte derecho
    [4, 39.2, 5.8, 0.9, 1.3],      // mostrador de atención del banquero
  ],
  casas: [[30, -18, 9, 7, 5], [36, 4, 8, 9, 6], [27, 26, 9, 8, 5], [-32, -14, 8, 8, 5.5], [-36, 10, 9, 7, 5], [-26, 30, 8, 8, 6]],
  carro: [13, 7, 2.6, 4.6, 3],
};
export const BANK_BOUNDS = { minX: -2.3, maxX: 10.3, minZ: 34.6, maxZ: 43.3, cx: 4, cz: 39, doorX: 4, doorZ: 34.0 };
export const inBank = (x, z, pad = 0) => x >= BANK_BOUNDS.minX - pad && x <= BANK_BOUNDS.maxX + pad && z >= BANK_BOUNDS.minZ - pad && z <= BANK_BOUNDS.maxZ + pad;
export const CHURCH_BOUNDS = { minX: -11.3, maxX: 3.3, minZ: -46.3, maxZ: -33.6, cx: -4, cz: -40, doorX: -4, doorZ: -33.0 };
export const CHURCH_BELL_POS = { x: -4, y: 18.5, z: -34.6 };
export const CHURCH_BENCHES = [
  { id: 'bench_w1', x: -7.4, z: -36.2, yaw: 0 },
  { id: 'bench_w2', x: -7.4, z: -38.4, yaw: 0 },
  { id: 'bench_w3', x: -7.4, z: -40.6, yaw: 0 },
  { id: 'bench_e1', x: -0.6, z: -36.2, yaw: 0 },
  { id: 'bench_e2', x: -0.6, z: -38.4, yaw: 0 },
  { id: 'bench_e3', x: -0.6, z: -40.6, yaw: 0 },
];
export const inChurch = (x, z, pad = 0) => x >= CHURCH_BOUNDS.minX - pad && x <= CHURCH_BOUNDS.maxX + pad && z >= CHURCH_BOUNDS.minZ - pad && z <= CHURCH_BOUNDS.maxZ + pad;
export const TOWN_BOXES = [...TOWN.iglesiaWalls, ...TOWN.bancoWalls, ...TOWN.casas, TOWN.carro];
// Muelle público del Puerto del Este (caminable en cliente y servidor, desde la orilla x=91 hasta aguas profundas x=117)
export const DOCKS = [
  { x: 101.5, z: 0, hx: 10.5, hz: 2.0, y: 0.95 }, // pasarela principal x=91..112, z=-2..2
  { x: 114.5, z: 0, hx: 2.5, hz: 7.0, y: 0.95 },  // plataforma en T x=112..117, z=-7..7
];
const SEED = 1337;

export function hash(x, y, s = SEED) {
  let h = (Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y, s) => noise(x, y, s) * 0.6 + noise(x * 2.1, y * 2.1, s + 1) * 0.28 + noise(x * 4.3, y * 4.3, s + 2) * 0.12;
const smooth = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const mix = (a, b, t) => a + (b - a) * t;

export function height(x, z) {
  let h = fbm(x / 190, z / 190, 11) * 24 - 7;                        // colinas y lagos
  h += smooth(0.54, 0.78, fbm(x / 330, z / 330, 23)) * (14 + fbm(x / 60, z / 60, 29) * 34); // montañas
  const river = Math.abs(fbm(x / 260, z / 260, 41) - 0.5);           // ríos navegables
  if (h < 14) h = mix(-2.8, h, smooth(0.012, 0.052, river));
  // Bahía / puerto navegable al este del pueblo (x ~ 105..148, z ~ -24..24) conectado al lago/río del este
  const cove = Math.hypot((x - 122) / 1.15, z / 0.85);
  h = mix(-3.4, h, smooth(18, 36, cove));
  h = mix(h, -12, smooth(WORLD_HALF - 110, WORLD_HALF - 20, Math.max(Math.abs(x), Math.abs(z)))); // mar y playas
  h = mix(3, h, smooth(TOWN_R, TOWN_R + 34, Math.hypot(x - SPAWN.x, z - SPAWN.z)));
  for (const c of CAVES) h = mix(5, h, smooth(CAVE_R + 2, CAVE_R + 22, Math.hypot(x - c.x, z - c.z)));
  return h;
}

export const waterDepth = (x, z) => Math.max(0, WATER - height(x, z));

// Validación compartida (cliente y servidor) para colocación libre de muelles y sus accesorios
export function validateDockSpot(x, z, pieceDef, nearStructs = []) {
  if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < TOWN_R || Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF - 40) {
    return { ok: false, reason: 'No se puede construir en la plaza o borde del mundo' };
  }
  const h = height(x, z);
  const onPlayerDock = nearStructs.find(s => s && s.type?.startsWith('muelle') && !s.type.includes('bar') && !s.type.includes('poste') && !s.type.includes('farol') && !s.type.includes('amarra') && !s.type.includes('deposito') && Math.abs(x - s.x) <= 1.8 && Math.abs(z - s.z) <= 1.8);
  const onPublicDock = DOCKS.find(d => Math.abs(x - d.x) <= d.hx && Math.abs(z - d.z) <= d.hz);

  if (pieceDef.dockAcc) {
    if (!onPlayerDock && !onPublicDock && h < WATER + 0.1) return { ok: false, reason: 'Colocá este accesorio sobre un muelle o en la orilla' };
    const y = onPlayerDock ? onPlayerDock.y + 0.25 : onPublicDock ? onPublicDock.y : h;
    return { ok: true, y };
  }

  // Plataforma / extensión / esquina / escalera de muelle
  if (h < -6.5) return { ok: false, reason: 'Agua demasiado profunda para clavar pilotes (>6.5 m)' };
  if (h > 2.2) return { ok: false, reason: 'Demasiado lejos del agua (terreno muy alto)' };

  // Verificar pendiente si está en tierra seca
  const slope = Math.max(
    Math.abs(height(x + 1.4, z) - height(x - 1.4, z)),
    Math.abs(height(x, z + 1.4) - height(x, z - 1.4)),
  );
  if (h > 0.35 && slope > 2.2) return { ok: false, reason: 'Terreno demasiado inclinado para construir un muelle' };

  // Debe tener acceso al agua (o estar conectado a otra plataforma de muelle)
  let hasWater = h < WATER + 0.05;
  for (let r = 1.6; r <= 5.2 && !hasWater; r += 1.6) {
    for (let a = 0; a < 8 && !hasWater; a++) {
      const ang = a * Math.PI / 4;
      if (height(x + Math.cos(ang) * r, z + Math.sin(ang) * r) < WATER - 0.05) hasWater = true;
    }
  }
  const nearDock = nearStructs.some(s => s && (s.type === 'muelle' || s.type === 'muelle_ext' || s.type === 'muelle_lat' || s.type === 'muelle_esq' || s.type === 'muelle_esc') && Math.hypot(s.x - x, s.z - z) <= 3.6);
  if (!hasWater && !nearDock) return { ok: false, reason: 'El muelle debe construirse junto al agua o conectado a otro muelle' };

  // Evitar superposición exacta con otra plataforma de muelle o estructura sólida
  if (nearStructs.some(s => s && Math.abs(s.x - x) < 1.1 && Math.abs(s.z - z) < 1.1 && Math.abs((s.y ?? 0) - Math.max(WATER + 0.55, h)) < 1.0)) {
    return { ok: false, reason: 'Interfiere con otra estructura existente' };
  }

  const y = pieceDef.stairs ? Math.max(WATER + 0.15, Math.min(WATER + 0.55, h)) : (nearDock ? WATER + 0.65 : Math.max(WATER + 0.65, h));
  return { ok: true, y };
}

// Olas sincronizadas entre el render del agua y la flotabilidad de los barcos
export function waveHeight(x, z, t) {
  const depth = waterDepth(x, z);
  const amp = Math.min(1, depth / 3.5);
  return WATER - 0.12 + (
    Math.sin(x * 0.14 + t * 1.35) * 0.13 +
    Math.cos(z * 0.16 + t * 1.05) * 0.11 +
    Math.sin((x + z) * 0.07 - t * 0.8) * 0.08
  ) * (0.35 + 0.65 * amp);
}

export const inCave = (x, z) => CAVES.some(c => Math.hypot(x - c.x, z - c.z) < CAVE_R);

export function biome(x, z) {
  if (inCave(x, z)) return 'cueva';
  const h = height(x, z);
  if (h < WATER) return 'agua';
  if (h < 1.4) return 'playa';
  if (h > 27) return 'nieve';
  if (h > 16) return 'montana';
  const m = fbm(x / 210, z / 210, 57);
  if (m > 0.66 && h < 5) return 'pantano';   // zona peligrosa
  if (m > 0.5) return 'bosque';
  if (m > 0.4) return 'pradera';
  return 'llanura';
}

export const sectorOf = v => Math.floor(v / SECTOR);
export const sectorKey = (x, z) => `${sectorOf(x)},${sectorOf(z)}`;

export const BRANCHES = {
  maxPerSector: 8,
  minGap: 3.5,
  chance: { bosque: .6, pantano: .4, pradera: .3, llanura: .18 },
};
const BRANCH_CLEARANCE = { arbol: 1.4, frutal: 1.4, piedrita: 1.3, hierba: 1.3, arbusto: 1.9, roca: 2.4, hierro: 2.4, cobre: 2.4, plata: 2.4, oro: 2.4 };
function branchSpotClear(x, z, nodes) {
  if (nodes.some(n => Math.hypot(n.x - x, n.z - z) < (n.type === 'rama_seca' ? BRANCHES.minGap : BRANCH_CLEARANCE[n.type] ?? 1.4))) return false;
  if (CAVE_ROCKS.some(r => Math.hypot(r.x - x, r.z - z) < r.r + .9)) return false;
  return Math.abs(height(x + .7, z) - height(x - .7, z)) < 1 && Math.abs(height(x, z + .7) - height(x, z - .7)) < 1;
}
export const underFootprint = (n, ox, oz, hx, hz) => Math.abs(n.x - ox) < hx + .5 && Math.abs(n.z - oz) < hz + .5;

// Nodos de recursos de un sector: [{id,type,x,z,s}] (mismo resultado en cliente y servidor)
const cache = new Map();
export function sectorNodes(sx, sz) {
  const key = `${sx},${sz}`;
  if (cache.has(key)) return cache.get(key);
  const out = [], trees = [], branchSites = [];
  const N = 8, cell = SECTOR / N;
  for (let i = 0; i < N * N; i++) {
    const x = sx * SECTOR + (i % N + 0.15 + 0.7 * hash(sx * 97 + i, sz, 5)) * cell;
    const z = sz * SECTOR + (Math.floor(i / N) + 0.15 + 0.7 * hash(sx, sz * 89 + i, 6)) * cell;
    if (Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF - 30 || Math.hypot(x, z) < TOWN_R) continue;
    const r = hash(Math.floor(x * 10), Math.floor(z * 10), 7), b = biome(x, z);
    let type = null;
    if (b === 'bosque') type = r < 0.5 ? 'arbol' : r < 0.55 ? 'frutal' : r < 0.67 ? 'arbusto' : r < 0.72 ? 'roca' : null;
    else if (b === 'pradera') type = r < 0.07 ? 'frutal' : r < 0.22 ? 'arbusto' : r < 0.42 ? 'hierba' : r < 0.46 ? 'arbol' : null;
    else if (b === 'llanura') type = r < 0.22 ? 'hierba' : r < 0.27 ? 'arbol' : r < 0.32 ? 'roca' : r < 0.35 ? 'arbusto' : null;
    else if (b === 'montana') type = r < 0.22 ? 'roca' : r < 0.28 ? 'cobre' : r < 0.36 ? 'hierro' : r < 0.385 ? 'plata' : r < 0.402 ? 'oro' : r < 0.46 ? 'arbol' : null;
    else if (b === 'nieve') type = r < 0.14 ? 'roca' : r < 0.22 ? 'hierro' : r < 0.25 ? 'plata' : r < 0.27 ? 'oro' : null;
    else if (b === 'playa') type = r < 0.06 ? 'roca' : null;
    else if (b === 'pantano') type = r < 0.3 ? 'hierba' : r < 0.45 ? 'arbol' : null;
    else if (b === 'cueva') type = r < 0.20 ? 'hierro' : r < 0.28 ? 'cobre' : r < 0.33 ? 'plata' : r < 0.355 ? 'oro' : r < 0.45 ? 'roca' : null;
    // piedritas sueltas: solo en celdas que estaban vacías, así no se mueve ningún recurso existente
    if (!type && r > 0.9 && b !== 'agua' && b !== 'cueva') type = 'piedrita';
    const node = { id: `${sx},${sz},${i}`, type, x, z, s: 0.8 + hash(i, sx + sz, 9) * 0.5 };
    if (type) {
      out.push(node);
      if (type === 'arbol' || type === 'frutal') trees.push(node);
    } else if (['bosque', 'pantano', 'pradera', 'llanura'].includes(b)) {
      branchSites.push({ ...node, biome: b });
    }
  }
  const roll = site => hash(Math.floor(site.x * 10), Math.floor(site.z * 10), 11);
  branchSites.sort((a, b) => roll(a) - roll(b));
  let branches = 0;
  for (const site of branchSites) {
    if (branches >= BRANCHES.maxPerSector) break;
    if (roll(site) >= BRANCHES.chance[site.biome]) continue;
    const nearTree = trees.some(tree => {
      const distance = Math.hypot(tree.x - site.x, tree.z - site.z);
      return distance >= 2.1 && distance <= 12.5;
    });
    if (!nearTree || !branchSpotClear(site.x, site.z, out)) continue;
    out.push({ id: site.id, type: 'rama_seca', x: site.x, z: site.z, s: site.s });
    branches++;
  }
  if (cache.size > 800) cache.clear();
  cache.set(key, out);
  return out;
}

// Paredes de roca de las cuevas (con una entrada al sur)
export const CAVE_ROCKS = CAVES.flatMap(c => Array.from({ length: 24 }, (_, i) => i)
  .filter(i => i !== 6 && i !== 5 && i !== 7)
  .map(i => ({ x: c.x + Math.cos(i / 24 * Math.PI * 2) * CAVE_R, z: c.z + Math.sin(i / 24 * Math.PI * 2) * CAVE_R, r: 2.1 })));
