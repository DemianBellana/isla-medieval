// El pueblo de la plaza: iglesia de piedra, casas y un carro.
import * as THREE from 'three';
import { TOWN, DOCKS, height } from '/shared/world.js';
import { mat, mesh, texture, boxG, cylG, coneG, HD } from './models.js';
import { buildChurch } from './church.js';
import { buildBankBuilding } from './bank-building.js';

const tiled = (name, color, spread, pattern, rx, ry) => {
  const t = texture(name, color, spread, pattern).clone(); t.repeat.set(rx, ry); t.needsUpdate = true;
  return mat('#ffffff', { map: t });
};
function gable(w, h, d) {                     // techo a dos aguas
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2);
  return g;
}
export function buildTown(scene) {
  const stone = tiled('ashlar', [158, 148, 130], 30, 'brick', 4, 3), plaster = tiled('plaster', [196, 180, 152], 22, '', 2, 1);
  const roof = tiled('tiles', [104, 68, 56], 34, 'brick', .5, .5), wood = tiled('beam', [88, 62, 42], 26, 'plank', 1, 1);
  const glass = mat('#1d2430', { roughness: .25, metalness: .4 });

  for (const [x, z, w, d, h] of TOWN.casas) {
    const g = new THREE.Group(); g.position.set(x, height(x, z), z); scene.add(g);
    mesh(boxG(w, h * .62, d), plaster, 0, h * .31, 0, g);
    mesh(boxG(w + .1, .8, d + .1), stone, 0, .4, 0, g);
    mesh(gable(w + .9, h * .55, d + .5), roof, 0, h * .62, 0, g);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(boxG(.22, h * .62, .22), wood, sx * w / 2, h * .31, sz * d / 2, g);
    const face = z > 0 ? -1 : 1;
    mesh(boxG(1.1, 2, .12), wood, 0, 1, face * (d / 2 + .02), g);
    for (const sx of [-1, 1]) { mesh(boxG(1, 1, .14), wood, sx * w * .3, 2, face * d / 2, g); mesh(boxG(.8, .8, .18), glass, sx * w * .3, 2, face * d / 2, g); }
    mesh(boxG(.7, 1.8, .7), stone, w * .25, h, 0, g);
  }

  // Iglesia medieval principal + Banco Real Medieval (ambos 100% transitables)
  const churchCtrl = buildChurch(scene);
  const bankCtrl = buildBankBuilding(scene);

  const [cx, cz] = TOWN.carro, cart = new THREE.Group();
  cart.position.set(cx, height(cx, cz) + .15, cz); scene.add(cart);
  mesh(boxG(2, .8, 4), wood, 0, 1.1, 0, cart);
  for (const s of [-1, 1]) for (const wz of [-1.4, 1.4]) { mesh(cylG(.75, .75, .18, 14), wood, s * 1.15, .6, wz, cart).rotation.z = Math.PI / 2; mesh(boxG(.1, 1.8, .1), wood, s * .95, 2.2, wz, cart); }
  const canvasCloth = tiled('canvas', [190, 172, 140], 24, '', 2, 2);
  mesh(new THREE.CylinderGeometry(1.15, 1.15, 3.4, 14, 1, true, Math.PI / 2, Math.PI), mat('#ffffff', { map: canvasCloth.map, side: THREE.DoubleSide }), 0, 2.7, 0, cart).rotation.set(-Math.PI / 2, 0, 0);
  for (const [bx, bz] of [[-.4, 2.6], [.6, 2.9]]) mesh(cylG(.4, .4, .9, 12), wood, bx, .35, bz, cart);

  // Muelle público del Puerto del Este (pasarela + plataforma en T sobre pilotes)
  const dockPlank = tiled('dockplank', [126, 88, 52], 24, 'plank', 4, 2);
  const darkPost = tiled('dockpost', [76, 52, 32], 26, 'bark', 1, 2);
  const ropeM = mat('#c8a86a');
  const ironM = mat('#3e434a', { roughness: .55, metalness: .6 });
  const dock = new THREE.Group();
  scene.add(dock);
  for (const d of DOCKS) {
    const W = d.hx * 2, D = d.hz * 2;
    // Cubierta principal de tablones y vigas laterales
    mesh(boxG(W, .22, D), dockPlank, d.x, d.y - .11, d.z, dock);
    mesh(boxG(W + .16, .16, .18), darkPost, d.x, d.y - .22, d.z - d.hz + .1, dock);
    mesh(boxG(W + .16, .16, .18), darkPost, d.x, d.y - .22, d.z + d.hz - .1, dock);
    // Pilotes hincados hasta el fondo del agua
    const stepX = Math.max(2.5, W / Math.max(2, Math.round(W / 3.5)));
    const stepZ = Math.max(2.5, D / Math.max(1, Math.round(D / 3.5)));
    for (let px = d.x - d.hx + .4; px <= d.x + d.hx - .3; px += stepX) {
      for (let pz = d.z - d.hz + .35; pz <= d.z + d.hz - .3; pz += stepZ) {
        mesh(cylG(.18, .22, 5.2, 8), darkPost, px, d.y - 2.6, pz, dock);
      }
    }
  }
  // Bolardos de amarre con cuerda y postes con faroles en la cabecera del muelle (x=117)
  for (const [bx, bz] of [[95, -1.85], [103, -1.85], [103, 1.85], [116.6, -6.5], [116.6, -2.5], [116.6, 2.5], [116.6, 6.5]]) {
    mesh(cylG(.17, .20, .85, 8), darkPost, bx, 1.32, bz, dock);
    mesh(cylG(.21, .21, .16, 8), ropeM, bx, 1.45, bz, dock);
  }
  // Dos faroles de puerto iluminando el muelle
  for (const lz of [-6.4, 6.4]) {
    mesh(cylG(.11, .14, 3.0, 7), darkPost, 112.4, 2.45, lz, dock);
    mesh(boxG(.9, .12, .12), darkPost, 112.8, 3.85, lz, dock);
    mesh(boxG(.30, .42, .30), ironM, 113.15, 3.55, lz, dock);
    mesh(boxG(.22, .28, .22), mat('#ffcf66', { emissive: '#ff9626' }), 113.15, 3.55, lz, dock);
    if (HD) { const pl = new THREE.PointLight('#ffbb55', 4.5, 18, 1.6); pl.position.set(113.15, 3.5, lz); dock.add(pl); }
  }
  // Cajas y barriles decorativos en una esquina del muelle (sin estorbar el paso ni el amarre)
  mesh(boxG(.85, .75, .85), wood, 113.0, 1.32, -5.2, dock);
  mesh(boxG(.65, .60, .65), wood, 113.85, 1.25, -5.4, dock);
  mesh(cylG(.36, .38, .85, 10), darkPost, 113.2, 1.37, 5.2, dock);
  mesh(cylG(.34, .36, .80, 10), wood, 113.95, 1.35, 5.5, dock);
  return { church: churchCtrl, bank: bankCtrl };
}
