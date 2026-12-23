// Retrato del héroe: renderiza el modelo real del jugador y refleja su estado
import * as THREE from 'three';
import * as M from './models.js';
import { SICK } from '/shared/data.js';

export function createPortrait() {
  const root = document.createElement('div'); root.id = 'hero';
  root.innerHTML = '<div id="warn"></div><div id="face"><canvas></canvas><b></b><span></span></div>';
  document.querySelector('#hud').append(root);
  const side = document.createElement('div'); side.id = 'heroside';
  side.append(document.querySelector('#bars'), document.querySelector('#buffs')); // mismos elementos, junto al retrato
  root.append(side);
  const box = root.querySelector('#face'), canvas = box.querySelector('canvas'), label = box.querySelector('span'), warn = root.querySelector('#warn');
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setSize(134, 155, false);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 90 / 104, .05, 5);
  const sun = new THREE.DirectionalLight('#fff0d8', 1.8); sun.position.set(.6, 1, -1);
  scene.add(new THREE.HemisphereLight('#dfe8ff', '#4a3a2a', 1.4), sun);
  let body = null, key = '', color = '#b5533c', mood = 'normal', last = 0, hp = null, prev = null;
  const fx = c => { box.classList.remove(c); void box.offsetWidth; box.classList.add(c); };
  const at = new THREE.Vector3();

  function set(m) {
    color = m.color ?? color;
    const k = JSON.stringify([color, m.look, m.armor, m.gear]);
    if (k === key) return;
    key = k;
    if (body) scene.remove(body);
    body = M.humanoid(color, m.look);
    M.setEquipment(body, { armor: m.armor ?? null, gear: m.gear ?? null, look: m.look });
    scene.add(body);
  }

  // [condición, ánimo, texto, aviso] en orden de gravedad
  function status(s) {
    const rules = [
      [s.hp / s.maxHp < .3, 'herido', 'Herido', '🩸 Estás en peligro'],
      [!!s.sick, 'enfermo', SICK[s.sick], '🤒 Estás enfermo: descansá'],
      [s.temp < 5, 'frio', 'Helado', '❄️ Buscá abrigo o una fogata'],
      [s.thirst < 20, 'hambre', 'Sediento', '💧 Tenés mucha sed'],
      [s.hunger < 20, 'hambre', 'Hambriento', '🍖 Necesitás comer'],
      [s.energy / s.maxEnergy < .2, 'cansado', 'Agotado', '💤 Necesitás descansar'],
      [s.hunger < 40 || s.thirst < 40 || s.temp < 10, 'triste', 'Desanimado', ''],
      [s.hunger > 75 && s.thirst > 75 && s.hp / s.maxHp > .9, 'feliz', 'Contento', ''],
    ];
    const r = rules.find(x => x[0]) ?? [1, 'normal', 'Sereno', ''];
    if (hp != null && s.hp < hp - .5) fx('hit');
    else if (prev && prev !== r[2]) fx('changed');
    hp = s.hp; prev = r[2];
    if (s.level != null) box.querySelector('b').textContent = s.level;
    mood = r[1]; label.textContent = r[2]; warn.textContent = r[3];
    box.classList.toggle('alert', !!r[3]);
    canvas.style.filter = { herido: 'sepia(.5) hue-rotate(-30deg) saturate(2)', enfermo: 'saturate(.45) brightness(1.15) sepia(.3) hue-rotate(40deg)',
      frio: 'saturate(.6) hue-rotate(170deg) sepia(.25)', hambre: 'saturate(.5) brightness(.85)', cansado: 'brightness(.75)',
      triste: 'saturate(.7) brightness(.9)', feliz: 'saturate(1.2) brightness(1.1)' }[mood] ?? 'none';
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!body || now - last < 100 || !root.offsetParent) return; // ~10 fps
    last = now;
    const t = now / 1000, head = body.userData.head;
    // párpados y postura: no deforman el modelo
    head.lids.visible = mood === 'cansado' ? t % 3 < 1.4 : mood === 'herido' ? t % 2 < .5 : t % 4 < .15;
    head.group.rotation.x = { cansado: -.22, hambre: -.16, triste: -.2, enfermo: -.12, feliz: .08 }[mood] ?? 0;
    head.group.rotation.z = mood === 'frio' ? Math.sin(t * 45) * .025 : mood === 'enfermo' ? .1 : 0;
    scene.updateMatrixWorld(true);
    head.group.parent.getWorldPosition(at); at.y += .11;
    cam.position.set(at.x, at.y, at.z - .82); cam.lookAt(at);
    renderer.render(scene, cam);
  }
  requestAnimationFrame(frame);
  return { set, status };
}
