// Cuerpo y prendas. Cada ranura dibuja sus piezas sobre los mismos perfiles corporales,
// así la ropa siempre queda ajustada y con las mismas influencias de hueso que la piel.
import * as THREE from 'three';
import { BONE as B } from './skeleton.js';
import { shade } from './mesh.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ramp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
const PI = Math.PI;
export const SKIN = ['#e9b996', '#dfa284', '#c98f66', '#a06a48', '#6e4632'];
export const HAIR = ['#6a4226', '#d6ae63', '#a4481f', '#2a211d', '#b4aca0'];

// ---------- pesos de hueso según la posición ----------
export function torsoW(x, y) {
  if (y < 0.93) return [[B.HIPS, 1]];
  if (y < 1.09) { const t = ramp(0.93, 1.09, y); return [[B.HIPS, 1 - t], [B.SPINE, t]]; }
  if (y < 1.27) { const t = ramp(1.09, 1.27, y); return [[B.SPINE, 1 - t], [B.CHEST, t]]; }
  const arm = ramp(0.13, 0.21, Math.abs(x)) * ramp(1.32, 1.42, y) * 0.45;
  const neck = ramp(1.46, 1.54, y) * 0.6;
  return [[B.CHEST, 1 - arm - neck], [x < 0 ? B.SHOULDER_L : B.SHOULDER_R, arm], [B.NECK, neck]];
}
// Faldón: se reparte entre cadera y muslos para acompañar la zancada sin atravesarse
function skirtW(x, y) {
  const t = ramp(0.93, 0.66, y) * 0.85, r = ramp(-0.09, 0.09, x);
  return [[B.HIPS, 1 - t], [B.THIGH_L, t * (1 - r)], [B.THIGH_R, t * r]];
}
const armBones = s => s < 0
  ? [B.SHOULDER_L, B.UPPER_ARM_L, B.FOREARM_L, B.HAND_L, B.FINGERS_L, B.TIP_L, B.THUMB_L]
  : [B.SHOULDER_R, B.UPPER_ARM_R, B.FOREARM_R, B.HAND_R, B.FINGERS_R, B.TIP_R, B.THUMB_R];
const armW = s => (x, y) => {
  const [sh, ua, fa, ha] = armBones(s);
  if (y > 1.37) { const t = ramp(1.37, 1.47, y); return [[ua, 1 - t * 0.75], [sh, t * 0.5], [B.CHEST, t * 0.25]]; }
  if (y > 1.11) { const t = ramp(1.21, 1.11, y); return [[ua, 1 - t], [fa, t]]; }
  const t = ramp(0.945, 0.90, y);
  return [[fa, 1 - t], [ha, t]];
};
const legBones = s => s < 0 ? [B.THIGH_L, B.SHIN_L, B.FOOT_L] : [B.THIGH_R, B.SHIN_R, B.FOOT_R];
const legW = s => (x, y) => {
  const [th, sh, ft] = legBones(s);
  if (y > 0.80) { const t = ramp(0.80, 0.92, y) * 0.55; return [[th, 1 - t], [B.HIPS, t]]; }
  if (y > 0.40) { const t = ramp(0.53, 0.40, y); return [[th, 1 - t], [sh, t]]; }
  const t = ramp(0.13, 0.06, y);
  return [[sh, 1 - t], [ft, t]];
};

// ---------- perfiles corporales ----------
// y, semiancho, frente, espalda, cz
const TORSO = [
  [0.84, 0.160, 0.100, 0.112], [0.92, 0.155, 0.102, 0.108], [1.01, 0.138, 0.094, 0.092], [1.09, 0.140, 0.096, 0.092],
  [1.18, 0.165, 0.112, 0.102], [1.28, 0.190, 0.132, 0.112], [1.37, 0.202, 0.126, 0.114], [1.43, 0.190, 0.100, 0.104],
  [1.48, 0.128, 0.074, 0.088], [1.515, 0.068, 0.060, 0.068],
];
// y, semiancho x, frente, espalda, desplazamiento x (0 = línea del brazo)
const ARM = [
  [0.915, 0.022, 0.033, 0.033], [0.99, 0.029, 0.037, 0.037], [1.085, 0.043, 0.047, 0.046], [1.15, 0.038, 0.040, 0.043],
  [1.19, 0.039, 0.042, 0.044], [1.275, 0.051, 0.056, 0.051], [1.35, 0.050, 0.055, 0.053], [1.415, 0.064, 0.066, 0.066, -0.014],
  [1.455, 0.055, 0.058, 0.060, -0.030], [1.478, 0.024, 0.030, 0.032, -0.052],
];
// y, semiancho, frente, espalda
const LEG = [
  [0.085, 0.037, 0.040, 0.041], [0.15, 0.040, 0.042, 0.046], [0.27, 0.052, 0.050, 0.072], [0.37, 0.053, 0.052, 0.072],
  [0.45, 0.047, 0.056, 0.048], [0.51, 0.052, 0.058, 0.052], [0.62, 0.066, 0.070, 0.066], [0.74, 0.078, 0.082, 0.080],
  [0.84, 0.084, 0.088, 0.094], [0.905, 0.070, 0.080, 0.088],
];

function sample(table, y) {
  if (y <= table[0][0]) return table[0];
  for (let i = 1; i < table.length; i++) if (y <= table[i][0]) {
    const a = table[i - 1], b = table[i], t = (y - a[0]) / (b[0] - a[0]);
    return [0, 1, 2, 3, 4].map(k => (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * t);
  }
  return table.at(-1);
}
const spread = (table, y0, y1) => [y0, ...table.map(r => r[0]).filter(y => y > y0 + 0.012 && y < y1 - 0.012), y1];
const BULK = { torso: 1.07, arm: 1.14, leg: 1.11 };
for (const [t, k] of [[TORSO, BULK.torso], [ARM, BULK.arm], [LEG, BULK.leg]]) for (const r of t) for (const i of [1, 2, 3]) r[i] *= k;
let fem = false;
const gauss = (y, c, w) => Math.exp(-(((y - c) / w) ** 2));
// [alturas, escala de ancho] por zona: caderas, cintura, hombros
const FEM = {
  torso: y => [1 + 0.09 * gauss(y, 0.95, 0.09) - 0.19 * gauss(y, 1.11, 0.09) - 0.09 * gauss(y, 1.27, 0.07) - 0.15 * gauss(y, 1.43, 0.09), 0.034 * gauss(y, 1.285, 0.05)],
  arm: () => [0.82, 0],
  leg: y => [y > 0.66 ? 1.04 : 0.89, 0],
};
function shaped(table, y, part) {
  const r = sample(table, y);
  if (!fem) return r;
  const [k, bust] = FEM[part](y);
  return [r[0], r[1] * k, r[2] * (part === 'torso' ? 0.93 : k) + bust, r[3] * k, r[4]];
}
export const setBody = look => { fem = look?.sex === 1; };
const pick = (c, y, k) => (typeof c === 'function' ? c(y, k) : c);

// Tramo del torso inflado `off` sobre la piel
export function torso(b, mat, y0, y1, off, c, o = {}) {
  const ys = o.ys ?? spread(TORSO, y0, y1);
  b.loft(mat, ys.map((y, k) => {
    const [, rx, rf, rb] = shaped(TORSO, y, 'torso'), f = off + (o.flare?.(y) ?? 0);
    return { p: [0, y, 0.004], rx: rx + f, rf: rf + f, rb: rb + f, c: pick(c, y, k), w: torsoW, sq: 0.85 };
  }), { n: o.n ?? 14, arc: o.arc, shape: o.shape, capStart: o.capStart, capEnd: o.capEnd });
}
export function arm(b, mat, s, y0, y1, off, c, o = {}) {
  const ys = o.ys ?? spread(ARM, y0, y1);
  b.loft(mat, ys.map((y, k) => {
    const [, rx, rf, rb, dx] = shaped(ARM, y, 'arm'), f = off + (o.flare?.(y) ?? 0);
    return { p: [s * ((fem ? 0.217 : 0.228) + (dx || 0)), y, 0], rx: rx + f, rf: rf + f, rb: rb + f, c: pick(c, y, k), w: armW(s) };
  }), { n: o.n ?? 9, capStart: o.capStart, capEnd: o.capEnd ?? y1 > 1.46, shape: o.shape });
}
export function leg(b, mat, s, y0, y1, off, c, o = {}) {
  const ys = o.ys ?? spread(LEG, y0, y1);
  b.loft(mat, ys.map((y, k) => {
    const [, rx, rf, rb] = shaped(LEG, y, 'leg'), f = off + (o.flare?.(y) ?? 0);
    return { p: [s * (0.104 + (y > 0.75 ? -(y - 0.75) * 0.05 : 0)), y, 0.004], rx: rx + f, rf: rf + f, rb: rb + f, c: pick(c, y, k), w: legW(s) };
  }), { n: o.n ?? 9, capStart: o.capStart, capEnd: o.capEnd, shape: o.shape });
}
// Aro que abraza el torso (ribetes, cinturones)
const band = (b, mat, y, h, off, c, o) => torso(b, mat, y, y + h, off, c, { ys: [y, y + h], ...o });
// Punto sobre la superficie del torso: ángulo 0 = frente
export function onTorso(y, a, off) {
  const [, rx, rf, rb] = sample(TORSO, y);
  const s = Math.sin(a), k = -Math.cos(a);
  return [Math.sign(s) * Math.abs(s) ** 0.85 * (rx + off), y, 0.004 + Math.sign(k) * Math.abs(k) ** 0.85 * ((k < 0 ? rf : rb) + off)];
}
const strap = (b, mat, pts, r, c, off = 0) => b.tube(mat, pts.map(([y, a]) => onTorso(y, a, off)), r, { n: 4, c, flat: 0.45, w: torsoW, up: [0, 0, 1] });
const BOX = new THREE.BoxGeometry(1, 1, 1);
const BALL = new THREE.IcosahedronGeometry(1, 0);
// escama: placa con el borde inferior redondeado
const SCALE = new THREE.ExtrudeGeometry(new THREE.Shape([[-1, 0.75], [1, 0.75], [1, -0.25], [0.55, -0.8], [0, -1], [-0.55, -0.8], [-1, -0.25]].map(p => new THREE.Vector2(...p))), { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
export const box = (b, mat, p, s, c, w, r = [0, 0, 0]) => b.solid(mat, BOX, { p, s, c, w, r });
export const rivet = (b, p, c, w, s = 0.008) => b.solid('metal', BALL, { p, s: [s, s, s], c, w });
const hips = [[B.HIPS, 1]], chest = [[B.CHEST, 1]];

// ---------- manos ----------
const FINGERS = [[-0.033, 0.066, 0.0118], [-0.011, 0.075, 0.0124], [0.012, 0.069, 0.0116], [0.033, 0.054, 0.0104]];
export function hand(b, s, mat, color, grow = 0, fingerTips) {
  const x = s * (fem ? 0.22 : 0.228), thin = fem ? 0.84 : 1, [, , fa, ha, fi, tip, th] = armBones(s);
  const ring = (y, rx, rz, w, dx = 0) => ({ p: [x + dx, y, 0], rx: rx * thin + grow, rz: rz * thin + grow, c: color, w, sq: 0.75 });
  b.loft(mat, [
    ring(0.932, 0.023, 0.033, [[fa, 0.5], [ha, 0.5]]), ring(0.905, 0.022, 0.040, [[ha, 1]]),
    ring(0.868, 0.022, 0.047, [[ha, 1]]), ring(0.840, 0.018, 0.046, [[ha, 0.7], [fi, 0.3]]),
  ], { n: 8, capStart: true, capEnd: true });
  for (const [z, len, r] of FINGERS) {
    const g = r + grow * 0.6, bare = fingerTips;
    const seg = (y, k, w, m = color) => ({ p: [x, y, z], rx: g * k, rz: g * k * 0.95, c: m, w });
    b.loft(mat, [seg(0.852, 1.05, [[ha, 0.5], [fi, 0.5]]), seg(0.836, 1.08, [[fi, 1]]), seg(0.808, 0.98, [[fi, 0.6], [tip, 0.4]])], { n: 6 });
    const end = 0.852 - len - 0.012;
    b.loft(bare ? 'skin' : mat, [
      seg(0.811, bare ? 0.9 : 0.98, [[fi, 0.5], [tip, 0.5]], bare ?? color), seg(0.795, 0.95, [[tip, 1]], bare ?? color),
      seg(end + 0.008, 0.82, [[tip, 1]], bare ?? color), seg(end, 0.45, [[tip, 1]], bare ?? color),
    ], { n: 6, capEnd: true });
  }
  const t = [[x - s * 0.008, 0.910, -0.028], [x - s * 0.018, 0.884, -0.049], [x - s * 0.024, 0.862, -0.057], [x - s * 0.028, 0.838, -0.060]];
  b.tube(mat, t, [0.019, 0.0145, 0.0125, 0.008].map(r => r + grow * 0.6), { n: 6, c: color, w: (px, py) => (py > 0.9 ? [[ha, 1]] : [[th, 1]]) });
}

// ---------- pantalones ----------
function pants(b, v) {
  const [mat, col] = [['cloth', '#645844'], ['cloth', '#59604e'], ['leather', '#8a6440']][v];
  const fold = y => Math.sin(y * 58) * 0.004 + (y > 0.42 && y < 0.56 ? Math.sin(y * 120) * 0.003 : 0);
  torso(b, mat, 0.845, 1.0, 0.006, shade(col, 0.9), { capStart: true });
  for (const s of [-1, 1]) {
    leg(b, mat, s, 0.13, 0.915, 0.009, (y, k) => shade(col, k % 2 ? 1 : 0.86), { flare: fold, ys: [0.13, 0.2, 0.28, 0.34, 0.40, 0.45, 0.49, 0.54, 0.62, 0.72, 0.80, 0.86, 0.915] });
    if (v === 1) { // vendas cruzadas sobre la pantorrilla
      const [, sh] = legBones(s);
      for (let i = 0; i < 6; i++) {
        const y = 0.19 + i * 0.038;
        leg(b, 'cloth', s, y, y + 0.03, 0.019 + (i % 2) * 0.003, shade('#b8a580', i % 2 ? 1 : 0.82),
          { ys: [y, y + 0.03], shape: (t, j, x, z) => [x, Math.sin(t + i * PI) * 0.014, z] });
      }
    }
    if (v === 2) leg(b, mat, s, 0.46, 0.57, 0.018, shade(col, 0.72), { ys: [0.46, 0.515, 0.57] }); // rodilleras
  }
}

// ---------- botas ----------
function boots(b, v) {
  const col = ['#6e4a2c', '#8a6238', '#4d3524'][v], top = [0.34, 0.30, 0.45][v], dark = shade(col, 0.55);
  for (const s of [-1, 1]) {
    const [, sh, ft] = legBones(s), x = s * 0.104;
    leg(b, 'leather', s, 0.085, top, 0.019, (y, k) => shade(col, k % 2 ? 1 : 0.88), {
      ys: [0.085, 0.12, 0.17, 0.23, (0.23 + top) / 2 + 0.02, top], flare: y => (y > 0.12 && y < 0.22 ? Math.sin(y * 150) * 0.004 : 0),
    });
    // pie: secciones de talón a punta
    const foot = (z, w, h, y, c) => ({ p: [x, y, z], rx: w, rf: h, rb: h, c, w: [[ft, 1]], ax: new THREE.Vector3(1, 0, 0), az: new THREE.Vector3(0, 1, 0), sq: 0.7 });
    b.loft('leather', [
      foot(0.068, 0.036, 0.034, 0.064, col), foot(0.045, 0.058, 0.056, 0.078, col), foot(-0.015, 0.060, 0.062, 0.084, col),
      foot(-0.075, 0.063, 0.042, 0.064, col), foot(-0.135, 0.058, 0.033, 0.055, shade(col, 0.92)), foot(-0.172, 0.034, 0.020, 0.052, shade(col, 0.85)),
    ], { n: 10, capStart: true, capEnd: true });
    b.loft('leather', [
      foot(0.074, 0.040, 0.013, 0.018, dark), foot(0.045, 0.064, 0.018, 0.018, dark), foot(-0.075, 0.068, 0.018, 0.018, dark),
      foot(-0.14, 0.062, 0.017, 0.019, dark), foot(-0.180, 0.033, 0.011, 0.026, dark),
    ], { n: 10, capStart: true, capEnd: true });
    if (v === 0) leg(b, 'fur', s, top - 0.035, top + 0.028, 0.030, (y, k) => shade('#c3ac86', k === 1 ? 1 : 0.7), {
      ys: [top - 0.035, top, top + 0.028], n: 14, shape: (t, j, px, pz) => [px * (1 + (j === 1 ? Math.sin(t * 7) * 0.09 : 0)), j === 0 ? Math.sin(t * 7) * 0.012 : 0, pz * (1 + (j === 1 ? Math.cos(t * 7) * 0.09 : 0))],
    });
    else leg(b, 'leather', s, top - 0.028, top + 0.006, 0.027, shade(col, 0.68), { ys: [top - 0.028, top + 0.006] });
    for (let i = 0; i < [2, 4, 3][v]; i++) { // correas y hebillas
      const y = [0.14, 0.13, 0.15][v] + i * [0.085, 0.045, 0.095][v];
      leg(b, 'leather', s, y, y + 0.018, 0.027, v === 1 ? '#b09468' : dark, { ys: [y, y + 0.018], shape: v === 1 ? (t, j, px, pz) => [px, Math.sin(t) * (i % 2 ? 0.014 : -0.014), pz] : undefined });
      if (v !== 1) { const [, rx] = sample(LEG, y); box(b, 'metal', [x + s * (rx + 0.031), y + 0.009, 0], [0.008, 0.026, 0.024], '#b9a878', [[sh, 1]]); }
    }
  }
}

// ---------- camisas ----------
function shirt(b, v, color, covered) {
  const base = v === 1 ? '#d8c9a6' : v === 2 ? '#8b5a34' : color;
  const mat = v === 2 ? 'leather' : 'cloth', trim = v === 1 ? color : v === 2 ? '#4a2f1c' : '#c2a368';
  const folds = (y, k) => shade(base, y < 1.1 ? (k % 2 ? 1 : 0.86) : 1);
  torso(b, mat, 0.93, 1.515, 0.014, folds, {
    ys: [0.93, 0.975, 1.01, 1.045, 1.09, 1.18, 1.28, 1.37, 1.43, 1.48, 1.515],
    flare: y => (y > 0.96 && y < 1.07 ? Math.sin(y * 170) * 0.005 : 0),
  });
  // faldón con pliegues y aberturas laterales
  const hem = [0.63, 0.82, 0.74][v];
  for (const arc of [[-PI / 2 + 0.06, PI / 2 - 0.06], [PI / 2 + 0.06, PI * 1.5 - 0.06]]) {
    const ys = [hem, hem + 0.035, hem + 0.035, hem + (0.955 - hem) * 0.55, 0.955];
    b.loft(mat, ys.map((y, k) => {
      const t = (0.955 - y) / (0.955 - hem);
      return { p: [0, y, 0.006], rx: 0.163 + t * 0.04, rf: 0.118 + t * 0.035, rb: 0.122 + t * 0.035, sq: 0.85, w: skirtW, c: k < 2 ? trim : shade(base, k === 3 ? 0.92 : 1) };
    }), { n: 9, arc, shape: (t, j, x, z) => { const f = 1 + Math.sin(t * 11) * [0.07, 0.06, 0.06, 0.02, 0][j]; return [x * f, 0, z * f]; } });
  }
  // escote y cordones
  band(b, mat, 1.49, 0.03, 0.022, trim);
  if (!covered) {
    b.loft('skin', [{ p: onTorso(1.505, 0, 0.012), rx: 0.038, rz: 0.004, c: '#c58d6e', w: torsoW }, { p: onTorso(1.40, 0, 0.019), rx: 0.005, rz: 0.003, c: '#b57c5e', w: torsoW }], { n: 6 });
    for (const [y, dx] of [[1.475, 0.028], [1.445, 0.02], [1.415, 0.012]]) {
      const [, , z] = onTorso(y, 0, 0.022);
      for (const r of [0.5, -0.5]) box(b, 'leather', [0, y, z], [dx * 2.6, 0.006, 0.006], '#e0cfa8', chest, [0, 0, r]);
    }
  }
  for (const s of [-1, 1]) {
    const sleeve = v === 2 ? '#a89474' : base, sm = v === 2 ? 'cloth' : mat;
    arm(b, sm, s, 0.985, 1.478, 0.012, (y, k) => shade(sleeve, y < 1.24 ? (k % 2 ? 1 : 0.85) : 1), {
      ys: [0.985, 1.02, 1.07, 1.12, 1.16, 1.20, 1.24, 1.30, 1.36, 1.415, 1.455, 1.478],
      flare: y => (y < 1.26 && y > 1.0 ? Math.sin(y * 140) * 0.006 : 0) + (v === 1 && y < 1.15 ? 0.008 : 0),
    });
    arm(b, 'cloth', s, 0.975, 1.008, 0.022, trim, { ys: [0.975, 1.008] });
    if (v === 2) arm(b, 'leather', s, 1.36, 1.478, 0.021, base, { ys: [1.36, 1.415, 1.455, 1.478] });
  }
  if (v === 2 && !covered) for (let i = 0; i < 5; i++) for (const s of [-1, 1]) rivet(b, onTorso(1.06 + i * 0.085, s * 0.2, 0.02), '#c2b08a', torsoW);
}

// ---------- armaduras ----------
function armor(b, v) {
  if (!v) return;
  if (v === 4) { // abrigo de piel (objeto equipable)
    torso(b, 'leather', 0.94, 1.48, 0.030, (y, k) => shade('#7a5030', k % 2 ? 1 : 0.86), { ys: [0.94, 1.01, 1.09, 1.18, 1.28, 1.37, 1.43, 1.48] });
    const tuft = (t, j, x, z) => [x * (1 + Math.sin(t * 13) * 0.04), j === 0 ? Math.sin(t * 9) * 0.014 : 0, z * (1 + Math.cos(t * 11) * 0.04)];
    for (const y of [0.93, 1.44]) torso(b, 'fur', y, y + 0.055, 0.044, '#c6b08a', { ys: [y, y + 0.028, y + 0.055], n: 22, shape: tuft });
    b.tube('fur', [1.45, 1.33, 1.2, 1.08, 0.98].map(y => onTorso(y, 0, 0.036)), 0.026, { n: 6, c: '#b8a07c', w: torsoW, flat: 0.6 });
    for (let i = 0; i < 4; i++) box(b, 'wood', onTorso(1.05 + i * 0.1, 0.22, 0.042), [0.05, 0.014, 0.014], '#d0b080', torsoW);
    for (const s of [-1, 1]) arm(b, 'fur', s, 1.33, 1.478, 0.028, '#a8906c', { ys: [1.33, 1.37, 1.415, 1.455, 1.478] });
    return;
  }
  if (v === 1) { // coraza de cuero endurecido
    torso(b, 'leather', 1.03, 1.46, 0.030, (y, k) => shade('#8a5a32', k % 2 ? 1 : 0.9), { ys: [1.03, 1.09, 1.18, 1.28, 1.37, 1.43, 1.46] });
    for (const y of [1.03, 1.44]) band(b, 'leather', y, 0.028, 0.038, '#4e3120');
    for (let row = 0; row < 2; row++) for (let i = -2; i <= 2; i++) {
      const a = i * 0.34, y = 1.12 + row * 0.082, p = onTorso(y, a, 0.038);
      box(b, 'leather', p, [0.054, 0.066, 0.026], '#a8743f', torsoW, [0, -a, 0]);
      rivet(b, onTorso(y + 0.018, a, 0.055), '#c8a860', torsoW);
    }
    for (const s of [-1, 1]) {
      strap(b, 'leather', [[1.28, s * 0.55], [1.38, s * 0.62], [1.47, s * 0.8], [1.505, s * 1.55], [1.45, PI - s * 0.7], [1.3, PI - s * 0.55]], 0.026, '#4e3120', 0.038);
      rivet(b, onTorso(1.37, s * 0.6, 0.056), '#d0b878', chest, 0.018);
    }
  }
  if (v === 2) { // cota de malla
    torso(b, 'mail', 0.95, 1.505, 0.028, '#aeb3b9', { ys: [0.95, 1.01, 1.09, 1.18, 1.28, 1.37, 1.43, 1.48, 1.505] });
    b.loft('mail', [0.73, 0.77, 0.86, 0.96].map((y, k) => {
      const t = (0.96 - y) / 0.23;
      return { p: [0, y, 0.006], rx: 0.174 + t * 0.042, rf: 0.128 + t * 0.038, rb: 0.132 + t * 0.038, sq: 0.85, w: skirtW, c: k ? '#aeb3b9' : '#8f7a52' };
    }), { n: 18, shape: (t, j, x, z) => [x, j === 0 ? Math.abs(Math.sin(t * 9)) * 0.018 : 0, z] });
    for (const s of [-1, 1]) arm(b, 'mail', s, 1.21, 1.478, 0.022, '#aeb3b9', { ys: [1.21, 1.28, 1.36, 1.415, 1.455, 1.478] });
    band(b, 'leather', 1.485, 0.035, 0.034, '#5a3a24');
  }
  if (v === 3) { // peto de escamas de hierro con hombreras
    torso(b, 'mail', 0.98, 1.49, 0.026, '#7a7f86', { ys: [0.98, 1.09, 1.18, 1.28, 1.37, 1.43, 1.49] });
    // escamas solapadas: cada fila tapa el borde de la de abajo
    for (let row = 0; row < 7; row++) {
      const y = 1.385 - row * 0.056;
      for (let i = 0; i < 14; i++) {
        const a = (i + (row % 2) * 0.5) * (PI / 7), tone = 0.9 + ((i * 5 + row * 3) % 7) * 0.035;
        b.solid('metal', SCALE, { p: onTorso(y, a, 0.036), r: [0, -a, 0], s: [0.043 - (row > 3 ? 0.006 : 0), 0.050, 0.012], c: shade('#7f8790', tone), w: torsoW });
      }
    }
    for (let i = 0; i < 14; i++) { // faldar de láminas
      const a = i * (PI / 7), p = onTorso(0.92, a, 0.052);
      box(b, 'metal', [p[0] * 1.05, 0.855, p[2] * 1.05], [0.062, 0.135, 0.012], shade('#7f8790', i % 2 ? 1 : 0.85), skirtW, [0, -a, 0]);
      rivet(b, [p[0] * 1.11, 0.905, p[2] * 1.11], '#c8a860', skirtW);
    }
    for (const s of [-1, 1]) {
      for (const [y, off] of [[1.335, 0.030], [1.39, 0.038], [1.44, 0.046]])
        arm(b, 'metal', s, y, y + 0.055, off, shade('#8a929b', y > 1.4 ? 1.08 : 0.9), { ys: [y, y + 0.014, y + 0.055], flare: yy => (yy < y + 0.01 ? 0.008 : 0), capEnd: y > 1.42 });
      strap(b, 'leather', [[1.10, s * 1.2], [1.30, s * 0.9], [1.43, s * 0.75], [1.505, s * 1.55], [1.40, PI - s * 0.7]], 0.02, '#8a5a32', 0.047);
    }
    band(b, 'leather', 1.47, 0.045, 0.042, '#8a5a32');
  }
}

function gloves(b, v, skin) {
  for (const s of [-1, 1]) {
    if (!v) { hand(b, s, 'skin', skin); continue; }
    hand(b, s, 'leather', '#5e3f28', 0.0035, v === 1 ? null : skin);
    arm(b, 'leather', s, 0.918, 0.975, 0.020, '#7a5232', { ys: [0.918, 0.945, 0.975], flare: y => (y > 0.96 ? 0.006 : 0) });
    if (v === 2) { // brazales
      const [, , fa] = armBones(s);
      arm(b, 'leather', s, 0.955, 1.115, 0.022, (y, k) => shade('#835630', k % 2 ? 1 : 0.9), { ys: [0.955, 0.99, 1.05, 1.085, 1.115] });
      for (const y of [0.972, 1.078]) {
        arm(b, 'metal', s, y, y + 0.022, 0.029, '#c2a262', { ys: [y, y + 0.022] });
        rivet(b, [s * (0.228 + sample(ARM, y)[1] + 0.033), y + 0.011, 0], '#e0c888', [[fa, 1]]);
      }
    }
  }
}

function belt(b, v, color, off) {
  if (!v) return;
  if (v === 3) { // faja de tela anudada
    const c = shade(color, 0.6);
    band(b, 'cloth', 0.945, 0.085, off + 0.008, (y) => shade(c, y > 1 ? 1.15 : 1));
    b.solid('cloth', BALL, { p: onTorso(0.985, -0.6, off + 0.03), s: [0.03, 0.03, 0.024], c, w: hips });
    for (const dx of [-0.018, 0.018]) b.tube('cloth', [onTorso(0.97, -0.6, off + 0.035), [-0.12 + dx, 0.85, -0.155 - off], [-0.125 + dx * 2, 0.74, -0.165 - off]], [0.018, 0.022, 0.026], { n: 4, flat: 0.25, c, w: skirtW });
    return;
  }
  band(b, 'leather', 0.95, 0.058, off + 0.01, '#4a2e1b');
  const [, , z] = onTorso(0.978, 0, off + 0.02);
  box(b, 'metal', [0, 0.979, z], [0.078, 0.07, 0.014], '#d4b468', hips);
  box(b, 'leather', [0, 0.979, z - 0.006], [0.046, 0.04, 0.012], '#3a2416', hips);
  box(b, 'metal', [0.004, 0.979, z - 0.013], [0.04, 0.008, 0.006], '#e8cc84', hips);
  b.tube('leather', [onTorso(0.975, 0.3, off + 0.02), onTorso(0.93, 0.34, off + 0.045), [0.07, 0.83, -0.17 - off]], [0.022, 0.02, 0.014], { n: 4, flat: 0.3, c: '#5a3820', w: skirtW });
  for (const a of [-1.25, -0.7, 0.7, 1.25, 2.4, -2.4]) rivet(b, onTorso(0.979, a, off + 0.022), '#c2a262', hips);
  if (v === 2) {
    for (const [a, w, h] of [[-1.15, 0.085, 0.095], [-1.75, 0.07, 0.08], [2.3, 0.1, 0.085]]) {
      const p = onTorso(0.915, a, off + 0.045);
      box(b, 'leather', p, [w, h, 0.05], '#86592f', skirtW, [0, -a, 0]);
      box(b, 'leather', [p[0] * 1.03, p[1] + h * 0.38, p[2] * 1.03], [w * 1.08, h * 0.34, 0.058], '#5e3c22', skirtW, [0, -a, 0]);
      rivet(b, onTorso(p[1] + h * 0.22, a, off + 0.079), '#d4b468', skirtW);
    }
    // cuchillo envainado
    const k = onTorso(0.92, 1.45, off + 0.05);
    b.tube('leather', [k, [k[0] + 0.012, 0.80, k[2] - 0.01], [k[0] + 0.02, 0.71, k[2] - 0.015]], [0.026, 0.022, 0.008], { n: 6, flat: 0.55, c: '#4a3020', w: skirtW, up: [1, 0, 0] });
    b.tube('wood', [k, [k[0] - 0.006, 0.99, k[2] + 0.004]], [0.015, 0.018], { n: 6, c: '#8a6440', w: skirtW });
  }
}

// ---------- capa ----------
const capeW = (x, y) => {
  if (y > 1.36) return [[B.CHEST, 1]];
  if (y > 1.0) { const t = ramp(1.36, 1.14, y); return [[B.CHEST, 1 - t], [B.CAPE1, t]]; }
  const t = ramp(1.0, 0.72, y);
  return [[B.CAPE1, 1 - t], [B.CAPE2, t]];
};
function cape(b, v, color) {
  if (!v) return;
  const col = v === 2 ? '#6c5a48' : shade(color, 0.72);
  const rows = [[1.475, 0.17, 0.165], [1.40, 0.245, 0.19], [1.22, 0.255, 0.21], [1.0, 0.27, 0.235], [0.76, 0.29, 0.265], [0.52, 0.315, 0.29], [0.52, 0.315, 0.29], [0.46, 0.32, 0.295]];
  b.loft('cloth', rows.map(([y, rx, rb], k) => ({ p: [0, y, 0.01], rx, rf: rb, rb, c: k >= 6 ? '#c2a368' : shade(col, 1 - (k % 2) * 0.1), w: capeW })), {
    n: 16, arc: [PI * 0.56, PI * 1.44],
    shape: (t, j, x, z) => { const f = 1 + Math.sin(t * 13) * Math.min(0.1, j * 0.022); return [x * f, j === 7 ? Math.sin(t * 9) * 0.018 : 0, z * f]; },
  });
  if (v === 2) { // manto de piel sobre los hombros
    b.loft('fur', [[1.33, 0.29, 0.17, 0.205], [1.42, 0.31, 0.16, 0.21], [1.49, 0.22, 0.125, 0.175], [1.535, 0.10, 0.085, 0.105]].map(([y, rx, rf, rb], k) =>
      ({ p: [0, y, 0.014], rx, rf, rb, w: torsoW, c: shade('#a8967c', [0.72, 1, 0.9, 0.75][k]) })), {
      n: 24, shape: (t, j, x, z) => {
        const f = 1 + (j < 2 ? Math.sin(t * 11) * 0.05 + Math.sin(t * 7) * 0.03 : 0);
        return [x * f, j === 0 ? -Math.abs(Math.sin(t * 8)) * 0.04 : 0, z * f];
      },
    });
  }
  for (const s of [-1, 1]) {
    const p = v === 2 ? [s * 0.12, 1.45, -0.158] : [s * 0.13, 1.45, -0.125];
    b.solid('metal', new THREE.CylinderGeometry(1, 1, 1, 8), { p, s: [0.032, 0.014, 0.032], r: [PI / 2 - 0.35, 0, 0], c: '#d4b468', w: chest });
    b.tube(v === 2 ? 'leather' : 'cloth', [p, [s * 0.17, 1.50, -0.07], [s * 0.18, 1.50, 0.07]], 0.018, { n: 4, flat: 0.4, c: shade(col, 0.8), w: torsoW });
  }
  if (v === 2) for (let i = -3; i <= 3; i++) rivet(b, [i * 0.028, 1.425 - (1 - (i * i) / 9) * 0.035, -0.165 - (1 - Math.abs(i) / 3) * 0.012], '#c2a262', chest, 0.009);
}

// ---------- mochila ----------
function backpack(b, v, back) {
  if (!v) return;
  const z = 0.13 + back;
  if (v === 1) {
    const sec = (y, rx, rz, c, dz = 0) => ({ p: [0, y, z + 0.052 + dz], rx, rz, c, w: chest, sq: 0.6 });
    b.loft('cloth', [sec(1.07, 0.09, 0.05, '#7c6a48'), sec(1.11, 0.125, 0.068, '#8f7b55'), sec(1.24, 0.13, 0.072, '#9a855c'), sec(1.34, 0.115, 0.06, '#8f7b55'), sec(1.375, 0.08, 0.035, '#7c6a48', -0.01)], { n: 12, capStart: true, capEnd: true });
    b.loft('leather', [sec(1.25, 0.138, 0.082, '#6a4428'), sec(1.34, 0.124, 0.070, '#764c2c'), sec(1.39, 0.085, 0.042, '#6a4428', -0.01)], { n: 12, capEnd: true });
    box(b, 'metal', [0, 1.265, z + 0.138], [0.034, 0.042, 0.01], '#d4b468', chest);
    b.tube('cloth', [[-0.17, 1.045, z + 0.05], [0.17, 1.045, z + 0.05]], 0.052, { n: 9, c: '#8c4a36', w: chest, up: [0, 1, 0] });
    for (const x of [-0.09, 0.09]) b.tube('leather', [[x, 1.10, z + 0.11], [x, 0.99, z + 0.075], [x, 1.045, z - 0.005], [x, 1.10, z + 0.02]], 0.011, { n: 4, c: '#3e2818', w: chest, up: [1, 0, 0] });
  } else {
    for (const x of [-0.13, 0.13]) b.tube('wood', [[x, 0.95, z + 0.03], [x, 1.30, z + 0.035], [x * 1.12, 1.52, z + 0.06]], [0.018, 0.02, 0.014], { n: 6, c: '#a87c4c', w: chest });
    for (const y of [1.0, 1.22, 1.44]) b.tube('wood', [[-0.165, y, z + 0.04], [0.165, y, z + 0.04]], 0.014, { n: 6, c: '#946c40', w: chest, up: [0, 1, 0] });
    const sec = (y, rx, rz, c) => ({ p: [0, y, z + 0.115], rx, rz, c, w: chest, sq: 0.5 });
    b.loft('leather', [sec(1.02, 0.10, 0.05, '#6e4a2c'), sec(1.05, 0.13, 0.072, '#8a5e36'), sec(1.24, 0.135, 0.075, '#94663a'), sec(1.29, 0.10, 0.052, '#6e4a2c')], { n: 12, capStart: true, capEnd: true });
    b.tube('fur', [[-0.19, 1.37, z + 0.095], [-0.07, 1.375, z + 0.10], [0.07, 1.375, z + 0.10], [0.19, 1.37, z + 0.095]], [0.055, 0.068, 0.068, 0.055], { n: 9, c: '#b5a080', w: chest, up: [0, 1, 0] });
    for (const y of [1.09, 1.19]) b.tube('cloth', [[-0.14, y, z + 0.04], [-0.14, y, z + 0.19], [0.14, y, z + 0.19], [0.14, y, z + 0.04]], 0.007, { n: 4, c: '#d0bc90', w: chest, up: [0, 1, 0] });
  }
  for (const s of [-1, 1]) strap(b, 'leather', [[1.10, PI - s * 0.75], [1.04, s * 1.75], [1.20, s * 0.85], [1.36, s * 0.55], [1.47, s * 0.6], [1.505, s * 1.7], [1.40, PI - s * 0.55]], 0.019, '#4a2e1a', back + 0.006);
}

// Arma el cuerpo vestido (sin cabeza) sobre un constructor de malla
export function dress(b, look, color) {
  setBody(look);
  const skin = SKIN[look.skin];
  const outer = [0.022, 0.040, 0.034, 0.048, 0.042][look.armor] + (look.shirt === 2 ? 0.004 : 0); // cuánto sobresale el torso
  pants(b, look.pants);
  boots(b, look.boots);
  shirt(b, look.shirt, color, look.armor > 0);
  armor(b, look.armor);
  gloves(b, look.gloves, skin);
  if (look.gloves === 0) for (const s of [-1, 1]) arm(b, 'skin', s, 0.915, 0.985, 0, skin, { ys: [0.915, 0.95, 0.985] });
  belt(b, look.belt, color, look.armor === 3 ? 0.044 : outer - 0.004);
  backpack(b, look.backpack, outer - 0.012);
  cape(b, look.backpack && look.cape === 1 ? 0 : look.cape, color); // la mochila se lleva sobre la piel de lobo, no sobre la capa de paño
}

// Solo brazo y mano (primera persona): las mismas piezas que ve el resto de los jugadores
export function dressArm(b, look, color, s) {
  setBody(look);
  const skin = SKIN[look.skin];
  const sleeveColor = look.shirt === 1 ? '#d8c9a6' : look.shirt === 2 ? '#a89474' : color;
  const trim = look.shirt === 1 ? color : look.shirt === 2 ? '#4a2f1c' : '#c2a368';
  const sm = 'cloth';
  arm(b, sm, s, 1.02, 1.36, 0.012, (y, k) => shade(sleeveColor, k % 2 ? 1 : 0.85), { ys: [1.02, 1.07, 1.12, 1.16, 1.20, 1.24, 1.30, 1.36], flare: y => (y > 1.04 ? Math.sin(y * 140) * 0.006 : 0), capEnd: true });
  arm(b, 'cloth', s, 1.01, 1.04, 0.022, trim, { ys: [1.01, 1.04] });
  if (look.armor === 4) arm(b, 'fur', s, 1.22, 1.36, 0.028, '#a8906c', { ys: [1.22, 1.28, 1.36], capEnd: true });
  if (look.armor === 2) arm(b, 'mail', s, 1.15, 1.36, 0.022, '#aeb3b9', { ys: [1.15, 1.2, 1.28, 1.36], capEnd: true });
  arm(b, 'skin', s, 0.915, 1.03, 0, skin, { ys: [0.915, 0.95, 0.99, 1.03] });
  if (!look.gloves) return hand(b, s, 'skin', skin);
  hand(b, s, 'leather', '#5e3f28', 0.0035, look.gloves === 1 ? null : skin);
  arm(b, 'leather', s, 0.918, 0.975, 0.016, '#7a5232', { ys: [0.918, 0.945, 0.975] });
  if (look.gloves === 2) {
    arm(b, 'leather', s, 0.955, 1.115, 0.020, (y, k) => shade('#835630', k % 2 ? 1 : 0.9), { ys: [0.955, 0.99, 1.05, 1.085, 1.115] });
    for (const y of [0.972, 1.078]) arm(b, 'metal', s, y, y + 0.022, 0.027, '#c2a262', { ys: [y, y + 0.022] });
  }
}
