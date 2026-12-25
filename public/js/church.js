// Iglesia medieval principal de la ciudad — interior completo transitable, campanario con campana móvil,
// vitrales de colores, bancos para sentarse, altar con cruz dorada, velas, candelabros e iluminación nocturna cálida.
import * as THREE from 'three';
import { TOWN, CHURCH_BENCHES, height } from '/shared/world.js';
import { mat, mesh, texture, boxG, cylG, coneG, HD } from './models.js';
import { mergeStaticMeshes } from './perf-utils.js';

const tiled = (name, color, spread, pattern, rx, ry) => {
  const t = texture(name, color, spread, pattern).clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return mat('#ffffff', { map: t });
};

// Vitral medieval procedural (plomo oscuro + vidrio azul cobalto, rubí, ámbar y esmeralda)
function stainedGlassMat(kind = 'lancet') {
  const c = document.createElement('canvas');
  c.width = 128; c.height = kind === 'rose' ? 128 : 256;
  const g = c.getContext('2d');
  if (kind === 'rose') {
    g.fillStyle = '#141218'; g.fillRect(0, 0, 128, 128);
    const cols = ['#c42b2b', '#2b5eb8', '#e0a526', '#288255', '#8c328a'];
    for (let i = 0; i < 12; i++) {
      g.beginPath(); g.moveTo(64, 64);
      g.arc(64, 64, 58, (i * Math.PI) / 6, ((i + 1) * Math.PI) / 6);
      g.closePath(); g.fillStyle = cols[i % cols.length]; g.fill();
      g.strokeStyle = '#181414'; g.lineWidth = 3; g.stroke();
    }
    g.beginPath(); g.arc(64, 64, 24, 0, Math.PI * 2); g.fillStyle = '#f2c144'; g.fill(); g.stroke();
    g.beginPath(); g.arc(64, 64, 10, 0, Math.PI * 2); g.fillStyle = '#c8322b'; g.fill(); g.stroke();
  } else {
    g.fillStyle = '#1c3e82'; g.fillRect(0, 0, 128, 256);
    const panes = ['#2655a8', '#b82e2e', '#d99e28', '#2c7e52', '#3a6dc4', '#9e3346'];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
      g.fillStyle = panes[(x * 3 + y * 5) % panes.length];
      g.fillRect(x * 32 + 2, y * 32 + 2, 28, 28);
    }
    // Cruz luminosa central dorada
    g.fillStyle = '#f2c249';
    g.fillRect(52, 34, 24, 168);
    g.fillRect(24, 84, 80, 24);
    // Retícula de plomo medieval
    g.strokeStyle = '#181515'; g.lineWidth = 4;
    for (let x = 0; x <= 128; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
    for (let y = 0; y <= 256; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
    g.strokeRect(2, 2, 124, 252);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissive: new THREE.Color('#ffba66'),
    emissiveMap: tex,
    emissiveIntensity: 0.45,
    roughness: 0.22,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
}

function makeCross(w, h, thickness, material) {
  const g = new THREE.Group();
  mesh(boxG(thickness, h, thickness), material, 0, h * 0.5, 0, g);
  mesh(boxG(w, thickness, thickness), material, 0, h * 0.72, 0, g);
  return g;
}

export function buildChurch(scene) {
  const [cx, cz, W, D] = TOWN.iglesia; // [-4, -40, 16, 14]
  const y0 = height(cx, cz);
  const root = new THREE.Group();
  root.name = 'medieval-church';
  root.position.set(cx, y0, cz);
  scene.add(root);

  const stoneOut = tiled('ch_stone', [156, 146, 128], 26, 'brick', 4, 3);
  const stoneIn = tiled('ch_stone_in', [144, 134, 118], 20, 'brick', 3, 2);
  const floorMat = tiled('ch_floor', [124, 116, 104], 24, 'brick', 5, 5);
  const roofMat = tiled('ch_roof', [106, 66, 52], 32, 'brick', 3, 2);
  const wood = tiled('ch_wood', [92, 62, 38], 24, 'plank', 2, 1);
  const darkWood = tiled('ch_dwood', [64, 42, 26], 22, 'bark', 1, 1);
  const gold = mat('#dfb44c', { roughness: 0.28, metalness: 0.78 });
  const bronze = mat('#8d6b38', { roughness: 0.36, metalness: 0.72 });
  const iron = mat('#32363c', { roughness: 0.5, metalness: 0.65 });
  const carpet = mat('#7e2220', { roughness: 0.85 });
  const cloth = mat('#ebe0c8', { roughness: 0.78 });
  const wax = mat('#f5ebd2', { roughness: 0.65 });
  const flameMat = mat('#ffcf55', { emissive: '#ff8a18', emissiveIntensity: 2.0 });
  const vitralLancet = stainedGlassMat('lancet');
  const vitralRose = stainedGlassMat('rose');

  const H = 8.4; // altura de paredes laterales de la nave
  const WT = 0.65;
  const flames = [];
  const warmLights = [];

  // ---- PISO INTERIOR DE LOSAS Y ALFOMBRA CENTRAL HACIA EL ALTAR ----
  mesh(boxG(W - 0.3, 0.12, D - 0.3), floorMat, 0, 0.06, 0, root);
  mesh(boxG(2.4, 0.03, D - 2.6), carpet, 0, 0.135, 0.4, root);
  mesh(boxG(2.65, 0.025, D - 2.4), gold, 0, 0.128, 0.4, root);

  // ---- 4 MUROS PERIMETRALES CON PUERTA SUR ABIERTA (x = -1.6..1.6 local => -5.6..-2.4 mundo) ----
  // Muro Norte (fondo detrás del altar, local z = -D/2 = -7)
  mesh(boxG(W, H, WT), stoneOut, 0, H / 2, -D / 2 + WT / 2, root);
  // Muro Oeste (x = -W/2 = -8) y Este (x = +W/2 = +8)
  mesh(boxG(WT, H, D), stoneOut, -W / 2 + WT / 2, H / 2, 0, root);
  mesh(boxG(WT, H, D), stoneOut, W / 2 - WT / 2, H / 2, 0, root);
  // Muro Sur (frente hacia la plaza, local z = +D/2 = +7) dividido a ambos lados de la puerta abierta (3.2 m ancho x 3.6 m alto)
  mesh(boxG(6.4, H, WT), stoneOut, -4.8, H / 2, D / 2 - WT / 2, root);
  mesh(boxG(6.4, H, WT), stoneOut, 4.8, H / 2, D / 2 - WT / 2, root);
  mesh(boxG(3.4, H - 3.6, WT), stoneOut, 0, 3.6 + (H - 3.6) / 2, D / 2 - WT / 2, root);

  // Marco arqueado, pórtico saliente con frontón, escalinata de atrio y doble puerta de madera ABIERTA (siempre accesible)
  mesh(boxG(3.5, 0.28, 0.85), stoneIn, 0, 3.65, D / 2 - 0.3, root);
  // Zócalo perimetral de piedra (dejando libre el vano de la puerta sur x=-1.6..1.6) y cornisa superior bajo el alero
  mesh(boxG(W + 0.35, 0.85, 0.85), stoneIn, 0, 0.42, -D / 2 + 0.3, root);
  mesh(boxG(0.85, 0.85, D + 0.35), stoneIn, -W / 2 + 0.3, 0.42, 0, root);
  mesh(boxG(0.85, 0.85, D + 0.35), stoneIn,  W / 2 - 0.3, 0.42, 0, root);
  mesh(boxG(6.3, 0.85, 0.85), stoneIn, -4.9, 0.42, D / 2 - 0.3, root);
  mesh(boxG(6.3, 0.85, 0.85), stoneIn,  4.9, 0.42, D / 2 - 0.3, root);
  mesh(boxG(W + 0.45, 0.28, D + 0.45), stoneIn, 0, H - 0.14, 0, root);
  // Escalinata de piedra del atrio sur (z = +7..+9.4 local)
  mesh(boxG(5.4, 0.16, 2.2), floorMat, 0, 0.08, D / 2 + 1.1, root);
  mesh(boxG(4.4, 0.22, 1.2), stoneIn, 0, 0.11, D / 2 + 0.55, root);
  // Pórtico con 2 columnas de piedra, arquitrabe y 2 faroles cálidos en la fachada sur
  for (const s of [-1, 1]) {
    mesh(boxG(0.32, 3.65, 0.85), stoneIn, s * 1.65, 1.825, D / 2 - 0.3, root);
    mesh(cylG(0.24, 0.28, 3.8, 8), stoneIn, s * 2.15, 1.95, D / 2 + 0.85, root);
    mesh(boxG(0.65, 0.24, 0.65), stoneOut, s * 2.15, 3.85, D / 2 + 0.85, root);
    // Farol exterior de hierro forjado a cada lado de la puerta
    mesh(boxG(0.14, 0.14, 0.55), iron, s * 2.45, 3.15, D / 2 + 0.42, root);
    mesh(boxG(0.26, 0.38, 0.26), iron, s * 2.45, 2.92, D / 2 + 0.66, root);
    const extFlame = mesh(boxG(0.18, 0.26, 0.18), flameMat, s * 2.45, 2.92, D / 2 + 0.66, root);
    flames.push(extFlame);
    // Jardinera de piedra + ciprés flanqueando la fachada
    mesh(boxG(1.3, 0.46, 1.3), stoneIn, s * 5.8, 0.23, D / 2 + 1.0, root);
    mesh(coneG(0.55, 2.6, 7), mat('#2f5528', { roughness: 0.9 }), s * 5.8, 1.7, D / 2 + 1.0, root);
    const leaf = mesh(boxG(1.35, 3.45, 0.14), darkWood, s * 2.1, 1.78, D / 2 - 0.95, root);
    leaf.rotation.y = s * 1.18; // abiertas hacia adentro invitando a entrar
    mesh(boxG(1.25, 0.12, 0.18), iron, s * 2.1, 2.55, D / 2 - 0.95, root).rotation.y = s * 1.18;
    mesh(boxG(1.25, 0.12, 0.18), iron, s * 2.1, 0.95, D / 2 - 0.95, root).rotation.y = s * 1.18;
  }
  mesh(boxG(4.9, 0.36, 1.3), stoneOut, 0, 4.05, D / 2 + 0.48, root);
  const porchRoof = mesh(coneG(2.6, 1.1, 4), roofMat, 0, 4.7, D / 2 + 0.48, root);
  porchRoof.rotation.y = Math.PI / 4;
  porchRoof.scale.set(1.25, 1, 0.65);

  // Contrafuertes exteriores y pilares interiores con vigas de madera a la vista
  for (const bz of [-5.2, -1.8, 1.6, 5.0]) {
    for (const s of [-1, 1]) {
      mesh(boxG(0.75, H * 0.92, 0.85), stoneOut, s * (W / 2 + 0.25), H * 0.46, bz, root);
      mesh(coneG(0.45, 1.4, 4), stoneOut, s * (W / 2 + 0.25), H * 0.92 + 0.7, bz, root);
      // Pilastra interior
      mesh(boxG(0.45, H - 0.3, 0.45), stoneIn, s * (W / 2 - 0.75), (H - 0.3) / 2, bz, root);
    }
    // Viga transversal de roble en el techo interior
    mesh(boxG(W - 1.2, 0.36, 0.36), darkWood, 0, H - 0.35, bz, root);
    mesh(boxG(0.32, 3.2, 0.32), darkWood, 0, H + 1.25, bz, root);
  }

  // ---- TECHO MEDIEVAL A DOS AGUAS (TEJAS POR FUERA, MADERA POR DENTRO) ----
  const roofSlope = Math.atan2(4.4, W / 2 + 0.6);
  const slopeLen = Math.hypot(4.4, W / 2 + 0.6) + 0.3;
  for (const s of [-1, 1]) {
    const pOut = mesh(boxG(slopeLen, 0.26, D + 1.1), roofMat, s * (W / 4 + 0.15), H + 2.15, 0, root);
    pOut.rotation.z = -s * roofSlope;
    const pIn = mesh(boxG(slopeLen - 0.4, 0.16, D - 0.4), wood, s * (W / 4 + 0.15), H + 1.96, 0, root);
    pIn.rotation.z = -s * roofSlope;
  }
  // Tímpanos triangulares norte y sur cerrando la cumbrera
  const gableGeo = (() => {
    const sh = new THREE.Shape();
    sh.moveTo(-W / 2, 0); sh.lineTo(W / 2, 0); sh.lineTo(0, 4.4); sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: WT, bevelEnabled: false });
  })();
  mesh(gableGeo, stoneOut, 0, H, -D / 2, root);
  mesh(gableGeo, stoneOut, 0, H, D / 2 - WT, root);

  // ---- TORRE CAMPANARIO CENTRAL-SUR VISIBLE DESDE TODA LA CIUDAD ----
  const tz = D / 2 - 1.6; // sobresale sobre la fachada sur (mundo z = -34.6)
  const towerH = 16.5;
  // Base de la torre arrancando sobre la cumbrera (y = 8.4 .. 16.5) sin tapar el rosetón de la fachada
  mesh(boxG(4.8, 4.6, 4.4), stoneOut, 0, H + 2.3, tz, root);
  // 4 pilares de esquina del campanario abierto (y = 13.0 .. 17.2) para que la campana sea visible
  for (const sx of [-1.85, 1.85]) for (const sz of [-1.65, 1.65]) {
    mesh(boxG(0.85, 4.4, 0.85), stoneOut, sx, H + 6.7, tz + sz, root);
  }
  mesh(boxG(5.1, 0.65, 4.7), stoneOut, 0, H + 9.0, tz, root);
  // Aguja piramidal de tejas del campanario + cruz dorada en lo más alto (~25 m sobre el suelo)
  mesh(coneG(3.55, 6.2, 4), roofMat, 0, H + 12.3, tz, root).rotation.y = Math.PI / 4;
  const towerCross = makeCross(1.6, 2.5, 0.22, gold);
  towerCross.position.set(0, H + 15.2, tz);
  root.add(towerCross);

  // Campana de bronce suspendida de una viga dentro del campanario (se balancea al sonar)
  mesh(boxG(3.6, 0.26, 0.26), darkWood, 0, H + 8.15, tz, root);
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, H + 8.05, tz);
  root.add(bellPivot);
  mesh(cylG(0.42, 0.86, 1.25, 12), bronze, 0, -0.78, 0, bellPivot);
  mesh(cylG(0.92, 0.96, 0.18, 12), bronze, 0, -1.42, 0, bellPivot);
  mesh(cylG(0.14, 0.14, 0.45, 8), iron, 0, -1.52, 0, bellPivot);

  // ---- VITRALES DE COLORES (VISIBLES POR DENTRO Y POR FUERA CON MARCO DE PIEDRA) ----
  const winThick = WT + 0.14;
  for (const wz of [-3.5, 0, 3.5]) {
    for (const s of [-1, 1]) {
      const wx = s * (W / 2 - WT / 2);
      mesh(boxG(winThick + 0.08, 3.65, 1.72), stoneIn, wx, 4.45, wz, root);
      mesh(boxG(winThick + 0.14, 3.35, 1.42), vitralLancet, wx, 4.45, wz, root);
    }
  }
  // 3 grandes vitrales góticos detrás del altar (muro norte)
  for (const wx of [-2.6, 0, 2.6]) {
    const hWin = wx === 0 ? 4.4 : 3.4;
    const wz = -D / 2 + WT / 2;
    mesh(boxG(1.62, hWin + 0.3, winThick + 0.08), stoneIn, wx, 4.95, wz, root);
    mesh(boxG(1.36, hWin, winThick + 0.14), vitralLancet, wx, 4.95, wz, root);
  }
  // Rosetón circular sobre la puerta principal (visible desde la plaza y desde la nave)
  const roseZ = D / 2 - WT / 2;
  const roseFrame = mesh(cylG(1.75, 1.75, winThick + 0.06, 20), stoneIn, 0, 6.05, roseZ, root);
  roseFrame.rotation.x = Math.PI / 2;
  const rose = mesh(cylG(1.48, 1.48, winThick + 0.14, 20), vitralRose, 0, 6.05, roseZ, root);
  rose.rotation.x = Math.PI / 2;

  // ---- ALTAR PRINCIPAL, TARIMA, CÁLIZ, LIBRO Y CRUZ DORADA ----
  mesh(boxG(6.8, 0.22, 3.6), stoneIn, 0, 0.22, -4.9, root);
  mesh(boxG(5.4, 0.22, 2.6), stoneIn, 0, 0.44, -5.2, root);
  // Mesa del altar (-4, -44.8 mundo => local 0, -4.8)
  mesh(boxG(3.1, 1.05, 1.15), stoneOut, 0, 1.04, -4.8, root);
  mesh(boxG(3.26, 0.12, 1.26), cloth, 0, 1.58, -4.8, root);
  mesh(boxG(1.1, 0.72, 0.04), carpet, 0, 1.20, -4.18, root);
  // Cáliz dorado + Biblia abierta sobre atril
  mesh(cylG(0.12, 0.06, 0.26, 10), gold, -0.78, 1.76, -4.8, root);
  mesh(boxG(0.55, 0.12, 0.42), cloth, 0.65, 1.70, -4.75, root).rotation.x = 0.22;
  mesh(boxG(0.50, 0.06, 0.36), mat('#8a2622'), 0.65, 1.66, -4.75, root).rotation.x = 0.22;
  // Gran cruz dorada sobre el retablo del altar
  const altarCross = makeCross(1.35, 2.35, 0.16, gold);
  altarCross.position.set(0, 1.65, -5.55);
  root.add(altarCross);

  // ---- BANCOS DE MADERA PARA SENTARSE (3 OESTE, 3 ESTE, ALINEADOS CON CHURCH_BENCHES) ----
  for (const b of CHURCH_BENCHES) {
    const lx = b.x - cx, lz = b.z - cz;
    const pew = new THREE.Group();
    pew.position.set(lx, 0.12, lz);
    root.add(pew);
    mesh(boxG(3.4, 0.11, 0.56), wood, 0, 0.48, 0, pew);              // asiento
    mesh(boxG(3.4, 0.58, 0.10), darkWood, 0, 0.80, 0.26, pew);       // respaldo hacia el sur (mirás al altar norte)
    for (const sx of [-1.55, 0, 1.55]) mesh(boxG(0.16, 0.48, 0.52), darkWood, sx, 0.24, 0, pew);
  }

  // ---- VELAS, CANDELABROS DE PIE Y ANTORCHAS INTERIORES CON LUZ CÁLIDA ----
  const addCandle = (x, y, z, h = 0.28) => {
    mesh(cylG(0.045, 0.052, h, 7), wax, x, y + h / 2, z, root);
    const fl = mesh(coneG(0.036, 0.12, 6), flameMat, x, y + h + 0.06, z, root);
    flames.push(fl);
  };
  // Velas sobre el altar
  for (const ax of [-1.25, -1.05, 1.05, 1.25]) addCandle(ax, 1.64, -4.85, 0.26);
  // 2 candelabros altos de hierro forjado flanqueando el altar
  for (const sx of [-2.75, 2.75]) {
    mesh(cylG(0.24, 0.30, 0.12, 8), iron, sx, 0.40, -4.6, root);
    mesh(cylG(0.05, 0.06, 1.65, 8), iron, sx, 1.24, -4.6, root);
    mesh(boxG(0.75, 0.06, 0.06), iron, sx, 2.02, -4.6, root);
    for (const dx of [-0.32, 0, 0.32]) addCandle(sx + dx, 2.05, -4.6, 0.24);
  }
  // 4 antorchas en las pilastras de la nave
  for (const tzp of [-1.8, 1.6]) for (const s of [-1, 1]) {
    const tx = s * (W / 2 - 1.05);
    mesh(boxG(0.32, 0.08, 0.08), iron, tx + s * 0.12, 2.75, tzp, root);
    mesh(cylG(0.06, 0.04, 0.42, 7), darkWood, tx, 2.92, tzp, root);
    const fl = mesh(coneG(0.08, 0.24, 6), flameMat, tx, 3.22, tzp, root);
    flames.push(fl);
  }

  // Luces puntuales cálidas interiores (se intensifican al anochecer para una atmósfera medieval acogedora)
  if (HD) {
    const lAltar = new THREE.PointLight('#ffbe66', 4.5, 22, 1.5);
    lAltar.position.set(0, 3.4, -4.4);
    const lNave = new THREE.PointLight('#ffaa4c', 3.6, 20, 1.5);
    lNave.position.set(0, 4.2, 1.4);
    root.add(lAltar, lNave);
    warmLights.push(lAltar, lNave);
  }

  // Estandartes medievales colgados en las paredes laterales + caja de ofrendas junto a la entrada
  for (const bz of [-3.5, 3.5]) for (const s of [-1, 1]) {
    mesh(boxG(0.06, 2.4, 0.85), carpet, s * (W / 2 - 0.72), 4.8, bz, root);
    mesh(boxG(0.07, 0.16, 0.90), gold, s * (W / 2 - 0.72), 6.0, bz, root);
  }
  mesh(boxG(0.75, 0.65, 0.55), darkWood, 2.4, 0.45, 5.4, root);
  mesh(boxG(0.78, 0.10, 0.58), iron, 2.4, 0.79, 5.4, root);

  mergeStaticMeshes(root, { skip: [bellPivot, ...flames], castShadowMinRadius: 0.6 });

  let bellSwing = 0;

  return {
    root,
    ringBell(intensity = 1) {
      bellSwing = Math.max(bellSwing, Math.min(1.4, intensity));
    },
    update(t, dt, dayMix = 1, playerPos = null) {
      const dist = playerPos ? Math.hypot(playerPos.x - cx, playerPos.z - cz) : 0;
      const nearLights = dist < 34;
      // Iluminación especial de noche (luces puntuales solo si el jugador está cerca)
      const nightBoost = 1 + (1 - Math.max(0, Math.min(1, dayMix))) * 1.35;
      for (let i = 0; i < warmLights.length; i++) {
        warmLights[i].visible = nearLights;
        if (nearLights) {
          const base = i === 0 ? 4.4 : 3.4;
          warmLights[i].intensity = base * nightBoost * (0.94 + Math.sin(t * 7 + i * 2.1) * 0.06);
        }
      }
      if (dist > 60 && bellSwing <= 0.005) return;
      // Parpadeo suave de velas y antorchas
      for (let i = 0; i < flames.length; i++) {
        const s = 0.88 + Math.sin(t * 11 + i * 1.9) * 0.16;
        flames[i].scale.set(1, s, 1);
      }
      const vitGlow = 0.35 + (1 - Math.max(0, Math.min(1, dayMix))) * 0.85;
      vitralLancet.emissiveIntensity = vitGlow;
      vitralRose.emissiveIntensity = vitGlow + 0.1;

      // Balanceo físico suave de la campana cuando suena
      if (bellSwing > 0.005) {
        bellPivot.rotation.z = Math.sin(t * 5.2) * 0.52 * bellSwing;
        bellSwing = Math.max(0, bellSwing - dt * 0.22);
      } else {
        bellPivot.rotation.z *= 0.9;
      }
    },
  };
}
