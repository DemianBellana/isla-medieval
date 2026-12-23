// Texturas pintadas por código (casi neutras: el color lo ponen los vértices) y un material por sustancia.
import * as THREE from 'three';

const N = 128;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gray = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;

function paint(base, draw) {
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d');
  seed = 7;
  g.fillStyle = gray(base); g.fillRect(0, 0, N, N);
  // todo se dibuja repetido en los bordes para que el mosaico no tenga costuras
  const tiled = fn => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { g.save(); g.translate(dx, dy); fn(); g.restore(); } };
  const blot = (count, r0, r1, v0, v1, alpha) => {
    for (let i = 0; i < count; i++) {
      const x = rnd() * N, y = rnd() * N, r = r0 + rnd() * (r1 - r0), v = v0 + rnd() * (v1 - v0);
      tiled(() => { g.fillStyle = gray(v, alpha); g.beginPath(); g.ellipse(x, y, r, r * (0.6 + 0.4 * ((i % 3) / 2)), i, 0, 7); g.fill(); });
    }
  };
  const stroke = (count, len, width, v0, v1, alpha, angle, jitter) => {
    for (let i = 0; i < count; i++) {
      const x = rnd() * N, y = rnd() * N, a = angle + (rnd() - 0.5) * jitter, l = len * (0.5 + rnd()), v = v0 + rnd() * (v1 - v0);
      tiled(() => { g.strokeStyle = gray(v, alpha); g.lineWidth = width; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); });
    }
  };
  draw({ g, blot, stroke, tiled });
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const PAINTERS = {
  skin: () => paint(238, ({ blot }) => { blot(70, 3, 11, 215, 255, 0.28); blot(120, 0.6, 1.4, 180, 225, 0.25); }),
  cloth: () => paint(222, ({ g, blot, stroke }) => {
    blot(40, 7, 20, 170, 255, 0.22);
    for (let i = 0; i < N; i += 3) { g.fillStyle = gray(150, 0.13); g.fillRect(i, 0, 1, N); g.fillStyle = gray(255, 0.1); g.fillRect(0, i, N, 1); }
    stroke(46, 20, 2, 140, 190, 0.3, Math.PI / 2, 0.5);
  }),
  leather: () => paint(214, ({ blot, stroke }) => {
    blot(60, 4, 16, 150, 255, 0.3); blot(260, 0.7, 1.8, 120, 190, 0.35);
    stroke(50, 9, 1.2, 100, 150, 0.45, 0.4, 3); stroke(30, 8, 1, 245, 255, 0.45, 0.4, 3);
  }),
  metal: () => paint(218, ({ blot, stroke }) => {
    blot(50, 5, 15, 160, 255, 0.35); blot(90, 1, 2.6, 130, 190, 0.35);
    stroke(70, 10, 0.8, 250, 255, 0.55, -0.7, 0.4); stroke(40, 8, 0.8, 110, 150, 0.4, 0.8, 0.6);
  }),
  mail: () => paint(120, ({ g }) => {
    for (let y = 0, row = 0; y <= N; y += 8, row++) for (let x = (row % 2) * 4; x <= N; x += 8) {
      g.lineWidth = 2.2; g.strokeStyle = gray(235); g.beginPath(); g.arc(x, y, 4, 0.2, Math.PI - 0.2); g.stroke();
      g.strokeStyle = gray(175); g.beginPath(); g.arc(x, y, 4, Math.PI, Math.PI * 2); g.stroke();
    }
  }),
  fur: () => paint(196, ({ blot, stroke }) => {
    blot(60, 5, 14, 120, 250, 0.35);
    stroke(520, 9, 1.4, 105, 160, 0.55, Math.PI / 2, 0.9); stroke(420, 8, 1.2, 230, 255, 0.55, Math.PI / 2, 0.9);
  }),
  hair: () => paint(200, ({ stroke }) => {
    stroke(300, 34, 1.6, 115, 165, 0.6, Math.PI / 2, 0.22); stroke(230, 30, 1.2, 235, 255, 0.65, Math.PI / 2, 0.22);
  }),
  wood: () => paint(212, ({ blot, stroke }) => { blot(20, 4, 10, 170, 250, 0.3); stroke(130, 40, 1.3, 130, 180, 0.5, Math.PI / 2, 0.08); }),
  eye: () => null,
};

const PBR = {
  skin: { roughness: 0.72 }, cloth: { roughness: 0.97 }, leather: { roughness: 0.68 }, metal: { roughness: 0.42, metalness: 0.72 },
  mail: { roughness: 0.55, metalness: 0.55 }, fur: { roughness: 1 }, hair: { roughness: 0.78 }, wood: { roughness: 0.85 }, eye: { roughness: 0.25 },
};

// Reflejo de cielo y suelo para que el metal no se vea negro
let env;
function envMap() {
  if (env) return env;
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 32;
  const g = cv.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 32);
  for (const [at, c] of [[0, '#8fb4da'], [0.42, '#f4ead2'], [0.52, '#6d6a45'], [1, '#2c2418']]) grad.addColorStop(at, c);
  g.fillStyle = grad; g.fillRect(0, 0, 64, 32);
  g.fillStyle = '#fff6dc'; g.fillRect(12, 6, 7, 5);
  env = new THREE.CanvasTexture(cv);
  env.mapping = THREE.EquirectangularReflectionMapping;
  env.colorSpace = THREE.SRGBColorSpace;
  return env;
}

const textures = {};
const reflective = new Set();
export function characterMaterials(makeMat, hd) {
  const cache = {};
  return name => {
    if (cache[name]) return cache[name];
    textures[name] ??= PAINTERS[name]();
    const map = textures[name];
    const opts = { vertexColors: true, side: THREE.DoubleSide, ...(map ? { map } : {}), ...(hd ? PBR[name] : {}) };
    const m = makeMat('#ffffff', opts);
    if (hd && (name === 'metal' || name === 'mail')) { m.envMap = envMap(); m.envMapIntensity = 0.9; reflective.add(m); }
    return (cache[name] = m);
  };
}

// El reflejo se apaga de noche, si no el metal brillaría en la oscuridad
export function setDaylight(light) {
  for (const m of reflective) m.envMapIntensity = 0.12 + 0.82 * light;
}
