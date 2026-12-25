// Vida urbana, vegetación medieval, faroles de avenida, pozo, leñeras, tendederos y animales domésticos ambientales.
import * as THREE from 'three';
import { height } from '/shared/world.js';
import { HD, mat, mesh, texture, boxG, cylG, coneG } from './models.js';

export function buildCityProps(scene) {
  const root = new THREE.Group();
  root.name = 'cityProps';
  scene.add(root);

  const woodMat = mat('#ffffff', { map: texture('propWood', [96, 66, 40], 24, 'plank'), roughness: 0.88 });
  const barkMat = mat('#ffffff', { map: texture('propBark', [74, 52, 34], 26, 'bark'), roughness: 0.92 });
  const stoneMat = mat('#ffffff', { map: texture('propStone', [138, 130, 118], 26, 'brick'), roughness: 0.9 });
  const ironMat = mat('#32363c', { roughness: 0.5, metalness: 0.65 });
  const lampGlow = mat('#ffd27d', { emissive: '#ff982c', emissiveIntensity: 0.14, roughness: 0.3 });
  const foliageA = mat('#3f6b2e', { roughness: 0.88 });
  const foliageB = mat('#4f7c36', { roughness: 0.88 });
  const foliageC = mat('#2f5526', { roughness: 0.9 });
  const flowerMats = [mat('#d84a42'), mat('#e6be44'), mat('#b56fc2'), mat('#f2ebd6')];

  // ---- 1. FAROLES DE CALLE A LO LARGO DE LAS 4 AVENIDAS ----
  const streetLamps = [
    [-6.6, -15.5], [-0.4, -15.5], [-7.2, -26.5], [-0.8, -26.5], // Avenida Norte (hacia Iglesia)
    [0.6, 15.5], [6.8, 15.5], [1.2, 26.5], [7.2, 26.5],         // Avenida Sur (hacia Banco)
    [15.0, -3.6], [26.5, 3.6], [39.0, -3.6], [51.0, 3.6],       // Avenida Este (hacia Puerto)
    [-15.0, 3.6], [-26.5, -3.6], [-39.0, 3.6],                  // Avenida Oeste
  ];
  for (const [lx, lz] of streetLamps) {
    const lg = new THREE.Group();
    lg.position.set(lx, height(lx, lz), lz);
    root.add(lg);
    mesh(cylG(0.16, 0.22, 0.35, 6), stoneMat, 0, 0.17, 0, lg);
    mesh(cylG(0.08, 0.11, 3.1, 6), barkMat, 0, 1.8, 0, lg);
    mesh(boxG(0.5, 0.08, 0.08), ironMat, 0.22, 3.28, 0, lg);
    mesh(boxG(0.24, 0.34, 0.24), ironMat, 0.42, 3.04, 0, lg);
    mesh(boxG(0.16, 0.22, 0.16), lampGlow, 0.42, 3.04, 0, lg);
  }

  // ---- 2. POZO MEDIEVAL DE PIEDRA CON TECHO DE MADERA (zona residencial SO, libre de caminos) ----
  {
    const wx = -28.0, wz = 15.5;
    const wg = new THREE.Group();
    wg.position.set(wx, height(wx, wz), wz);
    root.add(wg);
    mesh(cylG(1.15, 1.25, 0.95, 10), stoneMat, 0, 0.47, 0, wg);
    mesh(cylG(0.92, 0.92, 0.1, 10), mat('#244a66', { roughness: 0.2 }), 0, 0.85, 0, wg);
    for (const sx of [-0.95, 0.95]) mesh(boxG(0.14, 1.8, 0.14), barkMat, sx, 1.65, 0, wg);
    mesh(cylG(0.07, 0.07, 1.9, 8), woodMat, 0, 1.75, 0, wg).rotation.z = Math.PI / 2;
    mesh(cylG(0.18, 0.14, 0.28, 8), woodMat, 0, 1.32, 0, wg);
    const roof = mesh(coneG(1.55, 0.95, 4), mat('#7a4b38', { roughness: 0.85 }), 0, 2.85, 0, wg);
    roof.rotation.y = Math.PI / 4;
  }

  // ---- 3. ÁRBOLES URBANOS VARIADOS (robles multicapa y cipreses en claros perimetrales, 0 bloqueos) ----
  const urbanTrees = [
    { x: -16.5, z: -28.0, type: 'oak', s: 1.15 },
    { x:  14.5, z: -29.5, type: 'oak', s: 1.1  },
    { x:  22.0, z: -27.5, type: 'cypress', s: 1.0 },
    { x: -21.0, z: -27.0, type: 'cypress', s: 1.05 },
    { x:  17.0, z:  28.5, type: 'oak', s: 1.12 },
    { x: -15.0, z:  31.5, type: 'oak', s: 1.08 },
    { x:  40.0, z: -12.0, type: 'oak', s: 1.2  },
    { x: -42.0, z:  -6.5, type: 'oak', s: 1.15 },
    { x:  37.5, z:  18.5, type: 'cypress', s: 1.0 },
    { x: -38.5, z:  21.0, type: 'oak', s: 1.1  },
    { x:  16.5, z:  38.5, type: 'cypress', s: 0.95 },
    { x: -12.5, z:  38.5, type: 'cypress', s: 0.95 },
  ];
  for (let i = 0; i < urbanTrees.length; i++) {
    const tr = urbanTrees[i];
    const tg = new THREE.Group();
    tg.position.set(tr.x, height(tr.x, tr.z), tr.z);
    tg.scale.setScalar(tr.s);
    root.add(tg);
    if (tr.type === 'cypress') {
      mesh(cylG(0.18, 0.26, 1.4, 7), barkMat, 0, 0.7, 0, tg);
      mesh(coneG(0.85, 3.6, 8), foliageC, 0, 3.0, 0, tg);
      mesh(coneG(0.62, 2.4, 8), foliageA, 0, 4.4, 0, tg);
    } else {
      mesh(cylG(0.28, 0.42, 2.5, 8), barkMat, 0, 1.25, 0, tg);
      const fMat = i % 2 === 0 ? foliageA : foliageB;
      mesh(cylG(1.35, 1.65, 1.5, 8), fMat, 0, 3.1, 0, tg);
      mesh(cylG(1.05, 1.35, 1.3, 8), foliageB, 0.65, 3.55, 0.45, tg);
      mesh(cylG(1.0, 1.28, 1.25, 8), foliageA, -0.62, 3.45, -0.38, tg);
      mesh(cylG(0.72, 1.02, 1.0, 7), foliageC, 0.1, 4.35, -0.1, tg);
    }
  }

  // ---- 4. ARBUSTOS Y FLORES DECORATIVAS JUNTO A CASAS, BANCO Y PLAZA ----
  const bushes = [
    [-11.5, -32.2], [3.5, -32.2], [-3.2, 33.4], [11.2, 33.4],
    [25.0, -14.2], [34.8, -14.2], [31.5, -0.8], [31.5, 8.8],
    [-27.5, -10.2], [-31.0, 6.2], [-21.8, 29.8], [22.2, 26.0],
  ];
  bushes.forEach(([bx, bz], i) => {
    const bg = new THREE.Group();
    bg.position.set(bx, height(bx, bz), bz);
    root.add(bg);
    mesh(cylG(0.45, 0.56, 0.58, 7), i % 2 ? foliageA : foliageB, 0, 0.29, 0, bg);
    mesh(cylG(0.32, 0.4, 0.42, 7), foliageC, 0.34, 0.21, 0.18, bg);
    mesh(cylG(0.08, 0.08, 0.1, 6), flowerMats[i % 4], 0.12, 0.62, 0.05, bg);
    mesh(cylG(0.07, 0.07, 0.09, 6), flowerMats[(i + 2) % 4], -0.18, 0.58, -0.1, bg);
  });

  // ---- 5. LEÑA APILADA, TENDEDEROS DE ROPA Y CERCAS RESIDENCIALES ----
  const woodPiles = [[34.8, -17.5], [-36.5, -14.0], [31.8, 25.5], [-30.6, 30.0]];
  for (const [px, pz] of woodPiles) {
    const pg = new THREE.Group();
    pg.position.set(px, height(px, pz), pz);
    root.add(pg);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3 - r; c++) {
        const log = mesh(cylG(0.11, 0.11, 1.1, 6), barkMat, (c - (2 - r) / 2) * 0.24, 0.12 + r * 0.19, 0, pg);
        log.rotation.x = Math.PI / 2;
      }
    }
  }
  // 2 tendederos de ropa medieval junto a casas residenciales
  const clothesLines = [[36.0, 10.2, 0], [-36.0, 15.2, 0.15]];
  const clothCols = [mat('#dcd2bc'), mat('#8c3838'), mat('#3f587a'), mat('#b89448')];
  for (const [cx, cz, yaw] of clothesLines) {
    const cg = new THREE.Group();
    cg.position.set(cx, height(cx, cz), cz);
    cg.rotation.y = yaw;
    root.add(cg);
    mesh(cylG(0.06, 0.07, 2.2, 6), barkMat, -1.7, 1.1, 0, cg);
    mesh(cylG(0.06, 0.07, 2.2, 6), barkMat, 1.7, 1.1, 0, cg);
    mesh(boxG(3.4, 0.03, 0.03), mat('#bfa87a'), 0, 2.02, 0, cg);
    for (let k = 0; k < 4; k++) {
      mesh(boxG(0.55, 0.72, 0.04), clothCols[k], -1.05 + k * 0.7, 1.62, 0, cg);
    }
  }

  // ---- 6. ANIMALES DOMÉSTICOS AMBIENTALES (gallinas, perros y gatos paseando con vida) ----
  const critters = [];
  const addCritter = (kind, x, z, radius, speed, phase) => {
    const g = new THREE.Group();
    g.position.set(x, height(x, z), z);
    root.add(g);
    if (kind === 'chicken') {
      const white = mat('#ede6d4'), comb = mat('#b82824'), beak = mat('#d99b26');
      mesh(boxG(0.24, 0.22, 0.34), white, 0, 0.22, 0, g);
      mesh(boxG(0.14, 0.15, 0.15), white, 0, 0.38, 0.16, g);
      mesh(boxG(0.05, 0.06, 0.09), comb, 0, 0.47, 0.18, g);
      mesh(coneG(0.035, 0.09, 4), beak, 0, 0.36, 0.27, g).rotation.x = Math.PI / 2;
    } else if (kind === 'dog') {
      const fur = mat('#8a5e3b'), dark = mat('#4e3420');
      mesh(boxG(0.32, 0.32, 0.72), fur, 0, 0.44, 0, g);
      mesh(boxG(0.24, 0.24, 0.28), fur, 0, 0.62, 0.38, g);
      mesh(boxG(0.12, 0.1, 0.14), dark, 0, 0.56, 0.54, g);
      for (const sx of [-0.1, 0.1]) for (const sz of [-0.24, 0.24]) mesh(boxG(0.08, 0.32, 0.08), dark, sx, 0.16, sz, g);
      const tail = mesh(boxG(0.06, 0.26, 0.06), fur, 0, 0.58, -0.38, g);
      tail.rotation.x = -0.5;
      g.userData.tail = tail;
    } else {
      const fur = mat('#b8844c');
      mesh(boxG(0.2, 0.2, 0.48), fur, 0, 0.26, 0, g);
      mesh(boxG(0.17, 0.17, 0.18), fur, 0, 0.38, 0.26, g);
      for (const sx of [-0.06, 0.06]) for (const sz of [-0.16, 0.16]) mesh(boxG(0.05, 0.18, 0.05), fur, sx, 0.09, sz, g);
      const tail = mesh(boxG(0.04, 0.28, 0.04), fur, 0, 0.4, -0.25, g);
      tail.rotation.x = -0.35;
      g.userData.tail = tail;
    }
    critters.push({ g, kind, cx: x, cz: z, radius, speed, phase });
  };
  // 5 gallinas junto al sector agrícola y Clara
  addCritter('chicken', -23.0, 17.5, 1.4, 0.75, 0.2);
  addCritter('chicken', -21.5, 19.2, 1.2, 0.82, 1.8);
  addCritter('chicken', -25.0, 18.0, 1.1, 0.68, 3.1);
  addCritter('chicken', -18.0, 18.5, 1.3, 0.72, 4.4);
  addCritter('chicken',  24.5, 16.8, 1.2, 0.70, 5.2);
  // 2 perros de ciudad (plaza/carnicería) y 2 gatos (iglesia/carpintería)
  addCritter('dog',  23.5, -10.5, 2.2, 0.55, 0.6);
  addCritter('dog',   9.5,  11.0, 1.8, 0.48, 2.9);
  addCritter('cat',   4.8, -32.2, 1.1, 0.42, 1.2);
  addCritter('cat',  24.0,  22.5, 1.0, 0.38, 3.8);

  return {
    group: root,
    update(t, dt, dayMix) {
      const night = Math.max(0, Math.min(1, 1 - dayMix * 1.35));
      lampGlow.emissiveIntensity = 0.14 + night * 1.55;
      for (const c of critters) {
        const ang = t * c.speed + c.phase;
        const nx = c.cx + Math.cos(ang) * c.radius;
        const nz = c.cz + Math.sin(ang * 0.8) * c.radius;
        const dx = nx - c.g.position.x, dz = nz - c.g.position.z;
        c.g.position.set(nx, height(nx, nz), nz);
        if (Math.hypot(dx, dz) > 0.0005) c.g.rotation.y = Math.atan2(dx, dz);
        if (c.kind === 'chicken') {
          c.g.rotation.x = Math.max(0, Math.sin(t * 4.2 + c.phase)) * 0.25;
        } else if (c.g.userData.tail) {
          c.g.userData.tail.rotation.z = Math.sin(t * 7.5 + c.phase) * 0.35;
        }
      }
    },
  };
}
