// Plaza Central y Fuente Medieval esculpida — bancos, jardineras con flores y faroles de hierro forjado.
import * as THREE from 'three';
import { height } from '/shared/world.js';
import { HD, mat, mesh, texture, boxG, cylG, coneG } from './models.js';

export function buildCentralPlaza(scene) {
  const root = new THREE.Group();
  root.name = 'centralPlaza';
  const y0 = height(0, 0);
  root.position.set(0, y0, 0);
  scene.add(root);

  const cobbleTex = texture('plazaCobble', [152, 138, 118], 34, 'brick').clone();
  cobbleTex.repeat.set(8, 8); cobbleTex.needsUpdate = true;
  const cobbleMat = mat('#ffffff', { map: cobbleTex, roughness: 0.92 });

  const trimTex = texture('plazaTrim', [124, 116, 104], 26, 'brick').clone();
  trimTex.repeat.set(4, 2); trimTex.needsUpdate = true;
  const stoneMat = mat('#ffffff', { map: trimTex, roughness: 0.88 });
  const darkStone = mat('#7c756b', { roughness: 0.9 });
  const woodMat = mat('#ffffff', { map: texture('plazaWood', [106, 72, 44], 24, 'plank'), roughness: 0.85 });
  const ironMat = mat('#32363c', { roughness: 0.5, metalness: 0.65 });
  const bronzeMat = mat('#8f703d', { roughness: 0.36, metalness: 0.72 });
  const waterMat = mat('#3c88b8', { transparent: true, opacity: 0.82, roughness: 0.14, metalness: 0.25 });
  const foamMat = mat('#cfe8f8', { transparent: true, opacity: 0.72, roughness: 0.25 });
  const lanternGlow = mat('#ffd27d', { emissive: '#ff9a2e', emissiveIntensity: 0.15, roughness: 0.3 });

  // Pavimento circular adoquinado (r = 10.6m) + bordillo de piedra segmentado + medallón central
  mesh(cylG(10.6, 10.8, 0.14, 32), cobbleMat, 0, 0.05, 0, root);
  mesh(cylG(4.4, 4.5, 0.16, 16), darkStone, 0, 0.06, 0, root);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const kerb = mesh(boxG(1.38, 0.22, 0.42), stoneMat, Math.cos(a) * 10.65, 0.11, Math.sin(a) * 10.65, root);
    kerb.rotation.y = -a + Math.PI / 2;
  }

  // ---- FUENTE MEDIEVAL ESCULPIDA EN 2 NIVELES (colisión FOUNTAIN_BOX 4.6x4.6) ----
  const f = new THREE.Group();
  root.add(f);
  // Escalón octogonal base
  mesh(cylG(2.55, 2.7, 0.22, 8), darkStone, 0, 0.14, 0, f);
  // Parapeto exterior hueco (8 muros de piedra formando pila octogonal)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const wall = mesh(boxG(1.86, 0.78, 0.36), stoneMat, Math.cos(a) * 2.08, 0.62, Math.sin(a) * 2.08, f);
    wall.rotation.y = -a + Math.PI / 2;
    const cap = mesh(boxG(1.94, 0.12, 0.46), darkStone, Math.cos(a) * 2.08, 1.04, Math.sin(a) * 2.08, f);
    cap.rotation.y = -a + Math.PI / 2;
  }
  // Espejo de agua principal
  const waterDisc = mesh(cylG(1.94, 1.94, 0.12, 16), waterMat, 0, 0.84, 0, f);
  // Pedestal central tallado + pila superior + remate de bronce
  mesh(cylG(0.42, 0.56, 1.55, 8), stoneMat, 0, 1.05, 0, f);
  mesh(cylG(1.05, 0.55, 0.34, 8), stoneMat, 0, 1.88, 0, f);
  mesh(cylG(0.92, 0.92, 0.08, 12), waterMat, 0, 2.02, 0, f);
  mesh(cylG(0.24, 0.32, 0.72, 8), stoneMat, 0, 2.38, 0, f);
  mesh(coneG(0.26, 0.42, 8), bronzeMat, 0, 2.9, 0, f);
  // 4 chorros de agua cayendo desde la pila superior + anillo de espuma animado
  const waterJets = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const jet = mesh(cylG(0.035, 0.06, 1.15, 6), foamMat, Math.cos(a) * 0.98, 1.44, Math.sin(a) * 0.98, f);
    jet.rotation.z = -Math.cos(a) * 0.22;
    jet.rotation.x = Math.sin(a) * 0.22;
    waterJets.push(jet);
    const splash = mesh(cylG(0.18, 0.24, 0.06, 8), foamMat, Math.cos(a) * 1.18, 0.91, Math.sin(a) * 1.18, f);
    waterJets.push(splash);
  }

  // ---- 4 BANCOS MEDIEVALES DE MADERA EN LAS DIAGONALES (r = 7.2m, lejos de spawn (0,4) y Aldric (3.8,5.4)) ----
  const benchAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  for (const a of benchAngles) {
    // Evitar acercarse a Aldric (3.8, 5.4 -> ángulo ~0.95 rad): desplazamos ligeramente si hace falta
    const bx = Math.cos(a) * 7.6, bz = Math.sin(a) * 7.6;
    const bg = new THREE.Group();
    bg.position.set(bx, 0.12, bz);
    bg.rotation.y = -a - Math.PI / 2;
    root.add(bg);
    mesh(boxG(2.1, 0.1, 0.56), woodMat, 0, 0.48, 0, bg);
    mesh(boxG(2.1, 0.42, 0.09), woodMat, 0, 0.78, -0.24, bg);
    for (const sx of [-0.82, 0.82]) {
      mesh(boxG(0.14, 0.48, 0.52), stoneMat, sx, 0.24, 0, bg);
      mesh(boxG(0.1, 0.48, 0.1), ironMat, sx, 0.72, -0.24, bg);
    }
  }

  // ---- 4 JARDINERAS DE PIEDRA CON ARBUSTOS Y FLORES EN EL BORDE DIAGONAL (r = 9.5m) ----
  const leafMat = mat('#3e6e2e', { roughness: 0.85 });
  const flowerCols = [mat('#d94b43'), mat('#e5bd42'), mat('#c97ab8'), mat('#f2ead2')];
  for (let i = 0; i < 4; i++) {
    const a = benchAngles[i];
    const px = Math.cos(a) * 9.6, pz = Math.sin(a) * 9.6;
    const pg = new THREE.Group();
    pg.position.set(px, 0.12, pz);
    pg.rotation.y = -a;
    root.add(pg);
    mesh(boxG(1.15, 0.48, 2.05), stoneMat, 0, 0.24, 0, pg);
    mesh(boxG(0.95, 0.08, 1.85), mat('#5c432c'), 0, 0.46, 0, pg);
    for (let k = -1; k <= 1; k++) {
      mesh(cylG(0.22, 0.28, 0.34, 7), leafMat, (k % 2) * 0.1, 0.62, k * 0.56, pg);
      mesh(cylG(0.08, 0.08, 0.1, 6), flowerCols[(i + k + 4) % 4], 0.12, 0.82, k * 0.56 + 0.08, pg);
      mesh(cylG(0.07, 0.07, 0.09, 6), flowerCols[(i + k + 5) % 4], -0.1, 0.8, k * 0.56 - 0.1, pg);
    }
  }

  // ---- 4 FAROLES MEDIEVALES DE HIERRO FORJADO EN LOS ACCESOS DE LA PLAZA ----
  const lampCoords = [[-7.2, -7.2], [7.2, -7.2], [-7.2, 7.2], [7.2, 7.2]];
  const plazaLights = [];
  for (let i = 0; i < lampCoords.length; i++) {
    const [lx, lz] = lampCoords[i];
    const lg = new THREE.Group();
    lg.position.set(lx, 0.12, lz);
    root.add(lg);
    mesh(cylG(0.24, 0.3, 0.45, 6), stoneMat, 0, 0.22, 0, lg);
    mesh(cylG(0.09, 0.12, 3.35, 7), ironMat, 0, 2.05, 0, lg);
    mesh(boxG(0.55, 0.09, 0.09), ironMat, 0.22, 3.62, 0, lg);
    mesh(boxG(0.32, 0.44, 0.32), ironMat, 0.42, 3.34, 0, lg);
    mesh(boxG(0.22, 0.3, 0.22), lanternGlow, 0.42, 3.34, 0, lg);
    mesh(coneG(0.24, 0.22, 4), ironMat, 0.42, 3.66, 0, lg);
    if (HD && i < 2) {
      const pl = new THREE.PointLight('#ffbb55', 0, 20, 1.6);
      pl.position.set(lx + 0.42, y0 + 3.4, lz);
      pl.visible = false;
      scene.add(pl);
      plazaLights.push(pl);
    }
  }

  return {
    group: root,
    update(t, dayMix) {
      const night = Math.max(0, Math.min(1, 1 - dayMix * 1.35));
      lanternGlow.emissiveIntensity = 0.14 + night * 1.65;
      waterDisc.position.y = 0.84 + Math.sin(t * 2.4) * 0.015;
      for (let i = 0; i < waterJets.length; i++) {
        const s = 0.88 + 0.14 * Math.sin(t * 6.5 + i * 1.3);
        waterJets[i].scale.set(s, 1, s);
      }
      const flicker = 0.93 + 0.07 * Math.sin(t * 6.1);
      for (const pl of plazaLights) {
        pl.visible = night > 0.05;
        pl.intensity = night * 5.0 * flicker;
      }
    },
  };
}
