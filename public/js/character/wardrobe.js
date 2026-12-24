// Panel de apariencia con vista previa giratoria. Es solo estética: el abrigo del inventario manda sobre la armadura.
import * as THREE from 'three';
import * as M from '../models.js';
import { SLOTS, sanitizeLook, packLook } from '/shared/look.js';

export function createWardrobe(S, send, apply) {
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const panel = el('div', { id: 'wardrobe', className: 'box hidden' });
  document.querySelector('#hud').append(panel);
  let renderer, scene, camera, doll, look, yaw = 0, drag = null, open = false;
  const names = new Map();

  function setup() {
    const canvas = el('canvas', { title: 'Arrastrá para girar' });
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setSize(380, 760, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight('#ffe6c0', 2.4); sun.position.set(-2, 3, -3);
    const rim = new THREE.DirectionalLight('#a8c8ff', 1.0); rim.position.set(3, 2, 2);
    scene.add(new THREE.HemisphereLight('#e4eeff', '#6e5c46', 1.5), sun, rim);
    camera = new THREE.PerspectiveCamera(30, 0.5, 0.1, 20);
    canvas.onpointerdown = e => { drag = e.clientX; canvas.setPointerCapture(e.pointerId); };
    canvas.onpointermove = e => { if (drag != null) { yaw += (e.clientX - drag) * 0.015; drag = e.clientX; } };
    canvas.onpointerup = () => (drag = null);
    const rows = SLOTS.filter(([k]) => k !== 'sex').map(([key, title, options]) => {
      const name = el('span');
      names.set(key, () => (name.textContent = options[look[key]]));
      const step = d => el('button', { textContent: d < 0 ? '◀' : '▶', ariaLabel: `${title} ${d < 0 ? 'anterior' : 'siguiente'}`, onclick: e => {
        e.target.blur();
        look[key] = (look[key] + d + options.length) % options.length;
        refresh();
        apply({ ...look });
        send({ t: 'look', look });
      } });
      const row = el('div', { className: 'slot' }, el('b', { textContent: title }), step(-1), name, step(1));
      row.dataset.slot = key;
      return row;
    });
    panel.append(canvas, el('div', { className: 'slots' }, ...rows, el('button', { textContent: 'Cerrar [U]', onclick: close })));
  }
  function refresh() {
    for (const f of names.values()) f();
    M.setEquipment(doll, { look: packLook(look), armor: S.me?.armor ?? null });
  }
  function close() { open = false; panel.classList.add('hidden'); }
  return {
    close,
    get open() { return open; },
    turn(a) { yaw = a; },
    toggle() {
      if (open) return close();
      if (!S.me) return;
      if (!renderer) setup();
      document.exitPointerLock?.();
      look = sanitizeLook(S.me.look);
      if (!doll || doll.userData.color !== S.color) {
        if (doll) scene.remove(doll);
        doll = M.humanoid(S.color, look);
        scene.add(doll);
      }
      refresh();
      yaw = 0.35;
      open = true;
      panel.classList.remove('hidden');
    },
    update(dt) {
      if (!open) return;
      M.animateHumanoid(doll, M.ANIM.IDLE, performance.now() / 1000, dt, { speed: 0 });
      doll.rotation.y = 0;
      camera.position.set(Math.sin(yaw) * 4.1, 1.15, -Math.cos(yaw) * 4.1);
      camera.lookAt(0, 0.94, 0);
      renderer.render(scene, camera);
    },
  };
}
