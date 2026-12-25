// Red de calles adoquinadas y caminos secundarios de tierra compactada integrados al terreno.
import * as THREE from 'three';
import { height } from '/shared/world.js';
import { HD, mat, mesh, texture, boxG } from './models.js';

function makeRoadStrip(x0, z0, x1, z1, width, material, parent, segs = 1, yOff = 0.045) {
  const dx = x1 - x0, dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 0.2) return;
  const angle = Math.atan2(dx, dz);
  const geo = new THREE.PlaneGeometry(width, len, 2, Math.max(1, segs));
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i), lz = pos.getZ(i);
    const wx = mx + lx * cos + lz * sin;
    const wz = mz - lx * sin + lz * cos;
    pos.setXYZ(i, wx, height(wx, wz) + yOff, wz);
    uv.setXY(i, (lx + width / 2) / 2.2, (lz + len / 2) / 2.6);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = HD;
  parent.add(m);
}

function makeDirtTex() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#8b7352';
  ctx.fillRect(0, 0, 128, 128);
  // Huellas sutiles de carreta + granulado orgánico
  ctx.fillStyle = 'rgba(58,44,28,0.22)';
  ctx.fillRect(22, 0, 16, 128);
  ctx.fillRect(90, 0, 16, 128);
  for (let i = 0; i < 650; i++) {
    const x = (i * 47) % 128, y = (i * 83) % 128;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(175,155,120,0.22)' : 'rgba(62,48,30,0.18)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function buildCityRoads(scene) {
  const root = new THREE.Group();
  root.name = 'cityRoads';
  scene.add(root);

  const cobbleTex = texture('roadCobble', [144, 132, 114], 32, 'brick').clone();
  cobbleTex.wrapS = cobbleTex.wrapT = THREE.RepeatWrapping;
  cobbleTex.needsUpdate = true;
  const cobbleMat = mat('#ffffff', { map: cobbleTex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1 });
  const dirtMat = mat('#ffffff', { map: makeDirtTex(), roughness: 0.96, polygonOffset: true, polygonOffsetFactor: -1 });
  const curbMat = mat('#8a8275', { roughness: 0.9 });

  // ---- 4 AVENIDAS PRINCIPALES ADOQUINADAS (ancho 5.4m) ----
  // 1. Avenida Norte: Plaza -> Atrio de la Iglesia (-4, -32)
  makeRoadStrip(-2.0, -9.8, -4.0, -32.2, 5.4, cobbleMat, root, 6, 0.055);
  // 2. Avenida Sur: Plaza -> Entrada del Banco Real (4, 34)
  makeRoadStrip(2.0, 9.8, 4.0, 34.4, 5.4, cobbleMat, root, 6, 0.055);
  // 3. Avenida Este: Plaza -> Muelle del Puerto de Mateo (91, 0)
  makeRoadStrip(9.8, 0, 52.0, 0, 5.4, cobbleMat, root, 10, 0.055);
  makeRoadStrip(51.5, 0, 91.2, 0, 4.4, dirtMat, root, 16, 0.05);
  // 4. Avenida Oeste: Plaza -> Salida Oeste (-52, 0)
  makeRoadStrip(-9.8, 0, -52.0, 0, 5.4, cobbleMat, root, 10, 0.055);

  // ---- PASEOS Y PASILLOS DEL GRAN MERCADO (tierra compactada + adoquín) ----
  makeRoadStrip(-16.5, -16.5, -16.5, 16.5, 3.8, dirtMat, root, 6, 0.042); // Pasillo Ala Oeste (Herrería <-> Agricultura)
  makeRoadStrip(16.5, -16.5, 16.5, 16.5, 3.8, dirtMat, root, 6, 0.042);   // Pasillo Ala Este (Carnicería <-> Carpintería)
  makeRoadStrip(-2.0, -17.5, 14.0, -17.5, 3.2, dirtMat, root, 4, 0.042);  // Paseo Sector 5 (Artesanía)
  makeRoadStrip(-14.0, 17.5, 2.0, 17.5, 3.2, dirtMat, root, 4, 0.042);    // Paseo Sector 6 (Comercio General)

  // ---- CAMINOS SECUNDARIOS HACIA CASAS Y TALLERES DE NPC ----
  makeRoadStrip(16.5, -12.0, 30.0, -12.0, 2.8, dirtMat, root, 4, 0.04);   // Tomás (Carnicería)
  makeRoadStrip(-16.5, -8.5, -32.0, -8.5, 2.8, dirtMat, root, 4, 0.04);   // Borin (Herrería)
  makeRoadStrip(-16.5, 16.0, -25.5, 23.0, 2.8, dirtMat, root, 4, 0.04);   // Clara (Agricultora)
  makeRoadStrip(16.5, 16.0, 27.0, 20.0, 2.8, dirtMat, root, 4, 0.04);     // Bruno (Carpintero)
  makeRoadStrip(26.0, 0.0, 33.0, 4.0, 2.6, dirtMat, root, 3, 0.04);       // Casa Este
  makeRoadStrip(-26.0, 0.0, -33.0, 9.5, 2.6, dirtMat, root, 3, 0.04);     // Casa Oeste

  // ---- BORDILLOS DE PIEDRA INSTANCIADOS EN LAS AVENIDAS PRINCIPALES ----
  const curbSpots = [];
  for (let z = -12; z >= -30; z -= 3.2) {
    const cx = -2.0 + ((-10 - z) / 22) * -2.0;
    curbSpots.push([cx - 2.85, z, 0], [cx + 2.85, z, 0]);
  }
  for (let z = 12; z <= 32; z += 3.2) {
    const cx = 2.0 + ((z - 10) / 24) * 2.0;
    curbSpots.push([cx - 2.85, z, 0], [cx + 2.85, z, 0]);
  }
  for (let x = 12; x <= 48; x += 3.5) {
    curbSpots.push([x, -2.85, Math.PI / 2], [x, 2.85, Math.PI / 2]);
  }
  for (let x = -12; x >= -48; x -= 3.5) {
    curbSpots.push([x, -2.85, Math.PI / 2], [x, 2.85, Math.PI / 2]);
  }
  const curbInst = new THREE.InstancedMesh(boxG(0.28, 0.16, 1.9), curbMat, curbSpots.length);
  const dummy = new THREE.Object3D();
  curbSpots.forEach(([x, z, rot], i) => {
    dummy.position.set(x, height(x, z) + 0.08, z);
    dummy.rotation.set(0, rot, 0);
    dummy.updateMatrix();
    curbInst.setMatrixAt(i, dummy.matrix);
  });
  curbInst.receiveShadow = HD;
  curbInst.computeBoundingSphere();
  root.add(curbInst);

  return { group: root };
}
