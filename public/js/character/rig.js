import { ITEMS } from '/shared/data.js';
// Personaje modular con esqueleto humano: ensambla cuerpo, ropa, cabeza y herramientas.
import * as THREE from 'three';
import { leatherTexture } from './textures.js';
import { BONE, createSkeleton } from './skeleton.js';
import { createBuilder } from './mesh.js';
import { characterMaterials } from './materials.js';
import { greekShield, greekWeapon, greekHelmet } from './greek.js';
import { buildMedievalRoundShield } from './shield.js';
import { buildMedievalBow } from './bow.js';
import { dress } from './outfit.js';
import { buildHead, buildLids } from './head.js';
import { sanitizeLook } from '/shared/look.js';
export { BONE };

const geoCache = new Map();
const cached = (k, fn) => geoCache.get(k) ?? geoCache.set(k, fn()).get(k);

// Geometrías ya armadas por combinación: los jugadores vestidos igual las comparten
const outfits = new Map();
function outfit(look, color) {
  const key = JSON.stringify([look, color]);
  let o = outfits.get(key);
  if (!o) {
    const body = createBuilder(), lids = createBuilder();
    dress(body, look, color);
    // cabeza y párpados usan coordenadas del hueso de la cabeza (mallas rígidas)
    const headB = createBuilder();
    buildHead(headB, look);
    buildLids(lids, look);
    o = { body: body.build(), head: headB.build(), lids: lids.build() };
    if (outfits.size > 60) outfits.clear();
    outfits.set(key, o);
  }
  return o;
}

// Lo que realmente se viste: el equipamiento real del inventario manda sobre la apariencia estética
export function wornLook(look, armor, gear) {
  const l = sanitizeLook(look);
  const alias = id => (id?.startsWith('casco_') && ITEMS[id]?.like) ? null : ITEMS[id]?.like ?? id;
  const g = Object.fromEntries(Object.entries(gear || {}).map(([k, v]) => [k, alias(v)]));
  armor = alias(armor);
  const chest = g.chest ?? armor;
  if (chest === 'abrigo') Object.assign(l, { armor: 4, cape: l.cape || 2, gloves: l.gloves || 1 });
  else if (chest === 'armadura_cuero') l.armor = 1;
  else if (chest === 'armadura_hierro') l.armor = 2;
  else if (chest === 'armadura_acero') l.armor = 3;
  if (g.head === 'casco_cuero') l.helmet = 1;
  else if (g.head === 'casco_hierro') l.helmet = 2;
  if (g.legs === 'pantalon_cuero') l.pants = 2;
  else if (g.legs === 'grebas_hierro') l.pants = 1;
  if (g.feet === 'botas_cuero') l.boots = 1;
  else if (g.feet === 'botas_hierro') l.boots = 2;
  if (g.hands === 'guantes_cuero') l.gloves = 1;
  else if (g.hands === 'brazales_hierro') l.gloves = 2;
  if (g.back === 'mochila_cuero') l.backpack = 1;
  else if (g.back === 'mochila_armazon') l.backpack = 2;
  else if (g.back === 'capa_lobo') l.cape = 2;
  return l;
}

export function buildShieldMesh(item, makeMat, woodMat, hd = false) {
  const g = new THREE.Group();
  if (!item) return g;
  if (greekShield(g, item, makeMat, woodMat)) return g;
  return buildMedievalRoundShield(item, makeMat, hd);
}

function dressHumanoid(u) {
  const look = wornLook(u.look, u.armor, u.gear);
  const key = JSON.stringify([look, u.color]);
  if (u.key === key) return;
  u.key = key;
  for (const m of u.meshes) m.removeFromParent();
  u.meshes = [];
  const parts = outfit(look, u.color);
  const add = (name, geo, parent, shadows = true) => {
    const sm = new THREE.SkinnedMesh(geo, u.material(name));
    sm.castShadow = sm.receiveShadow = u.hd && shadows;
    sm.frustumCulled = false;
    parent.add(sm);
    sm.bind(u.skeleton, new THREE.Matrix4());
    u.meshes.push(sm);
    return sm;
  };
  for (const [name, geo] of Object.entries(parts.body)) add(name, geo, u.body);
  u.head.lids.clear();
  for (const [set, parent] of [[parts.head, u.head.group], [parts.lids, u.head.lids]]) for (const [name, geo] of Object.entries(set)) {
    const m = new THREE.Mesh(geo, u.material(name));
    m.castShadow = m.receiveShadow = u.hd;
    parent.add(m);
    if (parent === u.head.group) u.meshes.push(m);
  }
}

export function buildToolMesh(item, makeMat, woodMat, hd = false) {
  const g = new THREE.Group();
  if (!item) return g;
  if (greekWeapon(g, item, makeMat, woodMat)) return g;
  const wrap = makeMat('#4d3220', { map: leatherTexture('#4d3220') });
  const metal = makeMat('#cfd6e0', hd ? { roughness: 0.35, metalness: 0.65 } : {});
  const ironDark = makeMat('#5a6068', hd ? { roughness: 0.5, metalness: 0.55 } : {});
  const stoneM = makeMat('#92908b');
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    g.add(o);
    return o;
  };

  // Perfil plano (z, y) con espesor y bisel: hojas de hacha y picos
  const blade = (pts, depth) => {
    const sh = new THREE.Shape();
    sh.moveTo(...pts[0]);
    for (const p of pts.slice(1)) p.length === 4 ? sh.quadraticCurveTo(...p) : sh.lineTo(...p);
    const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 6 });
    return geo.translate(0, 0, -depth / 2).rotateY(-Math.PI / 2);
  };
  // Mango curvo y contorneado, común a hachas, picos y martillos
  const handle = () => {
    const curve = new THREE.CatmullRomCurve3([[0, -0.04, 0.18], [0, 0, 0.04], [0, 0.012, -0.28], [0, 0, -0.62]].map(p => new THREE.Vector3(...p)));
    add(cached('t2_shf', () => new THREE.TubeGeometry(curve, 12, 0.023, 7)), woodMat);
    add(cached('t2_wrp', () => new THREE.CylinderGeometry(0.030, 0.030, 0.17, 7)), wrap, 0, -0.008, 0.06, Math.PI / 2 + 0.15);
    add(cached('t2_pom', () => new THREE.SphereGeometry(0.033, 7, 5)), wrap, 0, -0.04, 0.18);
  };

  const tierOf = name => name.endsWith('_5') ? 5 : name.endsWith('_4') ? 4 : (name.includes('hierro') || name.endsWith('_3')) ? 3 : name.endsWith('_2') ? 2 : 1;
  const tierMat = tier => {
    if (tier === 5) return makeMat('#e8c152', hd ? { roughness: 0.25, metalness: 0.82 } : {});
    if (tier === 4) return makeMat('#8db4d8', hd ? { roughness: 0.30, metalness: 0.78 } : {});
    if (tier === 3) return metal;
    if (tier === 2) return makeMat('#b88b5a', hd ? { roughness: 0.55, metalness: 0.35 } : {});
    return stoneM;
  };
  if (item.startsWith('martillo')) {
    const t = tierOf(item);
    const hm = tierMat(t);
    handle();
    if (t >= 3) {
      add(cached('t2_hm_i', () => new THREE.CylinderGeometry(0.068, 0.068, 0.24, 8)), hm, 0, 0, -0.60);
      for (const y of [-0.13, 0.13]) add(cached('t2_hm_face', () => new THREE.CylinderGeometry(0.086, 0.086, 0.05, 8)), t >= 5 ? makeMat('#f2d060') : ironDark, 0, y, -0.60);
      add(cached('t2_hm_eye', () => new THREE.BoxGeometry(0.15, 0.08, 0.15)), ironDark, 0, 0, -0.60);
    } else {
      add(cached('t2_hm_s', () => new THREE.DodecahedronGeometry(0.11, 0).scale(0.85, 1.35, 0.9)), hm, 0, 0, -0.60);
      for (const r of [0.7, -0.7]) add(cached('t2_hm_tie', () => new THREE.TorusGeometry(0.095, 0.012, 4, 10)), wrap, 0, 0, -0.60, Math.PI / 2, r, 0);
    }
    return g;
  }

  if (item === 'cana' || item.startsWith('cana_')) {
    const tier = item === 'cana' ? 1 : Number(item.split('_')[1]) || 1;
    const rodWood = [null, woodMat, makeMat('#a8723a'), makeMat('#6b4828'), makeMat('#3f4854', hd ? { roughness: 0.4, metalness: 0.5 } : {}), makeMat('#5a3818')][tier] || woodMat;
    const ringM = tier >= 5 ? makeMat('#f0c84b', hd ? { roughness: 0.25, metalness: 0.8 } : {}) : tier >= 4 ? makeMat('#9bc0e0', hd ? { roughness: 0.3, metalness: 0.7 } : {}) : metal;
    const reelM = tier >= 5 ? ringM : tier >= 3 ? ironDark : wrap;
    const v = a => new THREE.Vector3(...a);
    const rod = new THREE.CatmullRomCurve3([[0, -0.03, 0.18], [0, 0.09, -0.35], [0, 0.25, -0.85], [0, 0.34, -1.35]].map(v));
    add(cached('t2_rod', () => new THREE.TubeGeometry(rod, 16, 0.014, 6)), rodWood);
    add(cached('t2_rod_grp', () => new THREE.CylinderGeometry(0.027, 0.030, 0.26, 8)), wrap, 0, 0, 0.09, Math.PI / 2 - 0.23);
    add(cached('t2_reel', () => new THREE.CylinderGeometry(0.065, 0.065, 0.05, 10)), reelM, 0, -0.06, -0.10, 0, 0, Math.PI / 2);
    add(cached('t2_crank', () => new THREE.BoxGeometry(0.06, 0.014, 0.014)), ringM, 0.055, -0.06, -0.10);
    for (const u of [0.4, 0.65, 0.85, 1]) {
      const p = rod.getPoint(u);
      add(cached('t2_ring', () => new THREE.TorusGeometry(0.022, 0.004, 4, 8)), ringM, p.x, p.y + 0.02, p.z);
    }
    const line = makeMat('#e4e0d4');
    add(cached('t2_line', () => new THREE.CylinderGeometry(0.003, 0.003, 0.62, 4)), line, 0, 0.05, -1.35);
    add(cached('t2_bob_a', () => new THREE.SphereGeometry(0.040, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)), makeMat(tier >= 5 ? '#f0c030' : tier >= 4 ? '#4aa0e0' : '#d93c2e'), 0, -0.26, -1.35);
    add(cached('t2_bob_b', () => new THREE.SphereGeometry(0.040, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), line, 0, -0.26, -1.35);
    add(cached('t2_hook', () => new THREE.TorusGeometry(0.022, 0.004, 4, 8, Math.PI * 1.4)), ironDark, 0, -0.34, -1.35, 0, Math.PI / 2, Math.PI);
    return g;
  }

  if (item === 'red' || item.startsWith('red_')) {
    add(cached('t_net_shf', () => new THREE.CylinderGeometry(0.020, 0.024, 1.15, 6)), woodMat, 0, 0, -0.35, Math.PI / 2);
    const hoop = add(cached('t_net_hp', () => new THREE.TorusGeometry(0.24, 0.022, 5, 10)), wrap, 0, 0, -1.08, Math.PI / 2);
    const bag = new THREE.Mesh(cached('t_net_bg', () => new THREE.ConeGeometry(0.23, 0.45, 7, 2, true)), makeMat('#d6ccb0', { wireframe: true }));
    bag.position.set(0, -0.22, -1.08);
    bag.rotation.x = Math.PI;
    g.add(bag);
    return g;
  }

  if (item === 'arco') {
    return buildMedievalBow(makeMat, woodMat, hd);
  }

  if (item === 'espada') {
    add(cached('t_sw_grip', () => new THREE.CylinderGeometry(0.021, 0.024, 0.19, 7)), wrap, 0, 0, 0.005, Math.PI / 2);
    for (const z of [0.05, 0, -0.05]) add(cached('t_sw_wire', () => new THREE.TorusGeometry(0.024, 0.0045, 4, 8)), ironDark, 0, 0, z);
    add(cached('t_sw_pom', () => new THREE.CylinderGeometry(0.038, 0.038, 0.03, 8).rotateZ(Math.PI / 2)), metal, 0, 0, 0.12);
    add(cached('t_sw_grd', () => new THREE.BoxGeometry(0.034, 0.17, 0.028)), ironDark, 0, 0, -0.105);
    for (const s of [-1, 1]) add(cached('t_sw_end', () => new THREE.OctahedronGeometry(0.026, 0)), metal, 0, s * 0.093, -0.112);
    add(cached('t_sw_bld', () => {
      const sh = new THREE.Shape([[0, -0.038], [0.62, -0.028], [0.76, 0], [0.62, 0.028], [0, 0.038]].map(p => new THREE.Vector2(...p)));
      return new THREE.ExtrudeGeometry(sh, { depth: 0.004, bevelThickness: 0.007, bevelSize: 0.007, bevelSegments: 1 }).translate(0, 0, -0.002).rotateY(Math.PI / 2);
    }), metal, 0, 0, -0.12);
    add(cached('t_sw_ful', () => new THREE.BoxGeometry(0.02, 0.012, 0.5)), ironDark, 0, 0, -0.40);
    return g;
  }

  if (item === 'lanza') {
    add(cached('t_sp_shf', () => new THREE.CylinderGeometry(0.022, 0.024, 1.55, 6)), woodMat, 0, 0, -0.32, Math.PI / 2);
    add(cached('t_sp_wrp', () => new THREE.CylinderGeometry(0.028, 0.028, 0.18, 6)), wrap, 0, 0, -0.98, Math.PI / 2);
    add(cached('t_sp_tip', () => new THREE.ConeGeometry(0.055, 0.28, 4)), metal, 0, 0, -1.20, -Math.PI / 2);
    return g;
  }

  if (item.startsWith('cuchillo')) {
    const t = tierOf(item);
    add(cached('t2_kn_g', () => new THREE.CylinderGeometry(0.020, 0.022, 0.20, 6)), wrap, 0, 0, 0.02, Math.PI / 2);
    add(cached('t2_kn_grd', () => new THREE.BoxGeometry(0.09, 0.03, 0.03)), t >= 5 ? makeMat('#f0c84b') : ironDark, 0, 0, -0.09);
    add(cached('t2_kn_bld', () => new THREE.ConeGeometry(0.036, 0.34, 4).rotateY(Math.PI / 4).scale(0.45, 1, 1)), tierMat(t), 0, 0, -0.27, -Math.PI / 2);
    return g;
  }

  const t = tierOf(item);
  const headMat = tierMat(t);
  handle();
  add(cached('t2_eye', () => new THREE.BoxGeometry(0.062, 0.09, 0.10)), t >= 5 ? makeMat('#d4af37') : ironDark, 0, 0, -0.56);
  if (item.startsWith('pico')) {
    add(cached('t2_pick', () => blade([[-0.035, 0], [-0.02, 0.18, 0.09, 0.32], [-0.09, 0.22, -0.055, 0], [-0.09, -0.22, 0.09, -0.32], [-0.02, -0.18, -0.035, 0]], 0.032)), headMat, 0, 0, -0.56);
  } else if (item.startsWith('azada')) {
    add(cached('t2_hoe', () => new THREE.BoxGeometry(0.16, 0.20, 0.035)), headMat, 0, -0.10, -0.58, 0.22, 0, 0);
  } else {
    add(cached('t2_axe', () => blade([[-0.045, 0], [-0.05, 0.09, -0.12, 0.21], [0, 0.27, 0.13, 0.20], [0.04, 0.14, 0.04, 0]], 0.034)), headMat, 0, 0.02, -0.56);
    add(cached('t2_axe_edge', () => blade([[-0.12, 0.21], [0, 0.27, 0.13, 0.20], [0, 0.31, -0.12, 0.21]], 0.012)), t >= 3 ? headMat : makeMat('#c9c6bd'), 0, 0.02, -0.56);
    add(cached('t2_axe_poll', () => new THREE.BoxGeometry(0.052, 0.07, 0.085)), headMat, 0, -0.07, -0.56);
  }
  if (item.startsWith('hacha')) {
    for (const o of g.children.slice(-3)) { o.rotation.z = Math.PI; o.position.y *= -1; }
  }
  return g;
}

export function createRiggedHumanoid(color, { makeMat, woodMat, hd, look }) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const { bones, skeleton } = createSkeleton();
  body.add(bones[BONE.ROOT]);
  body.updateMatrixWorld(true);
  skeleton.calculateInverses(); // pose base

  const head = { group: new THREE.Group(), lids: new THREE.Group() };
  head.lids.visible = false;
  head.group.add(head.lids);
  head.group.scale.setScalar(1.05);
  bones[BONE.HEAD].add(head.group);

  const tool = new THREE.Group();
  tool.position.set(-0.022, -0.062, -0.002); // dentro del puño derecho
  bones[BONE.HAND_R].add(tool);

  const bowMount = new THREE.Group();
  // Empuñadura del arco en el centro del puño izquierdo; Rx(-90°) orienta palas verticales (+Y mundo) y flecha al frente (-Z mundo) al extender el brazo
  bowMount.position.set(0.014, -0.062, -0.008);
  bowMount.rotation.set(-Math.PI / 2, 0, 0);
  bones[BONE.HAND_L].add(bowMount);

  const offHand = new THREE.Group();
  // Anclaje anatómico en la cara externa del antebrazo izquierdo: la empuñadura trasera coincide con la mano (HAND_L y=-0.24)
  // y la correa de cuero rodea el antebrazo sin flotar ni atravesar el cuerpo.
  offHand.position.set(-0.088, -0.205, -0.015);
  offHand.rotation.set(0.06, -Math.PI / 2, 0.08);
  bones[BONE.FOREARM_L].add(offHand);

  g.userData = {
    body, bones, skeleton, head, tool, bowMount, bowMesh: null, offHand, meshes: [], key: '',
    material: characterMaterials(makeMat, hd),
    color: color || '#b5533c', look: sanitizeLook(look), armor: null, gear: null, offHandItem: null,
    item: null, bowDraw: 0, bowHasArrow: true, bowPitch: 0, swing: 0, action: null, animState: null,
    makeMat, woodMat, hd,
  };
  g.userData.body.scale.setScalar(g.userData.look?.sex === 1 ? 0.955 : 1);
  dressHumanoid(g.userData);
  return g;
}

// opts: { armor: objeto equipado | null, gear: objeto de 9 ranuras | null, look: apariencia (objeto o arreglo), color }
export function applyEquipment(h, opts = {}) {
  const u = h?.userData;
  if (!u?.skeleton) return;
  if (opts.color) u.color = opts.color;
  if (opts.look) u.look = sanitizeLook(opts.look);
  u.body.scale.setScalar(u.look?.sex === 1 ? 0.955 : 1);
  if ('armor' in opts) u.armor = opts.armor || null;
  if ('gear' in opts) {
    u.gear = opts.gear || null;
    const oh = u.gear?.offHand || null;
    if (u.offHandItem !== oh) {
      u.offHandItem = oh;
      u.offHand.clear();
      if (oh) {
        const sm = buildShieldMesh(oh, u.makeMat, u.woodMat, u.hd);
        sm.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = u.hd; } });
        u.offHand.add(sm);
      }
    }
  }
  dressHumanoid(u);
  const helm = u.gear?.head || null;
  if (u.helmItem !== helm) {
    u.helmItem = helm;
    u.helm?.removeFromParent();
    u.helm = greekHelmet(helm, u.makeMat);
    if (u.helm) u.head.group.add(u.helm);
  }
}

export function applyTool(h, item) {
  const u = h?.userData;
  if (!u || u.item === (item || null)) return;
  u.item = item || null;
  u.tool.clear();
  u.bowMount?.clear();
  u.bowMesh = null;
  if (!u.item) return;
  const m = buildToolMesh(u.item, u.makeMat, u.woodMat, u.hd);
  m.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = u.hd; } });
  if (u.item === 'arco' && u.bowMount) {
    u.bowMount.add(m);
    u.bowMesh = m;
  } else {
    u.tool.add(m);
  }
}
