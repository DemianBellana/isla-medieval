// Arco medieval recurvo artesanal low-poly con palas flexibles, cuerda dinámica en 2 segmentos,
// flecha encajada alineada al punto de tensión y geometría de flecha voladora.
import * as THREE from 'three';
import { leatherTexture } from './textures.js';

const geoCache = new Map();
const cached = (k, fn) => geoCache.get(k) ?? geoCache.set(k, fn()).get(k);

const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, -1);
const vTipTop = new THREE.Vector3();
const vTipBot = new THREE.Vector3();
const vNock = new THREE.Vector3();
const vRest = new THREE.Vector3(0.028, 0.036, -0.005);
const vArrowDir = new THREE.Vector3();
const vMid = new THREE.Vector3();
const vDir = new THREE.Vector3();

function buildLimbGeo(sign) {
  // Pala recurva tallada en madera (origen en el inicio de la pala y=0, sube/baja hacia sign * 0.50)
  const pts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, sign * 0.16, -0.024),
    new THREE.Vector3(0, sign * 0.34, 0.015),
    new THREE.Vector3(0, sign * 0.49, 0.095),
    new THREE.Vector3(0, sign * 0.54, 0.080),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 12, 0.017, 6, false);
  // Afinar gradualmente hacia la punta (taper) para silueta orgánica de arco medieval
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = Math.abs(pos.getY(i));
    const u = Math.min(1, y / 0.54);
    const scaleX = 1.08 - u * 0.45;
    const scaleZ = 1.25 - u * 0.52;
    const p = curve.getPoint(u);
    pos.setX(i, p.x + (pos.getX(i) - p.x) * scaleX);
    pos.setZ(i, p.z + (pos.getZ(i) - p.z) * scaleZ);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildArrowGroup(makeMat, woodMat, hd = false) {
  const arrow = new THREE.Group();
  const shaftMat = makeMat('#c2945c', { roughness: 0.72 });
  const tipMat = makeMat('#d4dce6', hd ? { roughness: 0.30, metalness: 0.72 } : {});
  const fletchMat = makeMat('#efe4cc');
  const fletchAccent = makeMat('#9c3329');
  const wrapMat = makeMat('#4a2d19');

  // Origen en el culatín (nock = 0,0,0), punta hacia -Z (longitud total 0.96m para que la punta metálica sobresalga incluso a tensión máxima)
  const shaft = new THREE.Mesh(
    cached('bow_arrow_shaft_v3', () => new THREE.CylinderGeometry(0.0095, 0.010, 0.86, 6).rotateX(Math.PI / 2)),
    shaftMat,
  );
  shaft.position.z = -0.43;
  arrow.add(shaft);

  // Punta de flecha de hierro afilada y bien legible
  const tip = new THREE.Mesh(
    cached('bow_arrow_tip_v3', () => new THREE.ConeGeometry(0.025, 0.115, 4).scale(0.58, 1, 1).rotateX(-Math.PI / 2)),
    tipMat,
  );
  tip.position.z = -0.905;
  arrow.add(tip);

  // Atadura junto a la punta
  const tie = new THREE.Mesh(
    cached('bow_arrow_tie_v3', () => new THREE.CylinderGeometry(0.012, 0.012, 0.032, 6).rotateX(Math.PI / 2)),
    wrapMat,
  );
  tie.position.z = -0.845;
  arrow.add(tie);

  // Culatín visible donde calza la cuerda
  const nockCap = new THREE.Mesh(
    cached('bow_arrow_nock_v2', () => new THREE.CylinderGeometry(0.012, 0.011, 0.026, 6).rotateX(Math.PI / 2)),
    wrapMat,
  );
  nockCap.position.z = -0.012;
  arrow.add(nockCap);

  // Plumas estabilizadoras traseras (3 aletas en 120° bien contrastadas)
  const vaneGeo = cached('bow_arrow_vane_v2', () => new THREE.BoxGeometry(0.004, 0.044, 0.135));
  for (let i = 0; i < 3; i++) {
    const v = new THREE.Mesh(vaneGeo, i === 0 ? fletchAccent : fletchMat);
    const ang = (i * Math.PI * 2) / 3;
    v.position.set(Math.sin(ang) * 0.018, Math.cos(ang) * 0.018, -0.095);
    v.rotation.z = -ang;
    arrow.add(v);
  }
  return arrow;
}

export function buildMedievalBow(makeMat, woodMat, hd = false) {
  const root = new THREE.Group();
  root.name = 'medieval-bow';

  const bowWood = makeMat('#7f502a', { map: woodMat?.map ?? null, roughness: 0.76, metalness: 0.04 });
  const gripMat = makeMat('#4c301c', { map: leatherTexture('#4c301c'), roughness: 0.85 });
  const hornMat = makeMat('#c8bc9e', { roughness: 0.55 });
  const stringMat = makeMat('#e6dec8', { roughness: 0.9 });

  // Empuñadura central (riser) en el origen exacto (0,0,0) donde agarra el puño izquierdo
  const grip = new THREE.Mesh(
    cached('bow_grip', () => new THREE.CylinderGeometry(0.022, 0.024, 0.20, 7)),
    gripMat,
  );
  root.add(grip);

  // Anillos de cuero superior e inferior del agarre + pequeño reposaflechas lateral
  for (const y of [-0.095, 0.095]) {
    const ring = new THREE.Mesh(cached('bow_ring', () => new THREE.TorusGeometry(0.023, 0.0045, 5, 10).rotateX(Math.PI / 2)), hornMat);
    ring.position.y = y;
    root.add(ring);
  }
  const rest = new THREE.Mesh(cached('bow_rest', () => new THREE.BoxGeometry(0.022, 0.010, 0.028)), gripMat);
  rest.position.set(0.021, 0.034, -0.004);
  root.add(rest);

  // Palas articuladas (pivote en y = ±0.095 para flexión real al tensar)
  const upperPivot = new THREE.Group();
  upperPivot.position.set(0, 0.095, 0);
  const upperMesh = new THREE.Mesh(cached('bow_limb_top', () => buildLimbGeo(1)), bowWood);
  const upperNock = new THREE.Mesh(cached('bow_nock', () => new THREE.ConeGeometry(0.013, 0.045, 6)), hornMat);
  upperNock.position.set(0, 0.545, 0.080);
  upperNock.rotation.x = -0.35;
  upperPivot.add(upperMesh, upperNock);
  root.add(upperPivot);

  const lowerPivot = new THREE.Group();
  lowerPivot.position.set(0, -0.095, 0);
  const lowerMesh = new THREE.Mesh(cached('bow_limb_bot', () => buildLimbGeo(-1)), bowWood);
  const lowerNock = new THREE.Mesh(cached('bow_nock', () => new THREE.ConeGeometry(0.013, 0.045, 6)), hornMat);
  lowerNock.position.set(0, -0.545, 0.080);
  lowerNock.rotation.x = Math.PI + 0.35;
  lowerPivot.add(lowerMesh, lowerNock);
  root.add(lowerPivot);

  // Cuerda real en 2 segmentos que se estiran hasta el nockPoint móvil
  const segGeo = cached('bow_str_seg_v2', () => new THREE.CylinderGeometry(0.0058, 0.0058, 1, 5));
  const strTop = new THREE.Mesh(segGeo, stringMat);
  const strBot = new THREE.Mesh(segGeo, stringMat);
  root.add(strTop, strBot);

  // Flecha encajada en la cuerda (visible al preparar/tensar, alineada hacia -Z sobre el reposaflechas)
  const nockedArrow = buildArrowGroup(makeMat, woodMat, hd);
  nockedArrow.visible = false;
  root.add(nockedArrow);

  // Marcador local del punto de encaje (permite acoplar la mano derecha al milímetro en 1P)
  const nockAnchor = new THREE.Object3D();
  root.add(nockAnchor);

  root.userData.bowRig = {
    upperPivot,
    lowerPivot,
    strTop,
    strBot,
    nockedArrow,
    nockAnchor,
    lastDraw: -1,
    lastArrow: false,
    lastVib: 0,
  };

  setBowTension(root, 0, false, 0);
  return root;
}

function alignSegment(mesh, a, b) {
  vMid.addVectors(a, b).multiplyScalar(0.5);
  vDir.subVectors(b, a);
  const len = Math.max(0.001, vDir.length());
  mesh.position.copy(vMid);
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(UP, vDir.divideScalar(len));
}

export function setBowTension(bowGroup, draw = 0, showArrow = false, vib = 0, customNockLocal = null) {
  const rig = bowGroup?.userData?.bowRig;
  if (!rig) return;
  const d = Math.max(0, Math.min(1, Number(draw) || 0));
  const v = Number(vib) || 0;
  if (!customNockLocal && Math.abs(d - rig.lastDraw) < 0.002 && rig.lastArrow === !!showArrow && Math.abs(v - rig.lastVib) < 0.002) return;
  rig.lastDraw = d;
  rig.lastArrow = !!showArrow;
  rig.lastVib = v;

  // Flexión realista de las palas al tensar la cuerda (rotación positiva en upper lleva +Y hacia +Z)
  const bend = d * 0.24 + v * 0.04;
  rig.upperPivot.rotation.x = bend;
  rig.lowerPivot.rotation.x = -bend;

  // Calcular extremos reales de las palas tras la flexión
  const cB = Math.cos(bend), sB = Math.sin(bend);
  const tipY = 0.53, tipZ = 0.082;
  vTipTop.set(0, 0.095 + tipY * cB - tipZ * sB, tipY * sB + tipZ * cB);
  vTipBot.set(0, -0.095 - (tipY * cB - tipZ * sB), tipY * sB + tipZ * cB);

  // Punto de encaje móvil de la cuerda (por defecto en +Z, o acoplado directamente a los dedos derechos en 3P)
  const defaultZ = 0.085 + d * 0.435 + v * 0.045;
  const defaultX = showArrow ? 0.028 : 0;
  const defaultY = showArrow ? 0.036 : 0;
  if (customNockLocal) {
    vNock.set(
      Math.max(-0.22, Math.min(0.28, customNockLocal.x)),
      Math.max(-0.14, Math.min(0.18, customNockLocal.y)),
      Math.max(0.08, Math.min(0.62, customNockLocal.z)),
    );
  } else {
    vNock.set(defaultX, defaultY, defaultZ);
  }
  rig.nockAnchor?.position.copy(vNock);

  alignSegment(rig.strTop, vTipTop, vNock);
  alignSegment(rig.strBot, vTipBot, vNock);

  rig.nockedArrow.visible = !!showArrow;
  if (showArrow) {
    rig.nockedArrow.position.copy(vNock);
    if (customNockLocal) {
      // Alinear el asta exactamente desde la mano derecha (vNock) apoyándose sobre el reposaflechas (vRest)
      vArrowDir.subVectors(vRest, vNock).normalize();
      rig.nockedArrow.quaternion.setFromUnitVectors(FWD, vArrowDir);
    } else {
      rig.nockedArrow.rotation.set(0, 0, 0);
    }
  }
}
