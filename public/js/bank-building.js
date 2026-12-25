// Banco Real Medieval de Isla Primitiva — edificio independiente y 100% transitable en Plaza Sur [4, 39].
// Incluye mostrador de atención, bóveda con rejas y cajas fuertes, estanterías con libros contables,
// mesas administrativas, iluminación cálida con velas y antorchas, y puestos de guardia en la entrada.
import * as THREE from 'three';
import { TOWN, height } from '/shared/world.js';
import { mat, mesh, texture, boxG, cylG, coneG, HD } from './models.js';
import { mergeStaticMeshes } from './perf-utils.js';

const tiled = (name, color, spread, pattern, rx, ry) => {
  const t = texture(name, color, spread, pattern).clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return mat('#ffffff', { map: t });
};

export function buildBankBuilding(scene) {
  const [cx, cz, W, D] = TOWN.banco; // [4, 39, 14, 10]
  const y0 = height(cx, cz);
  const root = new THREE.Group();
  root.name = 'medieval-bank';
  root.position.set(cx, y0, cz);
  scene.add(root);

  const stoneOut = tiled('bk_stone', [146, 140, 128], 26, 'brick', 4, 2);
  const stoneIn = tiled('bk_stone_in', [132, 125, 114], 20, 'brick', 3, 2);
  const floorMat = tiled('bk_floor', [112, 104, 92], 24, 'brick', 5, 4);
  const roofMat = tiled('bk_roof', [72, 62, 58], 26, 'brick', 3, 2);
  const wood = tiled('bk_wood', [96, 66, 40], 24, 'plank', 2, 1);
  const darkWood = tiled('bk_dwood', [62, 40, 24], 22, 'bark', 1, 1);
  const gold = mat('#e2b64c', { roughness: 0.25, metalness: 0.82 });
  const iron = mat('#2e333a', { roughness: 0.45, metalness: 0.72 });
  const carpet = mat('#1f3b5c', { roughness: 0.85 });
  const parchment = mat('#e8dcb8', { roughness: 0.8 });
  const wax = mat('#f4ead0', { roughness: 0.65 });
  const flameMat = mat('#ffcf55', { emissive: '#ff8a18', emissiveIntensity: 2.0 });

  const H = 5.8;
  const WT = 0.65;
  const flames = [];
  const warmLights = [];

  // Piso interior y alfombra real azul-dorado hacia el mostrador (alturas separadas sin z-fighting)
  mesh(boxG(W - 0.3, 0.12, D - 0.3), floorMat, 0, 0.06, 0, root);
  mesh(boxG(2.86, 0.024, 5.42), gold, 0, 0.132, -2.1, root);
  mesh(boxG(2.58, 0.024, 5.18), carpet, 0, 0.158, -2.1, root);

  // 4 muros perimetrales sólidos con entrada norte ABIERTA (x = -1.6..1.6 local => 2.4..5.6 mundo, z = -D/2 = -5)
  mesh(boxG(W, H, WT), stoneOut, 0, H / 2, D / 2 - WT / 2, root);           // muro sur
  mesh(boxG(WT, H, D), stoneOut, -W / 2 + WT / 2, H / 2, 0, root);          // muro oeste
  mesh(boxG(WT, H, D), stoneOut, W / 2 - WT / 2, H / 2, 0, root);           // muro este
  mesh(boxG(5.4, H, WT), stoneOut, -4.3, H / 2, -D / 2 + WT / 2, root);     // muro norte izq
  mesh(boxG(5.4, H, WT), stoneOut, 4.3, H / 2, -D / 2 + WT / 2, root);      // muro norte der
  mesh(boxG(3.4, H - 3.3, WT), stoneOut, 0, 3.3 + (H - 3.3) / 2, -D / 2 + WT / 2, root);

  // Fachada solemne: columnas de piedra, emblema de moneda de oro y puertas dobles abiertas
  for (const sx of [-1.75, 1.75, -5.8, 5.8]) {
    mesh(cylG(0.32, 0.36, H, 10), stoneIn, sx, H / 2, -D / 2 - 0.25, root);
  }
  mesh(boxG(4.4, 0.34, 0.9), stoneIn, 0, 3.45, -D / 2 + 0.1, root);
  // Escudo/moneda dorada del Banco Real sobre el portal
  const coinSign = mesh(cylG(0.88, 0.88, 0.18, 20), gold, 0, 4.65, -D / 2 - 0.08, root);
  coinSign.rotation.x = Math.PI / 2;
  mesh(boxG(0.22, 0.95, 0.22), darkWood, 0, 4.65, -D / 2 - 0.12, root);

  for (const s of [-1, 1]) {
    const leaf = mesh(boxG(1.3, 3.2, 0.14), darkWood, s * 2.05, 1.66, -D / 2 + 0.85, root);
    leaf.rotation.y = -s * 1.15;
    mesh(boxG(1.2, 0.12, 0.18), iron, s * 2.05, 2.35, -D / 2 + 0.85, root).rotation.y = -s * 1.15;
    mesh(boxG(1.2, 0.12, 0.18), iron, s * 2.05, 0.90, -D / 2 + 0.85, root).rotation.y = -s * 1.15;
  }

  // Dos puestos de guardia flanqueando la entrada (armadura/alabarda/escudo decorativo de seguridad)
  for (const sx of [-2.8, 2.8]) {
    mesh(boxG(0.9, 0.18, 0.9), stoneIn, sx, 0.09, -D / 2 - 0.85, root);
    mesh(cylG(0.05, 0.05, 2.35, 6), darkWood, sx, 1.28, -D / 2 - 0.85, root);
    mesh(boxG(0.32, 0.42, 0.06), iron, sx + (sx > 0 ? -0.14 : 0.14), 2.18, -D / 2 - 0.85, root);
    mesh(boxG(0.62, 0.84, 0.06), gold, sx, 1.15, -D / 2 - 0.56, root);
    mesh(boxG(0.50, 0.72, 0.08), carpet, sx, 1.15, -D / 2 - 0.62, root);
  }

  // Techo a dos aguas con vigas de roble visibles por dentro
  const slope = Math.atan2(3.1, W / 2 + 0.6);
  const sLen = Math.hypot(3.1, W / 2 + 0.6) + 0.25;
  for (const s of [-1, 1]) {
    const pOut = mesh(boxG(sLen, 0.24, D + 1.0), roofMat, s * (W / 4 + 0.15), H + 1.5, 0, root);
    pOut.rotation.z = -s * slope;
    const pIn = mesh(boxG(sLen - 0.3, 0.14, D - 0.4), wood, s * (W / 4 + 0.15), H + 1.32, 0, root);
    pIn.rotation.z = -s * slope;
  }
  const gableGeo = (() => {
    const sh = new THREE.Shape();
    sh.moveTo(-W / 2, 0); sh.lineTo(W / 2, 0); sh.lineTo(0, 3.1); sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: WT, bevelEnabled: false });
  })();
  mesh(gableGeo, stoneOut, 0, H, -D / 2, root);
  mesh(gableGeo, stoneOut, 0, H, D / 2 - WT, root);
  for (const bz of [-3.2, 0, 3.2]) mesh(boxG(W - 1.0, 0.30, 0.30), darkWood, 0, H - 0.28, bz, root);

  // ---- MOSTRADOR DE ATENCIÓN CON REJA DE LATÓN, LIBRO CONTABLE Y BALANZA DE ORO (z = +0.2 local => 39.2 mundo) ----
  mesh(boxG(5.8, 1.05, 0.85), wood, 0, 0.62, 0.2, root);
  mesh(boxG(6.0, 0.12, 0.98), darkWood, 0, 1.18, 0.2, root);
  // Barrotes de seguridad de hierro/latón a los costados del mostrador (dejando ventanilla central libre)
  for (const gx of [-2.6, -2.2, -1.8, -1.4, 1.4, 1.8, 2.2, 2.6]) {
    mesh(cylG(0.03, 0.03, 1.1, 6), gold, gx, 1.76, 0.2, root);
  }
  mesh(boxG(5.9, 0.08, 0.10), darkWood, 0, 2.32, 0.2, root);
  // Libro mayor abierto + pilas de monedas + balanza de oro sobre el mostrador
  mesh(boxG(0.62, 0.08, 0.44), parchment, 0.0, 1.28, 0.16, root);
  mesh(boxG(0.66, 0.05, 0.48), mat('#6b1f1c'), 0.0, 1.25, 0.16, root);
  mesh(cylG(0.09, 0.09, 0.16, 10), gold, -0.85, 1.32, 0.2, root);
  mesh(cylG(0.08, 0.08, 0.11, 10), gold, -0.66, 1.29, 0.26, root);
  mesh(cylG(0.03, 0.04, 0.42, 6), gold, 0.85, 1.45, 0.2, root);
  mesh(boxG(0.46, 0.03, 0.03), gold, 0.85, 1.64, 0.2, root);

  // ---- BÓVEDA DE SEGURIDAD, REJAS DE HIERRO, COFRES Y CAJAS FUERTES (pared sur, detrás del banquero) ----
  mesh(boxG(4.4, 3.2, 0.25), iron, 0, 1.70, 3.88, root);
  mesh(boxG(4.65, 0.18, 0.34), stoneIn, 0, 3.35, 3.85, root);
  for (const vx of [-1.85, -1.35, -0.85, 0.85, 1.35, 1.85]) {
    mesh(cylG(0.045, 0.045, 3.1, 6), mat('#4b525c', { roughness: 0.35, metalness: 0.85 }), vx, 1.68, 3.70, root);
  }
  mesh(cylG(0.48, 0.48, 0.16, 14), gold, 0, 1.75, 3.72, root).rotation.x = Math.PI / 2;
  mesh(boxG(0.75, 0.09, 0.12), darkWood, 0, 1.75, 3.63, root);
  mesh(boxG(0.09, 0.75, 0.12), darkWood, 0, 1.75, 3.63, root);
  for (const sx of [-4.6, -3.2, 3.2, 4.6]) {
    // Cajas fuertes y cofres de hierro y roble reforzados con bandas doradas
    mesh(boxG(1.05, 0.72, 0.75), darkWood, sx, 0.48, 3.7, root);
    mesh(boxG(1.08, 0.12, 0.78), iron, sx, 0.78, 3.7, root);
    mesh(boxG(0.18, 0.22, 0.06), gold, sx, 0.62, 3.31, root);
  }

  // ---- ESTANTERÍAS DE LIBROS CONTABLES Y MESAS DE ADMINISTRACIÓN (muros este y oeste) ----
  for (const s of [-1, 1]) {
    const bx = s * (W / 2 - 0.95);
    // Estantería alta con tomos de cuentas
    mesh(boxG(0.55, 2.6, 2.6), darkWood, bx, 1.42, -1.5, root);
    const bookCols = ['#7b2622', '#26446b', '#4d5c28', '#7d5b24'];
    for (let sh = 0; sh < 3; sh++) {
      for (let b = 0; b < 5; b++) {
        mesh(boxG(0.36, 0.36, 0.14), mat(bookCols[(sh + b) % bookCols.length]), bx - s * 0.08, 0.78 + sh * 0.68, -2.4 + b * 0.44, root);
      }
    }
    // Mesa administrativa con pergamino y silla
    mesh(boxG(1.3, 0.10, 1.8), wood, bx - s * 0.65, 0.88, 1.8, root);
    for (const lz of [1.1, 2.5]) mesh(boxG(0.12, 0.82, 0.12), darkWood, bx - s * 1.15, 0.45, lz, root);
    mesh(boxG(0.50, 0.05, 0.65), parchment, bx - s * 0.65, 0.96, 1.75, root);
  }

  // ---- ILUMINACIÓN CÁLIDA INTERIOR (VELAS Y ANTORCHAS) ----
  const addCandle = (x, y, z) => {
    mesh(cylG(0.04, 0.048, 0.24, 7), wax, x, y + 0.12, z, root);
    const fl = mesh(coneG(0.034, 0.11, 6), flameMat, x, y + 0.29, z, root);
    flames.push(fl);
  };
  addCandle(-1.25, 1.24, 0.22);
  addCandle(1.25, 1.24, 0.22);
  for (const tz of [-2.4, 1.6]) for (const s of [-1, 1]) {
    const tx = s * (W / 2 - 0.85);
    mesh(boxG(0.28, 0.07, 0.07), iron, tx + s * 0.1, 2.65, tz, root);
    mesh(cylG(0.05, 0.04, 0.38, 7), darkWood, tx, 2.82, tz, root);
    flames.push(mesh(coneG(0.07, 0.22, 6), flameMat, tx, 3.08, tz, root));
  }
  if (HD) {
    const lMain = new THREE.PointLight('#ffbf6a', 4.2, 18, 1.5);
    lMain.position.set(0, 3.6, -0.8);
    const lVault = new THREE.PointLight('#ffaa4a', 2.8, 14, 1.6);
    lVault.position.set(0, 3.2, 2.8);
    root.add(lMain, lVault);
    warmLights.push(lMain, lVault);
  }

  mergeStaticMeshes(root, { skip: [...flames], castShadowMinRadius: 0.6 });

  return {
    root,
    update(t, dayMix = 1, playerPos = null) {
      const dist = playerPos ? Math.hypot(playerPos.x - cx, playerPos.z - cz) : 0;
      const nearLights = dist < 28;
      const boost = 1 + (1 - Math.max(0, Math.min(1, dayMix))) * 1.2;
      for (let i = 0; i < warmLights.length; i++) {
        warmLights[i].visible = nearLights;
        if (nearLights) warmLights[i].intensity = (i === 0 ? 4.0 : 2.6) * boost * (0.95 + Math.sin(t * 6.5 + i) * 0.05);
      }
      if (dist > 45) return;
      for (let i = 0; i < flames.length; i++) {
        flames[i].scale.set(1, 0.88 + Math.sin(t * 10 + i * 1.7) * 0.15, 1);
      }
    },
  };
}
