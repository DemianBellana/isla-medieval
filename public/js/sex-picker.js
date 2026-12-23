// Vista previa 3D giratoria de ambos personajes en la creación
import * as THREE from 'three';
import * as M from './models.js';
import { DEFAULT_LOOK } from '/shared/look.js';

export function createSexPicker() {
  const api = { sex: 0 };
  const buttons = [...document.querySelectorAll('#sexpick button')];
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(120, 190, false);
  const cam = new THREE.PerspectiveCamera(30, 120 / 190, .1, 10);
  cam.position.set(0, .95, -3.8); cam.lookAt(0, .9, 0);
  const views = buttons.map((button, sex) => {
    const scene = new THREE.Scene(), sun = new THREE.DirectionalLight('#fff0d8', 1.8);
    sun.position.set(1, 2, -2); scene.add(new THREE.HemisphereLight('#dfe8ff', '#4a3a2a', 1.5), sun);
    const look = { ...DEFAULT_LOOK, sex };
    const body = M.humanoid('#b5533c', look);
    M.setEquipment(body, { look });
    scene.add(body);
    button.onclick = () => { api.sex = sex; buttons.forEach((b, i) => b.classList.toggle('on', i === sex)); };
    return { scene, body, ctx: button.querySelector('canvas').getContext('2d') };
  });
  const color = document.querySelector('#ccolor');
  color.addEventListener('input', () => views.forEach(v => M.setEquipment(v.body, { color: color.value })));
  let last = 0;
  (function frame(now) {
    requestAnimationFrame(frame);
    if (now - last < 66 || !buttons[0].offsetParent) return;
    last = now;
    for (const v of views) {
      v.body.rotation.y = Math.sin(now / 1400) * .7;
      renderer.render(v.scene, cam);
      v.ctx.clearRect(0, 0, 120, 190); v.ctx.drawImage(renderer.domElement, 0, 0, 120, 190);
    }
  })(0);
  return api;
}
