// Barras de vida compactas sobre la cabeza de cada animal (seguimiento 3D en tiempo real).
// Muestra nombre + barra horizontal roja pequeña debajo; desaparece automáticamente al morir o alejarse.
import * as THREE from 'three';
import { ANIMALS } from '/shared/data.js';

export function createAnimalBars(container) {
  const plates = new Map(); // animalId -> { el, nameEl, fillEl, lastPct, lastLabel }
  const v3 = new THREE.Vector3();
  const MAX_DIST = 24;

  function makePlate(id) {
    const wrap = document.createElement('div');
    wrap.className = 'ani-plate';
    const nameEl = document.createElement('div');
    nameEl.className = 'ani-name';
    const bar = document.createElement('div');
    bar.className = 'ani-hp';
    const fillEl = document.createElement('i');
    bar.append(fillEl);
    wrap.append(nameEl, bar);
    container.append(wrap);
    const rec = { el: wrap, nameEl, fillEl, lastPct: -1, lastLabel: '', lastHostile: false };
    plates.set(id, rec);
    return rec;
  }

  function remove(id) {
    const rec = plates.get(id);
    if (!rec) return;
    rec.el.remove();
    plates.delete(id);
  }

  function clear() {
    for (const rec of plates.values()) rec.el.remove();
    plates.clear();
  }

  function update(animalsMap, camera, localPlayerId) {
    if (!container || !animalsMap || !camera) return;
    // Eliminar barras de animales muertos o que ya no existen en el sector
    for (const id of plates.keys()) {
      const a = animalsMap.get(id);
      if (!a || (a.hp != null && a.hp <= 0)) remove(id);
    }

    for (const a of animalsMap.values()) {
      if (!a.mesh || (a.hp != null && a.hp <= 0)) continue;
      const dist = a.mesh.position.distanceTo(camera.position);
      if (dist > MAX_DIST || !a.mesh.visible) {
        const existing = plates.get(a.id);
        if (existing) existing.el.style.display = 'none';
        continue;
      }

      const scale = a.young ? 0.55 : 1;
      const headY = (a.mesh.userData?.height ?? 1.45) * scale + 0.14;
      v3.set(a.mesh.position.x, a.mesh.position.y + headY, a.mesh.position.z);
      v3.project(camera);

      const inFront = v3.z >= -1 && v3.z < 1 && Math.abs(v3.x) <= 1.05 && Math.abs(v3.y) <= 1.05;
      if (!inFront) {
        const existing = plates.get(a.id);
        if (existing) existing.el.style.display = 'none';
        continue;
      }

      const rec = plates.get(a.id) ?? makePlate(a.id);
      const def = ANIMALS[a.type] ?? { n: a.type, hp: 50 };
      const maxHp = Math.max(1, a.maxHp ?? def.hp ?? 50);
      const hp = Math.max(0, a.hp ?? maxHp);
      const pct = Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
      const hostile = a.state === 1 || a.state === 2 || !!def.dmg;
      const tag = a.owner === localPlayerId ? ' ★' : a.young ? ' (cría)' : '';
      const label = `${def.n}${tag}`;

      if (rec.lastLabel !== label) {
        rec.nameEl.textContent = label;
        rec.lastLabel = label;
      }
      if (rec.lastHostile !== hostile) {
        rec.el.classList.toggle('hostile', hostile);
        rec.lastHostile = hostile;
      }
      if (rec.lastPct !== pct) {
        rec.fillEl.style.width = pct + '%';
        rec.lastPct = pct;
      }

      const x = (v3.x + 1) * 50;
      const y = (1 - v3.y) * 50;
      const op = dist > MAX_DIST - 5 ? Math.max(0.25, (MAX_DIST - dist) / 5) : 1;
      rec.el.style.cssText = `display:flex;left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;opacity:${op.toFixed(2)}`;
    }
  }

  return { update, remove, clear };
}
