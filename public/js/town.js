// El pueblo de la plaza: iglesia de piedra, casas y un carro.
import * as THREE from 'three';
import { TOWN, DOCKS, height } from '/shared/world.js';
import { mat, mesh, texture, boxG, cylG, coneG, HD } from './models.js';
import { buildChurch } from './church.js';
import { buildBankBuilding } from './bank-building.js';
import { buildCityMarket } from './city-market.js';
import { buildCentralPlaza } from './city-plaza.js';
import { buildCityRoads } from './city-roads.js';
import { buildCityProps } from './city-props.js';
import { mergeStaticMeshes } from './perf-utils.js';

const tiled = (name, color, spread, pattern, rx, ry) => {
  const t = texture(name, color, spread, pattern).clone(); t.repeat.set(rx, ry); t.needsUpdate = true;
  return mat('#ffffff', { map: t });
};
function gable(w, h, d) {                     // techo a dos aguas
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2);
  return g;
}

const HOUSE_STYLES = [
  { plaster: [204, 186, 154], roof: [122, 66, 50], shutter: '#4d6640', balcony: false, stoneWall: false }, // Casa NE (Tomás)
  { plaster: [192, 178, 158], roof: [76, 74, 82],  shutter: '#5b3b28', balcony: true,  stoneWall: false }, // Casa E (2 plantas)
  { plaster: [212, 192, 160], roof: [108, 72, 48], shutter: '#3e5468', balcony: false, stoneWall: false }, // Casa SE (Bruno)
  { plaster: [164, 154, 138], roof: [82, 68, 62],  shutter: '#5a3228', balcony: false, stoneWall: true  }, // Casa NW (Borin - piedra)
  { plaster: [200, 182, 148], roof: [118, 74, 52], shutter: '#4c5c3e', balcony: false, stoneWall: false }, // Casa W
  { plaster: [216, 198, 164], roof: [128, 76, 54], shutter: '#6e472c', balcony: true,  stoneWall: false }, // Casa SW (Clara - 2 plantas)
];

export function buildTown(scene) {
  const stone = tiled('ashlar', [150, 140, 124], 30, 'brick', 4, 3);
  const darkStone = tiled('ashlarDark', [118, 110, 98], 26, 'brick', 3, 2);
  const wood = tiled('beam', [84, 58, 38], 26, 'plank', 1, 1);
  const iron = mat('#34383e', { roughness: 0.5, metalness: 0.65 });
  const warmWindowMat = mat('#2a303c', { emissive: '#ffae48', emissiveIntensity: 0.05, roughness: 0.25, metalness: 0.35 });
  const houseLanternMat = mat('#ffd27d', { emissive: '#ff9628', emissiveIntensity: 0.12, roughness: 0.3 });

  const townRoot = new THREE.Group();
  townRoot.name = 'townStatic';
  scene.add(townRoot);
  const dockLights = [];

  TOWN.casas.forEach(([x, z, w, d, h], idx) => {
    const st = HOUSE_STYLES[idx % HOUSE_STYLES.length];
    const wallMat = st.stoneWall ? stone : tiled(`plaster_${idx}`, st.plaster, 20, '', 2, 1);
    const roofMat = tiled(`tiles_${idx}`, st.roof, 30, 'brick', 0.55, 0.55);
    const shutterMat = mat(st.shutter, { roughness: 0.85 });

    const g = new THREE.Group(); g.position.set(x, height(x, z), z); townRoot.add(g);
    const wallH = h * 0.64;
    // Cuerpo principal + zócalo de piedra robusto
    mesh(boxG(w, wallH, d), wallMat, 0, wallH / 2, 0, g);
    mesh(boxG(w + 0.16, 0.92, d + 0.16), darkStone, 0, 0.46, 0, g);
    // Techo a dos aguas con alero más marcado y cumbrera de madera
    mesh(gable(w + 1.15, h * 0.56, d + 0.8), roofMat, 0, wallH, 0, g);
    mesh(boxG(0.24, 0.24, d + 0.9), wood, 0, wallH + h * 0.56 - 0.05, 0, g);

    // Entramado medieval (half-timbered): esquinas, viga media y traviesas verticales
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(boxG(0.24, wallH, 0.24), wood, sx * w / 2, wallH / 2, sz * d / 2, g);
    mesh(boxG(w + 0.12, 0.18, d + 0.12), wood, 0, wallH - 0.08, 0, g);
    mesh(boxG(w + 0.1, 0.16, d + 0.1), wood, 0, wallH * 0.56, 0, g);

    const face = z > 0 ? -1 : 1;
    // Puerta medieval con escalón de piedra, marco y alero pequeño
    mesh(boxG(1.55, 0.2, 0.7), darkStone, 0, 0.1, face * (d / 2 + 0.3), g);
    mesh(boxG(1.26, 2.18, 0.18), wood, 0, 1.12, face * (d / 2 + 0.03), g);
    mesh(boxG(1.02, 1.98, 0.22), mat('#5c3d24', { roughness: 0.88 }), 0, 1.06, face * (d / 2 + 0.04), g);
    mesh(boxG(1.6, 0.14, 0.65), roofMat, 0, 2.32, face * (d / 2 + 0.28), g);
    // Farol cálido junto a la puerta
    mesh(boxG(0.1, 0.1, 0.36), iron, 0.82, 2.05, face * (d / 2 + 0.18), g);
    mesh(boxG(0.2, 0.28, 0.2), iron, 0.82, 1.88, face * (d / 2 + 0.32), g);
    mesh(boxG(0.13, 0.2, 0.13), houseLanternMat, 0.82, 1.88, face * (d / 2 + 0.32), g);

    // Ventanas frontales con marco, cruceta y postigos abiertos (iluminan de noche)
    for (const sx of [-1, 1]) {
      const wx = sx * w * 0.31, wz = face * (d / 2 + 0.02);
      mesh(boxG(1.06, 1.08, 0.14), wood, wx, 2.02, wz, g);
      mesh(boxG(0.84, 0.86, 0.18), warmWindowMat, wx, 2.02, wz, g);
      mesh(boxG(0.84, 0.06, 0.2), wood, wx, 2.02, wz, g);
      mesh(boxG(0.06, 0.86, 0.2), wood, wx, 2.02, wz, g);
      mesh(boxG(0.36, 0.96, 0.08), shutterMat, wx - 0.66, 2.02, wz + face * 0.03, g);
      mesh(boxG(0.36, 0.96, 0.08), shutterMat, wx + 0.66, 2.02, wz + face * 0.03, g);
    }
    // Ventanas laterales
    for (const sx of [-1, 1]) {
      const sideX = sx * (w / 2 + 0.02);
      mesh(boxG(0.14, 0.96, 0.96), wood, sideX, 2.0, 0, g);
      mesh(boxG(0.18, 0.76, 0.76), warmWindowMat, sideX, 2.0, 0, g);
    }

    // Balcón medieval con baranda en casas altas (h >= 5.8)
    if (st.balcony) {
      const by = wallH - 0.55;
      mesh(boxG(3.2, 0.14, 1.15), wood, 0, by, face * (d / 2 + 0.52), g);
      mesh(boxG(3.2, 0.1, 0.1), wood, 0, by + 0.82, face * (d / 2 + 1.04), g);
      for (const bx of [-1.45, -0.5, 0.5, 1.45]) mesh(boxG(0.1, 0.82, 0.1), wood, bx, by + 0.42, face * (d / 2 + 1.04), g);
      mesh(boxG(0.95, 1.15, 0.16), warmWindowMat, 0, by + 0.68, face * (d / 2 + 0.02), g);
    }

    // Chimenea de piedra con remate escalonado
    mesh(boxG(0.76, 2.0, 0.76), darkStone, w * 0.26, h * 0.98, -face * d * 0.15, g);
    mesh(boxG(0.94, 0.2, 0.94), stone, w * 0.26, h * 0.98 + 1.02, -face * d * 0.15, g);
  });

  // Red de calles adoquinadas y caminos secundarios + Plaza + Iglesia + Banco + Gran Mercado
  const roadsCtrl = buildCityRoads(scene);
  const plazaCtrl = buildCentralPlaza(scene);
  const churchCtrl = buildChurch(scene);
  const bankCtrl = buildBankBuilding(scene);
  const marketCtrl = buildCityMarket(scene);
  const propsCtrl = buildCityProps(scene);

  const [cx, cz] = TOWN.carro, cart = new THREE.Group();
  cart.position.set(cx, height(cx, cz) + .15, cz); townRoot.add(cart);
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
  townRoot.add(dock);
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
    if (HD) { const pl = new THREE.PointLight('#ffbb55', 0, 18, 1.6); pl.position.set(113.15, 3.5, lz); pl.visible = false; dock.add(pl); dockLights.push(pl); }
  }
  // Cajas y barriles decorativos en una esquina del muelle (sin estorbar el paso ni el amarre)
  mesh(boxG(.85, .75, .85), wood, 113.0, 1.32, -5.2, dock);
  mesh(boxG(.65, .60, .65), wood, 113.85, 1.25, -5.4, dock);
  mesh(cylG(.36, .38, .85, 10), darkPost, 113.2, 1.37, 5.2, dock);
  mesh(cylG(.34, .36, .80, 10), wood, 113.95, 1.35, 5.5, dock);
  mergeStaticMeshes(townRoot, { castShadowMinRadius: 0.55 });

  return {
    plaza: plazaCtrl,
    church: churchCtrl,
    bank: bankCtrl,
    market: marketCtrl,
    roads: roadsCtrl,
    update(t, dt, dayMix, playerPos = null) {
      const distPlaza = playerPos ? Math.hypot(playerPos.x, playerPos.z) : 0;
      const night = Math.max(0, Math.min(1, 1 - dayMix * 1.35));
      warmWindowMat.emissiveIntensity = 0.04 + night * 1.15;
      houseLanternMat.emissiveIntensity = 0.12 + night * 1.5;
      if (dockLights.length) {
        const nearDock = !playerPos || Math.hypot(playerPos.x - 112, playerPos.z) < 42;
        for (const pl of dockLights) { pl.visible = nearDock && night > 0.05; pl.intensity = night * 4.5; }
      }
      if (distPlaza < 50) plazaCtrl?.update(t, dayMix);
      if (distPlaza < 65) marketCtrl?.update(t, dayMix);
      propsCtrl?.update(t, dt, dayMix, distPlaza);
    },
  };
}
