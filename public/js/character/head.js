// Cabeza esculpida: cráneo por secciones, rasgos, orejas, pelo, barba y cascos.
// Coordenadas relativas al hueso de la cabeza (frente = -Z).
import * as THREE from 'three';
import { BONE as B } from './skeleton.js';
import { shade } from './mesh.js';
import { SKIN, HAIR, box, rivet } from './outfit.js';

const PI = Math.PI;
const W = [[B.HEAD, 1]];
const BALL = new THREE.IcosahedronGeometry(1, 1);

// y, semiancho, frente, espalda, cz
const SHAPES = [
  [ // curtido: mandíbula ancha
    [0.028, 0.030, 0.052, 0.020, -0.038], [0.048, 0.064, 0.077, 0.050, -0.020], [0.074, 0.079, 0.083, 0.078, -0.004],
    [0.105, 0.085, 0.085, 0.096, 0.002], [0.140, 0.090, 0.088, 0.108, 0.006], [0.172, 0.092, 0.092, 0.112, 0.008],
    [0.205, 0.088, 0.088, 0.108, 0.008], [0.232, 0.070, 0.072, 0.088, 0.008], [0.248, 0.040, 0.044, 0.056, 0.008],
  ],
  [ // afilado
    [0.022, 0.019, 0.052, 0.018, -0.040], [0.048, 0.048, 0.076, 0.046, -0.020], [0.074, 0.067, 0.082, 0.076, -0.004],
    [0.105, 0.080, 0.084, 0.094, 0.002], [0.140, 0.086, 0.087, 0.106, 0.006], [0.172, 0.088, 0.092, 0.112, 0.008],
    [0.207, 0.085, 0.089, 0.109, 0.008], [0.236, 0.068, 0.072, 0.090, 0.008], [0.253, 0.038, 0.042, 0.056, 0.008],
  ],
  [ // suave
    [0.032, 0.022, 0.048, 0.018, -0.032], [0.052, 0.052, 0.070, 0.048, -0.016], [0.076, 0.071, 0.079, 0.074, -0.003],
    [0.105, 0.082, 0.083, 0.093, 0.002], [0.140, 0.088, 0.086, 0.105, 0.006], [0.172, 0.090, 0.091, 0.110, 0.008],
    [0.205, 0.087, 0.087, 0.107, 0.008], [0.232, 0.069, 0.070, 0.087, 0.008], [0.247, 0.040, 0.043, 0.055, 0.008],
  ],
];

// Profundidad de la superficie frontal en (x, y): sirve para apoyar ojos, cejas y barba
function frontZ(shape, x, y) {
  let i = 1;
  while (i < shape.length - 1 && shape[i][0] < y) i++;
  const a = shape[i - 1], c = shape[i], t = Math.max(0, Math.min(1, (y - a[0]) / (c[0] - a[0])));
  const [, rx, rf, , cz] = a.map((v, k) => v + (c[k] - v) * t);
  const s = Math.min(1, Math.abs(x) / rx) ** (1 / 0.8);
  return cz - rf * Math.sqrt(Math.max(0, 1 - s * s)) ** 0.8;
}
// rostro femenino: mandíbula y mentón más finos
const shapeFor = look => !look.sex ? SHAPES[look.face]
  : SHAPES[look.face].map(([y, rx, rf, rb, cz]) => [y, rx * (y < 0.09 ? 0.8 : y < 0.12 ? 0.89 : 0.95), rf * 0.96, rb, cz]);
const onFace = (shape, x, y, lift = 0.002) => [x, y, frontZ(shape, x, y) - lift];

export function buildHead(b, look) {
  const shape = shapeFor(look), skin = SKIN[look.skin], hair = HAIR[look.hairColor];
  const fem = look.sex === 1, soft = fem || look.face === 2;
  const lips = fem ? '#a4544f' : shade(skin, soft ? 0.74 : 0.68);
  if (fem) femExtras(b, look, shape, hair);
  // cuello
  b.loft('skin', [[-0.10, 0.060, 0.012], [-0.04, 0.050, 0.008], [0.03, 0.050, 0.006], [0.085, 0.056, 0.006]].map(([y, r, z], k) =>
    ({ p: [0, y, z], rx: soft ? r * 0.9 : r, rz: soft ? r * 0.9 : r, c: shade(skin, [1, 0.88, 0.8, 0.9][k]), w: k < 2 ? [[B.NECK, 1]] : [[B.NECK, 0.3], [B.HEAD, 0.7]] })), { n: 10 });
  // cráneo y cara
  b.loft('skin', shape.map(([y, rx, rf, rb, cz], k) => ({
    p: [0, y, cz], rx, rf, rb, sq: 0.8, w: W,
    c: t => { const f = -Math.cos(t) < -0.5; return shade(skin, k === 0 ? 0.86 : k === 4 && f ? 0.9 : k === 3 && Math.abs(Math.sin(t)) > 0.3 && f ? 1.04 : 1); },
  })), { n: 18, capStart: true, capEnd: true, crease: 46 });
  // nariz: puente, punta y aletas
  const nw = soft ? 0.011 : look.face === 1 ? 0.012 : 0.015, nz = look.face === 1 ? 0.028 : soft ? 0.019 : 0.024;
  const z = y => frontZ(shape, 0, y);
  b.loft('skin', [
    { p: [0, 0.141, z(0.141) + 0.006], rx: 0.006, rz: 0.004, c: skin, w: W },
    { p: [0, 0.115, z(0.115) - nz * 0.45], rx: nw * 0.6, rz: 0.009, c: shade(skin, 1.04), w: W },
    { p: [0, 0.094, z(0.094) - nz * 0.62], rx: nw, rz: 0.012, c: shade(skin, 0.96), w: W },
    { p: [0, 0.085, z(0.085) + 0.002], rx: nw * 0.55, rz: 0.006, c: shade(skin, 0.7), w: W },
  ], { n: 6, capEnd: true });
  // ojos, párpado superior, cejas
  for (const s of [-1, 1]) {
    const x = s * 0.033, y = 0.128;
    const [, , ez] = onFace(shape, x, y, -0.001);
    b.solid('skin', BALL, { p: [x, y, ez + 0.0035], s: [0.020, 0.013, 0.004], c: shade(skin, 0.72), w: W });
    b.solid('eye', BALL, { p: [x, y, ez + 0.001], s: [0.0135, 0.0075, 0.005], c: '#e4dccf', w: W });
    b.solid('eye', BALL, { p: [x - s * 0.0012, y, ez - 0.0034], s: [0.0062, 0.0064, 0.0026], c: ['#4d718a', '#6b4a2c', '#55744a'][look.face], w: W });
    b.solid('eye', BALL, { p: [x - s * 0.0012, y, ez - 0.0056], s: [0.0028, 0.0030, 0.0012], c: '#0c0a09', w: W });
    b.tube('skin', [onFace(shape, x - s * 0.017, y + 0.003, 0.003), onFace(shape, x, y + 0.009, 0.007), onFace(shape, x + s * 0.017, y + 0.002, 0.003)], [0.002, 0.0032, 0.002], { n: 4, c: shade(skin, 0.82), w: W });
    b.tube(soft ? 'skin' : 'hair', [onFace(shape, s * 0.012, 0.142, 0.006), onFace(shape, s * 0.035, 0.149, 0.010), onFace(shape, s * 0.060, 0.143, 0.005)],
      soft ? [0.003, 0.004, 0.002] : [0.0065, 0.0062, 0.003], { n: 4, flat: 0.7, c: shade(hair, soft ? 0.6 : 0.85), w: W });
    // orejas
    const ex = s * (shape[4][1] - 0.002);
    b.tube('skin', [[ex, 0.098, 0.012], [ex + s * 0.012, 0.112, 0.022], [ex + s * 0.014, 0.138, 0.028], [ex + s * 0.006, 0.148, 0.018]], [0.008, 0.012, 0.011, 0.007], { n: 6, flat: 0.55, c: shade(skin, 0.96), w: W, up: [1, 0, 0] });
  }
  // boca
  b.tube('skin', [onFace(shape, -0.026, 0.067, 0), onFace(shape, -0.010, 0.069, 0.004), onFace(shape, 0, 0.068, 0.003), onFace(shape, 0.010, 0.069, 0.004), onFace(shape, 0.026, 0.067, 0)],
    [0.001, 0.0038, 0.0032, 0.0038, 0.001], { n: 5, c: lips, w: W });
  b.tube('skin', [onFace(shape, -0.022, 0.064, 0), onFace(shape, 0, 0.059, 0.003), onFace(shape, 0.022, 0.064, 0)], [0.001, 0.0048, 0.001], { n: 5, c: shade(lips, 1.14), w: W });
  if (look.face === 0) b.tube('skin', [onFace(shape, 0.047, 0.158, 0.010), onFace(shape, 0.043, 0.134, 0.011)], [0.0015, 0.001], { n: 3, c: shade(skin, 1.14), w: W }); // cicatriz

  buildHair(b, look, shape, hair);
  buildBeard(b, look, shape, hair);
  buildHelmet(b, look.helmet);
}

// Casquete de pelo: cubre cráneo y nuca, dejando la cara libre
function cap(b, shape, hair, grow, nape, n = 18) {
  const rows = [0.075, 0.105, 0.140, 0.172, 0.205, 0.232, 0.249];
  const at = y => shape.reduce((best, r) => (Math.abs(r[0] - y) < Math.abs(best[0] - y) ? r : best));
  const front = [1.9, 1.75, 1.45, 1.1, 0.68, 0, 0]; // media abertura frontal por fila (radianes)
  b.loft('hair', rows.map((y, k) => {
    const [, rx, rf, rb, cz] = at(y);
    const g = grow * (k === 0 ? nape : 1);
    return { p: [0, y + (k === rows.length - 1 ? grow * 0.8 : 0), cz], rx: rx + g, rf: rf + g, rb: rb + g, sq: 0.82, w: W, c: shade(hair, 0.86 + (k % 2) * 0.16), _f: front[k] };
  }), {
    n, capEnd: true,
    shape: (t, j, x, z) => {
      const open = front[j];
      if (!open) return [x, 0, z];
      const u = t / (PI * 2), a = open + u * (PI * 2 - open * 2); // reparte el anillo solo por detrás
      const [, rx, rf, rb] = at(rows[j]);
      const g = grow * (j === 0 ? nape : 1), s = Math.sin(a), k = -Math.cos(a);
      const lock = 1 + Math.sin(u * 40) * 0.035;
      return [Math.sign(s) * Math.abs(s) ** 0.82 * (rx + g) * lock, j === 0 ? Math.sin(u * 30) * 0.008 : 0, Math.sign(k) * Math.abs(k) ** 0.82 * ((k < 0 ? rf : rb) + g) * lock];
    },
  });
}
const lock = (b, pts, radii, c, w = W) => b.tube('hair', pts, radii, { n: 5, flat: 0.55, c, w, up: [0, 0, 1] });
function braid(b, pts, r, c, tie = '#c2a262') {
  const path = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
  const count = Math.max(4, Math.round(path.getLength() / (r * 1.15)));
  for (let i = 0; i < count; i++) {
    const t = i / count, p = path.getPoint(t), d = path.getTangent(t), k = 1 - t * 0.35;
    b.solid('hair', BALL, {
      p: [p.x + (i % 2 ? 1 : -1) * r * 0.22, p.y, p.z], s: [r * k, r * 1.25 * k, r * 0.9 * k],
      r: [Math.atan2(d.z, -d.y) * -1, 0, (i % 2 ? 0.45 : -0.45)], c: shade(c, i % 2 ? 1.05 : 0.86), w: p.y < -0.02 ? [[B.HEAD, 0.45], [B.CHEST, 0.55]] : W, crease: 55,
    });
  }
  const e = path.getPoint(1);
  b.solid('metal', BALL, { p: [e.x, e.y, e.z], s: [r * 0.75, r * 0.55, r * 0.75], c: tie, w: W });
  lock(b, [[e.x, e.y, e.z], [e.x, e.y - r * 1.6, e.z], [e.x, e.y - r * 2.6, e.z]], [r * 0.55, r * 0.5, r * 0.05], c);
}

function buildHair(b, look, shape, hair) {
  const style = look.hair, helm = look.helmet > 0;
  if (style === 4) return;
  if (!helm) cap(b, shape, hair, style === 2 ? 0.008 : 0.013, 1);
  const c = k => shade(hair, k);
  if (!helm && style !== 3) { // flequillo peinado hacia los costados
    for (const s of [-1, 1]) {
      const n = style === 2 ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const y = 0.238 - i * 0.008, out = 0.055 + i * 0.016;
        lock(b, [[s * 0.006 * i, y, -0.072 + i * 0.012], [s * out * 0.72, 0.222 - i * 0.014, -0.092 + i * 0.018], [s * (out + 0.030), 0.185 - i * 0.02, -0.064 + i * 0.022]],
          [0.017, 0.019, 0.004], c(i % 2 ? 1.12 : 0.95));
      }
    }
  }
  if (style === 0) { // melena hasta los hombros, en mechones
    for (let i = 0; i <= 10; i++) {
      const a = PI * 0.56 + (i / 10) * PI * 0.88, s = Math.sin(a), k = -Math.cos(a);
      const len = -0.045 - Math.sin(i * 2.3) * 0.022;
      lock(b, [[s * 0.092, 0.185, k * 0.10 + 0.008], [s * 0.112, 0.105, k * 0.115 + 0.012], [s * 0.108, 0.035, k * 0.11 + 0.028], [s * 0.125, len, k * 0.105 + 0.04]],
        [0.022, 0.030, 0.025, 0.003], c([1.0, 0.86, 1.12][i % 3]), (x, y) => (y < 0.02 ? [[B.HEAD, 0.55], [B.CHEST, 0.45]] : W));
    }
    for (const s of [-1, 1]) lock(b, [[s * 0.082, 0.20, -0.045], [s * 0.112, 0.13, -0.022], [s * 0.104, 0.055, -0.012], [s * 0.118, -0.005, -0.02]], [0.016, 0.02, 0.017, 0.003], c(0.95));
  }
  if (style === 1) { // dos trenzas largas
    for (const s of [-1, 1]) {
      lock(b, [[s * 0.075, 0.21, -0.02], [s * 0.104, 0.13, 0.014], [s * 0.098, 0.07, 0.02]], [0.028, 0.03, 0.022], c(1.0));
      braid(b, [[s * 0.098, 0.082, 0.014], [s * 0.115, 0.0, -0.025], [s * 0.125, -0.08, -0.10], [s * 0.11, -0.17, -0.165]], 0.024, hair);
    }
    lock(b, [[0, 0.20, 0.11], [0, 0.11, 0.135], [0, 0.03, 0.125]], [0.05, 0.055, 0.02], c(0.9));
  }
  if (style === 3) { // recogido en coleta alta con sienes cortas
    b.solid('hair', BALL, { p: [0, 0.225, 0.11], s: [0.042, 0.042, 0.042], c: c(1.05), w: W });
    b.solid('leather', BALL, { p: [0, 0.218, 0.14], s: [0.026, 0.026, 0.016], c: '#5a3a24', w: W });
    for (let i = -2; i <= 2; i++) lock(b, [[i * 0.008, 0.215, 0.145], [i * 0.022, 0.155, 0.185], [i * 0.028, 0.07, 0.175], [i * 0.022, 0.0, 0.16]], [0.02, 0.024, 0.02, 0.003], c(i % 2 ? 1.1 : 0.9));
    for (let i = -3; i <= 3; i++) lock(b, [[i * 0.02, 0.222, -0.085 + Math.abs(i) * 0.008], [i * 0.022, 0.258, -0.01], [i * 0.006, 0.232, 0.10]], [0.009, 0.015, 0.012], c(i % 2 ? 1.1 : 0.92));
  }
}

function buildBeard(b, look, shape, hair) {
  const v = look.beard;
  if (!v) return;
  const c = k => shade(hair, k);
  const chin = (x, y, lift) => onFace(shape, x, y, lift);
  // bigote
  for (const s of [-1, 1]) lock(b, [chin(s * 0.003, 0.081, 0.012), chin(s * 0.028, 0.074, 0.012), [s * 0.047, v === 4 ? 0.048 : 0.052, frontZ(shape, s * 0.047, 0.055) - 0.004], [s * 0.054, v === 4 ? 0.02 : 0.038, frontZ(shape, s * 0.05, 0.04) - 0.004]],
    [0.008, 0.011, 0.008, 0.001], c(1.05));
  if (v === 4) return;
  const short = v === 3;
  // manto de barba que sigue la mandíbula
  const rows = short ? [[0.020, 0.040, -0.072], [0.040, 0.066, -0.058], [0.058, 0.076, -0.045]]
    : [[-0.052, 0.012, -0.096], [-0.012, 0.046, -0.098], [0.024, 0.070, -0.082], [0.055, 0.078, -0.056]];
  b.loft('hair', rows.map(([y, rx, z], k) => ({ p: [0, y, -0.008], rx: rx + 0.006, rf: -z + 0.000, rb: 0.01, c: c(0.82 + (k % 2) * 0.2), w: W, sq: 0.85 })), {
    n: 14, arc: [-PI * 0.55, PI * 0.55], capStart: true,
    shape: (t, j, x, z) => [x * (1 + Math.sin(t * 17) * 0.05), j === rows.length - 1 ? Math.abs(Math.sin(t)) * 0.045 : j === 0 ? Math.sin(t * 13) * 0.008 : 0, z * (1 + Math.cos(t * 19) * 0.04)],
  });
  // patillas
  for (const s of [-1, 1]) lock(b, [[s * 0.086, 0.145, -0.022], [s * 0.083, 0.095, -0.030], [s * 0.068, 0.055, -0.052]], [0.008, 0.014, 0.018], c(0.9));
  if (short) return;
  if (v === 1) for (let i = -3; i <= 3; i++) {
    const len = -0.085 + Math.abs(i) * 0.022;
    lock(b, [[i * 0.019, 0.048, frontZ(shape, i * 0.019, 0.048) - 0.004], [i * 0.020, 0.0, -0.108 + Math.abs(i) * 0.01], [i * 0.013, len, -0.092 + Math.abs(i) * 0.006]], [0.015, 0.018, 0.002], c([1.1, 0.88, 1.0][(i + 3) % 3]));
  }
  if (v === 2) {
    braid(b, [[0, -0.02, -0.108], [0, -0.09, -0.135], [0, -0.165, -0.17]], 0.024, hair);
    for (const s of [-1, 1]) braid(b, [[s * 0.044, -0.0, -0.09], [s * 0.055, -0.06, -0.12]], 0.015, hair);
  }
}

function buildHelmet(b, v) {
  if (!v) return;
  const dome = (mat, rows, c, o = {}) => b.loft(mat, rows.map(([y, rx, rf, rb, z], k) => ({ p: [0, y, z ?? 0.008], rx, rf, rb, w: W, c: c(k) })), { n: 16, capEnd: true, ...o });
  if (v === 1) { // gorro de cuero con orejeras
    dome('leather', [[0.170, 0.108, 0.108, 0.128], [0.215, 0.103, 0.104, 0.124], [0.250, 0.078, 0.080, 0.096], [0.272, 0.036, 0.040, 0.050], [0.276, 0.006, 0.006, 0.006]], k => shade('#7c522f', k % 2 ? 1 : 0.9), { n: 8 });
    dome('fur', [[0.162, 0.112, 0.112, 0.132], [0.183, 0.119, 0.119, 0.139], [0.200, 0.108, 0.109, 0.129]], k => shade('#b8a07c', k === 1 ? 1 : 0.75), { n: 20, capEnd: false, shape: (t, j, x, z) => [x * (1 + Math.sin(t * 9) * 0.03), 0, z * (1 + Math.sin(t * 9) * 0.03)] });
    for (const s of [-1, 1]) b.tube('leather', [[s * 0.102, 0.18, 0.015], [s * 0.106, 0.11, 0.008], [s * 0.088, 0.055, -0.01]], [0.036, 0.03, 0.008], { n: 6, flat: 0.3, c: '#6e4828', w: W, up: [1, 0, 0] });
    return;
  }
  const iron = '#a4acb6', band = '#7d828c';
  // yelmo cónico remachado
  dome('metal', [[0.166, 0.108, 0.109, 0.128], [0.205, 0.104, 0.106, 0.124], [0.248, 0.084, 0.087, 0.101], [0.285, 0.052, 0.055, 0.064], [0.312, 0.018, 0.019, 0.022], [0.327, 0.004, 0.004, 0.004]], k => shade(iron, [0.94, 1, 1.05, 1, 0.95, 0.9][k]), { n: 12, crease: 28 });
  dome('metal', [[0.160, 0.114, 0.115, 0.134], [0.190, 0.113, 0.114, 0.133]], () => band, { capEnd: false });
  for (let i = 0; i < 12; i++) { const a = i * PI / 6; rivet(b, [Math.sin(a) * 0.114, 0.175, 0.008 - Math.cos(a) * (Math.cos(a) > 0 ? 0.115 : 0.134)], '#d8c48c', W, 0.006); }
  for (const rot of [0, PI / 2]) {
    const pts = [-1, -0.75, -0.4, 0, 0.4, 0.75, 1].map(u => {
      const r = Math.sin(u * PI / 2) * 0.109, y = 0.175 + Math.cos(u * PI / 2) * 0.145;
      return rot ? [r, y, 0.008] : [0, y, 0.008 + r * (u < 0 ? 1.04 : 1.2)];
    });
    b.tube('metal', pts, 0.008, { n: 4, c: band, w: W, up: rot ? [0, 0, 1] : [1, 0, 0] });
  }
  if (v === 2) box(b, 'metal', [0, 0.135, -0.122], [0.022, 0.090, 0.010], iron, W, [-0.10, 0, 0]);
  else { // antiparras remachadas y cubrenuca de malla
    box(b, 'metal', [0, 0.150, -0.112], [0.022, 0.04, 0.012], iron, W);
    box(b, 'metal', [0, 0.098, -0.128], [0.016, 0.05, 0.010], band, W);
    for (const s of [-1, 1]) b.tube('metal', [[s * 0.006, 0.152, -0.112], [s * 0.040, 0.158, -0.105], [s * 0.068, 0.138, -0.084], [s * 0.052, 0.108, -0.096], [s * 0.020, 0.108, -0.112], [s * 0.006, 0.150, -0.112]], 0.0065, { n: 4, c: band, w: W, up: [0, 0, 1] });
    b.loft('mail', [[0.165, 0.110, 0.130], [0.09, 0.112, 0.135], [0.01, 0.13, 0.14]].map(([y, rx, rb], k) => ({ p: [0, y, 0.008], rx, rf: rx, rb, c: '#b4bac0', w: k === 2 ? [[B.HEAD, 0.6], [B.NECK, 0.4]] : W })), { n: 14, arc: [PI * 0.45, PI * 1.55], shape: (t, j, x, z) => [x, j === 2 ? Math.abs(Math.sin(t * 9)) * 0.016 : 0, z] });
  }
}

// Párpados cerrados (parpadeo y muerte): malla aparte que el animador muestra u oculta
// pestañas y, con melena, pelo largo sobre la espalda
function femExtras(b, look, shape, hair) {
  for (const s of [-1, 1]) {
    const [x, y, z] = onFace(shape, s * 0.033, 0.128, 0.004);
    b.tube('hair', [[x - s * 0.013, y + 0.006, z - 0.004], [x, y + 0.0095, z - 0.006], [x + s * 0.016, y + 0.008, z - 0.002]], [0.0016, 0.0022, 0.001], { n: 4, c: '#1a1210', w: W });
  }
  if (look.hair === 0 && !look.helmet) b.loft('hair', [[-0.16, 0.062, 0.020, 0.105], [-0.05, 0.095, 0.034, 0.100], [0.06, 0.108, 0.048, 0.078], [0.15, 0.102, 0.052, 0.060]]
    .map(([y, rx, rz, z]) => ({ p: [0, y, z], rx, rz, c: shade(hair, y < 0 ? 0.85 : 1), w: W })), { n: 12, capStart: true, capEnd: true });
}
export function buildLids(b, look) {
  const shape = shapeFor(look), skin = SKIN[look.skin];
  for (const s of [-1, 1]) {
    const [x, y, z] = onFace(shape, s * 0.033, 0.128, 0.004);
    b.solid('skin', BALL, { p: [x, y, z + 0.0016], s: [0.0155, 0.0095, 0.0062], c: shade(skin, 0.9), w: W });
    box(b, 'skin', [x, y - 0.003, z - 0.0048], [0.024, 0.0022, 0.002], shade(skin, 0.45), W);
  }
}
