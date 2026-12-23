// Dynamic camera controller with smooth mouse-wheel zoom, progressive 3rd<->1st person transition,
// and terrain/building/structure/cave collision avoidance.
import * as THREE from 'three';
import { height, TOWN_BOXES, CAVE_ROCKS } from '/shared/world.js';
import { PIECES } from '/shared/data.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const damp = (cur, tgt, rate, dt) => cur + (tgt - cur) * (1 - Math.exp(-rate * dt));
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export const stature = { k: 1 };
export const FP_THRESHOLD = 0.65; // Below this distance, seamlessly switches to 1st-person view

export function createCameraController(cfg) {
  const state = {
    targetDist: 4.2,
    dist: 4.2,
    effectiveDist: 4.2,
    lastThirdDist: 4.2,
    fpBlend: 0,
    isFirstPerson: false,
    eyeY: 1.64,
    bobPhase: 0,
    bobBlend: 0,
    bowZoom: 0,
    landDip: 0,
    prevAir: false,
  };

  const origin = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const sample = new THREE.Vector3();
  const outPos = new THREE.Vector3();

  function maxDist() { return clamp(cfg.camMax ?? 7.5, 2.5, 10); }
  function minDist() { return clamp(cfg.camMin ?? 0, 0, 0.5); }
  function zoomSpeed() { return clamp(cfg.camZoomSpeed ?? 0.6, 0.15, 1.8); }
  function heightOffset() { return clamp(cfg.camHeight ?? 0.32, -0.2, 0.9); }

  // Point-in-obstacle test against terrain, town buildings, cave rocks & player structures
  function hitsObstacle(x, y, z, structures) {
    // 1. Terrain clearance
    const gnd = height(x, z);
    if (y < gnd + 0.34) return true;

    // 2. Town buildings [bx, bz, w, d, h]
    for (let i = 0; i < TOWN_BOXES.length; i++) {
      const b = TOWN_BOXES[i];
      const hw = b[2] * 0.5 + 0.25, hd = b[3] * 0.5 + 0.25;
      if (Math.abs(x - b[0]) < hw && Math.abs(z - b[1]) < hd) {
        const base = height(b[0], b[1]);
        if (y >= base - 0.5 && y <= base + b[4] + 0.25) return true;
      }
    }

    // 3. Cave rocks
    for (let i = 0; i < CAVE_ROCKS.length; i++) {
      const r = CAVE_ROCKS[i];
      const dx = x - r.x, dz = z - r.z;
      if (dx * dx + dz * dz < (r.r + 0.25) * (r.r + 0.25)) {
        const base = height(r.x, r.z);
        if (y >= base - 0.5 && y <= base + 3.6) return true;
      }
    }

    // 4. Player-built solid structures (respecting rotation, hx/hz & open doors)
    if (structures) {
      for (const s of structures.values()) {
        const p = PIECES[s.type];
        if (!p?.solid || s.open) continue;
        const rot = (s.rot ?? 0) % 2;
        const hw = (rot ? (p.hz ?? 0.5) : (p.hx ?? 0.5)) + 0.22;
        const hd = (rot ? (p.hx ?? 0.5) : (p.hz ?? 0.5)) + 0.22;
        if (Math.abs(x - s.x) < hw && Math.abs(z - s.z) < hd && y >= s.y - 0.15 && y <= s.y + (p.h ?? 2) + 0.22) {
          return true;
        }
      }
    }
    return false;
  }

  // March along ray from eye pivot toward desired camera position; return max collision-free distance
  function resolveCollision(desiredDist, lift, structures) {
    if (desiredDist <= 0.05) return 0;
    const stepSize = 0.22;
    let safeDist = 0;
    for (let d = stepSize; d <= desiredDist + 0.001; d += stepSize) {
      const t = Math.min(d, desiredDist);
      const liftK = desiredDist > 0.001 ? t / desiredDist : 0;
      sample.set(
        origin.x - dir.x * t,
        origin.y - dir.y * t + lift * liftK,
        origin.z - dir.z * t,
      );
      if (hitsObstacle(sample.x, sample.y, sample.z, structures)) {
        return Math.max(0, safeDist - 0.12);
      }
      safeDist = t;
    }
    return desiredDist;
  }

  return {
    state,
    onWheel(deltaY, deltaMode = 0) {
      // Normalize across Chrome (pixels), Firefox (lines), and high-DPI trackpads
      const norm = deltaMode === 1 ? deltaY * 18 : deltaMode === 2 ? deltaY * 120 : deltaY;
      const steps = clamp(norm / 100, -2.5, 2.5);
      const step = steps * zoomSpeed();
      let next = state.targetDist + step;

      // Smooth assist crossing the 1st/3rd person threshold
      if (step < 0 && state.targetDist > FP_THRESHOLD && next <= FP_THRESHOLD) {
        next = minDist();
      } else if (step > 0 && state.targetDist <= FP_THRESHOLD) {
        next = Math.max(FP_THRESHOLD + 0.45, next);
      }

      state.targetDist = clamp(next, minDist(), maxDist());
      if (state.targetDist > FP_THRESHOLD) state.lastThirdDist = state.targetDist;
    },
    togglePerspective() {
      if (state.targetDist > FP_THRESHOLD) {
        state.lastThirdDist = state.targetDist;
        state.targetDist = minDist();
      } else {
        state.targetDist = clamp(state.lastThirdDist || 4.2, FP_THRESHOLD + 0.6, maxDist());
      }
    },
    setDistance(d) {
      state.targetDist = clamp(d, minDist(), maxDist());
      if (state.targetDist > FP_THRESHOLD) state.lastThirdDist = state.targetDist;
    },
    update(camera, playerPos, yaw, pitch, targetEyeY, dead, structures, dt, boatLen = 0, motion = null, carts = null) {
      const safeDt = Math.min(0.1, Math.max(0.001, dt || 0.016));
      const dynamicMax = boatLen > 0 ? Math.max(maxDist(), boatLen * 1.45) : maxDist();
      state.targetDist = clamp(state.targetDist, minDist(), dynamicMax);

      // When dead, gently pull back to 3rd person so player sees their fallen body
      const goalDist = dead ? Math.max(3.4, state.targetDist) : state.targetDist;
      state.dist = damp(state.dist, goalDist, 11, safeDt);
      state.eyeY = damp(state.eyeY, targetEyeY * stature.k, 14, safeDt);

      // Subtle, natural 1st-person head-bob, breathing & landing absorption (no nausea!)
      const isMove = !!(motion?.moving && !motion?.inBoat && !dead);
      const isRun = !!(motion?.running && isMove);
      const isCrouch = !!motion?.crouch;
      const isAir = !!(motion?.air && !motion?.inBoat);
      const tNow = motion?.t ?? 0;
      const bowDraw = clamp(motion?.bowDraw ?? 0, 0, 1);
      state.bowZoom = damp(state.bowZoom, bowDraw, bowDraw > state.bowZoom ? 10 : 12, safeDt);

      if (state.prevAir && !isAir) state.landDip = 1;
      state.prevAir = isAir;
      state.landDip = damp(state.landDip, 0, 11, safeDt);
      state.bobBlend = damp(state.bobBlend, isMove ? 1 : 0, 10, safeDt);
      const freq = isRun ? 10.6 : isCrouch ? 5.6 : 7.4;
      if (isMove) state.bobPhase += freq * safeDt;

      // Look direction vector (facing -Z when yaw=0)
      dir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      origin.set(playerPos.x, playerPos.y + state.eyeY, playerPos.z);

      // Progressive vertical offset: converges smoothly to 0 as camera nears 1st person
      const lift = heightOffset() * smoothstep(FP_THRESHOLD, 2.4, state.dist);

      // Resolve terrain & obstacle collisions
      const allowed = resolveCollision(state.dist, lift, structures);
      // Fast pullback when colliding with a wall, smooth release when clear
      const rate = allowed < state.effectiveDist ? 28 : 9;
      state.effectiveDist = damp(state.effectiveDist, allowed, rate, safeDt);

      // Automatic perspective determination based on effective camera distance
      state.isFirstPerson = !dead && state.effectiveDist <= FP_THRESHOLD;
      state.fpBlend = damp(state.fpBlend, state.isFirstPerson ? 1 : 0, 14, safeDt);

      let roll = 0;
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      if (state.isFirstPerson) {
        const aimStabilize = 1 - state.bowZoom * 0.65;
        const ampY = (isRun ? 0.032 : isCrouch ? 0.011 : 0.018) * aimStabilize;
        const ampX = (isRun ? 0.016 : isCrouch ? 0.006 : 0.009) * aimStabilize;
        const bobY = Math.abs(Math.sin(state.bobPhase)) * ampY * state.bobBlend;
        const bobX = Math.cos(state.bobPhase) * ampX * state.bobBlend;
        const breathY = Math.sin(tNow * 2.05) * 0.0045 * (1 - state.bobBlend * 0.6) * aimStabilize;
        const dipY = -state.landDip * 0.068 + (isAir ? 0.018 : 0);
        outPos.set(
          origin.x + rx * bobX,
          origin.y + bobY + breathY + dipY,
          origin.z + rz * bobX,
        );
        // Prevent 1st-person camera from clipping below terrain
        const minEyeGround = height(outPos.x, outPos.z) + 0.36;
        if (outPos.y < minEyeGround) outPos.y = minEyeGround;
        roll = -Math.cos(state.bobPhase) * (isRun ? 0.009 : 0.004) * state.bobBlend * aimStabilize;
      } else {
        const effLift = heightOffset() * smoothstep(FP_THRESHOLD, 2.4, state.effectiveDist);
        // Al apuntar con arco en 3ª persona, ligero encuadre sobre el hombro derecho para despejar la mira
        const aimPull = state.bowZoom * Math.min(0.65, Math.max(0, state.effectiveDist - 1.35) * 0.25);
        const shoulderSide = state.bowZoom * 0.36 * smoothstep(FP_THRESHOLD, 1.8, state.effectiveDist);
        const dist3p = Math.max(FP_THRESHOLD + 0.15, state.effectiveDist - aimPull);
        outPos.set(
          origin.x - dir.x * dist3p + rx * shoulderSide,
          origin.y - dir.y * dist3p + effLift,
          origin.z - dir.z * dist3p + rz * shoulderSide,
        );
        // Final safety clamp above ground
        const minGroundY = height(outPos.x, outPos.z) + 0.35;
        if (outPos.y < minGroundY) outPos.y = minGroundY;
        // Evitar que la cámara quede dentro de la caja de madera de una carreta cercana
        if (carts) {
          for (const ct of carts.values()) {
            const cm = ct.mesh;
            if (!cm) continue;
            const dx = outPos.x - cm.position.x, dz = outPos.z - cm.position.z;
            if (dx * dx + dz * dz > 4.2) continue;
            const cy = Math.cos(cm.rotation.y), sy = Math.sin(cm.rotation.y);
            const lx = dx * cy - dz * sy;
            const lz = dx * sy + dz * cy;
            if (Math.abs(lx) < 0.86 && lz > -1.05 && lz < 1.05) {
              const minCartY = cm.position.y + 1.48;
              if (outPos.y < minCartY) outPos.y = minCartY;
            }
          }
        }
      }

      camera.position.copy(outPos);
      camera.rotation.set(pitch, yaw, roll, 'YXZ');
      const targetFov = 70 - state.bowZoom * 9;
      if (Math.abs(camera.fov - targetFov) > 0.08) {
        camera.fov = damp(camera.fov, targetFov, 14, safeDt);
        camera.updateProjectionMatrix();
      }

      return {
        isFirstPerson: state.isFirstPerson,
        showBody: !state.isFirstPerson,
        fpBlend: state.fpBlend,
        distance: state.effectiveDist,
      };
    },
  };
}
