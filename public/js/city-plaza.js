// Plaza Central y Fuente Medieval esculpida con agua realista (ondas, cáusticas, chorros parabólicos y salpicaduras).
import * as THREE from 'three';
import { height } from '/shared/world.js';
import { HD, mat, mesh, texture, boxG, cylG, coneG } from './models.js';
import { mergeStaticMeshes } from './perf-utils.js';

function makeWaterSurfaceTex() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const ctx = cv.getContext('2d');
  // Gradiente radial con profundidad central y borde claro junto a la piedra
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 126);
  grad.addColorStop(0, '#1e5b78');
  grad.addColorStop(0.55, '#2f7da0');
  grad.addColorStop(0.86, '#58a8c4');
  grad.addColorStop(1, '#98d2e2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Anillos de ondas concéntricas y cáusticas sutiles
  ctx.strokeStyle = 'rgba(225, 246, 255, 0.24)';
  for (let r = 24; r < 124; r += 16) {
    ctx.lineWidth = r % 32 === 0 ? 2.2 : 1.1;
    ctx.beginPath(); ctx.arc(128, 128, r, 0, Math.PI * 2); ctx.stroke();
  }
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2;
    const dist = 28 + (i * 23) % 88;
    ctx.fillStyle = 'rgba(235, 250, 255, 0.16)';
    ctx.beginPath();
    ctx.ellipse(128 + Math.cos(a) * dist, 128 + Math.sin(a) * dist, 9, 3.5, a + 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeJetFlowTex() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 128;
  const ctx = cv.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 64, 0);
  g.addColorStop(0, 'rgba(180,228,246,0.25)');
  g.addColorStop(0.5, 'rgba(240,252,255,0.92)');
  g.addColorStop(1, 'rgba(180,228,246,0.25)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 128);
  // Estrías de agua cayendo
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (let i = 0; i < 18; i++) {
    ctx.fillRect((i * 19) % 56 + 4, (i * 29) % 110, 4, 18);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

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
  const stoneMat = mat('#ffffff', { map: trimTex, roughness: 0.86 });
  const darkStone = mat('#726c62', { roughness: 0.9 });
  const wetStone = mat('#4e524e', { roughness: 0.55 });
  const woodMat = mat('#ffffff', { map: texture('plazaWood', [106, 72, 44], 24, 'plank'), roughness: 0.85 });
  const ironMat = mat('#32363c', { roughness: 0.5, metalness: 0.65 });
  const bronzeMat = mat('#8f703d', { roughness: 0.34, metalness: 0.74 });
  const lanternGlow = mat('#ffd27d', { emissive: '#ff9a2e', emissiveIntensity: 0.15, roughness: 0.3 });

  // Pavimento circular adoquinado (r = 10.6m) + bordillo de piedra segmentado + medallón central
  mesh(cylG(10.6, 10.8, 0.14, 32), cobbleMat, 0, 0.05, 0, root);
  mesh(cylG(4.4, 4.5, 0.16, 16), darkStone, 0, 0.06, 0, root);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const kerb = mesh(boxG(1.38, 0.22, 0.42), stoneMat, Math.cos(a) * 10.65, 0.11, Math.sin(a) * 10.65, root);
    kerb.rotation.y = -a + Math.PI / 2;
  }

  // ---- FUENTE MEDIEVAL ESCULPIDA EN 2 NIVELES CON AGUA REALISTA ----
  const f = new THREE.Group();
  root.add(f);
  // Escalón octogonal base + fondo profundo húmedo visible bajo el agua
  mesh(cylG(2.58, 2.75, 0.24, 8), darkStone, 0, 0.14, 0, f);
  mesh(cylG(1.96, 1.96, 0.14, 16), wetStone, 0, 0.32, 0, f);
  // Parapeto exterior hueco (8 muros + moldura superior)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const wall = mesh(boxG(1.88, 0.80, 0.36), stoneMat, Math.cos(a) * 2.08, 0.64, Math.sin(a) * 2.08, f);
    wall.rotation.y = -a + Math.PI / 2;
    const cap = mesh(boxG(1.98, 0.13, 0.48), darkStone, Math.cos(a) * 2.08, 1.07, Math.sin(a) * 2.08, f);
    cap.rotation.y = -a + Math.PI / 2;
  }

  // Superficie de agua subdividida con ondas dinámicas, transparencia y reflejo
  const waterTex = makeWaterSurfaceTex();
  const waterMat = new THREE.MeshStandardMaterial({
    map: waterTex,
    color: '#cceeff',
    transparent: true,
    opacity: 0.78,
    roughness: 0.12,
    metalness: 0.28,
  });
  const waterGeo = new THREE.RingGeometry(0.36, 1.96, 28, 6);
  waterGeo.rotateX(-Math.PI / 2);
  const waterBaseY = new Float32Array(waterGeo.attributes.position.count);
  for (let i = 0; i < waterBaseY.length; i++) waterBaseY[i] = waterGeo.attributes.position.getY(i);
  const waterSurface = new THREE.Mesh(waterGeo, waterMat);
  waterSurface.position.set(0, 0.88, 0);
  waterSurface.receiveShadow = HD;
  f.add(waterSurface);

  // Pedestal central tallado + pila superior + remate de bronce
  mesh(cylG(0.42, 0.58, 1.58, 10), stoneMat, 0, 1.06, 0, f);
  mesh(cylG(1.12, 0.56, 0.36, 12), stoneMat, 0, 1.90, 0, f);
  mesh(cylG(0.96, 0.96, 0.08, 16), waterMat, 0, 2.05, 0, f);
  mesh(cylG(0.24, 0.34, 0.74, 10), stoneMat, 0, 2.40, 0, f);
  mesh(coneG(0.26, 0.42, 10), bronzeMat, 0, 2.92, 0, f);

  // 4 chorros parabólicos curvos desde la pila superior + 4 arcos del surtidor superior
  const jetTex = makeJetFlowTex();
  const jetMat = new THREE.MeshStandardMaterial({
    map: jetTex,
    color: '#e8f7ff',
    transparent: true,
    opacity: 0.78,
    roughness: 0.18,
    side: THREE.DoubleSide,
  });
  const splashRingMat = new THREE.MeshStandardMaterial({
    color: '#e6f6ff',
    transparent: true,
    opacity: 0.55,
    roughness: 0.25,
    side: THREE.DoubleSide,
  });
  const splashRings = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    // Arco parabólico pila superior -> espejo principal
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(ca * 0.96, 2.04, sa * 0.96),
      new THREE.Vector3(ca * 1.38, 1.72, sa * 1.38),
      new THREE.Vector3(ca * 1.48, 0.88, sa * 1.48)
    );
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.042, 6, false), jetMat);
    f.add(tube);
    // Arco fino desde el remate de bronce -> pila superior
    const topCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(ca * 0.14, 2.86, sa * 0.14),
      new THREE.Vector3(ca * 0.52, 2.74, sa * 0.52),
      new THREE.Vector3(ca * 0.68, 2.06, sa * 0.68)
    );
    f.add(new THREE.Mesh(new THREE.TubeGeometry(topCurve, 10, 0.025, 5, false), jetMat));

    // Dos anillos concéntricos de ondas/espuma por cada punto de caída
    for (let k = 0; k < 2; k++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.18, 14), splashRingMat.clone());
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(ca * 1.48, 0.90, sa * 1.48);
      f.add(ring);
      splashRings.push({ mesh: ring, phase: i * 0.6 + k * 0.5 });
    }
  }
  // 24 gotas de salpicadura instanciadas (1 solo draw call)
  const dropGeo = new THREE.SphereGeometry(0.032, 5, 5);
  const dropMat = new THREE.MeshStandardMaterial({ color: '#eefaff', transparent: true, opacity: 0.72, roughness: 0.15 });
  const dropsInst = new THREE.InstancedMesh(dropGeo, dropMat, 24);
  f.add(dropsInst);
  const dropDummy = new THREE.Object3D();

  // ---- 4 BANCOS MEDIEVALES DE MADERA EN LAS DIAGONALES (r = 7.6m) ----
  const benchAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  for (const a of benchAngles) {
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

  // ---- 4 JARDINERAS DE PIEDRA CON ARBUSTOS Y FLORES (r = 9.6m) ----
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

  // ---- 4 FAROLES MEDIEVALES DE HIERRO FORJADO ----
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

  const skipDynamic = [waterSurface, dropsInst, ...splashRings.map(sr => sr.mesh)];
  mergeStaticMeshes(root, { skip: skipDynamic, castShadowMinRadius: 0.5 });

  return {
    group: root,
    update(t, dayMix) {
      const night = Math.max(0, Math.min(1, 1 - dayMix * 1.35));
      lanternGlow.emissiveIntensity = 0.14 + night * 1.65;

      // Movimiento circular suave + ondulaciones reales en la superficie del agua
      waterSurface.rotation.y = t * 0.14;
      jetTex.offset.x = -(t * 2.2) % 1;
      const pos = waterGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vz = pos.getZ(i);
        const r = Math.hypot(vx, vz);
        const wave = Math.sin(r * 7.5 - t * 4.2) * 0.016 + Math.cos(vx * 3.8 + vz * 3.8 + t * 2.8) * 0.008;
        pos.setY(i, waterBaseY[i] + wave);
      }
      pos.needsUpdate = true;

      // Anillos de salpicadura expandiéndose y desvaneciéndose sin saltos
      for (const sr of splashRings) {
        const cyc = (t * 0.85 + sr.phase) % 1;
        const sc = 0.55 + cyc * 1.95;
        sr.mesh.scale.set(sc, sc, 1);
        sr.mesh.material.opacity = (1 - cyc) * 0.62;
      }

      // 24 gotas de salpicadura en arcos continuos alrededor de los 4 puntos de impacto
      for (let i = 0; i < 24; i++) {
        const jetIdx = i % 4;
        const a = (jetIdx / 4) * Math.PI * 2;
        const subA = a + ((i * 1.7) % 1 - 0.5) * 2.4;
        const cyc = (t * 1.85 + i * 0.17) % 1;
        const spread = 0.06 + cyc * 0.28;
        const dx = Math.cos(a) * 1.48 + Math.cos(subA) * spread;
        const dz = Math.sin(a) * 1.48 + Math.sin(subA) * spread;
        const dy = 0.90 + Math.sin(cyc * Math.PI) * 0.24;
        dropDummy.position.set(dx, dy, dz);
        dropDummy.scale.setScalar(1 - cyc * 0.55);
        dropDummy.updateMatrix();
        dropsInst.setMatrixAt(i, dropDummy.matrix);
      }
      dropsInst.instanceMatrix.needsUpdate = true;

      const flicker = 0.93 + 0.07 * Math.sin(t * 6.1);
      for (const pl of plazaLights) {
        pl.visible = night > 0.05;
        pl.intensity = night * 5.0 * flicker;
      }
    },
  };
}
