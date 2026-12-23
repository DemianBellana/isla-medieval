// Shared maritime navigation physics: inertia, rudder turning, wave buoyancy, depth/grounding, and collisions.
import { WORLD_HALF, CAVE_ROCKS, DOCKS, waterDepth, waveHeight } from './world.js';
import { BOATS, PIECES } from './data.js';
import { NET_RULES } from './fishing.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// Check minimum water depth along hull (bow, center, stern) for realistic shallow-water grounding
export function hullDepth(x, z, yaw, spec) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const hl = spec.len * 0.44;
  return Math.min(
    waterDepth(x, z),
    waterDepth(x + fx * hl, z + fz * hl),
    waterDepth(x - fx * hl, z - fz * hl),
  );
}

// Compute live buoyancy Y, pitch and roll from the synchronized ocean wave surface
export function boatBuoyancy(x, z, yaw, t, spec) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const hl = spec.len * 0.42, hw = spec.wid * 0.42;
  const wc = waveHeight(x, z, t);
  const wf = waveHeight(x + fx * hl, z + fz * hl, t);
  const wb = waveHeight(x - fx * hl, z - fz * hl, t);
  const wr = waveHeight(x + rx * hw, z + rz * hw, t);
  const wl = waveHeight(x - rx * hw, z - rz * hw, t);
  const y = (wc * 2 + wf + wb) / 4;
  const pitch = Math.atan2(wf - wb, hl * 2) * 0.72;
  const roll = Math.atan2(wl - wr, hw * 2) * 0.65;
  return { y, pitch, roll };
}

// Exact helm / rowing seat position in boat-local coordinates (matches vehicles.js)
export const HELM_POS = {
  balsa:         { x: 0, z: 0.30, dy: 0,    oars: true },
  canoa:         { x: 0, z: 0.25, dy: 0,    oars: true },
  bote:          { x: 0, z: 0.20, dy: 0,    oars: true },
  pesquero:      { x: 0, z: 0.88, dy: 0,    oars: false },
  velero_chico:  { x: 0, z: 2.18, dy: 0,    oars: false },
  velero_grande: { x: 0, z: 2.95, dy: 0.64, oars: false },
  mercante:      { x: 0, z: 3.10, dy: 1.32, oars: false },
  transporte:    { x: 0, z: 3.45, dy: 0,    oars: false },
};
export const helmPos = type => HELM_POS[type] ?? HELM_POS.balsa;

// Convert boat-local deck offset (lx, lz, dy) to world (x, y, z)
export function deckToWorld(b, lx, lz, t, dy = 0) {
  const spec = BOATS[b.type] ?? BOATS.balsa;
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  const wx = b.x + lx * c + lz * s;
  const wz = b.z - lx * s + lz * c;
  const buoy = boatBuoyancy(b.x, b.z, b.yaw, t, spec);
  return { x: wx, y: buoy.y + spec.deckY + dy, z: wz };
}

// Authoritative boat physics step (server & optional client prediction)
export function stepBoat(b, inp, otherBoats, dt, dockStructs = []) {
  const spec = BOATS[b.type] ?? BOATS.balsa;
  const f = clamp(inp?.f ?? 0, -1, 1);
  const s = clamp(inp?.s ?? 0, -1, 1); // -1 = A (left), +1 = D (right)

  // Wind & sail bonus: sails raised boost top speed & add gentle forward drift
  const sailMult = spec.sails ? (b.sails ? 1.18 : 0.42) : 1.0;
  // con la red en el agua el barco solo puede arrastrarla despacio
  const maxFwd = b.net ? Math.min(spec.speed * sailMult, NET_RULES.maxDragSpeed) : spec.speed * sailMult;
  const maxRev = b.net ? Math.min(spec.rev, 1) : spec.rev;

  if (b.anchored) {
    b.speed *= Math.exp(-4.5 * dt);
    if (Math.abs(b.speed) < 0.05) b.speed = 0;
  } else {
    if (f > 0) {
      b.speed += spec.accel * sailMult * f * dt;
    } else if (f < 0) {
      // Braking is stronger when moving forward; smooth reverse when slow
      const brake = b.speed > 0.2 ? spec.accel * 1.9 : spec.accel * 0.9;
      b.speed += brake * f * dt;
    } else {
      // Natural water drag & inertia
      b.speed *= Math.exp(-0.95 * dt);
      if (Math.abs(b.speed) < 0.04) b.speed = 0;
    }
    b.speed = clamp(b.speed, -maxRev, maxFwd);
  }

  // Rudder turning: responsive while moving + gentle oar/helm pivot when stationary
  if (Math.abs(s) > 0.01 && !b.anchored) {
    const turnDir = b.speed < -0.4 ? -1 : 1;
    const speedFactor = 0.48 + 0.52 * Math.min(1, Math.abs(b.speed) / Math.max(1, spec.speed * 0.5));
    b.yaw -= s * spec.turn * speedFactor * turnDir * dt;
  }

  const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
  let nx = clamp(b.x + fx * b.speed * dt, -(WORLD_HALF - 18), WORLD_HALF - 18);
  let nz = clamp(b.z + fz * b.speed * dt, -(WORLD_HALF - 18), WORLD_HALF - 18);

  // Coastline & shallow-water depth check (large boats need deep water, but can ALWAYS reverse/steer toward deeper water!)
  const curDepth = hullDepth(b.x, b.z, b.yaw, spec);
  const nextDepth = hullDepth(nx, nz, b.yaw, spec);
  const curCenter = waterDepth(b.x, b.z);
  const nextCenter = waterDepth(nx, nz);
  let grounded = false;

  const movingDeeper = nextDepth > curDepth + 0.0005 || nextCenter > curCenter + 0.0005;
  if (nextDepth < spec.draft && !movingDeeper) {
    // Try axis sliding along shoreline so grazing coasts feels smooth
    const tryX = hullDepth(nx, b.z, b.yaw, spec);
    const tryZ = hullDepth(b.x, nz, b.yaw, spec);
    if (tryX >= spec.draft || tryX > curDepth + 0.0005) {
      nz = b.z;
      b.speed *= 0.85;
    } else if (tryZ >= spec.draft || tryZ > curDepth + 0.0005) {
      nx = b.x;
      b.speed *= 0.85;
    } else {
      nx = b.x;
      nz = b.z;
      b.speed *= -0.1;
      grounded = true;
    }
  }

  // Cave rock collision
  const rad = Math.max(spec.len, spec.wid) * 0.42;
  for (let i = 0; i < CAVE_ROCKS.length; i++) {
    const r = CAVE_ROCKS[i];
    const dx = nx - r.x, dz = nz - r.z, d = Math.hypot(dx, dz), minD = r.r + rad;
    if (d < minD && d > 0.001) {
      nx = r.x + dx / d * minD;
      nz = r.z + dz / d * minD;
      b.speed *= 0.3;
    }
  }

  // Colisión suave del casco contra muelles públicos y muelles construidos por jugadores (sin atravesarlos)
  const hullR = Math.min(spec.wid * 0.55, 1.35);
  const allDocks = [...DOCKS];
  for (const s of dockStructs) {
    const p = PIECES[s.type];
    if (!p?.dock) continue;
    const swap = s.rot % 2 === 1;
    allDocks.push({ x: s.x, z: s.z, hx: swap ? p.hz : p.hx, hz: swap ? p.hx : p.hz });
  }
  for (const d of allDocks) {
    const cx = clamp(nx, d.x - d.hx, d.x + d.hx);
    const cz = clamp(nz, d.z - d.hz, d.z + d.hz);
    const dx = nx - cx, dz = nz - cz, dist = Math.hypot(dx, dz);
    if (dist < hullR) {
      if (dist > 0.001) {
        nx = cx + (dx / dist) * hullR;
        nz = cz + (dz / dist) * hullR;
      } else {
        // Empujar hacia afuera del eje más cercano
        const ox = d.hx - Math.abs(nx - d.x), oz = d.hz - Math.abs(nz - d.z);
        if (ox < oz) nx = d.x + (nx >= d.x ? 1 : -1) * (d.hx + hullR);
        else nz = d.z + (nz >= d.z ? 1 : -1) * (d.hz + hullR);
      }
      b.speed *= 0.25;
    }
  }

  // Boat-to-boat collision + ramming detection
  let ramTarget = null;
  if (otherBoats) {
    for (const o of otherBoats) {
      if (o.id === b.id) continue;
      const os = BOATS[o.type] ?? BOATS.balsa;
      const minD = (spec.len + os.len) * 0.34;
      const dx = nx - o.x, dz = nz - o.z, d = Math.hypot(dx, dz);
      if (d < minD && d > 0.001) {
        const push = (minD - d) * 0.55;
        nx += (dx / d) * push;
        nz += (dz / d) * push;
        if (Math.abs(b.speed) > 4.2) ramTarget = o;
        b.speed *= 0.35;
      }
    }
  }

  b.x = nx;
  b.z = nz;
  b.grounded = grounded;
  return { grounded, ramTarget, depth: nextDepth };
}
