// Constructor de mallas low-poly con skinning: anillos, tubos y piezas sueltas, agrupados por material.
import * as THREE from 'three';

const TILE = 0.32; // metros que cubre una repetición de textura

export function createBuilder() {
  const groups = new Map();
  const group = m => groups.get(m) ?? groups.set(m, { pos: [], nor: [], uv: [], col: [], si: [], sw: [] }).get(m);
  const tmpColor = new THREE.Color();

  // verts: [{p:[x,y,z], uv:[u,v], c:'#hex', w:[[hueso,peso]]}], tris: índices
  function emit(mat, verts, tris, crease = 38) {
    const faces = [], at = new Map();
    const key = v => v.p.map(n => Math.round(n * 2000)).join(',');
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < tris.length; i += 3) {
      const ids = [tris[i], tris[i + 1], tris[i + 2]];
      a.fromArray(verts[ids[0]].p); b.fromArray(verts[ids[1]].p); c.fromArray(verts[ids[2]].p);
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      if (n.lengthSq() < 1e-14) continue; // degenerado
      const f = { ids, n, u: n.clone().normalize() };
      faces.push(f);
      for (const id of ids) { const k = key(verts[id]); (at.get(k) ?? at.set(k, []).get(k)).push(f); }
    }
    const g = group(mat), limit = Math.cos(THREE.MathUtils.degToRad(crease)), n = new THREE.Vector3();
    for (const f of faces) for (const id of f.ids) {
      const v = verts[id];
      n.set(0, 0, 0);
      for (const o of at.get(key(v))) if (o.u.dot(f.u) >= limit) n.add(o.n);
      if (n.lengthSq() < 1e-14) n.copy(f.n);
      n.normalize();
      g.pos.push(...v.p); g.nor.push(n.x, n.y, n.z); g.uv.push(...v.uv);
      tmpColor.set(v.c); g.col.push(tmpColor.r, tmpColor.g, tmpColor.b);
      const w = [...v.w].sort((x, y) => y[1] - x[1]).slice(0, 4).filter(x => x[1] > 0);
      const sum = w.reduce((s, x) => s + x[1], 0) || 1;
      for (let q = 0; q < 4; q++) { g.si.push(w[q]?.[0] ?? 0); g.sw.push((w[q]?.[1] ?? 0) / sum); }
    }
  }

  // Orienta las caras hacia afuera del eje de la pieza
  function orient(verts, tris, centers) {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
    let s = 0;
    for (let i = 0; i < tris.length; i += 3) {
      a.fromArray(verts[tris[i]].p); b.fromArray(verts[tris[i + 1]].p); c.fromArray(verts[tris[i + 2]].p);
      m.copy(a).add(b).add(c).divideScalar(3);
      let best = centers[0], d = Infinity;
      for (const k of centers) { const e = m.distanceToSquared(k); if (e < d) { d = e; best = k; } }
      s += b.sub(a).cross(c.sub(a)).dot(m.sub(best));
    }
    if (s < 0) for (let i = 0; i < tris.length; i += 3) [tris[i + 1], tris[i + 2]] = [tris[i + 2], tris[i + 1]];
  }

  const weightOf = (w, p) => (typeof w === 'function' ? w(p[0], p[1], p[2]) : w);

  // Superficie a través de anillos. Cada anillo: {p, rx, rf, rb, c, w, ax?, az?, sq?}
  // Ángulo 0 = frente (-Z), PI/2 = +X. `arc` permite dejar aberturas.
  function loft(mat, rings, { n = 10, arc = [0, Math.PI * 2], capStart = false, capEnd = false, crease, shape } = {}) {
    const verts = [], tris = [], centers = [], stride = n + 1;
    let v = 0;
    const closed = Math.abs(arc[1] - arc[0] - Math.PI * 2) < 1e-6;
    rings.forEach((r, j) => {
      if (j) v += Math.hypot(r.p[0] - rings[j - 1].p[0], r.p[1] - rings[j - 1].p[1], r.p[2] - rings[j - 1].p[2]);
      const c = new THREE.Vector3(...r.p);
      centers.push(c);
      const ax = r.ax ?? new THREE.Vector3(1, 0, 0), az = r.az ?? new THREE.Vector3(0, 0, 1);
      const rx = r.rx, rf = r.rf ?? r.rz ?? rx, rb = r.rb ?? r.rz ?? rx, sq = r.sq ?? 1;
      const per = Math.PI * (rx + (rf + rb) / 2) * (arc[1] - arc[0]) / (Math.PI * 2);
      for (let i = 0; i <= n; i++) {
        const t = arc[0] + (arc[1] - arc[0]) * (i / n);
        const s = Math.sin(t), k = -Math.cos(t);
        const sx = Math.sign(s) * Math.abs(s) ** sq, sz = Math.sign(k) * Math.abs(k) ** sq;
        let x = sx * rx, z = sz * (k < 0 ? rf : rb), y = 0;
        if (shape) [x, y, z] = shape(t, j, x, z);
        const p = [c.x + ax.x * x + az.x * z, c.y + ax.y * x + az.y * z + y, c.z + ax.z * x + az.z * z];
        const col = typeof r.c === 'function' ? r.c(t, i) : r.c;
        verts.push({ p, uv: [per * (i / n) / TILE, v / TILE], c: col, w: weightOf(r.w, p) });
      }
    });
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) {
      const a = j * stride + i, b = a + 1, c = a + stride, d = c + 1;
      tris.push(a, c, d, a, d, b);
    }
    for (const [on, j] of [[capStart, 0], [capEnd, rings.length - 1]]) {
      if (!on) continue;
      const base = j * stride, mid = verts.length, ring = verts.slice(base, base + (closed ? n : n + 1));
      const p = [0, 1, 2].map(q => ring.reduce((s, x) => s + x.p[q], 0) / ring.length);
      verts.push({ ...verts[base], p, uv: [0, 0] });
      for (let i = 0; i < n; i++) j ? tris.push(mid, base + i + 1, base + i) : tris.push(mid, base + i, base + i + 1);
    }
    // el centro general orienta también las tapas
    const mean = centers.reduce((s, c) => s.add(c), new THREE.Vector3()).divideScalar(centers.length);
    orient(verts, tris, rings.length > 1 ? centers : [mean]);
    emit(mat, verts, tris, crease);
  }

  // Tubo a lo largo de puntos: mechones, correas, trenzas, ribetes. `flat` aplasta la sección.
  function tube(mat, pts, radii, { n = 5, c = '#ffffff', w, flat = 1, caps = true, crease = 50, up = [0, 0, 1] } = {}) {
    const P = pts.map(p => new THREE.Vector3(...p)), hint = new THREE.Vector3(...up);
    const rings = P.map((p, i) => {
      const dir = P[Math.min(P.length - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
      let ax = new THREE.Vector3().crossVectors(dir, hint);
      if (ax.lengthSq() < 1e-4) ax = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(1, 0, 0));
      ax.normalize();
      const az = new THREE.Vector3().crossVectors(ax, dir).normalize();
      const r = Array.isArray(radii) ? radii[i] : radii;
      return { p: pts[i], rx: r, rz: r * flat, ax, az, c: Array.isArray(c) ? c[i % c.length] : c, w };
    });
    loft(mat, rings, { n, capStart: caps, capEnd: caps, crease });
  }

  // Cualquier geometría de Three (hebillas, remaches, placas) pegada a un hueso
  function solid(mat, geo, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], c = '#ffffff', w, crease = 30 } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s)));
    const a = g.attributes.position, u = g.attributes.uv, verts = [], tris = [];
    for (let i = 0; i < a.count; i++) {
      const q = [a.getX(i), a.getY(i), a.getZ(i)];
      verts.push({ p: q, uv: u ? [u.getX(i) * 0.4, u.getY(i) * 0.4] : [0, 0], c, w: weightOf(w, q) });
      tris.push(i);
    }
    emit(mat, verts, tris, crease);
    g.dispose();
  }

  function build() {
    const out = {};
    for (const [mat, g] of groups) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 3));
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(g.si, 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(g.sw, 4));
      out[mat] = geo;
    }
    return out;
  }

  return { loft, tube, solid, build };
}

// Aclara u oscurece un color (k<1 oscurece)
export const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
