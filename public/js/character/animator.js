// Procedural skeletal animation system with smooth state blending, velocity-coupled stride,
// breathing, blinking, look-around, body turn lag, landing absorption, swim, death & tool actions.
import * as THREE from 'three';
import { BONE, BONE_COUNT } from './skeleton.js';
import { attackFor, applyAttack } from './combat.js';
import { applyGather } from './gathering.js';
import { setBowTension } from './bow.js';

const vBowFingerW = new THREE.Vector3();
const vBowFingerLocal = new THREE.Vector3();

export const ANIM = {
  IDLE: 0,
  WALK: 1,
  RUN: 2,
  CROUCH: 3,
  SWIM: 4,
  JUMP: 5,
  FALL: 6,
  DEAD: 7,
  CROUCH_WALK: 8,
  WALK_BACK: 9,
  BLOCK: 10,
  SIT: 11,
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (cur, tgt, rate, dt) => lerp(cur, tgt, 1 - Math.exp(-rate * dt));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

function makeAnimState(seed = 0) {
  return {
    phase: seed * 3.1,
    prevX: null,
    prevZ: null,
    prevYaw: null,
    prevState: ANIM.IDLE,
    prevSpeed: 0,
    accelLean: 0,
    turnVel: 0,
    turnTwist: 0,
    landTimer: 0,
    deadBlend: 0,
    crouchBlend: 0,
    sitBlend: 0,
    swimBlend: 0,
    airBlend: 0,
    runBlend: 0,
    moveBlend: 0,
    backBlend: 0,
    blockBlend: 0,
    cartBlend: 0,
    bowAimBlend: 0,
    bowDrawSmooth: 0,
    bowVib: 0,
    blinkTimer: 2.2 + (seed % 3),
    blinkDur: 0,
    lookTimer: 1.5 + (seed % 2.5),
    lookTargetYaw: 0,
    lookTargetPitch: 0,
    lookYaw: 0,
    lookPitch: 0,
    // Smoothed bone Euler channels (rx, ry, rz) for zero-snap transitions
    pose: Array.from({ length: BONE_COUNT }, () => [0, 0, 0]),
    hipsY: 0.90,
    hipsZ: 0,
  };
}

// Trigger an upper-body or full-body one-shot action
export function triggerAction(h, kind = 'attack') {
  const u = h?.userData;
  if (!u) return;
  const durations = {
    attack: 0.36, bow_release: 0.38, gather: 0.50, gather_manual: 0.50, gather_plant: 0.56, gather_ground: 0.58,
    chop: 0.54, mine: 0.56, build: 0.48, interact: 0.30, pickup: 0.56, pray: 0.90,
    use: 0.45, hurt: 0.28, blockHit: 0.22, respawn: 0.65,
  };
  if (kind === 'bow_release' && u.animState) {
    u.animState.bowVib = 1.0;
  }
  if (kind === 'attack') u.comboIdx = ((u.comboIdx ?? -1) + 1) % 6;
  const atk = kind === 'attack' ? attackFor(u.item, u.comboIdx ?? 0) : null;
  const dur = atk?.dur || (durations[kind] ?? 0.36);
  u.action = { kind, t: dur, dur, combo: u.comboIdx ?? 0 };
  if (['attack', 'gather', 'gather_manual', 'gather_plant', 'gather_ground', 'chop', 'mine'].includes(kind)) u.swing = dur;
}

// Helper to target bone rotation smoothly
function setTarget(targets, idx, rx = 0, ry = 0, rz = 0) {
  const t = targets[idx];
  t[0] = rx; t[1] = ry; t[2] = rz;
}
function addTarget(targets, idx, rx = 0, ry = 0, rz = 0) {
  const t = targets[idx];
  t[0] += rx; t[1] += ry; t[2] += rz;
}

// Main per-frame skeletal update.
// Compatible with legacy signature animateHumanoid(h, state, t, dt) and optional context { speed, yaw, pitch, pos }
export function updateHumanoidAnimation(h, state, t, dt, ctx = null) {
  const u = h?.userData;
  if (!u?.bones) return;
  const safeDt = Math.min(0.1, Math.max(0.001, dt || 0.016));
  const st = (u.animState ??= makeAnimState((h.id ?? 1) * 0.37));
  const bones = u.bones;

  // Legacy bridge: if caller wrote u.swing directly (e.g. optimistic local swing), mirror into u.action
  if (u.swing > 0 && (!u.action || u.action.t <= 0)) {
    u.action = { kind: 'attack', t: u.swing, dur: Math.max(0.35, u.swing) };
  }

  // Derive real horizontal speed & turning rate from world position/yaw to avoid foot sliding
  const curX = ctx?.x ?? h.position.x;
  const curZ = ctx?.z ?? h.position.z;
  const curYaw = ctx?.yaw ?? h.rotation.y;
  let speed = ctx?.speed ?? null;
  if (speed == null) {
    if (st.prevX != null) {
      const dx = curX - st.prevX, dz = curZ - st.prevZ;
      const raw = Math.hypot(dx, dz) / safeDt;
      speed = raw > 16 ? 0 : raw; // ignore teleports
    } else {
      speed = 0;
    }
  }
  let dyaw = 0;
  if (st.prevYaw != null) {
    dyaw = wrap(curYaw - st.prevYaw) / safeDt;
    if (Math.abs(dyaw) > 25) dyaw = 0;
  }
  st.prevX = curX; st.prevZ = curZ; st.prevYaw = curYaw;

  // Detect landing transition (airborne -> grounded)
  const wasAir = st.prevState === ANIM.JUMP || st.prevState === ANIM.FALL;
  const isAir = state === ANIM.JUMP || state === ANIM.FALL;
  if (wasAir && !isAir && state !== ANIM.SWIM && state !== ANIM.DEAD) {
    st.landTimer = 0.24;
  }
  st.prevState = state;
  if (st.landTimer > 0) st.landTimer = Math.max(0, st.landTimer - safeDt);

  // Smooth state weights
  const isDead = state === ANIM.DEAD;
  const isSwim = state === ANIM.SWIM;
  const isSit = state === ANIM.SIT;
  const isCrouch = state === ANIM.CROUCH || state === ANIM.CROUCH_WALK;
  const isRun = state === ANIM.RUN;
  const isBack = state === ANIM.WALK_BACK;
  const isBlock = state === ANIM.BLOCK;
  const isMoving = state === ANIM.WALK || state === ANIM.RUN || state === ANIM.CROUCH_WALK || isBack || (speed > 0.35 && !isAir && !isSwim && !isDead && !isSit);

  st.deadBlend = damp(st.deadBlend, isDead ? 1 : 0, isDead ? 7 : 12, safeDt);
  st.swimBlend = damp(st.swimBlend, isSwim ? 1 : 0, 8, safeDt);
  st.crouchBlend = damp(st.crouchBlend, isCrouch ? 1 : 0, 10, safeDt);
  st.sitBlend = damp(st.sitBlend, isSit && !isDead && !isSwim ? 1 : 0, 8, safeDt);
  st.airBlend = damp(st.airBlend, isAir ? 1 : 0, 11, safeDt);
  st.runBlend = damp(st.runBlend, isRun ? 1 : 0, 9, safeDt);
  st.backBlend = damp(st.backBlend, isBack ? 1 : 0, 10, safeDt);
  st.blockBlend = damp(st.blockBlend, isBlock && !isDead ? 1 : 0, 14, safeDt);
  st.cartBlend = damp(st.cartBlend, (u.haulingCart && !u.riding && !u.steering && !isDead && !isSwim) ? 1 : 0, 10, safeDt);
  st.moveBlend = damp(st.moveBlend, isMoving && !isDead ? 1 : 0, 11, safeDt);

  // Smooth angular velocity for natural turning lead (head + chest twist into turn)
  st.turnVel = damp(st.turnVel, clamp(dyaw, -6, 6), 10, safeDt);
  st.turnTwist = damp(st.turnTwist, clamp(st.turnVel * 0.085, -0.35, 0.35), 9, safeDt);
  const accel = clamp((speed - st.prevSpeed) / safeDt, -14, 14);
  st.prevSpeed = damp(st.prevSpeed, speed, 10, safeDt);
  st.accelLean = damp(st.accelLean, (!isAir && !isSwim && !isDead) ? clamp(-accel * 0.014, -0.14, 0.12) : 0, 8, safeDt);

  // Advance locomotion cycle proportional to actual ground speed (reversed when walking backward!)
  const targetFreq = isSwim
    ? 5.2
    : isRun
      ? Math.max(8.5, speed * 1.48)
      : isCrouch
        ? Math.max(4.5, speed * 2.2)
        : Math.max(5.5, speed * 1.85);
  if (isMoving || isSwim) {
    st.phase += (isBack ? -targetFreq * 0.85 : targetFreq) * safeDt;
  } else {
    // Gently settle stride phase toward neutral stance when stopping
    const nearest = Math.round(st.phase / Math.PI) * Math.PI;
    st.phase = damp(st.phase, nearest, 8, safeDt);
  }

  // Natural eye blinking (closed when dead)
  if (u.head?.lids) {
    st.blinkTimer -= safeDt;
    if (st.blinkTimer <= 0) {
      st.blinkDur = 0.12;
      st.blinkTimer = 2.6 + Math.abs(Math.sin(t * 1.7 + (h.id ?? 0))) * 3.4;
    }
    st.blinkDur -= safeDt;
    u.head.lids.visible = isDead || st.blinkDur > 0;
  }

  // Subtle natural look-around when idle
  if (!isMoving && !isAir && !isDead) {
    st.lookTimer -= safeDt;
    if (st.lookTimer <= 0) {
      st.lookTimer = 1.8 + Math.abs(Math.sin(t * 2.3 + (h.id ?? 1))) * 3.0;
      const r1 = Math.sin(t * 7.13 + (h.id ?? 3) * 1.9);
      const r2 = Math.cos(t * 5.41 + (h.id ?? 5) * 2.7);
      st.lookTargetYaw = Math.abs(r1) > 0.35 ? r1 * 0.36 : 0;
      st.lookTargetPitch = r2 * 0.12;
    }
  } else {
    st.lookTargetYaw = 0;
    st.lookTargetPitch = 0;
  }
  st.lookYaw = damp(st.lookYaw, st.lookTargetYaw, 4.5, safeDt);
  st.lookPitch = damp(st.lookPitch, st.lookTargetPitch, 4.5, safeDt);

  // Target bone rotations array
  const tgt = Array.from({ length: BONE_COUNT }, () => [0, 0, 0]);
  let targetHipsY = 0.90;
  let targetHipsZ = 0;

  // ---------- 1. Idle Breathing & Natural Stance ----------
  const breath = Math.sin(t * 2.15 + (h.id ?? 0) * 0.7);
  const weightShift = Math.sin(t * 0.75 + (h.id ?? 0));
  const idleFactor = (1 - st.moveBlend) * (1 - st.swimBlend) * (1 - st.deadBlend);

  setTarget(tgt, BONE.HIPS, 0, weightShift * 0.035 * idleFactor, weightShift * 0.018 * idleFactor);
  setTarget(tgt, BONE.SPINE, breath * 0.022, 0, -weightShift * 0.012 * idleFactor);
  setTarget(tgt, BONE.CHEST, breath * 0.032, 0, 0);
  setTarget(tgt, BONE.NECK, -breath * 0.02, st.lookYaw * 0.45 + st.turnTwist * 0.45, 0);
  setTarget(tgt, BONE.HEAD, st.lookPitch + (ctx?.pitch ? clamp(ctx.pitch * 0.35, -0.35, 0.35) : 0), st.lookYaw * 0.65 + st.turnTwist * 0.6, 0);

  // Relaxed natural arms hanging slightly away from torso with slight elbow bend
  setTarget(tgt, BONE.SHOULDER_L, 0, 0, -0.04 + breath * 0.018);
  setTarget(tgt, BONE.SHOULDER_R, 0, 0, 0.04 - breath * 0.018);
  setTarget(tgt, BONE.UPPER_ARM_L, 0.04 + breath * 0.015, 0, -0.09);
  setTarget(tgt, BONE.UPPER_ARM_R, 0.04 + breath * 0.015, 0, 0.09);
  setTarget(tgt, BONE.FOREARM_L, 0.16 + breath * 0.02, 0, 0.03);
  setTarget(tgt, BONE.FOREARM_R, u.item ? 0.42 : 0.16 + breath * 0.02, 0, -0.03);
  setTarget(tgt, BONE.HAND_L, 0, 0, 0.04);
  setTarget(tgt, BONE.HAND_R, u.item ? -0.15 : 0, 0, -0.04);
  // Fingers relaxed slightly curled; curled tightly on right hand when holding a tool
  setTarget(tgt, BONE.FINGERS_L, 0.25, 0, 0);
  setTarget(tgt, BONE.FINGERS_R, u.item ? 1.3 : 0.25, 0, 0);

  // Slight natural stance on knees & feet
  setTarget(tgt, BONE.THIGH_L, -0.03, 0.04, -0.02);
  setTarget(tgt, BONE.THIGH_R, 0.03, -0.04, 0.02);
  setTarget(tgt, BONE.SHIN_L, -0.05, 0, 0);
  setTarget(tgt, BONE.SHIN_R, -0.05, 0, 0);
  setTarget(tgt, BONE.FOOT_L, 0.04, 0, 0);
  setTarget(tgt, BONE.FOOT_R, 0.04, 0, 0);

  // ---------- 2. Walk / Run Articulated Locomotion ----------
  if (st.moveBlend > 0.01 && st.swimBlend < 0.95) {
    const m = st.moveBlend * (1 - st.swimBlend) * (1 - st.airBlend) * (1 - st.deadBlend);
    const run = st.runBlend;
    const cr = st.crouchBlend;
    const p = st.phase;
    const s = Math.sin(p);
    const c = Math.cos(p);

    // Stride amplitude scales naturally from crouch-walk / walk-back -> walk -> run
    const stride = lerp(lerp(lerp(0.46, 0.82, run), 0.36, cr), 0.34, st.backBlend);
    const armAmp = lerp(lerp(lerp(0.36, 0.75, run), 0.22, cr), 0.24, st.backBlend);

    // Caminando la cadera sube al pasar una pierna por la otra; corriendo sube en la fase de vuelo
    const walkBob = (Math.abs(c) - 0.65) * 0.05, runBob = (Math.abs(s) - 0.6) * 0.09;
    targetHipsY += lerp(walkBob, runBob, run) * m;

    // Peso sobre la pierna de apoyo y contragiro entre cadera y hombros
    addTarget(tgt, BONE.HIPS, -lerp(0.03, 0.12, run) * m, -s * lerp(0.10, 0.15, run) * m, c * lerp(0.06, 0.04, run) * m);
    addTarget(tgt, BONE.SPINE, -lerp(0.02, 0.10, run) * m, s * lerp(0.07, 0.13, run) * m, -c * 0.04 * m);
    addTarget(tgt, BONE.CHEST, -lerp(0.01, 0.07, run) * m, s * lerp(0.10, 0.18, run) * m, -c * 0.02 * m);
    addTarget(tgt, BONE.NECK, lerp(0.02, 0.10, run) * m, -s * 0.09 * m, 0);
    addTarget(tgt, BONE.HEAD, lerp(0.01, 0.06, run) * m, -s * 0.06 * m, 0);   // la mirada queda estable

    // +x lleva un miembro hacia adelante; -x flexiona la rodilla
    const bump = (x, mid, w) => Math.exp(-Math.pow(Math.atan2(Math.sin(x - mid), Math.cos(x - mid)) / w, 2));
    const legDrive = (off, thIdx, shIdx, ftIdx) => {
      const q = p + off;                       // q=0: pierna pasando hacia adelante; q=PI/2: apoyo del talón
      const thigh = Math.sin(q) * stride + lerp(0.08, 0.22, run);
      const swing = bump(q, 0.15, 0.85) * lerp(1.05, 1.75, run);   // recoger el pie en el aire
      const load = bump(q, 2.15, 0.45) * lerp(0.28, 0.55, run);    // amortiguar al pisar
      const knee = -(0.07 + swing + load);
      const toeOff = bump(q, -1.45, 0.5), strike = bump(q, 1.6, 0.45);
      const ankle = -(thigh + knee) * 0.55 - toeOff * lerp(0.38, 0.55, run) + strike * 0.22;
      addTarget(tgt, thIdx, thigh * m, 0, 0);
      addTarget(tgt, shIdx, knee * m, 0, 0);
      addTarget(tgt, ftIdx, ankle * m, 0, 0);
    };
    legDrive(0, BONE.THIGH_L, BONE.SHIN_L, BONE.FOOT_L);
    legDrive(Math.PI, BONE.THIGH_R, BONE.SHIN_R, BONE.FOOT_R);

    // Brazos opuestos a las piernas; el antebrazo llega un poco después
    const armDrive = (off, uaIdx, faIdx, hasTool) => {
      const q = p + off, k = hasTool ? 0.55 : 1;
      addTarget(tgt, uaIdx, (Math.sin(q) * armAmp - 0.05 * run) * k * m, 0, 0);
      addTarget(tgt, faIdx, (lerp(0.10, 1.15, run) + Math.max(0, Math.sin(q - 0.6)) * lerp(0.32, 0.28, run)) * k * m, 0, 0);
    };
    armDrive(Math.PI, BONE.UPPER_ARM_L, BONE.FOREARM_L, false);
    armDrive(0, BONE.UPPER_ARM_R, BONE.FOREARM_R, !!u.item);
  }

  // ---------- 3. Crouch Posture ----------
  if (st.crouchBlend > 0.01) {
    const cr = st.crouchBlend * (1 - st.swimBlend) * (1 - st.deadBlend);
    targetHipsY -= 0.32 * cr;
    targetHipsZ += 0.06 * cr;
    addTarget(tgt, BONE.SPINE, -0.26 * cr, 0, 0); // lean torso forward (-rx tips +Y toward -Z!)
    addTarget(tgt, BONE.CHEST, -0.22 * cr, 0, 0);
    addTarget(tgt, BONE.NECK, 0.32 * cr, 0, 0);    // keep head looking forward
    addTarget(tgt, BONE.HEAD, 0.14 * cr, 0, 0);
    addTarget(tgt, BONE.THIGH_L, 0.78 * cr, 0, -0.06 * cr);
    addTarget(tgt, BONE.THIGH_R, 0.78 * cr, 0, 0.06 * cr);
    addTarget(tgt, BONE.SHIN_L, -1.25 * cr, 0, 0);
    addTarget(tgt, BONE.SHIN_R, -1.25 * cr, 0, 0);
    addTarget(tgt, BONE.FOOT_L, 0.48 * cr, 0, 0);
    addTarget(tgt, BONE.FOOT_R, 0.48 * cr, 0, 0);
    addTarget(tgt, BONE.UPPER_ARM_L, 0.25 * cr, 0, -0.10 * cr);
    addTarget(tgt, BONE.UPPER_ARM_R, 0.25 * cr, 0, 0.10 * cr);
    addTarget(tgt, BONE.FOREARM_L, 0.45 * cr, 0, 0);
    addTarget(tgt, BONE.FOREARM_R, 0.35 * cr, 0, 0);
  }

  // ---------- 3b. Sitting Posture ([X]) ----------
  if (st.sitBlend > 0.01) {
    const si = st.sitBlend * (1 - st.swimBlend) * (1 - st.deadBlend);
    targetHipsY -= 0.68 * si;
    targetHipsZ += 0.08 * si;
    addTarget(tgt, BONE.HIPS, 0.08 * si, 0, 0);
    addTarget(tgt, BONE.SPINE, -0.09 * si, 0, 0);
    addTarget(tgt, BONE.CHEST, -0.06 * si, 0, 0);
    addTarget(tgt, BONE.NECK, 0.07 * si, 0, 0);
    // Pierna izquierda flexionada hacia arriba; pierna derecha estirada descansando en el suelo
    addTarget(tgt, BONE.THIGH_L, 1.54 * si, 0.22 * si, -0.18 * si);
    addTarget(tgt, BONE.SHIN_L, -1.12 * si, 0, 0);
    addTarget(tgt, BONE.FOOT_L, -0.36 * si, 0, 0);
    addTarget(tgt, BONE.THIGH_R, 1.44 * si, -0.26 * si, 0.20 * si);
    addTarget(tgt, BONE.SHIN_R, -0.36 * si, 0, 0);
    addTarget(tgt, BONE.FOOT_R, -0.18 * si, 0, 0);
    // Brazos apoyados con soltura sobre las rodillas/muslos
    addTarget(tgt, BONE.UPPER_ARM_L, 0.42 * si, 0.14 * si, -0.06 * si);
    addTarget(tgt, BONE.FOREARM_L, 0.48 * si, 0, 0.12 * si);
    addTarget(tgt, BONE.UPPER_ARM_R, (u.item ? 0.25 : 0.40) * si, -0.14 * si, 0.08 * si);
    addTarget(tgt, BONE.FOREARM_R, (u.item ? 0.30 : 0.44) * si, 0, -0.10 * si);
  }

  // ---------- 4. Jump & Fall ----------
  if (st.airBlend > 0.01) {
    const air = st.airBlend * (1 - st.swimBlend) * (1 - st.deadBlend);
    const isFalling = state === ANIM.FALL;
    const flail = Math.sin(t * 10) * 0.14;
    if (!isFalling) {
      // Jump launch: tucked front knee, trailing rear leg, arms lifted
      targetHipsY += 0.06 * air;
      addTarget(tgt, BONE.SPINE, -0.10 * air, 0, 0);
      addTarget(tgt, BONE.THIGH_L, 0.65 * air, 0, 0);
      addTarget(tgt, BONE.SHIN_L, -1.05 * air, 0, 0);
      addTarget(tgt, BONE.THIGH_R, -0.28 * air, 0, 0);
      addTarget(tgt, BONE.SHIN_R, -0.55 * air, 0, 0);
      addTarget(tgt, BONE.UPPER_ARM_L, 0.85 * air, 0, -0.35 * air);
      addTarget(tgt, BONE.UPPER_ARM_R, 0.70 * air, 0, 0.35 * air);
      addTarget(tgt, BONE.FOREARM_L, 0.75 * air, 0, 0);
      addTarget(tgt, BONE.FOREARM_R, 0.65 * air, 0, 0);
    } else {
      // Falling: arms out & up for balance, legs reaching downward
      addTarget(tgt, BONE.SPINE, 0.08 * air, 0, 0);
      addTarget(tgt, BONE.THIGH_L, (0.28 + flail) * air, 0, -0.08 * air);
      addTarget(tgt, BONE.SHIN_L, -0.55 * air, 0, 0);
      addTarget(tgt, BONE.THIGH_R, (0.12 - flail) * air, 0, 0.08 * air);
      addTarget(tgt, BONE.SHIN_R, -0.35 * air, 0, 0);
      addTarget(tgt, BONE.UPPER_ARM_L, (1.45 + flail) * air, 0, -0.55 * air);
      addTarget(tgt, BONE.UPPER_ARM_R, (1.35 - flail) * air, 0, 0.55 * air);
      addTarget(tgt, BONE.FOREARM_L, 0.45 * air, 0, 0);
      addTarget(tgt, BONE.FOREARM_R, 0.45 * air, 0, 0);
    }
  }

  // ---------- 5. Landing Absorption Impulse ----------
  if (st.landTimer > 0 && !isDead && !isSwim) {
    const k = Math.sin((st.landTimer / 0.24) * Math.PI);
    targetHipsY -= 0.16 * k;
    addTarget(tgt, BONE.SPINE, -0.18 * k, 0, 0);
    addTarget(tgt, BONE.THIGH_L, 0.42 * k, 0, 0);
    addTarget(tgt, BONE.THIGH_R, 0.42 * k, 0, 0);
    addTarget(tgt, BONE.SHIN_L, -0.82 * k, 0, 0);
    addTarget(tgt, BONE.SHIN_R, -0.82 * k, 0, 0);
    addTarget(tgt, BONE.FOOT_L, 0.38 * k, 0, 0);
    addTarget(tgt, BONE.FOOT_R, 0.38 * k, 0, 0);
    addTarget(tgt, BONE.UPPER_ARM_L, -0.25 * k, 0, -0.25 * k);
    addTarget(tgt, BONE.UPPER_ARM_R, -0.25 * k, 0, 0.25 * k);
  }

  // ---------- 6. Swimming ----------
  if (st.swimBlend > 0.01) {
    const sw = st.swimBlend * (1 - st.deadBlend);
    const sp = st.phase;
    // Horizontal forward pitch (-1.22 rad pitches +Y toward -Z!)
    targetHipsY = lerp(targetHipsY, 1.18 + Math.sin(sp * 0.5) * 0.04, sw);
    setTarget(tgt, BONE.HIPS, lerp(tgt[BONE.HIPS][0], -1.25, sw), Math.sin(sp) * 0.14 * sw, Math.cos(sp) * 0.08 * sw);
    addTarget(tgt, BONE.SPINE, 0.18 * sw, Math.sin(sp) * 0.16 * sw, 0);
    addTarget(tgt, BONE.CHEST, 0.16 * sw, Math.sin(sp) * 0.22 * sw, 0);
    // Lift head to breathe above water
    addTarget(tgt, BONE.NECK, 0.55 * sw, 0, 0);
    addTarget(tgt, BONE.HEAD, 0.35 * sw, 0, 0);
    // Alternating freestyle / breaststroke arm sweeps
    const armL = Math.sin(sp), armR = Math.sin(sp + Math.PI);
    setTarget(tgt, BONE.UPPER_ARM_L, (1.5 + armL * 1.15) * sw, 0, (-0.35 - Math.max(0, -armL) * 0.45) * sw);
    setTarget(tgt, BONE.UPPER_ARM_R, (1.5 + armR * 1.15) * sw, 0, (0.35 + Math.max(0, -armR) * 0.45) * sw);
    setTarget(tgt, BONE.FOREARM_L, (0.55 + Math.max(0, armL) * 0.75) * sw, 0, 0);
    setTarget(tgt, BONE.FOREARM_R, (0.55 + Math.max(0, armR) * 0.75) * sw, 0, 0);
    // Flutter kick
    const kick = Math.sin(sp * 2);
    setTarget(tgt, BONE.THIGH_L, (-0.15 + kick * 0.32) * sw, 0, 0);
    setTarget(tgt, BONE.THIGH_R, (-0.15 - kick * 0.32) * sw, 0, 0);
    setTarget(tgt, BONE.SHIN_L, (-0.35 - Math.max(0, kick) * 0.4) * sw, 0, 0);
    setTarget(tgt, BONE.SHIN_R, (-0.35 - Math.max(0, -kick) * 0.4) * sw, 0, 0);
    setTarget(tgt, BONE.FOOT_L, -0.45 * sw, 0, 0);
    setTarget(tgt, BONE.FOOT_R, -0.45 * sw, 0, 0);
  }

  // ---------- 7. Body Turn Lead, Bow Carry/Aim, Shield Carry Posture & Defensive Guard (Block) ----------
  const isBowEquipped = u.item === 'arco' && !isDead && !isSwim && !u.steering && st.cartBlend < 0.1;
  const rawBowDraw = isBowEquipped ? clamp(u.bowDraw ?? 0, 0, 1) : 0;
  const isBowAiming = isBowEquipped && rawBowDraw > 0.01;
  st.bowAimBlend = damp(st.bowAimBlend, isBowAiming ? 1 : 0, isBowAiming ? 14 : 11, safeDt);
  st.bowDrawSmooth = damp(st.bowDrawSmooth, rawBowDraw, rawBowDraw > st.bowDrawSmooth ? 14 : 20, safeDt);
  st.bowVib = damp(st.bowVib, 0, 11, safeDt);

  const hasShield = Boolean(u.offHandItem) && !isBowEquipped && !isDead && !isSwim && !u.steering && st.cartBlend < 0.1;
  if (hasShield) {
    // Postura natural portando escudo en el antebrazo izquierdo: codo flexionado, leve separación lateral para no atravesar el torso y mano cerrada en la empuñadura
    const carrySwing = Math.sin(st.phase) * 0.14 * st.moveBlend;
    tgt[BONE.UPPER_ARM_L][0] = lerp(tgt[BONE.UPPER_ARM_L][0], 0.24 + carrySwing, 0.65);
    tgt[BONE.UPPER_ARM_L][1] = lerp(tgt[BONE.UPPER_ARM_L][1], -0.14, 0.65);
    tgt[BONE.UPPER_ARM_L][2] = Math.min(tgt[BONE.UPPER_ARM_L][2], -0.16);
    tgt[BONE.FOREARM_L][0] = Math.max(tgt[BONE.FOREARM_L][0], 0.44 + Math.abs(carrySwing) * 0.35);
    tgt[BONE.FOREARM_L][1] = lerp(tgt[BONE.FOREARM_L][1], -0.28, 0.7);
    setTarget(tgt, BONE.FINGERS_L, 1.28, 0, 0);
  }
  if (Math.abs(st.turnTwist) > 0.005 && !isDead) {
    addTarget(tgt, BONE.CHEST, 0, st.turnTwist * 0.35, -st.turnTwist * 0.08);
    addTarget(tgt, BONE.SPINE, 0, st.turnTwist * 0.2, 0);
  }
  if (Math.abs(st.accelLean) > 0.004 && !isDead && !isSwim && !isSit) {
    addTarget(tgt, BONE.SPINE, st.accelLean * 0.65, 0, 0);
    addTarget(tgt, BONE.CHEST, st.accelLean * 0.35, 0, 0);
  }
  if (st.blockBlend > 0.01 && !isDead) {
    const bl = st.blockBlend;
    targetHipsY -= 0.06 * bl;
    addTarget(tgt, BONE.SPINE, -0.09 * bl, -0.18 * bl, 0);
    addTarget(tgt, BONE.CHEST, -0.07 * bl, -0.20 * bl, 0);
    addTarget(tgt, BONE.HEAD, 0.06 * bl, 0.28 * bl, 0);
    // Brazo izquierdo gira el escudo al frente (-Z) cubriendo pecho y torso sin atravesar el cuerpo
    setTarget(tgt, BONE.UPPER_ARM_L, lerp(tgt[BONE.UPPER_ARM_L][0], 0.88, bl), lerp(tgt[BONE.UPPER_ARM_L][1], -0.26, bl), lerp(tgt[BONE.UPPER_ARM_L][2], 0.16, bl));
    setTarget(tgt, BONE.FOREARM_L, lerp(tgt[BONE.FOREARM_L][0], 0.72, bl), lerp(tgt[BONE.FOREARM_L][1], -1.08, bl), lerp(tgt[BONE.FOREARM_L][2], 0.12, bl));
    setTarget(tgt, BONE.UPPER_ARM_R, lerp(tgt[BONE.UPPER_ARM_R][0], 0.95, bl), lerp(tgt[BONE.UPPER_ARM_R][1], -0.45, bl), lerp(tgt[BONE.UPPER_ARM_R][2], 0.22, bl));
    setTarget(tgt, BONE.FOREARM_R, lerp(tgt[BONE.FOREARM_R][0], 1.05, bl), 0, -0.28 * bl);
    setTarget(tgt, BONE.FINGERS_L, lerp(tgt[BONE.FINGERS_L][0], 1.35, bl), 0, 0);
    setTarget(tgt, BONE.FINGERS_R, lerp(tgt[BONE.FINGERS_R][0], 1.25, bl), 0, 0);
  }

  if (u.riding && !isDead) { // sentado a horcajadas sobre el caballo
    targetHipsY = Math.max(targetHipsY, 0.9);
    for (const [side, thigh, shin] of [[-1, BONE.THIGH_L, BONE.SHIN_L], [1, BONE.THIGH_R, BONE.SHIN_R]]) {
      setTarget(tgt, thigh, 1.15, 0, side * 0.55);
      setTarget(tgt, shin, -1.2, 0, -side * 0.2);
    }
  } else if (u.steering && !isDead) { // manejando el timón o remando en embarcación
    const steer = clamp(u.steerDir ?? 0, -1, 1);
    const spd = Math.abs(u.boatSpeed ?? 0);
    // Piernas firmes ligeramente separadas sobre cubierta
    setTarget(tgt, BONE.THIGH_L, 0.08, 0, -0.10);
    setTarget(tgt, BONE.SHIN_L, -0.14, 0, 0);
    setTarget(tgt, BONE.THIGH_R, 0.08, 0, 0.10);
    setTarget(tgt, BONE.SHIN_R, -0.14, 0, 0);
    if (u.boatOars) {
      // Pose de remo rítmico para balsa, canoa y bote
      const row = spd > 0.2 ? Math.sin(t * 6.5) : 0;
      setTarget(tgt, BONE.SPINE, -0.18 + row * 0.14, 0, 0);
      setTarget(tgt, BONE.CHEST, -0.10 + row * 0.10, -steer * 0.18, 0);
      setTarget(tgt, BONE.UPPER_ARM_L, 1.05 - row * 0.42, 0.12, -0.18);
      setTarget(tgt, BONE.FOREARM_L, 0.65 + row * 0.35, 0, 0);
      setTarget(tgt, BONE.UPPER_ARM_R, 1.05 - row * 0.42, -0.12, 0.18);
      setTarget(tgt, BONE.FOREARM_R, 0.65 + row * 0.35, 0, 0);
    } else {
      // Manos agarrando directamente la rueda del timón y girando con A / D
      setTarget(tgt, BONE.SPINE, -0.08, -steer * 0.08, 0);
      setTarget(tgt, BONE.CHEST, -0.06, -steer * 0.12, 0);
      setTarget(tgt, BONE.UPPER_ARM_L, 0.72 + steer * 0.18, 0.22, -0.14);
      setTarget(tgt, BONE.FOREARM_L, 0.62 - steer * 0.12, 0, 0.12);
      setTarget(tgt, BONE.UPPER_ARM_R, 0.72 - steer * 0.18, -0.22, 0.14);
      setTarget(tgt, BONE.FOREARM_R, 0.62 + steer * 0.12, 0, -0.12);
    }
    setTarget(tgt, BONE.FINGERS_L, 1.25, 0, 0);
    setTarget(tgt, BONE.FINGERS_R, 1.25, 0, 0);
  }

  // ---------- 7b. Postura realista empujando/tirando de la carreta ----------
  if (st.cartBlend > 0.01 && !isDead) {
    const cb = st.cartBlend;
    const pull = st.moveBlend;
    const stride = Math.sin(st.phase);
    const effort = Math.sin(st.phase * 2) * 0.025 * pull;
    // Ligera inclinación del torso hacia adelante y caderas firmes para traccionar
    targetHipsY -= (0.035 + 0.025 * pull) * cb;
    tgt[BONE.SPINE][0] = lerp(tgt[BONE.SPINE][0], -0.15 - 0.11 * pull + effort, cb);
    tgt[BONE.CHEST][0] = lerp(tgt[BONE.CHEST][0], -0.07 - 0.06 * pull, cb);
    tgt[BONE.NECK][0] = lerp(tgt[BONE.NECK][0], 0.12 + 0.07 * pull, cb);
    tgt[BONE.HEAD][0] = lerp(tgt[BONE.HEAD][0], 0.08 + 0.06 * pull, cb);
    if (u.cartLookYaw) {
      tgt[BONE.HEAD][1] = lerp(tgt[BONE.HEAD][1], clamp(u.cartLookYaw, -0.75, 0.75), cb);
    }
    // Brazos firmes hacia los costados-atrás sujetando exactamente las empuñaduras (±0.32, y≈0.88)
    const armPull = -0.22 - 0.07 * pull;
    const armSway = stride * 0.035 * pull;
    setTarget(tgt, BONE.SHOULDER_L, lerp(tgt[BONE.SHOULDER_L][0], -0.06, cb), 0, lerp(tgt[BONE.SHOULDER_L][2], -0.04, cb));
    setTarget(tgt, BONE.SHOULDER_R, lerp(tgt[BONE.SHOULDER_R][0], -0.06, cb), 0, lerp(tgt[BONE.SHOULDER_R][2], 0.04, cb));
    setTarget(tgt, BONE.UPPER_ARM_L,
      lerp(tgt[BONE.UPPER_ARM_L][0], armPull + armSway, cb),
      lerp(tgt[BONE.UPPER_ARM_L][1], -0.05, cb),
      lerp(tgt[BONE.UPPER_ARM_L][2], -0.14, cb));
    setTarget(tgt, BONE.FOREARM_L,
      lerp(tgt[BONE.FOREARM_L][0], 0.34 + 0.06 * pull - armSway * 0.6, cb),
      0,
      lerp(tgt[BONE.FOREARM_L][2], 0.04, cb));
    setTarget(tgt, BONE.HAND_L, lerp(tgt[BONE.HAND_L][0], -0.14, cb), 0, 0);
    setTarget(tgt, BONE.UPPER_ARM_R,
      lerp(tgt[BONE.UPPER_ARM_R][0], armPull - armSway, cb),
      lerp(tgt[BONE.UPPER_ARM_R][1], 0.05, cb),
      lerp(tgt[BONE.UPPER_ARM_R][2], 0.14, cb));
    setTarget(tgt, BONE.FOREARM_R,
      lerp(tgt[BONE.FOREARM_R][0], 0.34 + 0.06 * pull + armSway * 0.6, cb),
      0,
      lerp(tgt[BONE.FOREARM_R][2], -0.04, cb));
    setTarget(tgt, BONE.HAND_R, lerp(tgt[BONE.HAND_R][0], -0.14, cb), 0, 0);
    // Dedos cerrados alrededor de las manijas de madera
    setTarget(tgt, BONE.FINGERS_L, lerp(tgt[BONE.FINGERS_L][0], 1.32, cb), 0, 0);
    setTarget(tgt, BONE.FINGERS_R, lerp(tgt[BONE.FINGERS_R][0], 1.32, cb), 0, 0);
    // Piernas con apoyo firme y leve flexión de empuje en contacto con el suelo
    if (pull < 0.15) {
      addTarget(tgt, BONE.THIGH_L, 0.12 * cb, 0, -0.06 * cb);
      addTarget(tgt, BONE.SHIN_L, -0.22 * cb, 0, 0);
      addTarget(tgt, BONE.FOOT_L, 0.10 * cb, 0, 0);
      addTarget(tgt, BONE.THIGH_R, 0.06 * cb, 0, 0.06 * cb);
      addTarget(tgt, BONE.SHIN_R, -0.14 * cb, 0, 0);
      addTarget(tgt, BONE.FOOT_R, 0.08 * cb, 0, 0);
    } else {
      addTarget(tgt, BONE.THIGH_L, 0.10 * pull * cb, 0, 0);
      addTarget(tgt, BONE.SHIN_L, -0.16 * pull * cb, 0, 0);
      addTarget(tgt, BONE.THIGH_R, 0.10 * pull * cb, 0, 0);
      addTarget(tgt, BONE.SHIN_R, -0.16 * pull * cb, 0, 0);
    }
  }

  // Ocultar herramienta/escudo en mano mientras ambas manos sujetan el timón o las manijas de la carreta;
  // ocultar escudo mientras se empuña el arco a dos manos
  const handsOccupied = (st.cartBlend > 0.35 || !!u.steering) && !isDead;
  if (u.tool) u.tool.visible = !handsOccupied;
  if (u.bowMount) u.bowMount.visible = !handsOccupied && u.item === 'arco';
  if (u.offHand) u.offHand.visible = !handsOccupied && u.item !== 'arco';

  // ---------- 7c. Postura natural portando, preparando y apuntando con el Arco (compatible con caminar/correr/saltar) ----------
  if (isBowEquipped && !handsOccupied) {
    const aim = st.bowAimBlend;
    const draw = st.bowDrawSmooth;
    const bowPitch = clamp(ctx?.pitch ?? u.bowPitch ?? 0, -0.85, 0.85);
    const carrySwing = Math.sin(st.phase) * lerp(0.14, 0.32, st.runBlend) * st.moveBlend;
    const carryBlend = 1 - aim;

    // 1) Portar el arco listo (reposo y caminar): mano izquierda sostiene el arco erguido adelante del pecho
    // y mano derecha acompaña sobre el culatín de la flecha/cuerda (al correr se suelta suave para impulsar la zancada)
    if (carryBlend > 0.01) {
      const runFwd = st.runBlend * st.moveBlend;
      const readyTwoHand = carryBlend * (1 - runFwd * 0.85);
      tgt[BONE.SPINE][1] = lerp(tgt[BONE.SPINE][1], -0.08, readyTwoHand * 0.8);
      tgt[BONE.CHEST][1] = lerp(tgt[BONE.CHEST][1], -0.14, readyTwoHand * 0.8);
      tgt[BONE.NECK][1] = lerp(tgt[BONE.NECK][1], 0.08, readyTwoHand * 0.8);
      tgt[BONE.HEAD][1] = lerp(tgt[BONE.HEAD][1], 0.14, readyTwoHand * 0.8);

      tgt[BONE.UPPER_ARM_L][0] = lerp(tgt[BONE.UPPER_ARM_L][0], 0.78 + runFwd * 0.16 + carrySwing * 0.40, 0.92 * carryBlend);
      tgt[BONE.UPPER_ARM_L][1] = lerp(tgt[BONE.UPPER_ARM_L][1], 0.06, 0.92 * carryBlend);
      tgt[BONE.UPPER_ARM_L][2] = lerp(tgt[BONE.UPPER_ARM_L][2], lerp(-0.04, -0.34, runFwd), 0.92 * carryBlend);
      tgt[BONE.FOREARM_L][0] = lerp(tgt[BONE.FOREARM_L][0], 0.72 + Math.abs(carrySwing) * 0.14, 0.92 * carryBlend);
      tgt[BONE.FOREARM_L][1] = lerp(tgt[BONE.FOREARM_L][1], 0.04, 0.92 * carryBlend);
      tgt[BONE.HAND_L][0] = lerp(tgt[BONE.HAND_L][0], 0.02, 0.92 * carryBlend);
      tgt[BONE.HAND_L][2] = lerp(tgt[BONE.HAND_L][2], -0.06, 0.92 * carryBlend);
      setTarget(tgt, BONE.FINGERS_L, lerp(tgt[BONE.FINGERS_L][0], 1.44, carryBlend), 0, 0);

      // Mano derecha sujeta el culatín de la flecha/cuerda en postura lista de cazador (resuelto cinemáticamente)
      if (readyTwoHand > 0.05) {
        tgt[BONE.SHOULDER_R][0] = lerp(tgt[BONE.SHOULDER_R][0], 0.02, readyTwoHand);
        tgt[BONE.SHOULDER_R][1] = lerp(tgt[BONE.SHOULDER_R][1], -0.10, readyTwoHand);
        tgt[BONE.UPPER_ARM_R][0] = lerp(tgt[BONE.UPPER_ARM_R][0], 1.56 + carrySwing * 0.25, readyTwoHand);
        tgt[BONE.UPPER_ARM_R][1] = lerp(tgt[BONE.UPPER_ARM_R][1], 1.06, readyTwoHand);
        tgt[BONE.UPPER_ARM_R][2] = lerp(tgt[BONE.UPPER_ARM_R][2], -0.84, readyTwoHand);
        tgt[BONE.FOREARM_R][0] = lerp(tgt[BONE.FOREARM_R][0], 1.04, readyTwoHand);
        tgt[BONE.FOREARM_R][1] = lerp(tgt[BONE.FOREARM_R][1], 0.80, readyTwoHand);
        setTarget(tgt, BONE.FINGERS_R, lerp(tgt[BONE.FINGERS_R][0], 1.22, readyTwoHand), 0, 0);
      }
    }

    // 2) Preparar, tensar y apuntar: postura de perfil de arquero medieval resuelta cinemáticamente
    // (arco vertical en mano izquierda apuntando exacto a -Z, mano derecha traccionando la cuerda hasta la mejilla)
    if (aim > 0.01) {
      const pull = Math.min(1, draw);
      const aimSway = Math.sin(st.phase) * 0.032 * st.moveBlend;
      // Torso de perfil (~64°: hombro izquierdo adelantado hacia -Z, hombro derecho atrás en línea de tiro)
      tgt[BONE.SPINE][0] = lerp(tgt[BONE.SPINE][0], -0.02 + bowPitch * 0.14, aim);
      tgt[BONE.SPINE][1] = lerp(tgt[BONE.SPINE][1], -0.40, aim);
      tgt[BONE.CHEST][0] = lerp(tgt[BONE.CHEST][0], -0.02 + bowPitch * 0.22, aim);
      tgt[BONE.CHEST][1] = lerp(tgt[BONE.CHEST][1], -0.68, aim);
      tgt[BONE.NECK][0] = lerp(tgt[BONE.NECK][0], bowPitch * 0.18, aim);
      tgt[BONE.NECK][1] = lerp(tgt[BONE.NECK][1], 0.40, aim);
      tgt[BONE.HEAD][0] = lerp(tgt[BONE.HEAD][0], bowPitch * 0.34, aim);
      tgt[BONE.HEAD][1] = lerp(tgt[BONE.HEAD][1], 0.68, aim);

      // Brazo izquierdo extendido recto al frente (-Z) manteniendo el arco vertical (bowUp = +Y, bowFwd = -Z)
      setTarget(tgt, BONE.SHOULDER_L, lerp(tgt[BONE.SHOULDER_L][0], 0.02, aim), lerp(tgt[BONE.SHOULDER_L][1], 0.08, aim), lerp(tgt[BONE.SHOULDER_L][2], -0.02, aim));
      setTarget(tgt, BONE.UPPER_ARM_L,
        lerp(tgt[BONE.UPPER_ARM_L][0], 1.54 + bowPitch * 0.62 + aimSway, aim),
        lerp(tgt[BONE.UPPER_ARM_L][1], 0, aim),
        lerp(tgt[BONE.UPPER_ARM_L][2], -1.00, aim));
      setTarget(tgt, BONE.FOREARM_L,
        lerp(tgt[BONE.FOREARM_L][0], 0.06, aim),
        lerp(tgt[BONE.FOREARM_L][1], 0, aim),
        lerp(tgt[BONE.FOREARM_L][2], 0, aim));
      setTarget(tgt, BONE.HAND_L, lerp(tgt[BONE.HAND_L][0], 0.02, aim), lerp(tgt[BONE.HAND_L][1], 0, aim), 0);
      setTarget(tgt, BONE.FINGERS_L, lerp(tgt[BONE.FINGERS_L][0], 1.46, aim), 0, 0);

      // Brazo derecho: sube hacia la cuerda (draw=0) y retrae codo horizontal atrás-afuera llevando la mano a la mejilla (draw=1)
      setTarget(tgt, BONE.SHOULDER_R,
        lerp(tgt[BONE.SHOULDER_R][0], 0.02, aim),
        lerp(tgt[BONE.SHOULDER_R][1], -0.06 - 0.08 * pull, aim),
        lerp(tgt[BONE.SHOULDER_R][2], 0.04, aim));
      setTarget(tgt, BONE.UPPER_ARM_R,
        lerp(tgt[BONE.UPPER_ARM_R][0], lerp(1.58, 0.08, pull) + bowPitch * 0.40 + aimSway * 0.4, aim),
        lerp(tgt[BONE.UPPER_ARM_R][1], lerp(0.38, 1.05, pull), aim),
        lerp(tgt[BONE.UPPER_ARM_R][2], lerp(-1.12, 1.12, pull), aim));
      setTarget(tgt, BONE.FOREARM_R,
        lerp(tgt[BONE.FOREARM_R][0], lerp(0.75, 2.22, pull), aim),
        lerp(tgt[BONE.FOREARM_R][1], lerp(-0.65, -0.95, pull), aim),
        lerp(tgt[BONE.FOREARM_R][2], 0, aim));
      setTarget(tgt, BONE.HAND_R, lerp(tgt[BONE.HAND_R][0], -0.08, aim), 0, 0);
      setTarget(tgt, BONE.FINGERS_R, lerp(tgt[BONE.FINGERS_R][0], 1.15, aim), 0, 0);

      // Si está quieto (no camina ni salta), postura de apoyo estable de arquero con piernas apenas abiertas
      if (st.moveBlend < 0.15 && st.airBlend < 0.15 && st.crouchBlend < 0.15) {
        const stW = aim * (1 - st.moveBlend);
        addTarget(tgt, BONE.THIGH_L, 0.14 * stW, 0.08 * stW, -0.09 * stW);
        addTarget(tgt, BONE.SHIN_L, -0.20 * stW, 0, 0);
        addTarget(tgt, BONE.FOOT_L, 0.08 * stW, 0, 0);
        addTarget(tgt, BONE.THIGH_R, -0.12 * stW, -0.10 * stW, 0.09 * stW);
        addTarget(tgt, BONE.SHIN_R, -0.14 * stW, 0, 0);
        addTarget(tgt, BONE.FOOT_R, 0.06 * stW, 0, 0);
      }
    }

    // La actualización visual de cuerda/flecha en 3P se ejecuta al final tras aplicar las rotaciones de huesos
    // para acoplar exactamente el culatín a los dedos de la mano derecha sin desfase de 1 frame.
  } else if (u.bowMesh) {
    setBowTension(u.bowMesh, 0, false, 0);
  }

  // ---------- 8. Action Overlays (Attack, Chop, Mine, Build, Interact, Pickup, Use, Hurt, Respawn) ----------
  if (u.action && u.action.t > 0 && !isDead) {
    u.action.t = Math.max(0, u.action.t - safeDt);
    if (u.swing > 0) u.swing = Math.max(0, u.swing - safeDt);
    const prog = 1 - u.action.t / u.action.dur; // 0 -> 1
    const kind = u.action.kind;
    const item = u.item;

    if (kind === 'respawn') {
      // Smooth rise-up from crouching recovery when respawning
      const k = Math.pow(1 - prog, 1.5);
      targetHipsY -= 0.38 * k;
      addTarget(tgt, BONE.SPINE, -0.45 * k, 0, 0);
      addTarget(tgt, BONE.THIGH_L, 0.85 * k, 0, 0);
      addTarget(tgt, BONE.SHIN_L, -1.35 * k, 0, 0);
      addTarget(tgt, BONE.THIGH_R, 0.65 * k, 0, 0);
      addTarget(tgt, BONE.SHIN_R, -1.15 * k, 0, 0);
      addTarget(tgt, BONE.UPPER_ARM_L, 0.55 * k, 0, -0.25 * k);
      addTarget(tgt, BONE.UPPER_ARM_R, 0.55 * k, 0, 0.25 * k);
    } else if (kind === 'pickup' || kind === 'gather' || kind === 'gather_manual' || kind === 'gather_plant' || kind === 'gather_ground' || kind === 'build' || kind === 'mine' || kind === 'chop' || kind === 'pray') {
      // Recolección y herramientas con control independiente por brazo (1 mano vs 2 manos reales)
      targetHipsY += applyGather(tgt, kind, prog, st.moveBlend > 0.35, item);
    } else if (kind === 'interact') {
      // Natural conversational / interaction posture (slight attentive lean + relaxed right-hand gesture)
      const k = Math.sin(prog * Math.PI);
      addTarget(tgt, BONE.SPINE, -0.06 * k, -0.08 * k, 0);
      addTarget(tgt, BONE.CHEST, -0.07 * k, -0.10 * k, 0);
      addTarget(tgt, BONE.HEAD, 0.06 * k, 0.08 * k, 0);
      setTarget(tgt, BONE.SHOULDER_R, 0.04 * k, 0.08 * k, 0.03 * k);
      setTarget(tgt, BONE.UPPER_ARM_R, 0.68 * k, -0.16 * k, 0.08);
      setTarget(tgt, BONE.FOREARM_R, 0.62 * k, 0, 0);
      setTarget(tgt, BONE.HAND_R, 0.14 * k, 0, 0);
      setTarget(tgt, BONE.FINGERS_R, 0.18, 0, 0);
    } else if (kind === 'use') {
      // Natural eat/drink motion: lift hand to mouth, subtle head tilt & chew/sip bob, then lower smoothly
      const lift = prog < 0.30 ? prog / 0.30 : prog < 0.72 ? 1 : (1 - prog) / 0.28;
      const k = lift * lift * (3 - 2 * lift);
      const sip = (prog >= 0.30 && prog <= 0.72) ? Math.sin((prog - 0.30) * 18) * 0.08 : 0;
      addTarget(tgt, BONE.SPINE, 0.04 * k, -0.04 * k, 0);
      addTarget(tgt, BONE.HEAD, (0.16 + sip) * k, -0.06 * k, 0);
      setTarget(tgt, BONE.UPPER_ARM_R, (0.96 + sip * 0.4) * k, -0.32 * k, -0.18 * k);
      setTarget(tgt, BONE.FOREARM_R, (1.42 + sip * 0.5) * k, 0, -0.20 * k);
      setTarget(tgt, BONE.HAND_R, -0.22 * k, 0, 0);
      setTarget(tgt, BONE.FINGERS_R, 1.15 * k, 0, 0);
    } else if (kind === 'blockHit') {
      // Defensive shield impact recoil: brace knees, shield & torso absorb kinetic knockback cleanly
      const k = Math.sin(prog * Math.PI);
      targetHipsY -= 0.05 * k;
      targetHipsZ += 0.06 * k;
      addTarget(tgt, BONE.SPINE, 0.14 * k, 0.16 * k, -0.05 * k);
      addTarget(tgt, BONE.CHEST, 0.12 * k, 0.18 * k, 0);
      addTarget(tgt, BONE.HEAD, 0.08 * k, -0.12 * k, 0);
      addTarget(tgt, BONE.UPPER_ARM_L, -0.18 * k, 0.14 * k, -0.14 * k);
      addTarget(tgt, BONE.FOREARM_L, 0.18 * k, 0.16 * k, 0);
    } else if (kind === 'bow_release') {
      // Suelta limpia de cuerda con reacción física del arco y follow-through natural del brazo derecho
      const snap = prog < 0.28 ? Math.sin((prog / 0.28) * Math.PI * 0.5) : Math.max(0, 1 - (prog - 0.28) / 0.72);
      const bowPitch = clamp(ctx?.pitch ?? u.bowPitch ?? 0, -0.85, 0.85);
      tgt[BONE.SPINE][1] = lerp(tgt[BONE.SPINE][1], -0.34, snap);
      tgt[BONE.CHEST][1] = lerp(tgt[BONE.CHEST][1], -0.56, snap);
      tgt[BONE.HEAD][1] = lerp(tgt[BONE.HEAD][1], 0.56, snap);
      // Micro-retroceso elástico en el brazo izquierdo que sostiene el arco vertical
      setTarget(tgt, BONE.UPPER_ARM_L,
        lerp(tgt[BONE.UPPER_ARM_L][0], 1.50 + bowPitch * 0.55 - 0.06 * Math.sin(prog * Math.PI), snap),
        0,
        lerp(tgt[BONE.UPPER_ARM_L][2], -0.92, snap));
      setTarget(tgt, BONE.FOREARM_L, lerp(tgt[BONE.FOREARM_L][0], 0.14, snap), 0, 0);
      // Brazo derecho se abre hacia atrás tras soltar la cuerda y relaja los dedos
      setTarget(tgt, BONE.UPPER_ARM_R,
        lerp(tgt[BONE.UPPER_ARM_R][0], -0.05 + bowPitch * 0.30, snap),
        lerp(tgt[BONE.UPPER_ARM_R][1], 1.15, snap),
        lerp(tgt[BONE.UPPER_ARM_R][2], 1.28, snap));
      setTarget(tgt, BONE.FOREARM_R, lerp(tgt[BONE.FOREARM_R][0], 1.72, snap), lerp(tgt[BONE.FOREARM_R][1], -0.85, snap), 0);
      setTarget(tgt, BONE.FINGERS_R, lerp(tgt[BONE.FINGERS_R][0], 0.14, snap), 0, 0);
      setTarget(tgt, BONE.FINGERS_L, lerp(tgt[BONE.FINGERS_L][0], 1.40, snap), 0, 0);
    } else if (kind === 'hurt') {
      // Recoil flinch backward with torso, head & stagger
      const k = Math.sin(prog * Math.PI);
      targetHipsZ += 0.08 * k;
      addTarget(tgt, BONE.SPINE, 0.34 * k, 0.22 * k, -0.14 * k);
      addTarget(tgt, BONE.CHEST, 0.26 * k, 0.18 * k, 0);
      addTarget(tgt, BONE.HEAD, 0.36 * k, -0.24 * k, 0.08 * k);
      addTarget(tgt, BONE.UPPER_ARM_L, 0.55 * k, 0, -0.48 * k);
      addTarget(tgt, BONE.UPPER_ARM_R, 0.55 * k, 0, 0.48 * k);
    } else {
      // Attack or Gather (differentiated by weapon/tool & combo!)
      const env = Math.sin(prog * Math.PI);
      const atk = attackFor(item, u.action.combo ?? 0);
      if (atk) {
        // 4 etapas: preparación, ataque, impacto y recuperación con cuerpo completo
        applyAttack(tgt, atk, prog, st.moveBlend > 0.35);
      } else if (item) {
        // Axe / Pickaxe / Sword windup -> powerful diagonal chop/slash
        const wind = prog < 0.32 ? prog / 0.32 : 1 - (prog - 0.32) / 0.68;
        const strike = prog >= 0.32 ? Math.sin(((prog - 0.32) / 0.68) * Math.PI) : 0;
        const arc = wind * 1.15 - strike * 1.65;
        addTarget(tgt, BONE.SPINE, (-0.18 * strike + 0.08 * wind), (0.35 * wind - 0.48 * strike), 0);
        addTarget(tgt, BONE.CHEST, (-0.20 * strike + 0.12 * wind), (0.45 * wind - 0.55 * strike), 0);
        setTarget(tgt, BONE.SHOULDER_R, 0.25 * env, -0.25 * strike, 0.12 * wind);
        setTarget(tgt, BONE.UPPER_ARM_R, 1.35 + arc, -0.35 * strike, 0.22 * wind - 0.18 * strike);
        setTarget(tgt, BONE.FOREARM_R, 0.95 * wind + 0.25 * strike, 0, -0.12 * strike);
        setTarget(tgt, BONE.HAND_R, -0.45 * strike + 0.25 * wind, 0, 0);
      } else {
        // Unarmed punch (right jab/cross with left guard)
        const punch = prog < 0.3 ? -prog / 0.3 * 0.4 : Math.sin(((prog - 0.3) / 0.7) * Math.PI);
        addTarget(tgt, BONE.CHEST, -0.08 * env, -0.45 * punch, 0);
        setTarget(tgt, BONE.UPPER_ARM_R, 1.48 * Math.max(0, punch) + 0.35 * env, -0.2 * env, 0.12);
        setTarget(tgt, BONE.FOREARM_R, Math.max(0.08, 1.1 - 1.0 * Math.max(0, punch)) * env, 0, 0);
        setTarget(tgt, BONE.FINGERS_R, 1.3 * env, 0, 0);
        setTarget(tgt, BONE.UPPER_ARM_L, 0.75 * env, 0.2 * env, -0.15);
        setTarget(tgt, BONE.FOREARM_L, 1.05 * env, 0, 0);
        setTarget(tgt, BONE.FINGERS_L, 1.1 * env, 0, 0);
      }
    }
    if (u.action.t <= 0) u.action = null;
  }

  // ---------- 9. Death Collapse ----------
  if (st.deadBlend > 0.01) {
    const d = st.deadBlend;
    targetHipsY = lerp(targetHipsY, 0.14, d);
    targetHipsZ = lerp(targetHipsZ, 0.45, d);
    // Collapse onto back (+1.48 rad pitches torso back toward +Z)
    tgt[BONE.HIPS][0] = lerp(tgt[BONE.HIPS][0], 1.48, d);
    tgt[BONE.HIPS][2] = lerp(tgt[BONE.HIPS][2], 0.18, d);
    tgt[BONE.SPINE][0] = lerp(tgt[BONE.SPINE][0], 0.08, d);
    tgt[BONE.CHEST][0] = lerp(tgt[BONE.CHEST][0], 0.06, d);
    tgt[BONE.HEAD][0] = lerp(tgt[BONE.HEAD][0], 0.25, d);
    tgt[BONE.HEAD][1] = lerp(tgt[BONE.HEAD][1], 0.42, d);
    tgt[BONE.UPPER_ARM_L] = [lerp(tgt[BONE.UPPER_ARM_L][0], 0.35, d), 0, lerp(tgt[BONE.UPPER_ARM_L][2], -0.95, d)];
    tgt[BONE.UPPER_ARM_R] = [lerp(tgt[BONE.UPPER_ARM_R][0], 0.22, d), 0, lerp(tgt[BONE.UPPER_ARM_R][2], 1.12, d)];
    tgt[BONE.FOREARM_L][0] = lerp(tgt[BONE.FOREARM_L][0], 0.35, d);
    tgt[BONE.FOREARM_R][0] = lerp(tgt[BONE.FOREARM_R][0], 0.25, d);
    tgt[BONE.THIGH_L] = [lerp(tgt[BONE.THIGH_L][0], 0.12, d), 0, lerp(tgt[BONE.THIGH_L][2], -0.22, d)];
    tgt[BONE.THIGH_R] = [lerp(tgt[BONE.THIGH_R][0], 0.24, d), 0, lerp(tgt[BONE.THIGH_R][2], 0.18, d)];
    tgt[BONE.SHIN_L][0] = lerp(tgt[BONE.SHIN_L][0], -0.28, d);
    tgt[BONE.SHIN_R][0] = lerp(tgt[BONE.SHIN_R][0], -0.45, d);
  }

  // ---------- Dedos (dos falanges y pulgar) y capa ----------
  for (const [s, f, tip, th] of [[-1, BONE.FINGERS_L, BONE.TIP_L, BONE.THUMB_L], [1, BONE.FINGERS_R, BONE.TIP_R, BONE.THUMB_R]]) {
    const curl = tgt[f][0];
    setTarget(tgt, f, 0, 0, -s * Math.min(1.55, curl * 1.12));
    setTarget(tgt, tip, 0, 0, -s * Math.min(1.6, curl * 1.15));
    setTarget(tgt, th, -0.28 * curl, 0, -s * 0.3 * curl);
  }
  // negativo = la capa se levanta hacia atrás
  const drag = Math.min(1, speed / 7) * st.moveBlend + (state === ANIM.FALL ? 0.9 : 0);
  const flutter = Math.sin(t * 7 + (h.id ?? 0)) * 0.05 * (0.25 + drag);
  setTarget(tgt, BONE.CAPE1, -0.45 * drag + 0.3 * st.crouchBlend + flutter - 0.015, 0, 0);
  setTarget(tgt, BONE.CAPE2, -0.35 * drag + 0.1 * st.crouchBlend + flutter * 1.6, 0, 0);

  // ---------- Apply Smooth Damped Pose to Skeleton ----------
  const blendSpeed = u.action ? 22 : 14;
  st.hipsY = damp(st.hipsY, targetHipsY, 14, safeDt);
  st.hipsZ = damp(st.hipsZ, targetHipsZ, 12, safeDt);
  bones[BONE.HIPS].position.set(0, st.hipsY, st.hipsZ);

  for (let i = 1; i < BONE_COUNT; i++) {
    const p = st.pose[i];
    const tg = tgt[i];
    p[0] = damp(p[0], tg[0], blendSpeed, safeDt);
    p[1] = damp(p[1], tg[1], blendSpeed, safeDt);
    p[2] = damp(p[2], tg[2], blendSpeed, safeDt);
    bones[i].rotation.set(p[0], p[1], p[2]);
  }

  // Acople final exacto de la cuerda y culatín a los dedos de la mano derecha en 3P (después de actualizar matrices de huesos)
  if (isBowEquipped && !handsOccupied && u.bowMesh) {
    const releaseVib = st.bowVib > 0.02 ? Math.sin(t * 58) * st.bowVib : 0;
    const isReleasing = u.action?.kind === 'bow_release' && u.action.t > 0;
    const showArrow = !isReleasing && u.bowHasArrow !== false;
    let customNock = null;
    if (!isReleasing && showArrow && st.bowAimBlend > 0.35 && st.bowDrawSmooth > 0.08) {
      h.updateMatrixWorld(true);
      vBowFingerW.set(0, -0.04, 0).applyMatrix4(bones[BONE.FINGERS_R].matrixWorld);
      vBowFingerLocal.copy(vBowFingerW);
      u.bowMesh.worldToLocal(vBowFingerLocal);
      customNock = vBowFingerLocal;
    }
    setBowTension(u.bowMesh, isReleasing ? 0 : st.bowDrawSmooth, showArrow, releaseVib, customNock);
  }
}
