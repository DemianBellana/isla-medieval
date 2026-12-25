// Gran Mercado Medieval — 6 sectores temáticos (18 puestos variados), carteles, mercadería y faroles.
import * as THREE from 'three';
import { MARKET_STALLS, height } from '/shared/world.js';
import { HD, mat, mesh, texture, boxG, cylG } from './models.js';
import { mergeStaticMeshes } from './perf-utils.js';

const SECTOR_THEMES = {
  1: { name: 'AGRICULTURA',  c1: '#3b6b3a', c2: '#e2d7bc', accent: '#6d9b42', icon: 'wheat' },
  2: { name: 'CARNE Y PEZ',  c1: '#7e2828', c2: '#dfd2bc', accent: '#2f5a7a', icon: 'fish' },
  3: { name: 'HERRERÍA',     c1: '#42474e', c2: '#7a5233', accent: '#a8a298', icon: 'anvil' },
  4: { name: 'CARPINTERÍA',  c1: '#8e5a2b', c2: '#dfc9a4', accent: '#6b4222', icon: 'saw' },
  5: { name: 'ARTESANÍA',    c1: '#344775', c2: '#d9b55c', accent: '#7c3c6b', icon: 'cloth' },
  6: { name: 'MERCADO GRAL', c1: '#a04d2c', c2: '#e4d8c0', accent: '#c98e3a', icon: 'crate' },
};

function makeAwningTex(c1, c2, stripes = 6) {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const ctx = cv.getContext('2d');
  const sw = 128 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? c1 : c2;
    ctx.fillRect(i * sw, 0, sw + 1, 128);
  }
  // Trama sutil de lino medieval
  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  for (let y = 0; y < 128; y += 4) ctx.fillRect(0, y, 128, 1);
  // Borde inferior festoneado oscuro
  ctx.fillStyle = 'rgba(20,14,8,0.22)';
  ctx.fillRect(0, 114, 128, 14);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeSignTex(title, bgHex, accentHex) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 96;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#3b2616';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#c49b57';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 84);
  ctx.fillStyle = bgHex;
  ctx.fillRect(14, 14, 228, 68);
  ctx.fillStyle = '#f5ebd3';
  ctx.font = 'bold 26px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 128, 48);
  ctx.fillStyle = accentHex;
  ctx.fillRect(24, 72, 208, 4);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addGoods(stallGroup, goods, mats) {
  const { wood, darkWood, sack, red, green, orange, yellow, blue, iron, steel, clothA, clothB, clay, meat, fish } = mats;
  const topY = 0.96;
  const crate = (x, y, z, w = 0.56, h = 0.34, d = 0.48) => mesh(boxG(w, h, d), wood, x, y, z, stallGroup);
  const barrel = (x, y, z, r = 0.28, h = 0.68) => {
    mesh(cylG(r * 0.92, r, h, 9), darkWood, x, y, z, stallGroup);
    mesh(cylG(r * 1.02, r * 1.02, 0.06, 9), iron, x, y + h * 0.25, z, stallGroup);
    mesh(cylG(r * 1.02, r * 1.02, 0.06, 9), iron, x, y - h * 0.22, z, stallGroup);
  };
  const bag = (x, y, z, sc = 1) => {
    const b = mesh(cylG(0.18 * sc, 0.25 * sc, 0.52 * sc, 7), sack, x, y, z, stallGroup);
    b.scale.set(1.05, 1, 0.85);
  };

  if (goods === 'fruit') {
    crate(-0.78, topY + 0.14, 0.05);
    crate(-0.08, topY + 0.14, 0.05);
    crate(0.66, topY + 0.14, 0.05);
    for (let i = 0; i < 6; i++) mesh(cylG(0.08, 0.08, 0.11, 6), i % 2 ? red : yellow, -0.92 + (i % 3) * 0.14, topY + 0.32, -0.04 + Math.floor(i / 3) * 0.16, stallGroup);
    for (let i = 0; i < 5; i++) mesh(cylG(0.09, 0.08, 0.12, 6), green, -0.22 + (i % 3) * 0.14, topY + 0.32, -0.04 + Math.floor(i / 3) * 0.16, stallGroup);
    for (let i = 0; i < 6; i++) mesh(cylG(0.075, 0.075, 0.1, 6), orange, 0.52 + (i % 3) * 0.14, topY + 0.32, -0.04 + Math.floor(i / 3) * 0.16, stallGroup);
    bag(-1.25, 0.28, 0.55, 0.9);
  } else if (goods === 'veg') {
    crate(-0.75, topY + 0.14, 0.04, 0.68, 0.3, 0.52);
    crate(0.05, topY + 0.14, 0.04, 0.68, 0.3, 0.52);
    crate(0.82, topY + 0.14, 0.04, 0.56, 0.3, 0.52);
    // Repollos y zanahorias
    for (let i = 0; i < 4; i++) mesh(cylG(0.12, 0.13, 0.15, 7), green, -0.92 + i * 0.15, topY + 0.32, 0.05, stallGroup);
    for (let i = 0; i < 5; i++) {
      const car = mesh(cylG(0.03, 0.055, 0.28, 5), orange, -0.15 + i * 0.1, topY + 0.31, 0.06, stallGroup);
      car.rotation.z = Math.PI / 2.2;
    }
    for (let i = 0; i < 4; i++) mesh(cylG(0.11, 0.1, 0.14, 6), yellow, 0.68 + (i % 2) * 0.22, topY + 0.31, -0.05 + Math.floor(i / 2) * 0.18, stallGroup);
  } else if (goods === 'grain') {
    bag(-0.85, topY + 0.24, 0.02, 0.95);
    bag(-0.35, topY + 0.26, -0.04, 1.0);
    bag(0.18, topY + 0.24, 0.04, 0.92);
    crate(0.82, topY + 0.14, 0.02, 0.62, 0.28, 0.5);
    mesh(boxG(0.54, 0.08, 0.42), yellow, 0.82, topY + 0.27, 0.02, stallGroup);
    bag(-1.2, 0.3, 0.6, 1.15);
    bag(1.15, 0.28, 0.58, 1.0);
  } else if (goods === 'fish') {
    crate(-0.72, topY + 0.13, 0.06, 0.72, 0.26, 0.52);
    crate(0.12, topY + 0.13, 0.06, 0.72, 0.26, 0.52);
    for (let i = 0; i < 4; i++) {
      const f = mesh(boxG(0.36, 0.07, 0.11), fish, -0.75 + (i % 2) * 0.12, topY + 0.29, -0.08 + i * 0.09, stallGroup);
      f.rotation.y = 0.25 * (i - 1.5);
    }
    for (let i = 0; i < 4; i++) {
      const f = mesh(boxG(0.34, 0.07, 0.1), steel, 0.1 + (i % 2) * 0.1, topY + 0.29, -0.08 + i * 0.09, stallGroup);
      f.rotation.y = -0.2 * (i - 1.5);
    }
    barrel(0.95, 0.34, 0.38, 0.3, 0.72);
    barrel(-1.22, 0.34, 0.45, 0.28, 0.68);
  } else if (goods === 'meat' || goods === 'cured') {
    // Tabla de corte + piezas colgadas del travesaño superior
    mesh(boxG(0.9, 0.09, 0.54), wood, -0.35, topY + 0.05, 0.04, stallGroup);
    mesh(boxG(0.34, 0.14, 0.22), meat, -0.5, topY + 0.15, 0.06, stallGroup);
    mesh(boxG(0.28, 0.12, 0.2), meat, -0.12, topY + 0.14, 0.02, stallGroup);
    for (let i = 0; i < 3; i++) {
      mesh(cylG(0.07, 0.11, 0.38, 7), goods === 'meat' ? meat : clay, -0.7 + i * 0.65, 2.02, 0.25, stallGroup);
    }
    barrel(0.92, 0.34, 0.42, 0.28, 0.68);
  } else if (goods === 'tools' || goods === 'weapons' || goods === 'iron') {
    // Exhibidor de armas/herramientas y lingotes
    for (let i = 0; i < 3; i++) {
      const h = mesh(cylG(0.028, 0.032, 0.85, 6), darkWood, -0.8 + i * 0.36, topY + 0.12, 0.05, stallGroup);
      h.rotation.z = Math.PI / 2.1;
      mesh(boxG(0.18, 0.06, 0.24), steel, -0.8 + i * 0.36, topY + 0.16, 0.24, stallGroup);
    }
    // Escudos apoyados al frente
    if (goods === 'weapons') {
      for (const sx of [-0.65, 0.65]) {
        const sh = mesh(cylG(0.34, 0.34, 0.06, 12), darkWood, sx, 0.46, 0.56, stallGroup);
        sh.rotation.x = Math.PI / 2 - 0.18;
        const rim = mesh(cylG(0.11, 0.11, 0.08, 8), iron, sx, 0.46, 0.59, stallGroup);
        rim.rotation.x = Math.PI / 2 - 0.18;
      }
    } else {
      for (let i = 0; i < 4; i++) mesh(boxG(0.26, 0.09, 0.12), steel, 0.35 + (i % 2) * 0.3, topY + 0.06 + Math.floor(i / 2) * 0.09, 0.06, stallGroup);
    }
    barrel(-1.2, 0.34, 0.42, 0.28, 0.68);
  } else if (goods === 'lumber' || goods === 'carpentry' || goods === 'stone') {
    // Pilas de tablas, vigas o bloques de piedra
    const mMat = goods === 'stone' ? steel : wood;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        mesh(boxG(0.82, 0.11, 0.18), mMat, -0.55, topY + 0.07 + row * 0.115, -0.16 + col * 0.2, stallGroup);
      }
    }
    crate(0.68, topY + 0.16, 0.02, 0.62, 0.34, 0.5);
    barrel(1.18, 0.34, 0.4, 0.27, 0.68);
  } else if (goods === 'cloth' || goods === 'garments' || goods === 'pottery') {
    // Rollos de tela, prendas dobladas o cerámica
    const colors = [clothA, clothB, red, blue, yellow];
    if (goods === 'pottery') {
      for (let i = 0; i < 5; i++) mesh(cylG(0.09, 0.14, 0.28 + (i % 2) * 0.08, 8), i % 2 ? clay : sack, -0.9 + i * 0.42, topY + 0.16, 0.04 + (i % 2) * 0.08, stallGroup);
    } else {
      for (let i = 0; i < 5; i++) {
        const roll = mesh(cylG(0.11, 0.11, 0.54, 8), colors[i % colors.length], -0.88 + i * 0.42, topY + 0.12, 0.04, stallGroup);
        roll.rotation.x = Math.PI / 2;
      }
      mesh(boxG(0.62, 0.18, 0.42), clothB, 0.45, topY + 0.28, -0.05, stallGroup);
    }
    crate(-1.12, 0.22, 0.52, 0.52, 0.42, 0.45);
  } else {
    // Comercio general: cofres, sacos, botellas y cajas
    mesh(boxG(0.64, 0.38, 0.42), darkWood, -0.68, topY + 0.2, 0.02, stallGroup);
    mesh(boxG(0.66, 0.05, 0.44), iron, -0.68, topY + 0.26, 0.02, stallGroup);
    bag(0.05, topY + 0.24, 0.04, 0.9);
    crate(0.76, topY + 0.15, 0.04, 0.56, 0.3, 0.46);
    barrel(-1.18, 0.34, 0.45, 0.28, 0.68);
  }
}

export function buildCityMarket(scene) {
  const root = new THREE.Group();
  root.name = 'cityMarket';
  scene.add(root);

  const plankTex = texture('mktPlank', [122, 86, 52], 24, 'plank');
  const darkTex = texture('mktDark', [82, 56, 36], 24, 'bark');
  const stoneTex = texture('mktStone', [146, 138, 124], 28, 'brick');

  const mats = {
    wood: mat('#ffffff', { map: plankTex, roughness: 0.85 }),
    darkWood: mat('#ffffff', { map: darkTex, roughness: 0.88 }),
    stone: mat('#ffffff', { map: stoneTex, roughness: 0.92 }),
    sack: mat('#bfa67a', { roughness: 0.95 }),
    red: mat('#a83228', { roughness: 0.72 }),
    green: mat('#4f8434', { roughness: 0.75 }),
    orange: mat('#d67422', { roughness: 0.72 }),
    yellow: mat('#d8b048', { roughness: 0.75 }),
    blue: mat('#3a628a', { roughness: 0.78 }),
    iron: mat('#3a3e44', { roughness: 0.55, metalness: 0.6 }),
    steel: mat('#8e969e', { roughness: 0.42, metalness: 0.68 }),
    clothA: mat('#3d4e80', { roughness: 0.88 }),
    clothB: mat('#8e3650', { roughness: 0.88 }),
    clay: mat('#a86240', { roughness: 0.82 }),
    meat: mat('#8e2e2a', { roughness: 0.7 }),
    fish: mat('#7d98a8', { roughness: 0.45, metalness: 0.3 }),
  };

  // Caché de materiales de toldo y carteles por sector (1 draw material por sector)
  const awningMats = {};
  const signMats = {};
  for (const [sec, cfg] of Object.entries(SECTOR_THEMES)) {
    awningMats[sec] = mat('#ffffff', { map: makeAwningTex(cfg.c1, cfg.c2, 6), side: THREE.DoubleSide, roughness: 0.88 });
    signMats[sec] = mat('#ffffff', { map: makeSignTex(cfg.name, cfg.c1, cfg.accent), roughness: 0.7 });
  }

  // Faroles de mercado (compartimos material emisivo para animarlo con dayMix en Etapa 6)
  const lanternGlowMat = mat('#ffd27d', { emissive: '#ff9d32', emissiveIntensity: 0.15, roughness: 0.3 });
  const lanternLights = [];

  for (const st of MARKET_STALLS) {
    const g = new THREE.Group();
    const gy = height(st.x, st.z);
    g.position.set(st.x, gy, st.z);
    g.rotation.y = st.yaw;
    root.add(g);

    // Ancho frente local (W) y fondo (D) respecto al frente (+Z)
    const rotated = Math.abs(Math.sin(st.yaw)) > 0.5;
    const W = rotated ? st.d - 0.35 : st.w - 0.25;
    const D = rotated ? st.w - 0.35 : st.d - 0.25;
    const awnMat = awningMats[st.sector];

    // Base de tablones / piso del puesto
    mesh(boxG(W + 0.18, 0.08, D + 0.18), mats.darkWood, 0, 0.04, 0, g);

    // 4 postes de madera de esquina
    const postH = st.variant === 1 ? 2.65 : 2.55;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const h = (st.variant === 0 && sz > 0) ? postH - 0.25 : postH;
        mesh(boxG(0.14, h, 0.14), mats.darkWood, sx * (W / 2 - 0.1), h / 2, sz * (D / 2 - 0.1), g);
      }
    }

    // Mostrador frontal + faldón de madera
    mesh(boxG(W - 0.08, 0.1, 0.78), mats.wood, 0, 0.91, D / 2 - 0.42, g);
    mesh(boxG(W - 0.16, 0.82, 0.1), mats.wood, 0, 0.45, D / 2 - 0.1, g);
    // Variante 2 añade repisa trasera elevada
    if (st.variant === 2) {
      mesh(boxG(W - 0.26, 0.08, 0.42), mats.wood, 0, 1.38, -D / 2 + 0.26, g);
      mesh(boxG(W - 0.2, 0.9, 0.08), mats.darkWood, 0, 0.48, -D / 2 + 0.1, g);
    }

    // Travesaños superiores
    mesh(boxG(W, 0.1, 0.1), mats.darkWood, 0, postH - 0.06, -D / 2 + 0.1, g);
    mesh(boxG(W, 0.1, 0.1), mats.darkWood, 0, st.variant === 0 ? postH - 0.3 : postH - 0.06, D / 2 - 0.1, g);

    // Techo / toldo diferenciado según variante (0: inclinado, 1: a dos aguas, 2: doble falda)
    if (st.variant === 1) {
      const halfD = (D + 0.55) / 2;
      const slopeLen = Math.hypot(halfD, 0.45);
      const tilt = Math.atan2(0.45, halfD);
      const r1 = mesh(boxG(W + 0.38, 0.07, slopeLen), awnMat, 0, postH + 0.2, -halfD / 2, g);
      r1.rotation.x = -tilt;
      const r2 = mesh(boxG(W + 0.38, 0.07, slopeLen), awnMat, 0, postH + 0.2, halfD / 2, g);
      r2.rotation.x = tilt;
    } else {
      const roof = mesh(boxG(W + 0.42, 0.08, D + 0.65), awnMat, 0, postH - 0.05, 0.04, g);
      roof.rotation.x = st.variant === 0 ? 0.18 : 0.11;
      // Faldón delantero colgante
      mesh(boxG(W + 0.42, 0.24, 0.05), awnMat, 0, postH - 0.26, D / 2 + 0.32, g);
    }

    // Mercadería temática del puesto
    addGoods(g, st.goods, mats);

    // Farol colgante en un poste frontal
    mesh(boxG(0.2, 0.28, 0.2), mats.iron, W / 2 - 0.1, postH - 0.48, D / 2 + 0.06, g);
    mesh(boxG(0.13, 0.19, 0.13), lanternGlowMat, W / 2 - 0.1, postH - 0.48, D / 2 + 0.06, g);
  }

  // 6 carteles medievales de sector en los accesos de cada ala (en postes, sin bloquear pasillos)
  const sectorSigns = [
    { sec: 1, x: -16.5, z:  4.5, yaw: 0 },
    { sec: 2, x:  16.5, z: -4.5, yaw: Math.PI },
    { sec: 3, x: -16.5, z: -4.5, yaw: Math.PI },
    { sec: 4, x:  16.5, z:  4.5, yaw: 0 },
    { sec: 5, x:   6.8, z: -18.2, yaw: 0 },
    { sec: 6, x:  -6.8, z:  18.2, yaw: Math.PI },
  ];
  for (const s of sectorSigns) {
    const sg = new THREE.Group();
    sg.position.set(s.x, height(s.x, s.z), s.z);
    sg.rotation.y = s.yaw;
    root.add(sg);
    mesh(boxG(0.16, 3.1, 0.16), mats.darkWood, -1.15, 1.55, 0, sg);
    mesh(boxG(0.16, 3.1, 0.16), mats.darkWood,  1.15, 1.55, 0, sg);
    mesh(boxG(2.55, 0.14, 0.16), mats.darkWood, 0, 3.05, 0, sg);
    mesh(boxG(1.95, 0.62, 0.08), signMats[s.sec], 0, 2.66, 0, sg);
    // Luz cálida estratégica en HD desktop (máximo 4 en total para todo el mercado)
    if (HD && s.sec <= 4) {
      const pl = new THREE.PointLight('#ffaa44', 0, 16, 1.7);
      pl.position.set(s.x, height(s.x, s.z) + 2.7, s.z);
      pl.visible = false;
      root.add(pl);
      lanternLights.push(pl);
    }
  }

  mergeStaticMeshes(root, { castShadowMinRadius: 0.45 });

  return {
    group: root,
    update(t, dayMix) {
      const night = Math.max(0, Math.min(1, 1 - dayMix * 1.35));
      lanternGlowMat.emissiveIntensity = 0.12 + night * 1.45;
      const flicker = 0.92 + 0.08 * Math.sin(t * 7.3);
      for (const pl of lanternLights) {
        pl.visible = night > 0.05;
        pl.intensity = night * 4.2 * flicker;
      }
    },
  };
}
