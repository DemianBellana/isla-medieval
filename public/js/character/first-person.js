// First-person arms, hands, articulated fingers & per-tool grips (Valheim-inspired immersive posture).
// Shares the exact modular clothing, gloves & tools of the 3rd-person character on a depth-cleared overlay.
import * as THREE from 'three';
import { buildToolMesh, buildShieldMesh, wornLook } from './rig.js';
import { setBowTension } from './bow.js';
import { BONE, createSkeleton } from './skeleton.js';
import { createBuilder } from './mesh.js';
import { characterMaterials } from './materials.js';
import { dressArm } from './outfit.js';
import { ANIM } from './animator.js';
import { ITEMS } from '/shared/data.js';
import { attackFor } from './combat.js';

const damp = (cur, tgt, rate, dt) => cur + (tgt - cur) * (1 - Math.exp(-rate * dt));
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

const AXIS_X = new THREE.Vector3(1, 0, 0), AXIS_Y = new THREE.Vector3(0, 1, 0), AXIS_Z = new THREE.Vector3(0, 0, 1);
const qa = new THREE.Quaternion();

// Brazo en primera persona con el mismo esqueleto, mangas y guantes del personaje completo
function buildFPArm(side) {
  const root = new THREE.Group();
  const orient = new THREE.Group(); // lleva el brazo colgante a apuntar hacia -Z, dorso hacia arriba
  orient.quaternion.setFromAxisAngle(AXIS_Z, side * Math.PI / 2).multiply(qa.setFromAxisAngle(AXIS_X, Math.PI / 2));
  const model = new THREE.Group();
  model.position.set(-side * 0.228, -1.16, 0); // codo en el origen
  orient.add(model);
  root.add(orient);

  const { bones, skeleton } = createSkeleton();
  model.add(bones[BONE.ROOT]);
  bones[BONE.ROOT].updateWorldMatrix(false, true);
  const toModel = new THREE.Matrix4().copy(bones[BONE.ROOT].parent.matrixWorld).invert();
  skeleton.boneInverses = bones.map(b => new THREE.Matrix4().multiplyMatrices(toModel, b.matrixWorld).invert());

  const hand = new THREE.Group();
  hand.position.set(0, 0, -0.24);
  root.add(hand);

  const R = side < 0 ? 'L' : 'R';
  // Punto exacto de pinza entre índice/pulgar en los dedos del esqueleto (para acoplar a la cuerda al milímetro)
  const pinch = new THREE.Object3D();
  pinch.position.set(0, -0.032, -0.012);
  bones[BONE['FINGERS_' + R]].add(pinch);
  return {
    side, root, hand, model, skeleton, meshes: [], pinch,
    wrist: bones[BONE['HAND_' + R]],
    f1: bones[BONE['FINGERS_' + R]],
    f2: bones[BONE['TIP_' + R]],
    thumb: bones[BONE['THUMB_' + R]],
  };
}

function dressFPArm(arm, look, color, material) {
  for (const m of arm.meshes) { m.removeFromParent(); m.geometry.dispose(); }
  const b = createBuilder();
  dressArm(b, look, color, arm.side);
  arm.meshes = Object.entries(b.build()).map(([name, geo]) => {
    const sm = new THREE.SkinnedMesh(geo, material(name));
    sm.frustumCulled = false;
    arm.model.add(sm);
    sm.bind(arm.skeleton, new THREE.Matrix4());
    return sm;
  });
}

function poseFingers(arm, curl) {
  const s = arm.side;
  arm.wrist.quaternion.setFromAxisAngle(AXIS_Z, s * arm.hand.rotation.x).multiply(qa.setFromAxisAngle(AXIS_Y, arm.hand.rotation.z));
  arm.f1.rotation.set(0, 0, -s * Math.min(1.55, curl * 0.68));
  arm.f2.rotation.set(0, 0, -s * Math.min(1.6, curl * 0.70));
  arm.thumb.rotation.set(-0.18 * curl, 0, -s * 0.18 * curl);
}

// Perfiles individuales de agarre y postura en reposo para cada familia de herramienta/arma
function toolProfile(item) {
  if (!item) return null;
  if (item === 'arco') {
    return {
      bow: true, scale: 0.50,
      // Codo izquierdo queda abajo-izquierda fuera de borde (y=-0.30, z=-0.32) y antebrazo sube natural (lrx=+0.26) llevando la mano al arco
      lx: -0.25, ly: -0.30, lz: -0.32, lrx: 0.26, lry: 0.04, lrz: -0.05,
      rx: 0.16, ry: -0.30, rz: -0.22, rrx: 0.34, rry: 0.26, rrz: -0.92,
    };
  }
  if (item === 'espada') {
    return {
      scale: 0.58, tilt: 0.56, roll: -0.10, zOff: -0.05,
      rx: 0.29, ry: -0.28, rz: -0.34, rrx: 0.15, rry: -0.08, rrz: 0.12,
    };
  }
  if (item === 'lanza') {
    return {
      scale: 0.54, tilt: 1.28, roll: -0.06, zOff: 0.08,
      rx: 0.32, ry: -0.31, rz: -0.36, rrx: 0.08, rry: -0.06, rrz: 0.10,
    };
  }
  if (item.startsWith('cana')) {
    return {
      scale: 0.56, tilt: 1.12, roll: -0.04, zOff: -0.04,
      rx: 0.29, ry: -0.29, rz: -0.35, rrx: 0.12, rry: -0.08, rrz: 0.10,
    };
  }
  if (item === 'red' || item.startsWith('red_')) {
    return {
      scale: 0.54, tilt: 1.05, roll: 0.04, zOff: -0.04,
      rx: 0.32, ry: -0.31, rz: -0.36, rrx: 0.10, rry: -0.05, rrz: 0.12,
    };
  }
  if (item.startsWith('hacha')) {
    return {
      scale: 0.56, tilt: 0.64, roll: -0.06, zOff: -0.05,
      rx: 0.30, ry: -0.29, rz: -0.34, rrx: 0.14, rry: -0.08, rrz: 0.14,
    };
  }
  if (item.startsWith('pico') || item.startsWith('azada')) {
    return {
      scale: 0.56, tilt: 0.70, roll: -0.05, zOff: -0.05,
      rx: 0.31, ry: -0.30, rz: -0.35, rrx: 0.12, rry: -0.09, rrz: 0.16,
    };
  }
  if (item.startsWith('martillo')) {
    return {
      scale: 0.55, tilt: 0.62, roll: -0.06, zOff: -0.05,
      rx: 0.31, ry: -0.29, rz: -0.35, rrx: 0.14, rry: -0.08, rrz: 0.14,
    };
  }
  if (item.startsWith('cuchillo')) {
    return {
      scale: 0.60, tilt: 0.58, roll: -0.08, zOff: -0.03,
      rx: 0.27, ry: -0.29, rz: -0.33, rrx: 0.16, rry: -0.10, rrz: 0.10,
    };
  }
  return {
    scale: 0.56, tilt: 0.65, roll: 0, zOff: -0.05,
    rx: 0.30, ry: -0.29, rz: -0.34, rrx: 0.14, rry: -0.08, rrz: 0.14,
  };
}

export function createFirstPersonRig({ makeMat, woodMat, hd }) {
  const scene = new THREE.Scene();
  // FOV equilibrado (66°) y plano cercano seguro para que brazos/herramientas nunca se recorten ni parezcan gigantes
  const camera = new THREE.PerspectiveCamera(66, 1, 0.03, 12);
  const hemi = new THREE.HemisphereLight('#dceaff', '#6b5842', 1.6);
  const sun = new THREE.DirectionalLight('#ffe9c4', 1.8);
  const fill = new THREE.DirectionalLight('#c8dcff', 0.45);
  fill.position.set(-2, 1, 3);
  scene.add(hemi, sun, fill);

  const holder = new THREE.Group();
  scene.add(holder);

  const material = characterMaterials(makeMat, hd);
  const left = buildFPArm(-1);
  const right = buildFPArm(1);
  // Proporción anatómica estilizada y natural para vista desde los ojos (no antebrazos desproporcionados)
  left.root.scale.setScalar(0.88);
  right.root.scale.setScalar(0.88);
  holder.add(left.root, right.root);

  const redress = () => {
    const look = wornLook(st.look, st.armor, st.gear);
    const key = JSON.stringify([look, st.color]);
    if (key === st.key) return;
    st.key = key;
    dressFPArm(left, look, st.color, material);
    dressFPArm(right, look, st.color, material);
  };

  const toolSocket = new THREE.Group();
  right.hand.add(toolSocket);

  const bowSocket = new THREE.Group();
  // Empuñadura del arco en el centro del puño izquierdo; compensa lrx (+0.26) para que el arco quede vertical y la flecha apunte al '+'
  bowSocket.position.set(0.020, 0.008, -0.050);
  bowSocket.rotation.set(-0.24, -0.10, -0.08);
  left.hand.add(bowSocket);

  const shieldSocket = new THREE.Group();
  // Cara frontal del escudo (+Z) mirando hacia adelante (-Z) y ligeramente hacia la izquierda;
  // empuñadura interior (-Z del escudo) calzada exactamente en el centro del puño izquierdo.
  shieldSocket.position.set(-0.022, -0.004, -0.088);
  shieldSocket.rotation.set(-0.05, Math.PI + 0.50, 0.04);
  left.hand.add(shieldSocket);

  const st = {
    color: '#b5533c',
    item: null,
    offHand: null,
    profile: null,
    armor: null,
    gear: null,
    look: null,
    key: '',
    phase: 0,
    prevYaw: null,
    prevPitch: null,
    swayX: 0,
    swayY: 0,
    swayRoll: 0,
    bobBlend: 0,
    blockBlend: 0,
    bowAimBlend: 0,
    bowDrawSmooth: 0,
    bowVib: 0,
    bowMesh: null,
    crouchOffset: 0,
    landDip: 0,
    prevAir: false,
    action: null,
    punchLeft: false,
    // Suavizado continuo de las poses de ambos brazos para transiciones orgánicas entre estados
    curL: [-0.32, -0.32, -0.25, 0.14, -0.18, -0.22],
    curR: [0.32, -0.32, -0.25, 0.14, 0.18, 0.22],
  };

  redress();

  const invQ = new THREE.Quaternion();
  const sunDir = new THREE.Vector3();
  const nockWorld = new THREE.Vector3();
  const nockInHolder = new THREE.Vector3();
  const pinchWorld = new THREE.Vector3();
  const pinchInHolder = new THREE.Vector3();

  return {
    scene,
    camera,
    setAspect(aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    setAppearance({ color, armor, look, gear } = {}) {
      if (color) st.color = color;
      if (armor !== undefined) st.armor = armor || null;
      if (look) st.look = look;
      if (gear !== undefined) {
        st.gear = gear || null;
        const oh = st.gear?.offHand || null;
        if (st.offHand !== oh) {
          st.offHand = oh;
          shieldSocket.clear();
          if (oh) {
            const sm = buildShieldMesh(oh, makeMat, woodMat, hd);
            sm.scale.setScalar(0.54);
            shieldSocket.add(sm);
          }
        }
      }
      redress();
    },
    setTool(item) {
      if (st.item === (item || null)) return;
      st.item = item || null;
      st.profile = toolProfile(ITEMS[st.item]?.like ?? st.item);
      toolSocket.clear();
      bowSocket.clear();
      st.bowMesh = null;
      if (!st.item) return;
      const prof = st.profile;
      const m = buildToolMesh(st.item, makeMat, woodMat, hd);
      m.scale.setScalar(prof.scale ?? 0.56);
      if (prof.bow) {
        bowSocket.add(m);
        st.bowMesh = m;
      } else {
        // Agarre anatómico de puño cerrado: el mango atraviesa la palma y el filo apunta al frente sin invadir la mira
        const grip = new THREE.Matrix4().makeBasis(AXIS_Y, AXIS_Z, AXIS_X);
        const rotY = new THREE.Matrix4().makeRotationY(-(prof.tilt ?? 0.65));
        const rotX = new THREE.Matrix4().makeRotationX(prof.roll ?? 0);
        toolSocket.position.set(0, -0.024, -0.062);
        toolSocket.quaternion.setFromRotationMatrix(rotY.multiply(rotX).multiply(grip));
        m.position.z = (prof.zOff ?? -0.05) * (prof.scale ?? 0.56);
        toolSocket.add(m);
      }
    },
    swingKind() {
      const i = st.item || '';
      return i.startsWith('hacha') ? 'chop' : /^(martillo|pico|azada)/.test(i) ? 'mine' : 'attack';
    },
    trigger(kind = 'attack') {
      if (!st.item && kind === 'attack') st.punchLeft = !st.punchLeft;
      const durations = {
        attack: 0.34, bow_release: 0.36, gather: 0.48, gather_manual: 0.48, gather_plant: 0.54, gather_ground: 0.56,
        chop: 0.46, mine: 0.50, build: 0.40, interact: 0.28, pickup: 0.52, use: 0.44, respawn: 0.55,
      };
      if (kind === 'bow_release') st.bowVib = 1.0;
      const atk = (kind === 'attack') ? attackFor(st.item) : null;
      const dur = atk?.dur ?? durations[kind] ?? 0.34;
      st.action = { kind, t: dur, dur };
    },
    syncLights(worldHemi, worldSun, worldCamera) {
      hemi.color.copy(worldHemi.color);
      hemi.groundColor.copy(worldHemi.groundColor);
      hemi.intensity = Math.max(0.95, worldHemi.intensity);
      sun.color.copy(worldSun.color);
      sun.intensity = Math.max(0.55, worldSun.intensity);
      invQ.copy(worldCamera.quaternion).invert();
      sunDir.copy(worldSun.position).normalize().applyQuaternion(invQ);
      sun.position.copy(sunDir).multiplyScalar(5);
    },
    update(animState, yaw, pitch, t, dt, transitionBlend = 1, veh = null) {
      const safeDt = Math.min(0.1, Math.max(0.001, dt || 0.016));
      const isMove = animState === ANIM.WALK || animState === ANIM.RUN || animState === ANIM.CROUCH_WALK || animState === ANIM.WALK_BACK;
      const isBack = animState === ANIM.WALK_BACK;
      const isRun = animState === ANIM.RUN;
      const isCrouch = animState === ANIM.CROUCH || animState === ANIM.CROUCH_WALK;
      const isSit = animState === ANIM.SIT;
      const isSwim = animState === ANIM.SWIM;
      const isAir = animState === ANIM.JUMP || animState === ANIM.FALL;
      const isBlock = animState === ANIM.BLOCK;
      const driving = !!veh?.drivingBoat;
      const hauling = !!veh?.haulingCart && !driving;
      const handsBusy = driving || hauling;

      if (st.prevAir && !isAir) st.landDip = 1;
      st.prevAir = isAir;
      st.landDip = damp(st.landDip, 0, 10, safeDt);

      // Inercia suave de brazos al girar o inclinar la cámara (sin marear)
      if (st.prevYaw != null) {
        const dy = clamp(wrap(yaw - st.prevYaw), -0.25, 0.25);
        const dp = clamp(pitch - st.prevPitch, -0.25, 0.25);
        st.swayX = damp(st.swayX, clamp(-dy * 0.22, -0.036, 0.036), 12, safeDt);
        st.swayY = damp(st.swayY, clamp(dp * 0.16, -0.028, 0.028), 12, safeDt);
        st.swayRoll = damp(st.swayRoll, clamp(dy * 0.18, -0.04, 0.04), 12, safeDt);
      }
      st.prevYaw = yaw;
      st.prevPitch = pitch;

      st.bobBlend = damp(st.bobBlend, (isMove && !driving) ? 1 : 0, 9, safeDt);
      st.blockBlend = damp(st.blockBlend, isBlock ? 1 : 0, 14, safeDt);
      st.crouchOffset = damp(st.crouchOffset, isSit ? -0.055 : isCrouch ? -0.032 : 0, 10, safeDt);
      const freq = isSwim ? 5.0 : isRun ? 10.6 : isCrouch ? 5.6 : 7.4;
      if ((isMove || isSwim) && !driving) st.phase += (isBack ? -freq * 0.85 : freq) * safeDt;

      // Respiración sutil, balanceo de brazos al caminar/correr y acople suave al mirar arriba/abajo
      const breath = Math.sin(t * 2.05) * 0.005;
      const bobX = Math.cos(st.phase) * (isRun ? 0.017 : 0.010) * st.bobBlend;
      const bobY = Math.abs(Math.sin(st.phase)) * (isRun ? 0.019 : 0.010) * st.bobBlend;
      const pitchFollowY = clamp(-pitch * 0.028, -0.032, 0.026);
      const pitchFollowZ = clamp(-Math.abs(pitch) * 0.022, -0.028, 0);
      const slideIn = (1 - clamp(transitionBlend, 0, 1)) * -0.22;

      holder.position.set(
        st.swayX + bobX,
        st.swayY + breath - bobY + st.crouchOffset + pitchFollowY - st.landDip * 0.042 - (isAir ? 0.018 : 0) + slideIn,
        pitchFollowZ,
      );
      holder.rotation.z = st.swayRoll;

      // Ocultar herramienta/escudo mientras se sostiene el timón o las manijas de la carreta;
      // ocultar escudo mientras se empuña el arco a dos manos
      toolSocket.visible = !handsBusy && st.item !== 'arco';
      bowSocket.visible = !handsBusy && st.item === 'arco';
      shieldSocket.visible = !handsBusy && st.item !== 'arco';

      const isBow = st.item === 'arco' && !handsBusy && !isSwim;
      const rawDraw = isBow ? clamp(veh?.bowDraw ?? 0, 0, 1) : 0;
      const hasArrow = veh?.bowHasArrow !== false;
      st.bowAimBlend = damp(st.bowAimBlend, rawDraw > 0.01 ? 1 : 0, rawDraw > 0.01 ? 15 : 11, safeDt);
      st.bowDrawSmooth = damp(st.bowDrawSmooth, rawDraw, rawDraw > st.bowDrawSmooth ? 15 : 22, safeDt);
      st.bowVib = damp(st.bowVib, 0, 11, safeDt);
      // Estabilizar ligeramente el balanceo del holder al apuntar con arco para mayor precisión visual
      if (st.bowAimBlend > 0.01) {
        const dampAim = 1 - st.bowAimBlend * 0.62;
        holder.position.x = st.swayX * dampAim + bobX * dampAim;
        holder.position.y = st.swayY * dampAim + breath * 0.7 - bobY * dampAim + st.crouchOffset + pitchFollowY * 0.5 - st.landDip * 0.032 + slideIn;
        holder.rotation.z = st.swayRoll * dampAim;
      }

      // 1. Postura relajada base estilo Valheim: manos en la franja inferior, centro completamente despejado
      const strideSwing = Math.sin(st.phase) * (isRun ? 0.045 : 0.024) * st.bobBlend;
      let lx = -0.32, ly = -0.32 - strideSwing * 0.35, lz = -0.25 + strideSwing, lrx = 0.14 - strideSwing * 1.4, lry = -0.18, lrz = -0.22;
      let rx = 0.32, ry = -0.32 + strideSwing * 0.35, rz = -0.25 - strideSwing, rrx = 0.14 + strideSwing * 1.4, rry = 0.18, rrz = 0.22;
      let lfCurl = 0.28, rfCurl = (st.item && !isBow) ? 1.15 : 0.28;

      // 2. Postura individual según herramienta equipada
      const prof = st.profile;
      if (prof && !handsBusy) {
        if (prof.bow) {
          // Portar el arco con mano izquierda (abajo-izquierda) y mano derecha acompañando suavemente
          const carryDamp = 1 - st.bowAimBlend * 0.75;
          lx = prof.lx - (isRun ? 0.02 : 0) * st.bobBlend * carryDamp;
          ly = prof.ly - strideSwing * 0.30 * carryDamp - (isRun ? 0.025 : 0) * st.bobBlend * carryDamp;
          lz = prof.lz + strideSwing * 0.55 * carryDamp;
          lrx = prof.lrx - strideSwing * 0.8 * carryDamp;
          lry = prof.lry + (isRun ? 0.16 : 0) * st.bobBlend * carryDamp;
          lrz = prof.lrz;
          rx = prof.rx; ry = prof.ry + strideSwing * 0.35 * carryDamp; rz = prof.rz - strideSwing * 0.75 * carryDamp;
          rrx = prof.rrx + strideSwing * 1.1 * carryDamp; rry = prof.rry; rrz = prof.rrz;
          lfCurl = 1.45;
          rfCurl = 0.32;
        } else {
          rx = prof.rx; ry = prof.ry + strideSwing * 0.25; rz = prof.rz - strideSwing * 0.45;
          rrx = prof.rrx + strideSwing * 0.8; rry = prof.rry; rrz = prof.rrz;
          // Mano izquierda baja y relajada como contrapeso natural (o sosteniendo escudo listo)
          lx = -0.34; ly = -0.34 - strideSwing * 0.3; lz = -0.24 + strideSwing * 0.8;
        }
      }

      // 2c. Preparar, tensar y apuntar con el arco en 1ª persona:
      // Arco erguido a la izquierda de la mira con flecha apuntando directo al '+', mano derecha acoplada al culatín de la cuerda
      if (isBow && st.bowAimBlend > 0.01) {
        const a = st.bowAimBlend;
        const d = st.bowDrawSmooth;
        const tremor = d > 0.82 ? Math.sin(t * 16) * 0.0014 * (d - 0.82) * 5 : 0;
        lx = lx + (-0.185 + tremor - lx) * a;
        ly = ly + (-0.235 + tremor * 0.6 - ly) * a;
        lz = lz + (-0.36 - lz) * a;
        lrx = lrx + (0.28 - lrx) * a;
        lry = lry + (0.04 - lry) * a;
        lrz = lrz + (-0.05 - lrz) * a;
        lfCurl = 1.50;
        rfCurl = 1.24;
      }

      // 2b. Postura natural con escudo equipado en mano izquierda (reposo / caminar / correr)
      if (st.offHand && !handsBusy && !prof?.bow) {
        lx = -0.31; ly = -0.30 - strideSwing * 0.25; lz = -0.26 + strideSwing * 0.45;
        lrx = 0.16 - strideSwing * 0.7; lry = -0.10; lrz = -0.14;
        lfCurl = 1.28;
      }

      // 3. Guardia defensiva (clic derecho): levanta y orienta el escudo al frente protegiendo la vista sin tapar todo
      if (st.blockBlend > 0.01 && !handsBusy) {
        const bl = st.blockBlend;
        if (st.offHand) {
          lx += 0.16 * bl; ly += 0.15 * bl; lz -= 0.05 * bl;
          lrx += 0.14 * bl; lry += 0.40 * bl; lrz -= 0.05 * bl;
        } else {
          lx += 0.13 * bl; ly += 0.11 * bl; lz -= 0.07 * bl; lrx += 0.28 * bl; lry -= 0.42 * bl; lrz -= 0.32 * bl;
        }
        rx -= 0.12 * bl; ry += 0.10 * bl; rz -= 0.06 * bl; rrx += 0.26 * bl; rry += 0.42 * bl; rrz += 0.42 * bl;
        lfCurl = Math.max(lfCurl, 1.32 * bl);
        rfCurl = Math.max(rfCurl, 1.25 * bl);
      }

      // 4. Natación
      if (isSwim && !handsBusy) {
        const sw = Math.sin(st.phase), cw = Math.cos(st.phase);
        lx = -0.28 - Math.max(0, cw) * 0.10; ly = -0.24 + sw * 0.05; lz = -0.30 - sw * 0.12;
        rx = 0.28 + Math.max(0, -cw) * 0.10; ry = -0.24 - sw * 0.05; rz = -0.30 + sw * 0.12;
        lrx = 0.08 + sw * 0.25; rrx = 0.08 - sw * 0.25;
        lfCurl = 0.12; rfCurl = st.item ? 1.0 : 0.12;
      }

      // 5. Timón / remos de barco o agarre de manijas de carreta en 1ª persona
      if (driving) {
        const stAmt = clamp(veh.steer ?? 0, -1, 1) * 0.095;
        const row = Math.abs(veh.boatSpeed ?? 0) > 0.3 ? Math.sin(t * 5.5) * 0.04 : 0;
        lx = -0.23; ly = -0.28 + stAmt + row * 0.4; lz = -0.34 - row; lrx = 0.20; lry = -0.26; lrz = -0.14;
        rx = 0.23;  ry = -0.28 - stAmt + row * 0.4; rz = -0.34 - row; rrx = 0.20; rry = 0.26;  rrz = 0.14;
        lfCurl = 1.25; rfCurl = 1.25;
      } else if (hauling) {
        const haulBob = Math.sin(st.phase) * 0.015 * st.bobBlend;
        lx = -0.28; ly = -0.25 + haulBob; lz = -0.33; lrx = 0.14; lry = -0.18; lrz = -0.14;
        rx = 0.28;  ry = -0.25 - haulBob; rz = -0.33; rrx = 0.14; rry = 0.18;  rrz = 0.14;
        lfCurl = 1.38; rfCurl = 1.38;
      }

      // 6. Animaciones específicas de herramientas, combate y acciones
      let wristL = 0, wristR = 0;
      const inAction = !!(st.action && st.action.t > 0 && !handsBusy);
      if (inAction) {
        st.action.t = Math.max(0, st.action.t - safeDt);
        const p = 1 - st.action.t / st.action.dur;
        const env = Math.sin(p * Math.PI);
        const kind = st.action.kind;
        wristR = Math.sin(p * Math.PI * 2) * 0.38;

        if (kind === 'respawn') {
          const k = Math.pow(1 - p, 1.5);
          ly -= 0.14 * k; ry -= 0.14 * k;
        } else if (kind === 'gather_manual' || kind === 'gather' || (kind === 'chop' && !st.item?.startsWith('hacha')) || (kind === 'mine' && !st.item?.startsWith('pico'))) {
          // Recolección manual: solo brazo derecho extiende, agarra y recoge; brazo izquierdo permanece relajado
          const reach = p < 0.45 ? Math.sin((p / 0.45) * Math.PI * 0.5) : Math.max(0, 1 - (p - 0.45) / 0.55);
          const pull = p >= 0.45 ? Math.sin(((p - 0.45) / 0.55) * Math.PI) : 0;
          rx -= 0.08 * reach + 0.04 * pull;
          ry -= 0.04 * reach - 0.03 * pull;
          rz -= 0.17 * reach - 0.06 * pull;
          rrx -= 0.24 * reach - 0.16 * pull;
          rfCurl = p > 0.40 ? 1.32 : 0.12;
          wristR = p > 0.40 ? -0.22 * pull : 0.14 * reach;
        } else if (kind === 'gather_plant') {
          // Planta: brazo derecho baja hacia la planta, gira muñeca al arrancar/cortar y retira suavemente
          const down = p < 0.48 ? Math.sin((p / 0.48) * Math.PI * 0.5) : Math.max(0, 1 - (p - 0.48) / 0.52);
          const pluck = p >= 0.42 ? Math.sin(((p - 0.42) / 0.58) * Math.PI) : 0;
          rx -= 0.07 * down + 0.05 * pluck;
          ry -= 0.11 * down - 0.04 * pluck;
          rz -= 0.19 * down - 0.05 * pluck;
          rrx -= 0.38 * down - 0.18 * pluck;
          rry += 0.22 * pluck;
          rfCurl = p > 0.44 ? 1.35 : 0.10;
          wristR = -0.35 * pluck;
        } else if (kind === 'gather_ground' || kind === 'pickup') {
          // Objeto del suelo: brazo derecho desciende al suelo, cierra los dedos y lo eleva hacia el inventario
          const reach = p < 0.48 ? Math.sin((p / 0.48) * Math.PI * 0.5) : Math.max(0, 1 - (p - 0.48) / 0.52);
          const lift = p >= 0.48 ? Math.sin(((p - 0.48) / 0.52) * Math.PI) : 0;
          rx -= 0.10 * reach + 0.06 * lift;
          ry -= 0.16 * reach - 0.05 * lift;
          rz -= 0.18 * reach - 0.04 * lift;
          rrx -= 0.48 * reach - 0.24 * lift;
          rfCurl = p > 0.45 ? 1.38 : 0.08;
          wristR = 0.25 * lift - 0.18 * reach;
        } else if (kind === 'interact') {
          rx -= 0.08 * env; ry += 0.04 * env; rz -= 0.16 * env;
          rrx -= 0.12 * env; rfCurl = 0.12;
        } else if (kind === 'build') {
          // Martillo de una mano: solo brazo derecho martilla con precisión; brazo izquierdo quieto y relajado
          const wind = p < 0.34 ? p / 0.34 : 1 - (p - 0.34) / 0.66;
          const strike = p >= 0.34 ? Math.sin(((p - 0.34) / 0.66) * Math.PI) : 0;
          ry += 0.11 * wind - 0.09 * strike;
          rz += 0.02 * wind - 0.12 * strike;
          rrx += 0.62 * wind - 0.92 * strike;
          wristR = 0.24 * wind - 0.48 * strike;
        } else if (kind === 'mine') {
          // Pico de dos manos: eleva sobre el hombro derecho con mano izquierda sujetando el mango inferior y golpea hacia el centro
          const wind = p < 0.36 ? Math.sin((p / 0.36) * Math.PI * 0.5) : Math.max(0, 1 - (p - 0.36) / 0.64);
          const strike = p >= 0.36 ? Math.sin(((p - 0.36) / 0.64) * Math.PI) : 0;
          rx += 0.03 * wind - 0.10 * strike;
          ry += 0.13 * wind - 0.11 * strike;
          rz += 0.03 * wind - 0.15 * strike;
          rrx += 0.72 * wind - 1.18 * strike;
          rry -= 0.10 * wind - 0.16 * strike;
          wristR = 0.24 * wind - 0.56 * strike;
          // Mano izquierda acompaña el tramo inferior del mango hacia el centro
          lx += 0.18 * wind + 0.14 * strike;
          ly += 0.05 * wind - 0.07 * strike;
          lz -= 0.04 * wind + 0.08 * strike;
          lrx += 0.26 * wind - 0.44 * strike;
          lry += 0.32 * (wind + strike * 0.6);
          lfCurl = Math.max(lfCurl, 1.32);
        } else if (kind === 'chop') {
          // Hacha: tajo diagonal derecho; solo hachas pesadas (hierro/acero/maestra) suman apoyo de mano izquierda
          const heavy = st.item === 'hacha_hierro' || st.item === 'hacha_4' || st.item === 'hacha_5';
          const wind = p < 0.34 ? p / 0.34 : 1 - (p - 0.34) / 0.66;
          const strike = p >= 0.34 ? Math.sin(((p - 0.34) / 0.66) * Math.PI) : 0;
          rx += 0.04 * wind - 0.13 * strike;
          ry += 0.13 * wind - 0.08 * strike;
          rz -= 0.14 * strike;
          rrx += 0.72 * wind - 1.02 * strike;
          rry += 0.28 * strike;
          if (heavy) {
            lx += 0.08 * wind + 0.03 * strike;
            ly += 0.06 * wind - 0.04 * strike;
            lrx += 0.25 * wind - 0.32 * strike;
          }
        } else if (kind === 'blockHit') {
        lx -= 0.04 * env; ly -= 0.025 * env; lz += 0.075 * env;
        lrx += 0.18 * env; lry -= 0.16 * env; lrz -= 0.12 * env;
      } else if (kind === 'use') {
          rx -= 0.11 * env; ry += 0.08 * env; rz -= 0.05 * env;
          rrx += 0.50 * env; rry += 0.36 * env;
        } else if (kind === 'bow_release' || st.item === 'arco') {
          // Suelta elástica en 1ª persona: arco absorbe leve retroceso, mano derecha abre dedos y retrocede limpia
          const snap = p < 0.28 ? Math.sin((p / 0.28) * Math.PI * 0.5) : Math.max(0, 1 - (p - 0.28) / 0.72);
          const kick = Math.sin(p * Math.PI);
          lx = lx + (-0.16 - lx) * snap;
          ly = ly + (-0.125 - 0.022 * kick - ly) * snap;
          lz = lz + (-0.40 + 0.032 * kick - lz) * snap;
          lrx = lrx + (0.09 * kick - lrx) * snap;
          rx = rx + (0.20 - rx) * snap;
          ry = ry + (-0.13 - ry) * snap;
          rz = rz + (-0.09 - rz) * snap;
          rry = rry + (-0.48 - rry) * snap;
          rfCurl = 0.12;
          lfCurl = 1.42;
          wristR = 0.28 * snap;
        } else if (st.item === 'lanza') {
          const thrust = p < 0.34 ? -p / 0.34 * 0.45 : Math.sin(((p - 0.34) / 0.66) * Math.PI);
          rz -= 0.22 * thrust; rx -= 0.05 * Math.max(0, thrust);
          rrx -= 0.14 * thrust;
        } else if (st.item?.startsWith('cana')) {
          const cast = p < 0.32 ? p / 0.32 : 1 - (p - 0.32) / 0.68;
          const flick = p >= 0.32 ? Math.sin(((p - 0.32) / 0.68) * Math.PI) : 0;
          ry += 0.10 * cast - 0.05 * flick;
          rrx += 0.55 * cast - 0.65 * flick;
        } else if (st.item) {
          // Espada / cuchillo: corte diagonal limpio de derecha a izquierda
          const wind = p < 0.30 ? p / 0.30 : 1 - (p - 0.30) / 0.70;
          const strike = p >= 0.30 ? Math.sin(((p - 0.30) / 0.70) * Math.PI) : 0;
          rx += 0.05 * wind - 0.15 * strike;
          ry += 0.11 * wind - 0.09 * strike;
          rz += 0.04 * wind - 0.13 * strike;
          rrx += 0.62 * wind - 1.08 * strike;
          rry += 0.42 * strike;
          rrz += 0.38 * strike;
        } else {
          const jab = p < 0.25 ? -p / 0.25 * 0.35 : Math.sin(((p - 0.25) / 0.75) * Math.PI);
          const hit = Math.max(0, jab);
          if (st.punchLeft) {
            lx += 0.13 * hit; ly += 0.09 * env; lz -= 0.25 * jab; lry -= 0.32 * hit; lfCurl = 1.5;
            wristL = -wristR; wristR = 0;
          } else {
            rx -= 0.13 * hit; ry += 0.09 * env; rz -= 0.25 * jab; rry += 0.32 * hit; rfCurl = 1.5;
          }
        }
        if (st.action.t <= 0) st.action = null;
      }

      // Suavizado de postura de brazos (más rápido durante acciones para golpe inmediato y orgánico en reposo)
      const rate = inAction ? 42 : 15;
      const tgtL = [lx, ly, lz, lrx, lry, lrz];
      const tgtR = [rx, ry, rz, rrx, rry, rrz];
      for (let i = 0; i < 6; i++) {
        st.curL[i] = damp(st.curL[i], tgtL[i], rate, safeDt);
        st.curR[i] = damp(st.curR[i], tgtR[i], rate, safeDt);
      }

      // Actualizar deformación de cuerda y flecha encajada en el arco de 1ª persona:
      // En 1P acotamos el recorrido visual a 0.66 para que ambas manos y el culatín permanezcan siempre en pantalla
      const isBowReleasing = st.action?.kind === 'bow_release' && st.action.t > 0;
      if (st.bowMesh) {
        const vib = st.bowVib > 0.02 ? Math.sin(t * 58) * st.bowVib : 0;
        const showArrow = isBow && !isBowReleasing && hasArrow;
        setBowTension(st.bowMesh, isBowReleasing ? 0 : st.bowDrawSmooth * 0.66, showArrow, vib);
      }

      const gripping = !!st.item && st.item !== 'arco' && !handsBusy;
      if (gripping) rfCurl = 2.3;
      right.hand.rotation.z = gripping ? -Math.PI / 2 : 0;
      left.hand.rotation.z = isBow ? 0.04 : 0;

      left.root.position.set(st.curL[0], st.curL[1], st.curL[2]);
      left.root.rotation.set(st.curL[3], st.curL[4], st.curL[5]);

      left.hand.rotation.x = wristL + Math.sin(t * 1.7) * 0.035;
      right.hand.rotation.x = isBow ? 0 : (wristR + Math.sin(t * 1.7 + 1) * 0.035);
      poseFingers(left, lfCurl < 0.5 ? lfCurl + Math.sin(t * 2.2) * 0.045 : lfCurl);

      // Acoplamiento EXACTO (0.000 m de brecha) de los dedos de la mano derecha (right.pinch) sobre el culatín de la flecha/cuerda (nockAnchor):
      // rrx positivo baja el codo hacia el borde inferior derecho (conectado al hombro, nunca mostrando corte de manga),
      // rry positivo orienta los dedos hacia la cuerda y rrz negativo gira la palma hacia adentro para sujetarla.
      const bowRig = st.bowMesh?.userData?.bowRig;
      if (isBow && !isBowReleasing && hasArrow && bowRig?.nockAnchor) {
        const aim = st.bowAimBlend;
        rfCurl = 1.28 + aim * 0.16;
        poseFingers(right, rfCurl);
        right.root.rotation.set(0.34 + aim * 0.18, 0.26 + aim * 0.08, -0.92 - aim * 0.10);
        right.root.position.set(st.curR[0], st.curR[1], st.curR[2]);
        holder.updateMatrixWorld(true);
        bowRig.nockAnchor.getWorldPosition(nockWorld);
        right.pinch.getWorldPosition(pinchWorld);
        nockInHolder.copy(nockWorld); holder.worldToLocal(nockInHolder);
        pinchInHolder.copy(pinchWorld); holder.worldToLocal(pinchInHolder);
        // Desplazamiento vectorial exacto para que los dedos derechos agarren directamente el culatín y la cuerda
        right.root.position.add(nockInHolder.sub(pinchInHolder));
        st.curR[0] = right.root.position.x;
        st.curR[1] = right.root.position.y;
        st.curR[2] = right.root.position.z;
        st.curR[3] = right.root.rotation.x;
        st.curR[4] = right.root.rotation.y;
        st.curR[5] = right.root.rotation.z;
      } else {
        poseFingers(right, rfCurl);
        right.root.position.set(st.curR[0], st.curR[1], st.curR[2]);
        right.root.rotation.set(st.curR[3], st.curR[4], st.curR[5]);
      }
    },
  };
}
