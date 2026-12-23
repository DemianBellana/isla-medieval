// Red de pesca visible: lanzamiento, flotación, arrastre, red llena y recogida.
// Solo dibuja lo que informa el servidor; no decide ninguna captura.
import * as THREE from 'three';
import { BOATS } from '/shared/data.js';
import { NET_RULES } from '/shared/fishing.js';
import { waveHeight } from '/shared/world.js';
import { mat } from './models.js';
import { buildFishMesh } from './fishing.js';

const COLS = 10, ROWS = 10, MAX_FISH = 16;
const ROPE = ['#b89a64', '#a98a55', '#9a7c4a', '#8d7148', '#7d6440']; // más curtida en niveles altos
const SPECIES = ['sardina', 'sardina', 'carpa', 'trucha', 'lubina', 'salmon'];
const clamp01 = v => Math.max(0, Math.min(1, v));
const ease = v => { const k = clamp01(v); return k * k * (3 - 2 * k); };

export function createNetView(scene) {
  const nets = new Map();      // boatId -> red dibujada
  const effects = [];          // salpicaduras, ondas y peces sobre cubierta
  const segGeo = new THREE.CylinderGeometry(1, 1, 1, 4, 1, true);
  const floatGeo = new THREE.CylinderGeometry(.09, .09, .2, 7).rotateZ(Math.PI / 2);
  const stoneGeo = new THREE.DodecahedronGeometry(.07);
  const dropGeo = new THREE.SphereGeometry(.05, 5, 4);
  const ringGeo = new THREE.RingGeometry(.82, 1, 24).rotateX(-Math.PI / 2);
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), mid = new THREE.Vector3();
  const q = new THREE.Quaternion(), s = new THREE.Vector3(), m4 = new THREE.Matrix4();

  function segment(inst, i, a, b, radius) {
    dir.subVectors(b, a);
    const len = dir.length();
    q.setFromUnitVectors(up, len > 1e-4 ? dir.divideScalar(len) : up);
    inst.setMatrixAt(i, m4.compose(mid.addVectors(a, b).multiplyScalar(.5), q, s.set(radius, len, radius)));
  }

  function splash(x, y, z, n = 14, force = 1) {
    for (let i = 0; i < n; i++) {
      const mesh = new THREE.Mesh(dropGeo, mat('#dff1ff'));
      mesh.position.set(x + (Math.random() - .5) * .8, y, z + (Math.random() - .5) * .8);
      scene.add(mesh);
      effects.push({ kind: 'drop', mesh, t: 0, dur: .8, vx: (Math.random() - .5) * 1.6 * force, vy: (1 + Math.random() * 2.2) * force, vz: (Math.random() - .5) * 1.6 * force });
    }
  }
  function ripple(x, z, size = 2, dur = 1.4) {
    const mesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#e8f6ff', transparent: true, opacity: .7, side: THREE.DoubleSide, depthWrite: false }));
    mesh.position.set(x, 0, z);
    scene.add(mesh);
    effects.push({ kind: 'ring', mesh, t: 0, dur, size });
  }
  function deckFish(at, count) {
    for (let i = 0; i < count; i++) {
      const mesh = buildFishMesh(SPECIES[i % SPECIES.length]);
      mesh.scale.setScalar(.8);
      mesh.position.set(at.x + (Math.random() - .5) * 1.4, at.y, at.z + (Math.random() - .5) * 1.4);
      mesh.rotation.y = Math.random() * 6.3;
      scene.add(mesh);
      effects.push({ kind: 'flop', mesh, t: -i * .05, dur: 3, y: at.y, phase: Math.random() * 6 });
    }
  }

  function create(tier) {
    const group = new THREE.Group();
    scene.add(group);
    const lineMat = mat(ROPE[tier - 1] ?? ROPE[0]);
    const inst = (geo, material, n) => { const o = new THREE.InstancedMesh(geo, material, n); o.frustumCulled = false; group.add(o); return o; };
    const mesh = inst(segGeo, lineMat, COLS * (ROWS + 1) + ROWS * (COLS + 1));
    const ropes = inst(segGeo, mat('#c9ab72'), 2 * 8);
    const floats = inst(floatGeo, mat('#b5834a'), COLS + 1);
    const stones = inst(stoneGeo, mat('#7c7a74'), 2 * ROWS);
    const fish = Array.from({ length: MAX_FISH }, (_, i) => {
      const f = buildFishMesh(SPECIES[i % SPECIES.length]);
      f.scale.setScalar(.75); f.visible = false; group.add(f);
      return f;
    });
    const pts = Array.from({ length: (COLS + 1) * (ROWS + 1) }, () => new THREE.Vector3());
    return { group, mesh, ropes, floats, stones, fish, pts, tier, phase: null, start: 0, fill: 0, x: null, z: null, rippleT: 0, splashed: false };
  }

  const deck = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();

  function updateNet(v, boat, t, dt) {
    const spec = BOATS[boat.type] ?? BOATS.balsa;
    const pos = boat.mesh.position, yaw = boat.mesh.rotation.y;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const size = .8 + v.tier * .1, W = 3.4 * size, L = 3.2 * size;
    const elapsed = t - v.start;
    const cast = v.phase === 'cast' ? clamp01(elapsed / NET_RULES.castSecs) : 1;
    const haul = v.phase === 'haul' ? ease(elapsed / NET_RULES.haulSecs) : 0;
    const drag = clamp01(Math.abs(boat.speed ?? 0) / NET_RULES.maxDragSpeed);
    const full = v.fill >= 1;

    // la boca de la red sigue al barco con retraso: así se ve el arrastre
    const stern = spec.len * .5;
    const tx = pos.x - fx * (stern + 2.8 + drag), tz = pos.z - fz * (stern + 2.8 + drag);
    if (v.x == null || Math.hypot(tx - v.x, tz - v.z) > 12) { v.x = tx; v.z = tz; }
    const k = Math.min(1, dt * 1.8);
    v.x += (tx - v.x) * k; v.z += (tz - v.z) * k;
    deck.set(pos.x - fx * stern * .85, pos.y + spec.deckY + .35, pos.z - fz * stern * .85);

    const fly = ease((cast - .15) / .55), spread = .12 + .88 * ease((cast - .35) / .55);
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) {
      const u = i / COLS * 2 - 1, w = j / ROWS;                 // u: ancho, w: de la boca al copo
      const p = v.pts[j * (COLS + 1) + i];
      const width = W * .5 * (1 - .6 * w) * (1 + (full ? .25 * Math.sin(w * Math.PI) : 0)) * spread;
      const x = v.x + rx * u * width - fx * w * L * spread;
      const z = v.z + rz * u * width - fz * w * L * spread;
      const belly = Math.sin(w * Math.PI * .85) * (1 - u * u);
      const sink = belly * (.1 + .2 * v.fill) * (1 - .45 * drag) + (full ? .04 : 0);   // poco hundida: el agua la tapa
      const ripplesY = Math.sin(t * 2.3 + w * 5 + u * 3) * .04;
      const y = waveHeight(x, z, t) + .09 - sink * spread + ripplesY;
      p.set(x, y, z);
      if (cast < 1) {                                            // vuelo desde cubierta al agua
        const arc = Math.sin(fly * Math.PI) * 1.9;
        p.set(deck.x + (x - deck.x) * fly, deck.y + (y - deck.y) * fly + arc, deck.z + (z - deck.z) * fly);
      }
      if (haul > 0) {                                            // la red sube y cuelga como una bolsa
        const lift = clamp01(haul * 1.5 - (1 - w) * .5);
        const bag = .25 + Math.sin(w * Math.PI * .5) * (.35 + .55 * v.fill);
        a.set(deck.x + rx * u * bag - fx * (.3 + .2 * Math.cos(u * 3)), deck.y + 1.5 - w * 1.45, deck.z + rz * u * bag - fz * (.3 + .2 * Math.cos(u * 3)));
        p.lerp(a, lift);
      }
    }

    let n = 0;
    const at = (i, j) => v.pts[j * (COLS + 1) + i];
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i < COLS; i++) segment(v.mesh, n++, at(i, j), at(i + 1, j), j === 0 ? .045 : .014);
    for (let i = 0; i <= COLS; i++) for (let j = 0; j < ROWS; j++) segment(v.mesh, n++, at(i, j), at(i, j + 1), i === 0 || i === COLS ? .035 : .014);
    v.mesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i <= COLS; i++) {
      const p = at(i, 0);
      q.setFromAxisAngle(up, yaw);
      const low = full && haul === 0 ? -.07 : .03;               // llena: los corchos se hunden
      v.floats.setMatrixAt(i, m4.compose(a.set(p.x, p.y + low, p.z), q, s.set(1, 1, 1)));
    }
    v.floats.instanceMatrix.needsUpdate = true;
    for (let j = 0; j < ROWS; j++) [0, COLS].forEach((i, side) => {
      const p = at(i, j + 1);
      v.stones.setMatrixAt(j * 2 + side, m4.compose(a.set(p.x, p.y - .08, p.z), q.identity(), s.set(1, 1, 1)));
    });
    v.stones.instanceMatrix.needsUpdate = true;

    // dos cabos, con comba, desde la popa hasta los extremos de la boca
    let r = 0;
    [-1, 1].forEach(side => {
      a.set(pos.x - fx * stern * .8 + rx * side * spec.wid * .38, pos.y + spec.deckY + .3, pos.z - fz * stern * .8 + rz * side * spec.wid * .38);
      const end = at(side < 0 ? 0 : COLS, 0), sag = .55 * (1 - drag) * (1 - haul);
      b.copy(a);
      for (let i = 1; i <= 8; i++) {
        const u = i / 8;
        c.lerpVectors(a, end, u).y -= Math.sin(u * Math.PI) * sag;
        segment(v.ropes, r++, b, c, .03);
        b.copy(c);
      }
    });
    v.ropes.instanceMatrix.needsUpdate = true;

    const shown = v.fill > 0 ? Math.max(1, Math.round(clamp01(v.fill) * MAX_FISH)) : 0;
    v.fish.forEach((f, i) => {
      f.visible = i < shown && cast >= 1;
      if (!f.visible) return;
      const col = 2 + (i * 3) % (COLS - 3), row = 4 + (i * 5) % (ROWS - 4);
      f.position.copy(at(col, row));
      f.position.x += Math.sin(t * 2 + i) * .1; f.position.z += Math.cos(t * 1.7 + i) * .1;
      // en el agua asoman en la superficie para que se vean; al izar acompañan la bolsa
      if (haul < .1) f.position.y = Math.max(f.position.y, waveHeight(f.position.x, f.position.z, t));
      f.position.y += .08 + Math.sin(t * 5 + i) * .05;
      f.rotation.set(haul > .3 ? 1.2 : 0, yaw + Math.sin(t * 3 + i * 2) * 1.2 + i, 0);
      if (f.userData.tail) f.userData.tail.rotation.y = Math.sin(t * 14 + i) * .6;
    });

    // ondas, salpicaduras y estela
    const cx = v.x - fx * L * .4, cz = v.z - fz * L * .4;
    if (v.phase === 'cast' && !v.splashed && cast > .68) {
      v.splashed = true;
      splash(cx, 0, cz, 26);
      [1.4, 2.4, 3.4].forEach((sz, i) => ripple(cx, cz, sz * size, 1.2 + i * .4));
    }
    v.rippleT += dt;
    if (v.rippleT > (full || haul ? .35 : drag > .2 ? .5 : 1.3) && cast >= 1) {
      v.rippleT = 0;
      ripple(v.x + rx * (Math.random() - .5) * W, v.z + rz * (Math.random() - .5) * W, haul ? 1.3 : .8);
      if (haul > .1 && haul < .95) splash(deck.x - fx * .5, deck.y, deck.z - fz * .5, 8, .5);      // chorrea al izarla
      else if (full) splash(cx, 0, cz, 5, .7);                                                       // peces coleteando
    }
  }

  function remove(id, boat) {
    const v = nets.get(id);
    if (v.phase === 'haul' && boat && v.fill > 0) deckFish(deck.set(boat.mesh.position.x, boat.mesh.position.y + (BOATS[boat.type]?.deckY ?? .8) + .15, boat.mesh.position.z), Math.ceil(v.fill * 10));
    scene.remove(v.group);
    v.group.children.forEach(o => o.isInstancedMesh && o.dispose());
    nets.delete(id);
  }

  return {
    update(boats, t, dt, camera) {
      for (const [id, boat] of boats) {
        const d = boat.net;                                      // [fase, nivel, llenado, segundos en la fase]
        const prop = boat.mesh.getObjectByName('deckNet');
        if (prop) prop.visible = !d;
        if (!d || boat.mesh.position.distanceTo(camera.position) > 110) continue;
        let v = nets.get(id);
        if (!v) { v = create(d[1]); nets.set(id, v); v.splashed = d[0] !== 'cast' || d[3] > 1.5; }
        if (v.phase !== d[0]) { v.phase = d[0]; v.start = t - d[3]; }
        v.fill = d[2];
        updateNet(v, boat, t, dt);
      }
      for (const id of [...nets.keys()]) {
        const boat = boats.get(id);
        if (!boat?.net || boat.mesh.position.distanceTo(camera.position) > 110) remove(id, boat && !boat.net ? boat : null);
      }
      for (let i = effects.length - 1; i >= 0; i--) {
        const e = effects[i];
        e.t += dt;
        const p = clamp01(e.t / e.dur);
        if (e.kind === 'drop') {
          e.vy -= 7 * dt;
          e.mesh.position.x += e.vx * dt; e.mesh.position.y += e.vy * dt; e.mesh.position.z += e.vz * dt;
        } else if (e.kind === 'ring') {
          e.mesh.position.y = waveHeight(e.mesh.position.x, e.mesh.position.z, t) + .05;
          e.mesh.scale.setScalar(.2 + p * e.size);
          e.mesh.material.opacity = (1 - p) * .65;
        } else {
          e.mesh.position.y = e.y + Math.abs(Math.sin(t * 9 + e.phase)) * .22 * (1 - p);
          e.mesh.rotation.z = Math.sin(t * 13 + e.phase) * .8 * (1 - p);
        }
        if (e.t >= e.dur) {
          scene.remove(e.mesh);
          if (e.kind === 'ring') e.mesh.material.dispose();
          effects.splice(i, 1);
        }
      }
    },
  };
}

// Texto del panel de pesca (abajo al centro) cuando estás en un barco que puede usar redes
export function netHud(el, st) {
  el.classList.toggle('hidden', !st);
  if (!st) return;
  const net = st.net;
  const zone = `Zona ${st.zone.toLowerCase()} · banco al ${st.stock}%${st.deep ? '' : ' · muy playo para la red'}`;
  const phase = !net ? 'Red guardada · [Espacio]/clic: largar'
    : net.phase === 'cast' ? 'Largando la red…'
    : net.phase === 'haul' ? 'Recogiendo la red…'
    : `${net.n >= net.cap ? '¡RED LLENA!' : 'Pescando'} ${net.n}/${net.cap} · ${Math.floor(net.secs / 60)}:${String(net.secs % 60).padStart(2, '0')} · [Espacio]/clic: recoger`;
  el.querySelector('.nb-zone').textContent = zone;
  el.querySelector('.nb-phase').textContent = phase;
  el.querySelector('.nb-fill i').style.width = `${net ? Math.round(net.n / net.cap * 100) : 0}%`;
  el.querySelector('.nb-info').textContent = `Bodega ${st.hold}/${st.holdMax} peces · Aparejos ${st.gear}% · Cupo de la hora: ${st.quota}`;
}
