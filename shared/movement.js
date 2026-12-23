// Física de movimiento: el servidor la ejecuta como autoridad y el cliente la usa para predecir.
import { height, sectorNodes, sectorOf, CAVE_ROCKS, TOWN_BOXES, DOCKS, WATER, WORLD_HALF } from './world.js';
import { NODES, PIECES } from './data.js';

export const RADIUS = 0.35;

export function floorAt(x, z, y, structures) {
  let g = height(x, z);
  for (const d of DOCKS) {
    if (Math.abs(x - d.x) <= d.hx && Math.abs(z - d.z) <= d.hz && d.y <= y + 1.0) g = Math.max(g, d.y);
  }
  for (const s of structures) {
    const p = PIECES[s.type];
    if (!p.floor) continue;
    if (Math.abs(x - s.x) <= p.hx && Math.abs(z - s.z) <= p.hz && s.y + p.h <= y + 0.9) g = Math.max(g, s.y + p.h);
  }
  return g;
}

function circles(x, z, gone) {
  const out = [];
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
    for (const n of sectorNodes(sectorOf(x) + dx, sectorOf(z) + dz)) {
      const r = NODES[n.type].r * n.s;
      if (r && !gone.has(n.id) && Math.abs(n.x - x) < 3 && Math.abs(n.z - z) < 3) out.push({ x: n.x, z: n.z, r });
    }
  for (const c of CAVE_ROCKS) if (Math.abs(c.x - x) < 5 && Math.abs(c.z - z) < 5) out.push(c);
  return out;
}

export function cartBlocked(x, z, structures, gone) {
  if (Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF - 10) return true;
  if (height(x, z) < WATER - 0.15) return true;
  const rCart = 0.68;
  for (const c of circles(x, z, gone)) {
    if (Math.hypot(x - c.x, z - c.z) < c.r + rCart) return true;
  }
  for (const b of structures) {
    const p = PIECES[b.type];
    if (!p?.solid || b.open) continue;
    const swap = (b.rot ?? 0) % 2 === 1;
    if (Math.abs(x - b.x) < (swap ? p.hz : p.hx) + rCart && Math.abs(z - b.z) < (swap ? p.hx : p.hz) + rCart) return true;
  }
  for (const [bx, bz, w, d] of TOWN_BOXES) {
    if (Math.abs(x - bx) < w / 2 + rCart && Math.abs(z - bz) < d / 2 + rCart) return true;
  }
  return false;
}

// st: {x,y,z,vy,ground}; inp: {f,s,yaw,run,jump,crouch,dt}; env: {structures, gone:Set, tired}
export function step(st, inp, env) {
  const dt = inp.dt;
  const swimming = height(st.x, st.z) < WATER - 1.2 && st.y < WATER - 0.6;
  let speed = env.mounted ? (inp.run && !env.hauling ? 10 : 6.5) : swimming ? 2.6 : inp.crouch ? 2 : env.hauling ? 3.2 : inp.run && !env.tired ? 7.5 : 4.2;
  let f = inp.f, s = inp.s;
  const len = Math.hypot(f, s);
  if (len > 1) { f /= len; s /= len; }
  const sin = Math.sin(inp.yaw), cos = Math.cos(inp.yaw);
  const dx = (-sin * f + cos * s) * speed * dt, dz = (-cos * f - sin * s) * speed * dt;
  let x = st.x + dx, z = st.z + dz;

  for (const c of circles(x, z, env.gone)) {
    const d = Math.hypot(x - c.x, z - c.z), min = c.r + RADIUS;
    if (d < min && d > 1e-6) { x = c.x + (x - c.x) / d * min; z = c.z + (z - c.z) / d * min; }
  }
  const boxes = env.structures.filter(b => PIECES[b.type].solid && !b.open && Math.abs(b.x - x) < 3 && Math.abs(b.z - z) < 3
    && st.y < b.y + PIECES[b.type].h && st.y + 1.6 > b.y);
  const hits = (px, pz) => boxes.some(b => {
    const p = PIECES[b.type], swap = b.rot % 2 === 1;
    return Math.abs(px - b.x) < (swap ? p.hz : p.hx) + RADIUS && Math.abs(pz - b.z) < (swap ? p.hx : p.hz) + RADIUS;
  });
  const carts = (env.carts ?? []).filter(ct => Math.abs(ct.x - x) < 4 && Math.abs(ct.z - z) < 4);
  const hitsCart = (px, pz) => carts.some(ct => {
    const dx = px - ct.x, dz = pz - ct.z;
    const cy = Math.cos(ct.yaw ?? 0), sy = Math.sin(ct.yaw ?? 0);
    const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy;
    return Math.abs(lx) < 0.72 + RADIUS && lz > -(0.82 + RADIUS) && lz < (0.82 + RADIUS);
  });
  const wall = (px, pz) => hits(px, pz) || hitsCart(px, pz) || TOWN_BOXES.some(([bx, bz, w, d]) => Math.abs(px - bx) < w / 2 + RADIUS && Math.abs(pz - bz) < d / 2 + RADIUS);
  if (wall(x, z) && !wall(st.x, st.z)) {
    if (!wall(x, st.z)) z = st.z; else if (!wall(st.x, z)) x = st.x; else { x = st.x; z = st.z; }
  }
  const lim = WORLD_HALF - 8;
  st.x = Math.max(-lim, Math.min(lim, x));
  st.z = Math.max(-lim, Math.min(lim, z));

  const ground = floorAt(st.x, st.z, st.y, env.structures);
  let fall = 0, jumped = false;
  if (height(st.x, st.z) < WATER - 1.2 && st.y <= WATER - 0.6) {
    st.vy = 0;                                   // flotar y nadar
    st.y += ((WATER - 1.0) - st.y) * Math.min(1, dt * 4);
    if (inp.crouch) st.y -= 1.5 * dt;
    st.y = Math.max(st.y, ground);
    st.ground = false;
  } else {
    if (inp.jump && st.ground && !env.tired) { st.vy = 6.2; st.ground = false; jumped = true; }
    st.vy -= 18 * dt;
    st.y += st.vy * dt;
    if (st.y <= ground || (st.ground && st.vy <= 0 && st.y - ground < 0.6)) {
      if (st.vy < -13) fall = (-st.vy - 13) * 6;
      st.y = ground; st.vy = 0; st.ground = true;
    } else st.ground = false;
  }
  return { fall, swimming, jumped, moving: len > 0, running: inp.run && len > 0 && !env.tired && !swimming };
}
