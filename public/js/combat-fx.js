// Discreet, zero-leak 3D combat impact particles (metal sparks, wood splinters, stone chips, hit burst)
// and animal hit recoil animations. Fully fault-isolated.
import * as THREE from 'three';
import { buildArrowGroup } from './character/bow.js';

const MAT_STYLE = {
  armor:        { color: '#ffd978', count: 8, speed: 4.2, size: 0.055, grav: 9, life: 0.28 },
  shield_metal: { color: '#ffe494', count: 10, speed: 4.8, size: 0.06, grav: 9, life: 0.32 },
  sword_clash:  { color: '#fff0b2', count: 10, speed: 5.0, size: 0.055, grav: 8, life: 0.30 },
  shield_wood:  { color: '#b5824a', count: 7, speed: 3.2, size: 0.065, grav: 11, life: 0.34 },
  wood:         { color: '#b8834a', count: 7, speed: 3.4, size: 0.065, grav: 11, life: 0.34 },
  stone:        { color: '#b8b6ad', count: 8, speed: 3.8, size: 0.06, grav: 13, life: 0.32 },
  flesh:        { color: '#b82820', count: 7, speed: 2.8, size: 0.055, grav: 10, life: 0.30 },
};

export function createCombatFX(scene) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mats = {};
  const pool = [];
  const active = [];
  const arrows = [];
  const arrowPool = [];
  const arrowMat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
  const arrowWood = arrowMat('#8c6137');
  const animalRecoils = new Map(); // animalId -> { t, dur, dx, dz, heavy }
  const MAX_PARTS = 70;
  const MAX_ARROWS = 28;
  let maxParts = MAX_PARTS, particleScale = 1;
  const tmpDir = new THREE.Vector3();
  const FWD = new THREE.Vector3(0, 0, -1);

  function getMat(color) {
    if (!mats[color]) {
      mats[color] = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 });
    }
    return mats[color];
  }

  function spawnHit(pos, mat = 'flesh', heavy = false) {
    try {
      if (!pos || !scene) return;
      const st = MAT_STYLE[mat] ?? MAT_STYLE.flesh;
      const n = Math.max(2, Math.round(Math.min(14, heavy ? st.count + 3 : st.count) * particleScale));
      const material = getMat(st.color);
      for (let i = 0; i < n; i++) {
        if (active.length >= maxParts) break;
        const m = pool.pop() ?? new THREE.Mesh(geo, material);
        m.material = material;
        const sc = st.size * (0.7 + Math.random() * 0.6) * (heavy ? 1.25 : 1);
        m.scale.set(sc, sc * 0.7, sc * 1.5);
        m.position.set(
          pos.x + (Math.random() - 0.5) * 0.25,
          (pos.y ?? 1) + (Math.random() - 0.5) * 0.25,
          pos.z + (Math.random() - 0.5) * 0.25,
        );
        m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        const ang = Math.random() * Math.PI * 2;
        const spd = st.speed * (0.55 + Math.random() * 0.7) * (heavy ? 1.2 : 1);
        m.visible = true;
        if (!m.parent) scene.add(m);
        active.push({
          mesh: m,
          vx: Math.cos(ang) * spd,
          vy: (0.45 + Math.random() * 0.85) * spd * 0.65,
          vz: Math.sin(ang) * spd,
          grav: st.grav,
          t: st.life * (0.75 + Math.random() * 0.4),
          maxT: st.life,
        });
      }
    } catch {}
  }

  function recoilAnimal(id, fromPos, aniPos, heavy = false) {
    try {
      if (!id) return;
      const dx = (aniPos?.x ?? 0) - (fromPos?.x ?? 0);
      const dz = (aniPos?.z ?? 0) - (fromPos?.z ?? 0);
      const len = Math.max(0.01, Math.hypot(dx, dz));
      animalRecoils.set(id, { t: 0.28, dur: 0.28, dx: dx / len, dz: dz / len, heavy: !!heavy });
    } catch {}
  }

  function spawnArrow(from, dir, dist = 28, hitMat = null) {
    try {
      if (!scene || !from || !dir) return;
      if (arrows.length >= MAX_ARROWS) {
        const old = arrows.shift();
        old.mesh.visible = false;
        arrowPool.push(old.mesh);
      }
      const mesh = arrowPool.pop() ?? buildArrowGroup(arrowMat, arrowWood, false);
      tmpDir.set(dir.x, dir.y, dir.z).normalize();
      mesh.position.set(from.x, from.y, from.z);
      mesh.quaternion.setFromUnitVectors(FWD, tmpDir);
      mesh.visible = true;
      if (!mesh.parent) scene.add(mesh);
      const speed = 46; // m/s: rápido, legible y sincronizado con el impacto
      const maxD = Math.max(1.5, Math.min(36, Number(dist) || 28));
      arrows.push({
        mesh,
        dx: tmpDir.x, dy: tmpDir.y, dz: tmpDir.z,
        speed,
        traveled: 0,
        maxD,
        stuckT: 0,
        hitMat,
        impacted: false,
      });
    } catch {}
  }

  function update(dt, animalsMap) {
    try {
      const safeDt = Math.min(0.06, Math.max(0.001, dt || 0.016));
      for (let i = arrows.length - 1; i >= 0; i--) {
        const a = arrows[i];
        if (!a.impacted) {
          const stepD = Math.min(a.speed * safeDt, a.maxD - a.traveled);
          a.mesh.position.x += a.dx * stepD;
          a.mesh.position.y += a.dy * stepD;
          a.mesh.position.z += a.dz * stepD;
          a.traveled += stepD;
          if (a.traveled >= a.maxD - 0.02) {
            a.impacted = true;
            a.stuckT = a.hitMat ? 2.2 : 0.45;
            if (a.hitMat) spawnHit(a.mesh.position, a.hitMat, false);
          }
        } else {
          a.stuckT -= safeDt;
          if (a.stuckT <= 0) {
            a.mesh.visible = false;
            arrowPool.push(a.mesh);
            arrows.splice(i, 1);
          }
        }
      }
      for (let i = active.length - 1; i >= 0; i--) {
        const p = active[i];
        p.t -= safeDt;
        if (p.t <= 0) {
          p.mesh.visible = false;
          pool.push(p.mesh);
          active.splice(i, 1);
          continue;
        }
        p.vy -= p.grav * safeDt;
        p.mesh.position.x += p.vx * safeDt;
        p.mesh.position.y += p.vy * safeDt;
        p.mesh.position.z += p.vz * safeDt;
        p.mesh.rotation.x += 9 * safeDt;
        p.mesh.rotation.y += 7 * safeDt;
        const k = Math.max(0.05, p.t / p.maxT);
        p.mesh.scale.multiplyScalar(0.96 + 0.04 * k);
      }

      if (animalsMap && animalRecoils.size) {
        for (const [id, rec] of animalRecoils) {
          rec.t -= safeDt;
          const a = animalsMap.get(id);
          if (rec.t <= 0 || !a?.mesh) {
            if (a?.mesh) {
              a.mesh.rotation.x = 0;
              if (a.mesh.userData.head) a.mesh.userData.head.rotation.x = 0;
            }
            animalRecoils.delete(id);
            continue;
          }
          const k = Math.sin((rec.t / rec.dur) * Math.PI);
          const amp = rec.heavy ? 0.28 : 0.18;
          a.mesh.rotation.x = amp * k;
          a.mesh.position.x += rec.dx * 0.14 * k * safeDt * 12;
          a.mesh.position.z += rec.dz * 0.14 * k * safeDt * 12;
          if (a.mesh.userData.head) a.mesh.userData.head.rotation.x = -amp * 1.4 * k;
        }
      }
    } catch {}
  }

  return {
    spawnHit, spawnArrow, recoilAnimal, update,
    setMobileParticleScale(scale) {
      particleScale = Math.max(.25, Math.min(1, scale));
      maxParts = Math.round(MAX_PARTS * particleScale);
    },
  };
}
