// Render 3D de los 5 NPC permanentes de la ciudad y sus puestos/talleres temáticos medievales.
// Reutiliza el mismo modelo humanoide, equipamiento y animaciones de cuerpo completo del juego.
import * as THREE from 'three';
import { CITY_NPCS, CITY_NPC_BY_ID } from '/shared/npcs.js';
import { height } from '/shared/world.js';
import * as M from './models.js';
import { buildVillageGardenBed } from './crops.js';
import { createFireRig, updateFireRig } from './fire-fx.js';
import { mergeStaticMeshes } from './perf-utils.js';

const { mat, mesh, texture, boxG, cylG, coneG, HD } = M;

const wrap = a => ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;

export function buildCityWorkshops(scene) {
  const g = new THREE.Group();
  g.name = 'city-workshops';
  scene.add(g);

  const wood = mat('#ffffff', { map: texture('npcwood', [118, 82, 50], 24, 'plank') });
  const darkWood = mat('#ffffff', { map: texture('npcdark', [74, 50, 32], 24, 'bark') });
  const stone = mat('#ffffff', { map: texture('npcstone', [124, 118, 110], 28, 'brick') });
  const iron = mat('#3f444c', { roughness: 0.45, metalness: 0.65 });
  const ember = mat('#ff7a1f', { emissive: '#ff4b0a', emissiveIntensity: 1.4 });
  const clothRed = mat('#8d2e26');
  const clothCream = mat('#d9cbb0');
  const soil = mat('#4e3824');
  const hay = mat('#c8a852');
  const waterM = mat('#326785', { roughness: 0.2 });

  const emberMeshes = [];

  // 1) PESCADOR (Mateo): cabaña costera sobre pilotes junto a la entrada del muelle + puesto/redes en el muelle este
  {
    const hx = 89.6, hz = -5.8, hy = height(hx, hz);
    const hut = new THREE.Group();
    hut.position.set(hx, hy, hz);
    g.add(hut);
    // Pilotes hincados en la barranca para que nunca flote
    for (const sx of [-1.6, 1.6]) for (const sz of [-1.3, 1.3]) mesh(cylG(0.14, 0.16, 3.0, 7), darkWood, sx, -0.8, sz, hut);
    mesh(boxG(3.6, 0.2, 3.0), wood, 0, 0.4, 0, hut);
    mesh(boxG(3.3, 2.2, 2.7), wood, 0, 1.6, 0, hut);
    mesh(boxG(3.8, 0.22, 3.2), darkWood, 0, 2.85, 0, hut).rotation.x = 0.14;
    mesh(boxG(0.85, 1.65, 0.12), darkWood, 0, 1.32, 1.38, hut);

    // Puesto de pescado y bastidor de redes sobre el muelle público (y=0.95)
    const stall = new THREE.Group();
    stall.position.set(113.2, 0.95, -3.4);
    g.add(stall);
    mesh(boxG(1.9, 0.9, 0.85), wood, 0, 0.45, 0, stall);
    mesh(boxG(2.05, 0.1, 0.95), darkWood, 0, 0.93, 0, stall);
    // Cajas con peces frescos sobre el mostrador
    mesh(boxG(0.62, 0.24, 0.48), darkWood, -0.45, 1.09, 0, stall);
    mesh(boxG(0.62, 0.24, 0.48), darkWood, 0.42, 1.09, 0, stall);
    const fishSilver = mat('#7ca8be', { roughness: 0.35, metalness: 0.35 });
    for (let i = 0; i < 4; i++) {
      mesh(boxG(0.32, 0.08, 0.1), fishSilver, -0.58 + i * 0.1, 1.22, (i % 2 ? 0.08 : -0.08), stall).rotation.y = 0.3 * i;
      mesh(boxG(0.36, 0.09, 0.11), mat('#c27a56'), 0.26 + i * 0.1, 1.22, (i % 2 ? -0.07 : 0.07), stall).rotation.y = -0.25 * i;
    }
    // Bastidor de red secándose al viento
    mesh(cylG(0.07, 0.08, 2.0, 6), darkWood, -1.2, 1.0, -1.2, stall);
    mesh(cylG(0.07, 0.08, 2.0, 6), darkWood, 0.6, 1.0, -1.2, stall);
    mesh(boxG(1.9, 0.08, 0.08), darkWood, -0.3, 1.92, -1.2, stall);
    mesh(boxG(1.65, 1.35, 0.04), mat('#b9a47c', { transparent: true, opacity: 0.72, wireframe: true }), -0.3, 1.2, -1.2, stall);
  }

  // 2) CARNICERO (Tomás): mostrador de carnicería con toldo, tajo, barriles y soporte de carnes (casa NE [30, -18])
  {
    const x = 30.0, z = -11.4, y = height(x, z);
    const shop = new THREE.Group();
    shop.position.set(x, y, z);
    g.add(shop);
    mesh(boxG(2.8, 0.95, 0.95), wood, 0, 0.475, 0, shop);
    mesh(boxG(2.96, 0.12, 1.05), clothCream, 0, 0.98, 0, shop);
    for (const sx of [-1.32, 1.32]) mesh(boxG(0.12, 2.35, 0.12), darkWood, sx, 1.18, -0.4, shop);
    // Toldo a rayas rojo/crema
    for (let i = 0; i < 5; i++) {
      mesh(boxG(0.58, 0.08, 1.5), i % 2 === 0 ? clothRed : clothCream, -1.16 + i * 0.58, 2.36, 0.08, shop).rotation.x = 0.22;
    }
    // Tajo de madera y cortes de carne encima
    mesh(cylG(0.36, 0.38, 0.26, 10), darkWood, -0.65, 1.16, 0.02, shop);
    mesh(boxG(0.42, 0.14, 0.26), mat('#9e342c'), 0.45, 1.11, 0.05, shop);
    mesh(boxG(0.28, 0.12, 0.22), mat('#b5463a'), 0.95, 1.10, -0.04, shop);
    // Barriles de salazón a la izquierda y soporte colgante a la derecha
    mesh(cylG(0.36, 0.38, 0.88, 10), darkWood, -3.1, 0.44, -0.4, shop);
    mesh(cylG(0.34, 0.36, 0.82, 10), wood, -2.35, 0.41, -0.6, shop);
    mesh(boxG(0.1, 1.9, 0.1), darkWood, 2.3, 0.95, -0.5, shop);
    mesh(boxG(0.1, 1.9, 0.1), darkWood, 3.5, 0.95, -0.5, shop);
    mesh(boxG(1.3, 0.09, 0.09), darkWood, 2.9, 1.85, -0.5, shop);
    for (const hx of [2.58, 3.16]) mesh(boxG(0.24, 0.46, 0.18), mat('#8e2b24'), hx, 1.48, -0.5, shop);
  }

  // 3) HERRERO (Borin): forja de piedra encendida, yunque sobre tocón, barril de templado y armero (casa NW [-32, -14])
  {
    const x = -32.0, z = -7.2, y = height(x, z);
    const forge = new THREE.Group();
    forge.position.set(x, y, z);
    g.add(forge);
    // Yunque sobre tronco macizo frente al herrero
    mesh(cylG(0.40, 0.44, 0.62, 10), darkWood, 0, 0.31, 0, forge);
    mesh(boxG(0.76, 0.22, 0.32), iron, 0, 0.72, 0, forge);
    mesh(boxG(0.42, 0.16, 0.26), iron, 0, 0.88, 0, forge);
    mesh(coneG(0.14, 0.36, 6), iron, 0.48, 0.84, 0, forge).rotation.z = -Math.PI / 2;

    // Horno de forja a su izquierda (+x = -29.2) con fuego realista, brasas, chispas y humo
    const fx = 2.8, fz = -0.4;
    mesh(boxG(1.9, 1.25, 1.5), stone, fx, 0.625, fz, forge);
    mesh(boxG(1.35, 2.6, 1.1), stone, fx, 1.95, fz - 0.15, forge);
    const forgeFire = createFireRig('forja', { hd: HD, x: fx, y: 1.25, z: fz + 0.16, smokeOffsetY: 1.9 });
    forge.add(forgeFire.group);
    emberMeshes.push(forgeFire);

    // Barril de agua para templar acero (-34.2, -7.6) y armero (-34.6, -9.0)
    mesh(cylG(0.42, 0.44, 0.86, 10), darkWood, -2.2, 0.43, -0.4, forge);
    mesh(cylG(0.36, 0.36, 0.05, 10), waterM, -2.2, 0.84, -0.4, forge);
    mesh(boxG(1.5, 1.4, 0.14), darkWood, -2.6, 0.7, -1.8, forge);
    mesh(boxG(0.1, 1.1, 0.04), iron, -2.9, 0.82, -1.68, forge);
    mesh(boxG(0.1, 1.0, 0.04), iron, -2.3, 0.80, -1.68, forge);
  }

  // 4) AGRICULTORA (Clara): huerta cercada con surcos de trigo y zanahorias, fardo de heno y puesto (casa SW [-26, 30])
  {
    const x = -26.0, z = 21.8, y = height(x, z);
    const farm = new THREE.Group();
    farm.position.set(x, y, z);
    g.add(farm);
    // 3 canteros medievales con marco de madera, surcos de tierra y cultivos variados (trigo, zanahoria y repollo)
    buildVillageGardenBed(farm, { width: 4.5, depth: 0.86, species: 'semilla_trigo', stage: 5, rows: 2, x: 0, z: -1.10, mat, mesh, boxG, woodMat: wood, hd: HD });
    buildVillageGardenBed(farm, { width: 4.5, depth: 0.86, species: 'semilla_zanahoria', stage: 5, rows: 2, x: 0, z: 0.0, mat, mesh, boxG, woodMat: wood, hd: HD });
    buildVillageGardenBed(farm, { width: 4.5, depth: 0.86, species: 'repollo', stage: 5, rows: 2, x: 0, z: 1.10, mat, mesh, boxG, woodMat: wood, hd: HD });
    // Cerquita baja de madera rodeando la huerta (abierta del lado sur para que Clara trabaje sin atravesarla)
    for (const px of [-2.6, 0, 2.6]) mesh(boxG(0.12, 0.65, 0.12), darkWood, px, 0.32, -1.75, farm);
    mesh(boxG(5.3, 0.09, 0.08), wood, 0, 0.52, -1.75, farm);
    for (const sx of [-2.6, 2.6]) {
      mesh(boxG(0.12, 0.65, 0.12), darkWood, sx, 0.32, 0.0, farm);
      mesh(boxG(0.08, 0.09, 3.2), wood, sx, 0.52, -0.15, farm);
    }
    // Puesto de verduras y fardo de heno a los lados
    mesh(boxG(1.7, 0.82, 0.8), wood, 3.8, 0.41, 2.2, farm);
    mesh(boxG(0.55, 0.25, 0.45), darkWood, 3.45, 0.94, 2.2, farm);
    mesh(boxG(0.55, 0.25, 0.45), darkWood, 4.15, 0.94, 2.2, farm);
    mesh(boxG(0.42, 0.12, 0.32), mat('#df7620'), 3.45, 1.08, 2.2, farm);
    mesh(boxG(0.42, 0.14, 0.32), mat('#c89248'), 4.15, 1.09, 2.2, farm);
    mesh(boxG(1.1, 0.65, 0.85), hay, -3.2, 0.32, 2.6, farm);
  }

  // 5) CARPINTERO (Bruno): banco de carpintería, pila de troncos/tablas y caballete (casa SE [27, 26])
  {
    const x = 27.0, z = 19.0, y = height(x, z);
    const carp = new THREE.Group();
    carp.position.set(x, y, z);
    g.add(carp);
    // Banco de trabajo robusto con tablas encima
    mesh(boxG(2.4, 0.14, 0.92), wood, 0, 0.88, 0, carp);
    for (const sx of [-1.05, 1.05]) for (const sz of [-0.36, 0.36]) mesh(boxG(0.14, 0.85, 0.14), darkWood, sx, 0.42, sz, carp);
    mesh(boxG(1.7, 0.08, 0.32), mat('#c49862'), -0.15, 0.99, 0.05, carp).rotation.y = 0.06;
    // Pila de troncos y tablas recién aserradas a la izquierda (x=23.6)
    for (let i = 0; i < 3; i++) mesh(cylG(0.22, 0.22, 2.1, 8), darkWood, -3.4, 0.22, 0.35 + i * 0.46, carp).rotation.z = Math.PI / 2;
    for (let i = 0; i < 2; i++) mesh(cylG(0.21, 0.21, 2.1, 8), darkWood, -3.4, 0.58, 0.58 + i * 0.46, carp).rotation.z = Math.PI / 2;
    // Caballete de corte a la derecha (x=30.2) + barril de herramientas
    mesh(boxG(1.6, 0.14, 0.24), wood, 3.2, 0.78, 0.4, carp);
    for (const sx of [-0.62, 0.62]) mesh(boxG(0.12, 0.82, 0.68), darkWood, 3.2 + sx, 0.39, 0.4, carp);
    mesh(cylG(0.35, 0.38, 0.82, 10), darkWood, 2.2, 0.41, 1.8, carp);
  }

  mergeStaticMeshes(g, { castShadowMinRadius: 0.5 });

  return {
    group: g,
    update(t, playerPos = null) {
      const nearForge = !playerPos || Math.hypot(playerPos.x + 29.2, playerPos.z + 7.6) < 42;
      for (const em of emberMeshes) {
        if (em?.flamesGroup) {
          if (nearForge) updateFireRig(em, t, 1.0);
          else if (em.light) em.light.visible = false;
        } else if (em?.material && nearForge) {
          em.material.emissiveIntensity = 1.15 + Math.sin(t * 7.5) * 0.32;
        }
      }
    },
  };
}

export function createNpcView(scene, labelsContainer) {
  const npcs = new Map(); // id -> { def, mesh, label, tx, ty, tz, yaw, anim, state, lastPulse }
  const v3 = new THREE.Vector3();

  for (const def of CITY_NPCS) {
    const body = M.humanoid(def.color, def.look);
    const y0 = def.home.y ?? height(def.home.x, def.home.z);
    body.position.set(def.home.x, y0, def.home.z);
    body.rotation.y = def.home.yaw;
    M.setEquipment(body, { look: def.look });
    M.setTool(body, def.tool);
    scene.add(body);

    const label = document.createElement('div');
    label.className = 'npc-plate';
    label.innerHTML = `<span class="npc-name">${def.name}</span><span class="npc-role">${def.role}</span>`;
    const bubble = document.createElement('div');
    bubble.className = 'npc-bubble';
    bubble.style.display = 'none';
    label.append(bubble);
    labelsContainer?.append(label);

    npcs.set(def.id, {
      id: def.id,
      def,
      mesh: body,
      label,
      bubble,
      bubbleUntil: 0,
      tx: def.home.x,
      ty: y0,
      tz: def.home.z,
      yaw: def.home.yaw,
      anim: 0,
      state: 'work',
      lastPulse: 0,
    });
  }

  function sync(rows) {
    if (!Array.isArray(rows)) return;
    for (const r of rows) {
      const [id, x, y, z, yaw, anim, state, pulseSeq, pulseKind] = r;
      const n = npcs.get(id);
      if (!n) continue;
      n.tx = x; n.ty = y; n.tz = z; n.yaw = yaw; n.anim = anim; n.state = state;
      if (pulseSeq && pulseSeq !== n.lastPulse) {
        n.lastPulse = pulseSeq;
        if (pulseKind && pulseKind !== 'fish') M.triggerAction(n.mesh, pulseKind);
        else if (pulseKind === 'fish') M.triggerAction(n.mesh, 'interact');
      }
    }
  }

  function update(t, dt, camera, playerPos) {
    const k = Math.min(1, dt * 10);
    for (const n of npcs.values()) {
      n.mesh.position.lerp(v3.set(n.tx, n.ty, n.tz), k);
      n.mesh.rotation.y += wrap(n.yaw - n.mesh.rotation.y) * k;
      M.animateHumanoid(n.mesh, n.anim, t, dt);

      // Etiqueta de nombre + profesión al acercarse o apuntar (sin contaminar todo el mapa)
      const dist = playerPos ? Math.hypot(n.mesh.position.x - playerPos.x, n.mesh.position.z - playerPos.z) : 99;
      if (dist > 18 || !camera) {
        n.label.style.display = 'none';
        continue;
      }
      v3.set(n.mesh.position.x, n.mesh.position.y + 2.15, n.mesh.position.z);
      v3.project(camera);
      const visible = v3.z >= -1 && v3.z < 1 && Math.abs(v3.x) <= 1.05 && Math.abs(v3.y) <= 1.05;
      if (!visible) {
        n.label.style.display = 'none';
        continue;
      }
      const sx = (v3.x + 1) * 50;
      const sy = (1 - v3.y) * 50;
      const op = dist > 13 ? Math.max(0.25, (18 - dist) / 5) : 1;
      n.label.style.cssText = `display:flex;left:${sx.toFixed(2)}%;top:${sy.toFixed(2)}%;opacity:${op.toFixed(2)}`;
      if (n.bubble) n.bubble.style.display = (n.bubbleUntil > performance.now()) ? 'block' : 'none';
    }
  }

  function say(npcId, text, durMs = 6500) {
    const n = npcs.get(npcId);
    if (!n?.bubble) return;
    n.bubble.textContent = String(text || '').slice(0, 140);
    n.bubbleUntil = performance.now() + durMs;
    n.bubble.style.display = 'block';
  }

  function clearLabels() {
    for (const n of npcs.values()) {
      n.label.style.display = 'none';
      if (n.bubble) { n.bubble.style.display = 'none'; n.bubbleUntil = 0; }
    }
  }

  return { npcs, sync, update, say, clearLabels };
}

export { CITY_NPCS, CITY_NPC_BY_ID };
