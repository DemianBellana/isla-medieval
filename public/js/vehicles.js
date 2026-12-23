// Low-poly PS1 3D models for all 8 navigable boats & the craftable pull-cart.
import * as THREE from 'three';
import { BOATS } from '/shared/data.js';
import { mat, mesh, texture, boxG, cylG, coneG, HD } from './models.js';

const plankMat = () => mat('#ffffff', { map: texture('boat_wood', [138, 94, 54], 26, 'plank') });
const darkWood = () => mat('#ffffff', { map: texture('boat_dark', [86, 56, 32], 24, 'bark') });
const sailMat = (tint = '#ece4d0') => mat(tint, { side: THREE.DoubleSide, map: texture('sail_cloth', [236, 228, 208], 16) });
const ropeMat = () => mat('#b89a64');
const ironMat = () => mat('#68707a');
const netMat = () => mat('#c8be9c', { wireframe: true });

let pirateFlagTex = null;
function pirateFlagMat() {
  if (!pirateFlagTex) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 32;
    const g = cv.getContext('2d');
    g.fillStyle = '#18181c'; g.fillRect(0, 0, 32, 32);
    g.fillStyle = '#ece6d8';
    g.fillRect(11, 7, 10, 9); g.fillRect(13, 16, 6, 3);
    g.fillStyle = '#18181c'; g.fillRect(13, 10, 2, 2); g.fillRect(17, 10, 2, 2);
    g.fillStyle = '#ece6d8';
    for (let i = 0; i < 16; i++) { g.fillRect(8 + i, 19 + (i >> 2), 2, 2); g.fillRect(22 - i, 19 + (i >> 2), 2, 2); }
    pirateFlagTex = new THREE.CanvasTexture(cv);
    pirateFlagTex.magFilter = pirateFlagTex.minFilter = THREE.NearestFilter;
    pirateFlagTex.colorSpace = THREE.SRGBColorSpace;
  }
  return mat('#ffffff', { map: pirateFlagTex, side: THREE.DoubleSide });
}

// Sculpted low-poly tapered hull (bow facing -Z, stern at +Z)
function buildHullGeo(len, wid, depth, deckY) {
  const hl = len * 0.5, hw = wid * 0.5;
  const sections = [
    { z: -hl,       wTop: 0.06,      wBot: 0.02,      yTop: deckY + 0.32, yBot: 0.05 }, // bow tip
    { z: -hl * 0.62,wTop: hw * 0.80, wBot: hw * 0.45, yTop: deckY + 0.22, yBot: -depth * 0.55 },
    { z: 0,         wTop: hw,        wBot: hw * 0.66, yTop: deckY + 0.16, yBot: -depth * 0.65 },
    { z: hl * 0.65, wTop: hw * 0.90, wBot: hw * 0.56, yTop: deckY + 0.20, yBot: -depth * 0.50 },
    { z: hl,        wTop: hw * 0.68, wBot: hw * 0.42, yTop: deckY + 0.28, yBot: -depth * 0.20 }, // stern transom
  ];
  const pos = [], uv = [], idx = [];
  // 5-point cross-section per station: port gunwale -> port chine -> keel -> stbd chine -> stbd gunwale
  for (let s = 0; s < sections.length; s++) {
    const k = sections[s], v = s / (sections.length - 1);
    const pts = [
      [-k.wTop, k.yTop, k.z, 0.0],
      [-k.wBot, k.yBot, k.z, 0.25],
      [0,       k.yBot - 0.08, k.z, 0.5],
      [k.wBot,  k.yBot, k.z, 0.75],
      [k.wTop,  k.yTop, k.z, 1.0],
    ];
    for (const [x, y, z, u] of pts) { pos.push(x, y, z); uv.push(u, v); }
  }
  for (let s = 0; s < sections.length - 1; s++) {
    const a = s * 5, b = (s + 1) * 5;
    for (let i = 0; i < 4; i++) {
      idx.push(a + i, b + i, b + i + 1, a + i, b + i + 1, a + i + 1);
    }
  }
  // Stern cap
  const st = (sections.length - 1) * 5;
  idx.push(st, st + 1, st + 2, st, st + 2, st + 3, st, st + 3, st + 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function addHelm(parent, x, y, z) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  mesh(boxG(.14, .75, .14), darkWood(), 0, .38, 0, g);
  const wheel = new THREE.Group(); wheel.position.set(0, .72, -.12);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.28, .035, 5, 10), darkWood());
  wheel.add(rim);
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Mesh(cylG(.02, .02, .68, 5), darkWood());
    sp.rotation.z = (i * Math.PI) / 4;
    wheel.add(sp);
  }
  g.add(wheel);
  parent.add(g);
  return wheel;
}

function addSailMast(parent, x, y, z, h, sailW, sailH, tint) {
  mesh(cylG(.07, .11, h, 7), darkWood(), x, y + h * 0.5, z, parent);
  mesh(cylG(.045, .045, sailW + .3, 6), darkWood(), x, y + h * 0.78, z - .08, parent).rotation.z = Math.PI / 2;
  const sailPivot = new THREE.Group();
  sailPivot.position.set(x, y + h * 0.78, z - .10);
  const geo = new THREE.PlaneGeometry(sailW, sailH, 4, 4);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const ny = (p.getY(i) / sailH) + 0.5;
    p.setZ(i, -Math.sin(ny * Math.PI) * 0.36); // wind belly!
  }
  geo.computeVertexNormals();
  const sMesh = new THREE.Mesh(geo, sailMat(tint));
  sMesh.position.y = -sailH * 0.5;
  sMesh.castShadow = HD;
  sailPivot.add(sMesh);
  parent.add(sailPivot);
  return sailPivot;
}

export function buildBoatMesh(type, isNpc = false) {
  const spec = BOATS[type] ?? BOATS.balsa;
  const g = new THREE.Group();
  const root = new THREE.Group();
  g.add(root);

  const W = plankMat(), D = darkWood(), R = ropeMat(), I = ironMat();
  const sails = [], oars = [];
  let wheel = null;

  if (type === 'balsa') {
    // Balsa primitiva de troncos atados con cuerdas
    for (let i = -3; i <= 3; i++) {
      const log = mesh(cylG(.16, .17, spec.len, 7), i % 2 ? D : W, i * .30, .14, 0, root);
      log.rotation.x = Math.PI / 2;
    }
    for (const z of [-1.05, 0, 1.05]) mesh(boxG(spec.wid + .06, .08, .12), R, 0, .31, z, root);
    mesh(boxG(.7, .42, .6), W, -.45, .52, .65, root); // caja de carga
    const paddle = mesh(cylG(.03, .03, 1.6, 5), D, .75, .45, .8, root); paddle.rotation.set(.4, 0, .3);
    oars.push(paddle);
  } else if (type === 'canoa') {
    const hull = new THREE.Mesh(buildHullGeo(spec.len, spec.wid, .55, spec.deckY), D);
    hull.material.side = THREE.DoubleSide; hull.castShadow = hull.receiveShadow = HD;
    root.add(hull);
    for (const z of [-.7, .6]) mesh(boxG(spec.wid * .78, .07, .28), W, 0, .30, z, root);
    const pad = mesh(cylG(.028, .028, 1.65, 5), W, .55, .42, .2, root); pad.rotation.set(.2, 0, .45);
    oars.push(pad);
  } else {
    // Casco esculpido + cubierta plana caminable
    const hullDepth = Math.max(.65, spec.draft * 0.85);
    const hull = new THREE.Mesh(buildHullGeo(spec.len, spec.wid, hullDepth, spec.deckY), type === 'mercante' || type === 'velero_grande' ? D : W);
    hull.material.side = THREE.DoubleSide; hull.castShadow = hull.receiveShadow = HD;
    root.add(hull);

    // Cubierta principal (deck)
    mesh(boxG(spec.wid * .84, .12, spec.len * .76), W, 0, spec.deckY - .04, spec.len * .03, root);
    // Borda lateral (gunwales)
    for (const side of [-1, 1]) {
      mesh(boxG(.12, .26, spec.len * .76), D, side * (spec.wid * .44), spec.deckY + .14, spec.len * .03, root);
    }

    if (type === 'bote') {
      for (const z of [-.9, .15, 1.1]) mesh(boxG(spec.wid * .78, .08, .30), D, 0, spec.deckY + .08, z, root);
      for (const side of [-1, 1]) {
        const oar = new THREE.Group(); oar.position.set(side * (spec.wid * .46), spec.deckY + .20, .1);
        const shaft = mesh(cylG(.028, .028, 2.0, 5), D, side * .75, -.15, 0, oar); shaft.rotation.z = side * 1.25;
        mesh(boxG(.34, .03, .14), W, side * 1.55, -.42, 0, oar);
        root.add(oar); oars.push(oar);
      }
    } else if (type === 'pesquero') {
      // Cabina timonera abierta hacia proa + pluma con red de pesca + barriles
      mesh(boxG(1.5, 1.45, 1.25), D, 0, spec.deckY + .72, 1.75, root);
      mesh(boxG(1.65, .12, 1.4), W, 0, spec.deckY + 1.48, 1.75, root);
      wheel = addHelm(root, 0, spec.deckY, .45);
      // Pluma y red
      mesh(cylG(.06, .08, 3.2, 6), D, -.55, spec.deckY + 1.6, -.9, root);
      const boom = mesh(cylG(.04, .05, 2.2, 6), D, .35, spec.deckY + 2.2, -.9, root); boom.rotation.z = -1.1;
      mesh(new THREE.ConeGeometry(.65, 1.4, 6, 3, true), netMat(), 1.25, spec.deckY + 1.1, -.9, root).name = 'deckNet';
      for (const x of [-.65, .65]) mesh(cylG(.28, .30, .62, 7), D, x, spec.deckY + .32, -1.7, root);
    } else if (type === 'velero_chico') {
      wheel = addHelm(root, 0, spec.deckY, 1.75);
      sails.push(addSailMast(root, 0, spec.deckY, -.35, 5.0, 2.8, 2.9, isNpc ? '#2c282a' : '#f0e8d4'));
      if (isNpc) mesh(new THREE.PlaneGeometry(.9, .6), pirateFlagMat(), 0, spec.deckY + 4.7, -.35, root);
    } else if (type === 'velero_grande') {
      // Alcázar trasero + 2 mástiles + cofa
      mesh(boxG(spec.wid * .82, .65, 2.5), D, 0, spec.deckY + .32, 3.1, root);
      wheel = addHelm(root, 0, spec.deckY + .64, 2.5);
      sails.push(addSailMast(root, 0, spec.deckY, -1.6, 6.8, 3.6, 3.6, '#f2ead6'));
      sails.push(addSailMast(root, 0, spec.deckY, 1.0, 5.8, 3.0, 3.0, '#eae0c8'));
      mesh(cylG(.36, .30, .42, 8), D, 0, spec.deckY + 5.7, -1.6, root); // cofa
    } else if (type === 'mercante') {
      // Gran casco panzón con camarote y bodega llena de cajas/barriles
      mesh(boxG(spec.wid * .86, 1.25, 2.6), D, 0, spec.deckY + .62, 3.5, root);
      mesh(boxG(spec.wid * .90, .14, 2.7), W, 0, spec.deckY + 1.28, 3.5, root);
      wheel = addHelm(root, 0, spec.deckY + 1.32, 2.65);
      sails.push(addSailMast(root, 0, spec.deckY, -1.4, 7.2, 4.2, 3.8, '#eadcc0'));
      sails.push(addSailMast(root, 0, spec.deckY, 1.2, 6.2, 3.4, 3.2, '#e4d4b4'));
      // Cajas y barriles de mercadería en cubierta
      mesh(boxG(.9, .7, .9), W, -1.0, spec.deckY + .36, -.2, root);
      mesh(boxG(.8, .6, .8), D, 1.0, spec.deckY + .32, -.1, root);
      mesh(cylG(.32, .34, .72, 7), D, -.95, spec.deckY + .36, -2.5, root);
      mesh(cylG(.32, .34, .72, 7), W, .95, spec.deckY + .36, -2.5, root);
    } else if (type === 'transporte') {
      // Barco ancho con corral de madera para animales + rampa de carga + vela
      wheel = addHelm(root, 0, spec.deckY, 3.0);
      sails.push(addSailMast(root, 0, spec.deckY, -2.2, 6.2, 3.8, 3.2, '#e6e0cc'));
      // Corral en cubierta
      for (const side of [-1, 1]) {
        for (const z of [-1.2, 0, 1.2]) mesh(boxG(.12, .95, .12), D, side * 1.45, spec.deckY + .48, z, root);
        mesh(boxG(.08, .12, 2.6), W, side * 1.45, spec.deckY + .85, 0, root);
      }
      mesh(boxG(2.2, .10, 1.2), W, 0, spec.deckY + .25, -4.3, root).rotation.x = .32; // rampa proa
    }

    // Ancla metálica colgando en proa
    mesh(boxG(.14, .48, .14), I, spec.wid * .38, spec.deckY - .05, -spec.len * .30, root);
  }

  g.userData = { root, type, sails, oars, wheel, isNpc };
  return g;
}

// Radio exterior exacto de la rueda (toro 0.42 + tubo 0.055) y distancia de agarre
export const CART_WHEEL_R = 0.475;
export const CART_FOLLOW_WALK = 1.62;
export const CART_FOLLOW_MOUNT = 2.95;

// Low-poly PS1 wooden pull-cart with exact ground-flush wheels, chassis, tapered ergonomic handles & rest legs
export function buildCartMesh() {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  const body = new THREE.Group();
  body.rotation.order = 'YXZ';
  g.add(body);

  const W = plankMat(), D = darkWood(), I = ironMat();
  const axleY = CART_WHEEL_R; // 0.475 m → la banda exterior apoya a ras exacto de y = 0

  // Caja de carga (cama, chasis inferior y laterales con listones — conserva el diseño original)
  mesh(boxG(1.12, .10, 1.55), W, 0, .62, 0, body);
  for (const s of [-1, 1]) {
    mesh(boxG(.08, .54, 1.55), D, s * .54, .92, 0, body);
    // Tacos de sujeción entre la caja y el eje metálico (evita que las ruedas parezcan sueltas)
    mesh(boxG(.12, .16, .24), D, s * .44, .54, .05, body);
    // Patas delanteras de apoyo (base a 0.08 m: apoyan al estacionar y despegan al levantar las varas)
    mesh(boxG(.07, .50, .07), D, s * .38, .33, -.64, body);
    // Varas ergonómicas inclinadas desde el bastidor (±0.42, 0.64, -0.70) pasando por el agarre (±0.32, 0.88, -1.62)
    const shaft = new THREE.Group();
    shaft.position.set(s * .365, .765, -1.26);
    shaft.rotation.set(0.225, s * 0.088, 0);
    mesh(boxG(.065, .065, 1.18), D, 0, 0, 0, shaft);
    // Empuñadura redondeada de madera/cuero que envuelve exactamente las manos del personaje
    const grip = mesh(cylG(.040, .040, .34, 6), mat('#5a3c22'), 0, 0.004, -.46, shaft);
    grip.rotation.x = Math.PI / 2;
    body.add(shaft);
  }
  // Travesaño frontal de refuerzo entre varas
  mesh(boxG(.78, .06, .06), D, 0, .68, -.92, body);
  mesh(boxG(1.12, .54, .08), D, 0, .92, .75, body);   // tabla trasera
  mesh(boxG(1.12, .42, .08), W, 0, .86, -.75, body);  // tabla delantera

  // Eje metálico continuo alineado exactamente con los cubos de ambas ruedas
  mesh(cylG(.05, .05, 1.48, 6), I, 0, axleY, .05, body).rotation.z = Math.PI / 2;

  // Ruedas con rayos montadas sobre el eje (apoyan en y = 0 sin flotar ni hundirse)
  const wheels = [];
  for (const s of [-1, 1]) {
    const w = new THREE.Group();
    w.position.set(s * .68, axleY, .05);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.42, .055, 6, 12), D);
    rim.rotation.y = Math.PI / 2;
    w.add(rim);
    const hub = mesh(cylG(.085, .085, .13, 6), I, 0, 0, 0, w);
    hub.rotation.z = Math.PI / 2;
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(boxG(.04, .80, .05), W);
      sp.rotation.x = (i * Math.PI) / 4;
      w.add(sp);
    }
    body.add(w);
    wheels.push(w);
  }

  // Bultos de carga visibles según peso cargado
  const load = new THREE.Group();
  mesh(boxG(.45, .36, .52), mat('#c2a062'), -.22, .84, .25, load);
  mesh(boxG(.46, .34, .48), mat('#9e8250'), .22, .83, -.18, load);
  mesh(cylG(.11, .11, .95, 6), D, -.18, .96, -.25, load).rotation.x = Math.PI / 2;
  load.visible = false;
  body.add(load);

  g.userData = { body, wheels, load, wheelRot: 0, lastX: null, lastZ: null, pitch: -0.14, roll: 0, susp: 0, speed: 0 };
  return g;
}
