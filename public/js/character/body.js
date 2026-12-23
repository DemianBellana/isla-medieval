// Superficie implícita suave con skinning: la usan los modelos de animales.
import * as THREE from 'three';

function distance(prims, k, x, y, z) {
  let d = 1;
  for (const p of prims) {
    const [ax, ay, az] = p.a, bx = p.b[0] - ax, by = p.b[1] - ay, bz = (p.b[2] - az) / p.sz;
    const px = x - ax, py = y - ay, pz = (z - az) / p.sz;
    const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
    const e = (Math.hypot(px - bx * t, py - by * t, pz - bz * t) - p.ra - (p.rb - p.ra) * t) * Math.min(1, p.sz);
    const h = Math.max(0, k - Math.abs(d - e)) / k;                            // unión suave
    d = Math.min(d, e) - h * h * k * .25;
  }
  return d;
}

// "surface nets": convierte la función de distancia en malla, con pesos de hueso y color
export function sculpt(prims, { cell = .016, k = .045, ymin = -9, ymax = 9, tint = '#ffffff', grain = .1, carve, paint } = {}) {
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const p of prims) for (const [q, r] of [[p.a, p.ra], [p.b, p.rb]]) for (let i = 0; i < 3; i++) {
    lo[i] = Math.min(lo[i], q[i] - r - .03 - k); hi[i] = Math.max(hi[i], q[i] + r + .03 + k);
  }
  lo[1] = Math.max(lo[1], ymin - .03); hi[1] = Math.min(hi[1], ymax + .03);
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / cell) + 1);
  const f = (x, y, z) => {
    let d = Math.max(distance(prims, k, x, y, z), y - ymax, ymin - y);
    return carve ? carve(d, x, y, z) : d;
  };
  const at = (i, j, l) => i + n[0] * (j + n[1] * l);
  const val = new Float32Array(n[0] * n[1] * n[2]), vid = new Int32Array(val.length).fill(-1);
  for (let l = 0; l < n[2]; l++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++)
    val[at(i, j, l)] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + l * cell);
  const pos = [], nor = [], col = [], uv = [], si = [], sw = [], idx = [], base = new THREE.Color(tint), e = .004;
  for (let l = 0; l < n[2] - 1; l++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let x = 0, y = 0, z = 0, c = 0;
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
      if (a & bit) continue;
      const b = a | bit;
      const va = val[at(i + (a & 1), j + (a >> 1 & 1), l + (a >> 2))], vb = val[at(i + (b & 1), j + (b >> 1 & 1), l + (b >> 2))];
      if (va < 0 === vb < 0) continue;
      const t = va / (va - vb);
      x += (a & 1) + (bit === 1 ? t : 0); y += (a >> 1 & 1) + (bit === 2 ? t : 0); z += (a >> 2) + (bit === 4 ? t : 0); c++;
    }
    if (!c) continue;
    x = lo[0] + (i + x / c) * cell; y = lo[1] + (j + y / c) * cell; z = lo[2] + (l + z / c) * cell;
    vid[at(i, j, l)] = pos.length / 3;
    pos.push(x, y, z); uv.push(0, 0);
    const g = new THREE.Vector3(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize();
    nor.push(g.x, g.y, g.z);
    const s = Math.sin(Math.floor(x * 90) * 12.99 + Math.floor(y * 90) * 78.23 + Math.floor(z * 90) * 37.7) * 43758.5;
    const shade = 1 + (s - Math.floor(s) - .5) * grain + Math.sin(y * 31 + x * 17) * grain * .3;
    const hex = paint?.(x, y, z), cc = hex ? new THREE.Color(hex) : base;
    col.push(cc.r * shade, cc.g * shade, cc.b * shade);
    const w = new Map();
    for (const p of prims) { const v = Math.exp(-Math.max(-.02, distance([p], k, x, y, z)) / .018); w.set(p.bone, Math.max(v, w.get(p.bone) ?? 0)); }
    const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, b) => a + b[1], 0);
    for (let q = 0; q < 4; q++) { si.push(top[q]?.[0] ?? 0); sw.push((top[q]?.[1] ?? 0) / sum); }
  }
  const step = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let l = 1; l < n[2] - 1; l++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++)
    for (let d = 0; d < 3; d++) {
      const inside = val[at(i, j, l)] < 0, s = step[d];
      if (inside === val[at(i + s[0], j + s[1], l + s[2])] < 0) continue;
      const u = step[(d + 1) % 3], v = step[(d + 2) % 3];
      const q = [[1, 1], [0, 1], [0, 0], [1, 0]].map(([a, b]) => vid[at(i - a * u[0] - b * v[0], j - a * u[1] - b * v[1], l - a * u[2] - b * v[2])]);
      if (!inside) q.reverse();
      idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  const geo = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['uv', uv, 2], ['skinWeight', sw, 4]])
    geo.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setIndex(idx);
  return geo;
}
