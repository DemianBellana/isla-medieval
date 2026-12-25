// Modelos low-poly y texturas pixeladas generados por código (sin assets externos).
import { buildFauna } from './fauna.js';
import * as THREE from 'three';
import { createRiggedHumanoid, applyTool, applyEquipment } from './character/rig.js';
import { updateHumanoidAnimation, triggerAction, ANIM } from './character/animator.js';
import { buildAnimal } from './animals.js';
import { buildCropPlot, updateCropPlot as _updateCropPlot } from './crops.js';
import { createFireRig } from './fire-fx.js';

function combineGeos(items) {
  const parts = items.map(([g, x, y, z]) => {
    const c = (g.index ? g.toNonIndexed() : g.clone());
    c.translate(x, y, z);
    return c;
  });
  let total = 0, hasUv = true, hasCol = true;
  for (const p of parts) {
    total += p.attributes.position.count;
    if (!p.attributes.uv) hasUv = false;
    if (!p.attributes.color) hasCol = false;
  }
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
  const uv = hasUv ? new Float32Array(total * 2) : null;
  const col = hasCol ? new Float32Array(total * 3) : null;
  let off = 0;
  for (const p of parts) {
    const cnt = p.attributes.position.count;
    pos.set(p.attributes.position.array, off * 3);
    if (!p.attributes.normal) p.computeVertexNormals();
    nor.set(p.attributes.normal.array, off * 3);
    if (uv) uv.set(p.attributes.uv.array, off * 2);
    if (col) col.set(p.attributes.color.array, off * 3);
    off += cnt;
    p.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}
import { createFirstPersonRig } from './character/first-person.js';
import { TOUCH } from './mobile.js';

const saved = () => { try { return localStorage.getItem('estilo'); } catch { return null; } };
export const HD = saved() !== 'ps1';      // estilo realista (predeterminado) o PS1
export const jitter = { value: 160 };     // resolución del "temblor" de vértices estilo PS1
export const affine = { value: .7 };    // deformación de texturas (la PS1 no corregía la perspectiva)
function ps1(mat) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uJit = jitter;
    sh.uniforms.uAffine = affine;
    sh.fragmentShader = 'uniform float uAffine;\nvarying float vAffW;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      `#ifdef USE_MAP
         diffuseColor *= texture2D(map, vMapUv / mix(1.0, vAffW, uAffine));
       #endif`);
    sh.vertexShader = 'uniform float uJit;\nuniform float uAffine;\nvarying float vAffW;\n' + sh.vertexShader.replace('#include <project_vertex>',
      `#include <project_vertex>
       vAffW = max(gl_Position.w, 0.1);
       #ifdef USE_MAP
         vMapUv *= mix(1.0, vAffW, uAffine);
       #endif
       if (uJit > 0.0 && gl_Position.w > 0.0) gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uJit + 0.5) / uJit * gl_Position.w;`);
  };
  return mat;
}

const textures = {};
const textureDefinitions = new Map();
let mobileTextureSize = 256;
let textureUpdateRevision = 0;
export function texture(name, base, spread, pattern) {
  if (textures[name]) return textures[name];
  if (HD) {
    textureDefinitions.set(name, { base: [...base], spread, pattern });
    return (textures[name] = fineTexture(base, spread, pattern, mobileTextureSize));
  }
  const cv = document.createElement('canvas'); cv.width = cv.height = 32;
  const g = cv.getContext('2d');
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    let v = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453 % 1) * spread;
    if (pattern === 'plank' && (y % 8 === 0 || (x + (y >> 3) * 11) % 32 === 0)) v -= 45;
    if (pattern === 'bark' && (x * 7) % 11 < 3) v -= 30;
    if (pattern === 'brick' && (y % 10 === 0 || (x + (y / 10 | 0) * 8) % 16 === 0)) v -= 35;
    g.fillStyle = `rgb(${base.map(c => Math.max(0, Math.min(255, c + v)) | 0)})`;
    g.fillRect(x, y, 1, 1);
  }
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return (textures[name] = t);
}

export function setMobileTextureQuality(size) {
  if (!TOUCH) return;
  const nextSize = [128, 192, 256].includes(size) ? size : 256;
  if (nextSize === mobileTextureSize) return;
  mobileTextureSize = nextSize;
  const revision = ++textureUpdateRevision;
  const pending = [...textureDefinitions.entries()];
  let index = 0;
  const updateNext = () => {
    if (revision !== textureUpdateRevision || index >= pending.length) return;
    const [name, definition] = pending[index++];
    const existing = textures[name];
    if (existing) {
      const replacement = fineTexture(definition.base, definition.spread, definition.pattern, nextSize);
      existing.image = replacement.image;
      existing.needsUpdate = true;
      replacement.dispose();
    }
    if (index < pending.length) setTimeout(updateNext, 0);
  };
  updateNext();
}

// Texturas detalladas: ruido en varias escalas, con filtrado suave
function fineTexture(base, spread, pattern, size = 256) {
  const N = size, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), img = g.createImageData(N, N);
  const rnd = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y, cells) => {
    const fx = x / N * cells, fy = y / N * cells, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy;
    const a = rnd(ix % cells, iy % cells), b = rnd((ix + 1) % cells, iy % cells), c = rnd(ix % cells, (iy + 1) % cells), d = rnd((ix + 1) % cells, (iy + 1) % cells);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v - .5;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let k = (noise(x, y, 8) * .9 + noise(x, y, 32) * .7 + noise(x, y, 128) * .6) * spread;
    if (pattern === 'plank') k += noise(x * 8 % N, y, 64) * 14 - (y % 64 < 3 ? 45 : 0);
    if (pattern === 'bark') k += noise(x * 6 % N, y, 32) * 60;
    if (pattern === 'brick') { const row = y / 32 | 0, off = (row % 2) * 32; k += rnd((x + off) / 64 | 0, row) * 24 - 12 - (y % 32 < 3 || (x + off) % 64 < 3 ? 34 : 0); }
    const i = (y * N + x) * 4;
    for (let c = 0; c < 3; c++) img.data[i + c] = base[c] + k;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const mats = new Map();
export function mat(color, opts = {}) {
  const clean = HD ? opts : Object.fromEntries(Object.entries(opts).filter(([k]) => k !== 'roughness' && k !== 'metalness'));
  const key = color + JSON.stringify(clean, (k, v) => k === 'map' ? v?.uuid : v);
  if (!mats.has(key)) mats.set(key, HD ? new THREE.MeshStandardMaterial({ color, roughness: .92, metalness: 0, ...clean })
    : ps1(new THREE.MeshLambertMaterial({ color, flatShading: true, ...clean })));
  return mats.get(key);
}
const wood = () => mat('#ffffff', { map: texture('wood', [134, 92, 52], 22, 'plank') });
const bark = () => mat('#ffffff', { map: texture('bark', [100, 70, 45], 24, 'bark') });
const stone = () => mat('#ffffff', { map: texture('stone', [128, 126, 122], 34) });
const leaf = () => mat('#549448', { map: texture('leaf_n', [220, 220, 220], 45) });

const seasonalMats = { tree: null, fruit: null, bush: null, ps1Leaf: null, grass: null };
const _cA = new THREE.Color(), _cB = new THREE.Color();
export function applySeasonalVegetation(seasonInfo, groundMat) {
  if (!seasonInfo) return;
  const { season: cur, nextSeason: nxt, blend, bare } = seasonInfo;
  if (seasonalMats.tree) {
    _cA.set(cur.foliageTint).lerp(_cB.set(nxt.foliageTint), blend);
    seasonalMats.tree.color.copy(_cA);
    seasonalMats.tree.alphaTest = 0.38 + bare * 0.55;
    seasonalMats.tree.needsUpdate = false;
  }
  if (seasonalMats.fruit) {
    _cA.set(cur.fruitTint).lerp(_cB.set(nxt.fruitTint), blend);
    seasonalMats.fruit.color.copy(_cA);
    seasonalMats.fruit.alphaTest = 0.38 + bare * 0.48;
  }
  if (seasonalMats.bush) {
    _cA.set(cur.foliageTint).lerp(_cB.set(nxt.foliageTint), blend);
    seasonalMats.bush.color.copy(_cA);
    seasonalMats.bush.alphaTest = 0.38 + bare * 0.35;
  }
  if (seasonalMats.ps1Leaf) {
    _cA.set(cur.foliageTint).lerp(_cB.set(nxt.foliageTint), blend);
    seasonalMats.ps1Leaf.color.copy(_cA);
    seasonalMats.ps1Leaf.opacity = Math.max(0.22, 1 - bare * 0.72);
    seasonalMats.ps1Leaf.transparent = bare > 0.08;
  }
  if (seasonalMats.grass) {
    _cA.set(cur.grassTint).lerp(_cB.set(nxt.grassTint), blend);
    seasonalMats.grass.color.copy(_cA);
  }
  if (groundMat) {
    _cA.set(cur.groundTint).lerp(_cB.set(nxt.groundTint), blend);
    groundMat.color.copy(_cA);
  }
}

const geoCache = new Map();
const cached = (k, f) => geoCache.get(k) ?? geoCache.set(k, f()).get(k);
const boxG = (w, h, d) => cached(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const coneG = (r, h, n = 6) => cached(`c${r},${h},${n}`, () => new THREE.ConeGeometry(r, h, n));
const cylG = (a, b, h, n = 6) => cached(`y${a},${b},${h},${n}`, () => new THREE.CylinderGeometry(a, b, h, n));
const ico = r => cached(`i${r}`, () => new THREE.IcosahedronGeometry(r, 0));

function mesh(g, m, x = 0, y = 0, z = 0, parent) {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = HD; parent?.add(o); return o;
}

const BRANCH_SHAPES = [
  [[.048, .022, [-.55, 0, .03], [-.18, .006, -.035], [.17, .004, .025], [.55, .012, -.02]],
    [.022, .008, [-.18, .006, -.035], [0, .045, -.2], [.06, .055, -.3]],
    [.018, .007, [.17, .004, .025], [.33, .04, .19]], [.012, .005, [0, .045, -.2], [-.04, .06, -.29]]],
  [[.052, .03, [-.52, 0, -.02], [-.2, .008, .03], [.06, .004, -.01]],
    [.03, .012, [.06, .004, -.01], [.28, .012, .13], [.5, .02, .17]],
    [.026, .01, [.06, .004, -.01], [.25, .006, -.1], [.45, .01, -.25]],
    [.014, .006, [.28, .012, .13], [.33, .05, .29]], [.013, .006, [-.2, .008, .03], [-.29, .045, .18]]],
  [[.04, .018, [-.42, 0, -.08], [-.12, .006, .05], [.1, .004, .0], [.4, .012, .14]],
    [.018, .006, [-.12, .006, .05], [-.17, .05, .24]], [.02, .007, [.1, .004, 0], [.27, .035, -.17], [.3, .05, -.27]],
    [.012, .005, [.27, .035, -.17], [.41, .045, -.18]]],
];
const GIRTH = 1.3;
const BARK_TINT = [1, 1, 1], CUT_TINT = [1.65, 1.55, 1.35];
function branchGeometry(limbs) {
  const pos = [], nor = [], uv = [], col = [];
  const up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), dir = new THREE.Vector3(), q = new THREE.Quaternion();
  for (const [r0, r1, ...points] of limbs) {
    const n = points.length - 1;
    for (let i = 0; i < n; i++) {
      a.fromArray(points[i]); b.fromArray(points[i + 1]); dir.subVectors(b, a);
      const len = dir.length(), ra = r0 + (r1 - r0) * i / n, rb = r0 + (r1 - r0) * (i + 1) / n;
      const indexed = new THREE.CylinderGeometry(rb * GIRTH, ra * GIRTH, len * 1.06, 6);
      q.setFromUnitVectors(up, dir.normalize());
      indexed.applyQuaternion(q).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      const g = indexed.toNonIndexed(), side = indexed.groups[0].count;
      pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
      for (let v = 0; v < g.attributes.position.count; v++) col.push(...(v < side ? BARK_TINT : CUT_TINT));
      indexed.dispose(); g.dispose();
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}
export const branchParts = () => ({
  geos: BRANCH_SHAPES.map((shape, i) => cached(`branch${i}`, () => branchGeometry(shape))),
  material: mat('#ffffff', { vertexColors: true, map: texture('drywood', [146, 118, 80], 25, 'bark') }),
});

// Partes [geometría, material, x,y,z] de cada recurso, usadas con InstancedMesh.
export function nodeParts(type) {
  if (HD) {
    const trunk = (h, a, b) => [cylG(a, b, h, 10), bark(), 0, h / 2, 0];
    if (type === 'arbol') return [trunk(4.2, .14, .36), [crown(1.9, 3.6, 130, 1), (seasonalMats.tree ??= foliage('#5d7a33', 'tree')), 0, 4.4, 0]];
    if (type === 'frutal') return [
      trunk(2, .15, .3),
      [crown(1.7, 1.8, 90, 2), (seasonalMats.fruit ??= foliage('#6f8f3a', 'fruit')), 0, 2.8, 0],
      [cached('hd_fruits', () => combineGeos([[ico(.13), .9, 2.3, .9], [ico(.13), -1.1, 2.7, .5], [ico(.13), .2, 2.1, -1.3]])), mat('#c9372a'), 0, 0, 0],
    ];
    if (type === 'piedrita') return [[cached('hd_pebbles', () => combineGeos([[rockG(.2), 0, .09, 0], [rockG(.13), .32, .06, .14], [rockG(.1), -.22, .05, .25]])), stone(), 0, 0, 0]];
    if (type === 'arbusto') return [
      [crown(.78, .82, 36, 3), (seasonalMats.bush ??= foliage('#587535', 'bush')), 0, .50, 0],
      [cached('hd_berries', () => combineGeos([
        [ico(.075), .42, .68, .34], [ico(.065), .35, .74, .26], [ico(.075), -.38, .80, .28],
        [ico(.065), -.32, .62, -.34], [ico(.070), .24, .82, -.30], [ico(.060), -.16, .66, .42],
      ])), mat('#7a2f6e'), 0, 0, 0],
    ];
    if (type === 'hierba') return [[cached('hd_herbs', () => combineGeos([[tuft().geo, 0, 0, 0], [tuft().geo, .35, 0, .25], [tuft().geo, -.3, 0, -.2]])), tuft().mat, 0, 0, 0]];
    if (type === 'roca') return [[rockG(1), stone(), 0, .35, 0]];
    if (type === 'hierro') return [[rockG(1), mat('#ffffff', { map: texture('ore', [112, 92, 84], 60) }), 0, .35, 0], [cached('hd_ore_fe', () => combineGeos([[rockG(.3), .65, .8, .3], [rockG(.24), -.5, .9, -.45]])), mat('#b9713d', { metalness: .5, roughness: .5 }), 0, 0, 0]];
    if (type === 'cobre') return [[rockG(1), mat('#ffffff', { map: texture('ore_cu', [104, 108, 98], 55) }), 0, .35, 0], [rockG(.28), mat('#cc6c34', { metalness: .65, roughness: .4 }), .62, .78, .28], [rockG(.22), mat('#5ea382', { metalness: .2, roughness: .7 }), -.52, .86, -.38]];
    if (type === 'plata') return [[rockG(1), mat('#ffffff', { map: texture('ore_ag', [82, 86, 94], 55) }), 0, .35, 0], [cached('hd_ore_ag', () => combineGeos([[rockG(.26), .62, .82, .25], [rockG(.22), -.48, .92, -.42]])), mat('#dfe8f4', { metalness: .82, roughness: .25 }), 0, 0, 0]];
    if (type === 'oro') return [[rockG(1), mat('#ffffff', { map: texture('ore_au', [74, 68, 58], 55) }), 0, .35, 0], [cached('hd_ore_au', () => combineGeos([[rockG(.28), .6, .82, .32], [rockG(.22), -.48, .9, -.4], [rockG(.18), .1, 1.05, -.25]])), mat('#f2c238', { metalness: .88, roughness: .22, emissive: '#5a3d00' }), 0, 0, 0]];
  }
  switch (type) {
    case 'piedrita': return [[ico(.2), stone(), 0, .09, 0], [ico(.13), stone(), .32, .06, .14], [ico(.1), stone(), -.22, .05, .25]];
    case 'arbol': return [[cylG(.2, .34, 2.4), bark(), 0, 1.2, 0], [coneG(1.7, 2.4), (seasonalMats.ps1Leaf ??= leaf()), 0, 3, 0], [coneG(1.2, 2), (seasonalMats.ps1Leaf ??= leaf()), 0, 4.3, 0]];
    case 'frutal': return [[cylG(.18, .3, 1.8), bark(), 0, .9, 0], [ico(1.4), (seasonalMats.ps1Leaf ??= leaf()), 0, 2.6, 0], [ico(.16), mat('#d8402f'), .9, 2.2, .8], [ico(.16), mat('#d8402f'), -1, 2.7, .6], [ico(.16), mat('#e8962f'), .2, 2.1, -1.2]];
    case 'roca': return [[ico(1), stone(), 0, .45, 0]];
    case 'hierro': return [[ico(1), mat('#6b5a55'), 0, .45, 0], [ico(.3), mat('#d98a4e'), .7, .9, .3], [ico(.25), mat('#d98a4e'), -.5, 1, -.5]];
    case 'cobre': return [[ico(1), mat('#686e66'), 0, .45, 0], [ico(.28), mat('#d6743a'), .68, .88, .28], [ico(.24), mat('#62a886'), -.48, .95, -.42]];
    case 'plata': return [[ico(1), mat('#555b66'), 0, .45, 0], [ico(.28), mat('#e4eef8'), .68, .9, .28], [ico(.24), mat('#d0dce8'), -.48, .98, -.42]];
    case 'oro': return [[ico(1), mat('#4f493e'), 0, .45, 0], [ico(.28), mat('#ffd242', { emissive: '#664400' }), .65, .9, .3], [ico(.24), mat('#ffd242', { emissive: '#664400' }), -.46, 1.0, -.4]];
    case 'arbusto': return [[ico(.6), (seasonalMats.ps1Leaf ??= leaf()), 0, .4, 0], [ico(.12), mat('#7a3fb0'), .45, .7, .25], [ico(.12), mat('#7a3fb0'), -.3, .85, .2]];
    case 'hierba': return [[coneG(.12, .8, 3), mat('#9ab84a'), 0, .4, 0], [coneG(.1, .6, 3), mat('#87a83f'), .3, .3, .2], [coneG(.1, .65, 3), mat('#a8c455'), -.25, .3, -.2]];
  }
}
export const caveRock = () => ({ geo: HD ? rockG(2.6) : ico(2.6), mat: stone() });
const rockG = r => cached(`rock${r}`, () => {
  const g = new THREE.IcosahedronGeometry(r, 2), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(1 + Math.sin(v.x * 4 / r) * .12 + Math.sin(v.y * 6 / r + v.z * 3 / r) * .1);
    p.setXYZ(i, v.x, v.y * .75, v.z);
  }
  g.computeVertexNormals();
  return g;
});
// Copa de árbol: muchas tarjetas de hojas repartidas en un volumen
const crown = (rx, ry, n, seed) => cached(`crown${rx},${ry},${n}`, () => {
  const rnd = i => { const s = Math.sin((i + seed * 977) * 91.7) * 43758.5453; return s - Math.floor(s); };
  const pos = [], uv = [], nor = [], idx = [], o = new THREE.Object3D(), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = rnd(i * 5) * 6.283, t = rnd(i * 5 + 1) * 2 - 1, k = .45 + rnd(i * 5 + 2) * .55, ring = Math.sqrt(1 - t * t) * k;
    o.position.set(Math.cos(a) * ring * rx, t * ry * k * .75, Math.sin(a) * ring * rx);
    o.rotation.set(rnd(i * 5 + 3) * 2 - 1, a, rnd(i * 5 + 4) * 2 - 1); o.scale.setScalar(.65 + rx * .28); o.updateMatrix();
    const out = o.position.clone().normalize(); out.y += .5; out.normalize();   // iluminación de volumen, no de tarjeta
    for (const [x, y] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) { v.set(x, y, 0).applyMatrix4(o.matrix); pos.push(v.x, v.y, v.z); uv.push(x + .5, y + .5); nor.push(out.x, out.y, out.z); }
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3, i * 4, i * 4 + 2, i * 4 + 1, i * 4, i * 4 + 3, i * 4 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
});
function foliage(color, tag = '') {
  const map = (textures['leaves_neutral_' + tag] ??= canvasTexture(128, g => {
    for (let i = 0; i < 150; i++) {
      const a = i * 2.4, r = Math.sqrt(i / 150) * 56;
      const lum = Math.round(155 + (i * 37 % 100));
      g.fillStyle = `rgb(${lum},${lum},${lum})`;
      g.beginPath(); g.ellipse(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 9, 4.5, a * 1.7, 0, 6.29); g.fill();
    }
  }, true));
  const m = HD ? new THREE.MeshStandardMaterial({ color, roughness: .92, metalness: 0, map, alphaTest: .4 })
    : ps1(new THREE.MeshLambertMaterial({ color, flatShading: true, map, alphaTest: .4 }));
  return m;
}

export function structure(type) {
  const g = new THREE.Group();
  const W = wood(), S = stone();
  const ironM = mat('#5b626c', { roughness: .45, metalness: .6 });
  const brickS = mat('#ffffff', { map: texture('stone_wall', [132, 128, 122], 32, 'brick') });
  if (type === 'piso') mesh(boxG(2, .2, 2), W, 0, .1, 0, g);
  else if (type === 'muelle' || type === 'muelle_ext' || type === 'muelle_esq') {
    mesh(boxG(2.4, .25, 2.4), W, 0, .125, 0, g);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      mesh(cylG(.13, .16, 6.2, 7), bark(), sx * 1.0, -2.95, sz * 1.0, g);
      if (type !== 'muelle_ext') mesh(cylG(.14, .14, .48, 7), bark(), sx * 1.05, .36, sz * 1.05, g);
    }
    if (type === 'muelle_esq') {
      mesh(boxG(2.4, .14, .16), bark(), 0, .42, 1.1, g);
      mesh(boxG(.16, .14, 2.4), bark(), 1.1, .42, 0, g);
    }
  } else if (type === 'muelle_lat') {
    mesh(boxG(3.6, .25, 2.4), W, 0, .125, 0, g);
    for (const sx of [-1.5, 0, 1.5]) for (const sz of [-1, 1]) mesh(cylG(.13, .16, 6.2, 7), bark(), sx, -2.95, sz * 1.0, g);
  } else if (type === 'muelle_esc') {
    for (let i = 0; i < 4; i++) mesh(boxG(2.2, .16, .58), W, 0, .06 + i * .16, .85 - i * .56, g);
    for (const sx of [-1.05, 1.05]) mesh(cylG(.11, .13, 3.0, 6), bark(), sx, -1.0, -.8, g);
  } else if (type === 'muelle_bar') {
    for (const sx of [-1.0, 0, 1.0]) mesh(boxG(.12, 1.0, .12), bark(), sx, .5, 0, g);
    mesh(boxG(2.2, .11, .14), W, 0, .96, 0, g);
    mesh(boxG(2.2, .08, .10), W, 0, .52, 0, g);
  } else if (type === 'muelle_poste') {
    mesh(cylG(.14, .17, 1.9, 8), bark(), 0, .95, 0, g);
    mesh(cylG(.18, .18, .16, 8), mat('#c8a86a'), 0, 1.55, 0, g);
  } else if (type === 'muelle_farol') {
    mesh(cylG(.10, .13, 2.5, 7), bark(), 0, 1.25, 0, g);
    mesh(boxG(.75, .10, .10), bark(), .28, 2.42, 0, g);
    mesh(boxG(.28, .38, .28), ironM, .58, 2.15, 0, g);
    g.add(createFireRig('muelle_farol', { hd: HD, x: .58, y: 2.02 }).group);
  } else if (type === 'muelle_amarra') {
    mesh(cylG(.20, .24, .85, 8), bark(), 0, .42, 0, g);
    mesh(cylG(.25, .25, .20, 8), mat('#c8a86a'), 0, .56, 0, g);
    mesh(boxG(.54, .08, .12), ironM, 0, .74, 0, g);
  } else if (type === 'muelle_deposito') {
    mesh(boxG(1.75, .95, 1.25), W, 0, .48, 0, g);
    mesh(boxG(1.82, .18, 1.32), bark(), 0, 1.02, 0, g);
    for (const sx of [-.65, .65]) mesh(boxG(.12, .98, 1.30), ironM, sx, .50, 0, g);
  }
  else if (type === 'pared') mesh(boxG(2, 2.6, .24), W, 0, 1.3, 0, g);
  else if (type === 'pared_piedra') {
    mesh(boxG(2, 2.6, .32), brickS, 0, 1.3, 0, g);
    mesh(boxG(2.04, .22, .36), S, 0, .11, 0, g);
  } else if (type === 'ventana') {
    mesh(boxG(2, 1, .24), W, 0, .5, 0, g); mesh(boxG(2, .6, .24), W, 0, 2.3, 0, g);
    mesh(boxG(.5, 1, .24), W, -.75, 1.5, 0, g); mesh(boxG(.5, 1, .24), W, .75, 1.5, 0, g);
  } else if (type === 'puerta' || type === 'puerta_reforzada') {
    const isRef = type === 'puerta_reforzada';
    mesh(boxG(.35, 2.6, .30), S, -.83, 1.3, 0, g); mesh(boxG(.35, 2.6, .30), S, .83, 1.3, 0, g); mesh(boxG(2, .4, .30), S, 0, 2.4, 0, g);
    const leafDoor = new THREE.Group(); leafDoor.name = 'door'; leafDoor.position.x = -.65; g.add(leafDoor);
    mesh(boxG(1.3, 2.2, isRef ? .16 : .12), isRef ? mat('#4d3525') : mat('#8a5a30'), .65, 1.1, 0, leafDoor);
    if (isRef) {
      for (const y of [.45, 1.1, 1.75]) mesh(boxG(1.32, .12, .20), ironM, .65, y, 0, leafDoor);
    }
  } else if (type === 'techo') { mesh(boxG(2.2, .2, 2.2), mat('#ffffff', { map: texture('thatch', [172, 140, 70], 50, 'bark') }), 0, .1, 0, g); }
  else if (type === 'cerca' || type === 'portón') {
    const inner = new THREE.Group(); inner.name = 'door'; inner.position.x = -1; g.add(inner);
    const root = type === 'portón' ? inner : g, off = type === 'portón' ? 1 : 0;
    for (const x of [-.9, 0, .9]) mesh(boxG(.14, 1.1, .14), bark(), x + off, .55, 0, root);
    for (const y of [.45, .9]) mesh(boxG(2, .12, .08), type === 'portón' ? mat('#b07a40') : W, off, y, 0, root);
  } else if (type === 'cofre') { mesh(boxG(1.2, .6, .8), W, 0, .3, 0, g); mesh(boxG(1.24, .14, .84), mat('#4a3020'), 0, .66, 0, g); }
  else if (type === 'granero') {
    mesh(boxG(2.5, 1.7, 2.1), W, 0, .85, 0, g);
    mesh(coneG(1.9, 1.1, 4), mat('#6f3a2c'), 0, 2.25, 0, g).rotation.y = Math.PI / 4;
    mesh(boxG(.9, 1.3, .1), mat('#4a2d1b'), 0, .65, -1.06, g);
  } else if (type === 'torre') {
    for (const x of [-.95, .95]) for (const z of [-.95, .95]) mesh(boxG(.24, 3.6, .24), S, x, 1.8, z, g);
    mesh(boxG(2.2, .2, 2.2), W, 0, 3.55, 0, g);
    for (const x of [-1.05, 1.05]) mesh(boxG(.12, .85, 2.2), W, x, 4.05, 0, g);
    mesh(boxG(2.2, .85, .12), W, 0, 4.05, -1.05, g);
    // Escalera lateral para subir
    for (let i = 0; i < 9; i++) mesh(boxG(.55, .08, .12), bark(), 0, .35 + i * .38, 1.05, g);
  } else if (type === 'trampa') {
    mesh(boxG(1.1, .08, 1.1), mat('#4c3824'), 0, .04, 0, g);
    for (let x = -.35; x <= .36; x += .35) for (let z = -.35; z <= .36; z += .35)
      mesh(coneG(.06, .34, 4), ironM, x, .20, z, g);
  } else if (type === 'antorcha') {
    mesh(cylG(.06, .09, 1.65, 6), bark(), 0, .82, 0, g);
    mesh(cylG(.14, .09, .22, 6), ironM, 0, 1.68, 0, g);
    g.add(createFireRig('antorcha', { hd: HD, y: 1.76 }).group);
  } else if (type === 'taller') { mesh(boxG(1.8, .15, 1), W, 0, .85, 0, g); for (const x of [-.8, .8]) mesh(boxG(.15, .8, .8), bark(), x, .4, 0, g); mesh(boxG(.5, .2, .2), mat('#999999'), .3, 1.02, 0, g); }
  else if (type === 'forja') {
    mesh(boxG(1.6, .9, 1.6), S, 0, .45, 0, g);
    mesh(boxG(.5, 1.4, .5), S, -.5, 1.5, -.5, g);
    g.add(createFireRig('forja', { hd: HD, y: .90, smokeOffsetY: 1.1 }).group);
  } else if (type === 'horno') {
    mesh(cylG(.82, .98, 1.2, 8), brickS, 0, .6, 0, g);
    mesh(cylG(.44, .76, .75, 8), S, 0, 1.5, 0, g);
    mesh(cylG(.28, .34, .65, 7), S, 0, 2.1, 0, g);
    g.add(createFireRig('horno', { hd: HD, y: .22, z: .76, smokeOffsetY: 1.95 }).group);
  } else if (type === 'acunadora') {
    mesh(boxG(1.5, .82, 1.2), W, 0, .41, 0, g);
    for (const x of [-.58, .58]) mesh(boxG(.14, .88, .16), ironM, x, 1.22, 0, g);
    mesh(boxG(1.32, .16, .20), ironM, 0, 1.62, 0, g);
    mesh(cylG(.06, .06, .68, 7), ironM, 0, 1.32, 0, g);
    mesh(boxG(.76, .06, .06), ironM, 0, 1.72, 0, g);
    mesh(cylG(.24, .28, .18, 8), ironM, 0, .91, 0, g);
    const coins = mesh(cylG(.11, .11, .12, 8), mat('#f2c43a', { metalness: .85, roughness: .22 }), .42, .88, .28, g);
    coins.name = 'goldStack';
  }
  else if (type === 'fogata') {
    for (let i = 0; i < 3; i++) { const l = mesh(cylG(.08, .08, .9), bark(), 0, .12, 0, g); l.rotation.set(0, i * 1.05, Math.PI / 2); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; mesh(cylG(.11, .14, .16, 6), S, Math.cos(a) * .56, .08, Math.sin(a) * .56, g); }
    g.add(createFireRig('fogata', { hd: HD, y: .08 }).group);
  }
  else if (type === 'cultivo') { buildCropPlot(g, { mat, mesh, boxG, woodMat: W, hd: HD }); }
  else if (type === 'comedero') { mesh(boxG(1.6, .35, .7), W, 0, .3, 0, g); mesh(boxG(1.4, .1, .5), mat('#b9a03a'), 0, .5, 0, g); }
  else if (type === 'puesto') { mesh(boxG(2, .15, 1.2), W, 0, 1, 0, g); for (const x of [-.9, .9]) mesh(boxG(.14, 2.3, .14), bark(), x, 1.15, -.5, g); for (let i = 0; i < 5; i++) mesh(boxG(.4, .08, 1.5), mat(i % 2 ? '#e8e0c8' : '#b03a2e'), -.8 + i * .4, 2.35, 0, g); }
  else if (type === 'cama') { mesh(boxG(1.2, .3, 2), W, 0, .15, 0, g); mesh(boxG(1.1, .2, 1.4), mat('#8a3b3b'), 0, .4, .25, g); mesh(boxG(.8, .2, .4), mat('#e8e0c8'), 0, .4, -.7, g); }

  // Candado 3D visible en puertas y cofres cuando tienen cerradura instalada
  if (['puerta', 'puerta_reforzada', 'portón', 'cofre', 'granero', 'muelle_deposito'].includes(type)) {
    const lockG = new THREE.Group(); lockG.name = 'padlock';
    const isChest = type === 'cofre' || type === 'granero' || type === 'muelle_deposito';
    lockG.position.set(isChest ? 0 : .42, isChest ? (type === 'granero' ? .72 : type === 'muelle_deposito' ? .68 : .55) : 1.05, isChest ? (type === 'granero' ? -1.14 : type === 'muelle_deposito' ? -.66 : -.46) : -.12);
    mesh(boxG(.16, .18, .08), mat('#d6b050'), 0, 0, 0, lockG);
    mesh(new THREE.TorusGeometry(.06, .02, 5, 8, Math.PI), ironM, 0, .10, 0, lockG);
    lockG.visible = false;
    g.add(lockG);
  }
  return g;
}

function limb(parent, x, y, z, w, h, d, m) {
  const pivot = new THREE.Group(); pivot.position.set(x, y, z); parent.add(pivot);
  mesh(boxG(w, h, d), m, 0, -h / 2, 0, pivot);
  return pivot;
}

// Pie en el extremo de la pata: garras, pezuña partida, casco o dedos de ave
function foot(pivot, kind, y, t, m) {
  const claw = mat('#d9d0bc'), hoof = mat('#2c241e', { roughness: .55 });
  const blob = (sx, sy, sz, material, x, py, z) => {
    const o = mesh(cached('toe', () => new THREE.SphereGeometry(.5, 10, 8)), material, x, -y + py, z, pivot);
    o.scale.set(sx, sy, sz); return o;
  };
  const tip = (r, len, material, x, py, z, yaw = 0) => {
    const o = mesh(coneG(r, len, 6), material, x, -y + py, z, pivot);
    o.rotation.set(-Math.PI / 2, yaw, 0, 'YXZ');
  };
  if (kind === 'garra') {
    t *= 1.4;
    const n = t > .15 ? 5 : 4;
    blob(t * 1.3, t * .7, t * 1.3, m, 0, t * .35, -t * .15);
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1) - .5, x = k * t * 1.25, z = -t * (.78 - k * k * .7);
      blob(t * 1.2 / n, t * .42, t * .6, m, x, t * .22, z);
      tip(t * .075, t * .34, claw, x, t * .17, z - t * .42);
    }
  } else if (kind === 'pezuña') {
    for (const s of [-1, 1]) blob(t * .68, t * .9, t * 1.4, hoof, s * t * .31, t * .42, -t * .18).rotation.y = -s * .12;
    for (const s of [-1, 1]) blob(t * .24, t * .3, t * .3, hoof, s * t * .3, t * .95, t * .48); // dedos traseros
  } else if (kind === 'casco') {
    mesh(cylG(t * .52, t * .72, t * .7, 12), hoof, 0, -y + t * .35, -t * .08, pivot);
  } else {
    const skin = mat('#e8a030');
    for (const [a, len] of [[-.6, .11], [0, .13], [.6, .11], [Math.PI, .07]]) {
      const dx = -Math.sin(a), dz = -Math.cos(a);
      const toe = mesh(cylG(.011, .017, len, 6), skin, dx * len / 2, -y + .017, dz * len / 2, pivot);
      toe.rotation.set(-Math.PI / 2, a, 0, 'YXZ');
      tip(.01, .035, mat('#5a4020'), dx * (len + .015), .014, dz * (len + .015), a);
    }
  }
}
const FEET = { lobo: 'garra', oso: 'garra', conejo: 'garra', caballo: 'casco', gallina: 'ave', vaca: 'pezuña', cerdo: 'pezuña', oveja: 'pezuña', cabra: 'pezuña', ciervo: 'pezuña', jabali: 'pezuña' };

function canvasTexture(size, draw, smooth) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  draw(cv.getContext('2d'));
  const t = new THREE.CanvasTexture(cv);
  if (!smooth) { t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; }
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const faceTexture = () => (textures.face ??= canvasTexture(16, g => {
  const p = (c, x, y, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  p('#d8a07a', 0, 0, 16, 16); p('#3a2414', 0, 0, 16, 3); p('#3a2414', 0, 3, 2, 4); p('#3a2414', 14, 3, 2, 4);
  p('#4a2c18', 3, 5, 4); p('#4a2c18', 9, 5, 4); p('#f0e8dc', 3, 7, 3, 2); p('#f0e8dc', 10, 7, 3, 2);
  p('#20242c', 4, 7, 2, 2); p('#20242c', 10, 7, 2, 2); p('#b87a58', 7, 8, 2, 4); p('#8a4a3a', 5, 13, 6);
  p('#b08468', 2, 12, 2, 3); p('#b08468', 12, 12, 2, 3);
}));
// Matas de pasto: dos planos cruzados con transparencia recortada
export function tuft() {
  const geo = cached('tuft', () => {
    const a = new THREE.PlaneGeometry(.9, .6).translate(0, .28, 0), b = a.clone().rotateY(Math.PI / 2);
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, new THREE.Float32BufferAttribute([...a.attributes[k].array, ...b.attributes[k].array], a.attributes[k].itemSize));
    const front = [...a.index.array, ...[...b.index.array].map(i => i + a.attributes.position.count)];
    const back = front.map((_, i) => front[i - (i % 3) + [0, 2, 1][i % 3]]);
    g.setIndex(HD ? [...front, ...back] : front);
    const n = g.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);       // iluminadas como el suelo
    return g;
  });
  const map = (textures.tuft ??= HD ? canvasTexture(128, g => {
    for (let i = 0; i < 46; i++) {
      const x = 8 + (i * 53 % 112), h = 45 + (i * 29 % 80), lean = (i * 17 % 40) - 20;
      g.fillStyle = ['#d2d8cc', '#e4e8d8', '#b8c0b2', '#eef0e0'][i % 4];
      g.beginPath(); g.moveTo(x - 2.5, 128); g.quadraticCurveTo(x, 128 - h * .6, x + lean, 128 - h); g.quadraticCurveTo(x + 3, 128 - h * .5, x + 2.5, 128); g.fill();
    }
  }, true) : canvasTexture(16, g => {
    for (let x = 0; x < 16; x++) { const h = 4 + (x * 7 + 3) % 11; g.fillStyle = ['#d6dcc8', '#e6ecd6', '#bec6b4'][x % 3]; g.fillRect(x, 16 - h, 1, h); }
  }));
  const m = (seasonalMats.grass ??= mat('#6f9638', { map, alphaTest: HD ? .3 : .5, side: HD ? THREE.FrontSide : THREE.DoubleSide }));
  return { geo, mat: m };
}

const capG = (r, len) => cached(`cap${r},${len}`, () => new THREE.CapsuleGeometry(r, len, 4, 10));

export function humanoid(color, look) {
  return createRiggedHumanoid(color, { makeMat: mat, woodMat: wood(), hd: HD, look });
}
export function setTool(h, item) {
  applyTool(h, item);
}
export function updateCropPlot(group, crop) {
  _updateCropPlot(group, crop, { mat, hd: HD });
}
export function setEquipment(h, opts) {
  applyEquipment(h, opts);
}
// state: 0 quieto, 1 camina, 2 corre, 3 agachado, 4 nada, 5 salta, 6 cae, 7 muerto, 8 agachado caminando
export function animateHumanoid(h, state, t, dt, ctx) {
  updateHumanoidAnimation(h, state, t, dt, ctx);
}
export function createFirstPerson() {
  return createFirstPersonRig({ makeMat: mat, woodMat: wood(), hd: HD });
}
export { triggerAction, ANIM };

export function animal(type) {
  if (type === 'gallina' || type === 'mono') return buildFauna(type, { mat, mesh });
  return buildAnimal(type, { mat, mesh, foot, coneG, cylG, kind: FEET[type] });
}
export function bag(isDeathBag = false) {
  const g = new THREE.Group();
  if (isDeathBag) {
    // Mochila/bolsa de pertenencias de jugador con correas y baliza dorada reconocible
    mesh(ico(.38), mat('#7a4b26', { roughness: 0.85 }), 0, .34, 0, g);
    mesh(boxG(.54, .12, .54), mat('#4b2e16'), 0, .36, 0, g);
    mesh(coneG(.17, .26, 6), mat('#9c6838'), 0, .70, 0, g);
    mesh(boxG(.14, .10, .14), mat('#e0b44a', { metalness: 0.7, roughness: 0.3 }), 0, .54, .32, g);
    // Anillo dorado en el suelo + haz translúcido suave para encontrar la bolsa fácilmente
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.74, 18).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffcb52', transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.name = 'beaconRing';
    ring.userData = { ownGeo: true, ownMat: true };
    ring.position.y = 0.04;
    g.add(ring);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.10, 0.32, 6.5, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: '#ffd366', transparent: true, opacity: 0.24, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    beam.name = 'beaconBeam';
    beam.userData = { ownGeo: true, ownMat: true };
    beam.position.y = 3.3;
    g.add(beam);
  } else {
    mesh(ico(.35), mat('#c8a050'), 0, .3, 0, g);
    mesh(coneG(.15, .25, 5), mat('#8a6a30'), 0, .65, 0, g);
  }
  return g;
}
export { mesh, boxG, cylG, coneG };
