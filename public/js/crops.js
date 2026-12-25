// Cultivos y huertas medievales realistas (trigo, zanahoria y repollo decorativo).
// Geometrías fusionadas por (especie, etapa) con colores por vértice y caché global:
// cada parcela usa solo 1 llamada de dibujo para todas sus plantas, con 6 etapas visuales reales.
import * as THREE from 'three';

const geoCache = new Map();
let soilTexCache = null;
let matSoilDry = null;
let matSoilWet = null;
let matCropFoliage = null;

// Hash determinista ligero para variación natural sin aleatoriedad inestable
function h01(a, b, c = 0) {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

// Textura procedural de tierra labrada con surcos, terrones y materia orgánica
function getSoilTexture() {
  if (soilTexCache) return soilTexCache;
  const N = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(N, N);
  const d = img.data;
  for (let y = 0; y < N; y++) {
    // 4 surcos horizontales a lo largo de Z
    const furrow = Math.sin((y / N) * Math.PI * 8);
    const ridgeShade = furrow * 18;
    for (let x = 0; x < N; x++) {
      const n1 = Math.sin(x * 0.42 + y * 0.27) * Math.cos(x * 0.19 - y * 0.51);
      const n2 = (h01(x, y, 3) - 0.5) * 26;
      const clod = h01(Math.floor(x / 3), Math.floor(y / 3), 9) > 0.78 ? -16 : 0;
      const straw = h01(x, y, 17) > 0.992 ? 32 : 0;
      const i = (y * N + x) * 4;
      d[i + 0] = Math.max(24, Math.min(220, 108 + ridgeShade + n1 * 12 + n2 + clod + straw));
      d[i + 1] = Math.max(18, Math.min(200, 79 + ridgeShade * 0.8 + n1 * 9 + n2 * 0.8 + clod * 0.8 + straw * 0.85));
      d[i + 2] = Math.max(12, Math.min(180, 52 + ridgeShade * 0.6 + n1 * 6 + n2 * 0.6 + clod * 0.6 + straw * 0.45));
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  soilTexCache = t;
  return t;
}

// Geometría de tierra labrada con 4 surcos elevados y sombreado ambiental en los canales
function getFurrowedSoilGeo(width = 1.94, depth = 1.94, rows = 4) {
  const key = `soil_${width}_${depth}_${rows}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const segX = 16;
  const segZ = rows * 6;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const u = (z / depth + 0.5) * rows; // 0..rows
    const ridge = Math.sin(u * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5; // 0 en canal, 1 en lomo
    const edgeFadeX = Math.min(1, (width * 0.5 - Math.abs(x)) / 0.16);
    const edgeFadeZ = Math.min(1, (depth * 0.5 - Math.abs(z)) / 0.14);
    const micro = (h01(Math.round(x * 10), Math.round(z * 10), 5) - 0.5) * 0.022;
    const h = 0.06 + (0.04 + ridge * 0.068 + micro) * Math.max(0.15, Math.min(edgeFadeX, edgeFadeZ));
    pos.setY(i, h);
    // Oscurecer suavemente los canales entre surcos para profundidad real
    const shade = 0.72 + ridge * 0.30 + micro * 1.4;
    colors[i * 3 + 0] = shade;
    colors[i * 3 + 1] = shade * 0.98;
    colors[i * 3 + 2] = shade * 0.94;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geoCache.set(key, geo);
  return geo;
}

// Acumulador ligero de geometría fusionada con colores por vértice (1 solo draw call por etapa)
function makeMeshBuilder() {
  const pos = [];
  const nor = [];
  const col = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  const n3 = new THREE.Matrix3();
  const q = new THREE.Quaternion();
  const eu = new THREE.Euler();
  const sc = new THREE.Vector3();
  const tr = new THREE.Vector3();
  const c = new THREE.Color();

  function addGeo(srcGeo, x, y, z, rx, ry, rz, sx, sy, sz, hexColor, shadeJitter = 0) {
    eu.set(rx, ry, rz, 'YXZ');
    q.setFromEuler(eu);
    sc.set(sx, sy, sz);
    tr.set(x, y, z);
    m4.compose(tr, q, sc);
    n3.getNormalMatrix(m4);
    c.set(hexColor);
    if (shadeJitter) c.offsetHSL(shadeJitter * 0.03, shadeJitter * 0.06, shadeJitter * 0.08);

    const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo;
    const pAttr = g.attributes.position;
    const nAttr = g.attributes.normal;
    for (let i = 0; i < pAttr.count; i++) {
      v.fromBufferAttribute(pAttr, i).applyMatrix4(m4);
      n.fromBufferAttribute(nAttr, i).applyMatrix3(n3).normalize();
      pos.push(v.x, v.y, v.z);
      nor.push(n.x, n.y, n.z);
      // Oscurecer sutilmente la base para efecto de contacto en la tierra
      const baseAo = Math.min(1, 0.78 + Math.max(0, v.y - 0.08) * 0.65);
      col.push(c.r * baseAo, c.g * baseAo, c.b * baseAo);
    }
    if (srcGeo.index) g.dispose();
  }

  function build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return geo;
  }

  return { addGeo, build };
}

// Primitivas base reutilizables para construir hojas, tallos, espigas, raíces y repollos
function makeBladeGeo() {
  const geo = new THREE.BufferGeometry();
  // Hoja estilizada ligeramente curvada hacia afuera (2 segmentos, doble cara)
  const verts = new Float32Array([
    -0.022, 0.00, 0.00,   0.022, 0.00, 0.00,   0.016, 0.14, 0.02,
    -0.022, 0.00, 0.00,   0.016, 0.14, 0.02,  -0.016, 0.14, 0.02,
    -0.016, 0.14, 0.02,   0.016, 0.14, 0.02,   0.000, 0.28, 0.08,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

function makeBroadLeafGeo() {
  // Hoja ancha ahuecada para repollos y hortalizas
  const geo = new THREE.BufferGeometry();
  const verts = new Float32Array([
     0.00, 0.00, 0.00,   0.08, 0.05, 0.04,   0.06, 0.14, 0.02,
     0.00, 0.00, 0.00,   0.06, 0.14, 0.02,  -0.06, 0.14, 0.02,
     0.00, 0.00, 0.00,  -0.06, 0.14, 0.02,  -0.08, 0.05, 0.04,
    -0.06, 0.14, 0.02,   0.06, 0.14, 0.02,   0.00, 0.21, -0.02,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

const PRIMS = {};
function prims() {
  if (PRIMS.ready) return PRIMS;
  PRIMS.stalk = new THREE.CylinderGeometry(0.008, 0.013, 1, 5);
  PRIMS.stalk.translate(0, 0.5, 0);
  PRIMS.ear = new THREE.CylinderGeometry(0.012, 0.022, 0.22, 5);
  PRIMS.ear.translate(0, 0.11, 0);
  PRIMS.seed = new THREE.DodecahedronGeometry(0.028, 0);
  PRIMS.root = new THREE.CylinderGeometry(0.046, 0.024, 0.12, 6);
  PRIMS.root.translate(0, 0.04, 0);
  PRIMS.heart = new THREE.IcosahedronGeometry(0.11, 1);
  PRIMS.blade = makeBladeGeo();
  PRIMS.broadLeaf = makeBroadLeafGeo();
  PRIMS.ready = true;
  return PRIMS;
}

// Determina etapa visual 1..5 a partir del progreso real del servidor (0..1)
// (Etapa 0 = parcela vacía sin cultivo)
export function cropStageFromProgress(p) {
  if (p >= 1) return 5;       // 6. Listo para cosechar
  if (p >= 0.65) return 4;    // 5. Cultivo desarrollado
  if (p >= 0.35) return 3;    // 4. Planta en crecimiento
  if (p >= 0.12) return 2;    // 3. Primeros brotes
  return 1;                   // 2. Semillas plantadas
}

// Construye y cachea la geometría completa de una especie + etapa para una cama de cultivo
export function getCropStageGeometry(species, stage, width = 1.80, depth = 1.80, rows = 4) {
  const key = `crop_${species}_${stage}_${width}_${depth}_${rows}`;
  if (geoCache.has(key)) return geoCache.get(key);

  const P = prims();
  const b = makeMeshBuilder();
  const baseY = 0.135; // apoyado directamente en el lomo del surco
  const cols = Math.max(4, Math.round(width * 2.6));

  for (let r = 0; r < rows; r++) {
    const rowZ = ((r + 0.5) / rows - 0.5) * depth;
    for (let c = 0; c < cols; c++) {
      const jx = (h01(r, c, 1) - 0.5) * (width / cols) * 0.48;
      const jz = (h01(r, c, 2) - 0.5) * 0.11;
      const x = ((c + 0.5) / cols - 0.5) * width + jx;
      const z = rowZ + jz;
      const rnd = h01(r, c, 3);
      const yaw = h01(r, c, 4) * Math.PI * 2;
      const tone = (h01(r, c, 5) - 0.5) * 1.4;

      // ETAPA 1: Semillas recién plantadas en los surcos
      if (stage === 1) {
        const seedCol = species === 'semilla_trigo' ? '#cbb26d' : '#a88c5d';
        for (let k = 0; k < 2; k++) {
          const ox = (h01(r + k, c, 7) - 0.5) * 0.10;
          const oz = (h01(r, c + k, 8) - 0.5) * 0.08;
          b.addGeo(P.seed, x + ox, baseY + 0.008, z + oz, rnd, yaw + k, 0, 1.1, 0.55, 0.85, seedCol, tone * 0.4);
        }
        continue;
      }

      // ETAPA 2: Primeros brotes tiernos
      if (stage === 2) {
        const blades = species === 'semilla_trigo' ? 3 : 2;
        for (let k = 0; k < blades; k++) {
          const a = yaw + (k / blades) * Math.PI * 2 + (h01(r, c, k + 10) - 0.5) * 0.4;
          const hScale = 0.55 + h01(r, c, k + 20) * 0.35;
          b.addGeo(P.blade, x, baseY, z, 0.25 + rnd * 0.15, a, 0, 0.85, hScale, 0.85, '#86be47', tone);
        }
        continue;
      }

      // --- TRIGO: tallos finos, hojas arqueadas y espigas doradas ---
      if (species === 'semilla_trigo') {
        const tufts = stage === 3 ? 4 : stage === 4 ? 6 : 7;
        const hBase = stage === 3 ? 0.36 : stage === 4 ? 0.62 : 0.78;
        const stalkCol = stage === 3 ? '#5e9634' : stage === 4 ? '#9bb042' : '#cfa646';
        const leafCol = stage === 3 ? '#6ca83b' : stage === 4 ? '#88a33e' : '#b8943c';
        const earCol = stage === 4 ? '#c7be52' : '#e5bd52';

        for (let k = 0; k < tufts; k++) {
          const ang = (k / tufts) * Math.PI * 2 + yaw * 0.7;
          const rad = 0.03 + h01(r, c, k + 31) * 0.10;
          const sx = x + Math.cos(ang) * rad;
          const sz = z + Math.sin(ang) * rad;
          const h = hBase * (0.78 + h01(r, c, k + 41) * 0.42);
          const leanX = (h01(r, c, k + 51) - 0.5) * 0.24;
          const leanZ = (h01(r, c, k + 61) - 0.5) * 0.24;
          const tJit = (h01(r, c, k + 71) - 0.5) * 1.1;

          // Tallo principal
          b.addGeo(P.stalk, sx, baseY, sz, leanX, ang, leanZ, 1.0, h, 1.0, stalkCol, tJit);
          // Hoja lateral a media altura
          b.addGeo(P.blade, sx, baseY + h * 0.28, sz, 0.42, ang + 1.1, 0, 0.9, 0.85 + stage * 0.12, 0.9, leafCol, tJit);

          // Espiga inclinada en etapas 4 (desarrollado) y 5 (maduro dorado)
          if (stage >= 4) {
            const topX = sx + Math.sin(leanZ) * h * 0.85;
            const topZ = sz + Math.sin(leanX) * h * 0.85;
            const topY = baseY + h * 0.94;
            const earScale = stage === 5 ? 1.15 : 0.72;
            b.addGeo(P.ear, topX, topY, topZ, leanX + 0.34, ang, leanZ * 0.8, earScale, earScale, earScale, earCol, tJit * 0.6);
          }
        }
        continue;
      }

      // --- REPOLLO (huerta medieval decorativa de Clara): hojas anchas superpuestas ---
      if (species === 'repollo') {
        const s = 0.75 + rnd * 0.35;
        // Corazón compacto de repollo
        b.addGeo(P.heart, x, baseY + 0.08 * s, z, 0, yaw, 0, 1.05 * s, 0.82 * s, 1.05 * s, '#96c96a', tone * 0.5);
        // Corona interior de hojas curvadas
        for (let k = 0; k < 5; k++) {
          const a = yaw + (k / 5) * Math.PI * 2;
          b.addGeo(P.broadLeaf, x + Math.cos(a) * 0.05 * s, baseY + 0.02, z + Math.sin(a) * 0.05 * s, 0.36, a, 0, 1.05 * s, 1.0 * s, 1.05 * s, '#6ca94a', tone);
        }
        // Corona exterior abierta de hojas anchas oscuras
        for (let k = 0; k < 6; k++) {
          const a = yaw + ((k + 0.5) / 6) * Math.PI * 2;
          b.addGeo(P.broadLeaf, x + Math.cos(a) * 0.08 * s, baseY + 0.01, z + Math.sin(a) * 0.08 * s, 0.78, a, 0, 1.35 * s, 1.15 * s, 1.35 * s, '#4c8635', tone);
        }
        continue;
      }

      // --- ZANAHORIA (y hortalizas de raíz): follaje plumoso verde + corona naranja en madurez ---
      const fronds = stage === 3 ? 5 : stage === 4 ? 7 : 8;
      const frondH = stage === 3 ? 0.85 : stage === 4 ? 1.15 : 1.32;
      const frondCol = stage === 3 ? '#589c3b' : stage === 4 ? '#458a30' : '#3a7d28';

      // Raíz naranja asomando de la tierra en etapas 4 y 5
      if (stage >= 4) {
        const rootScale = stage === 5 ? (0.95 + rnd * 0.30) : 0.62;
        b.addGeo(P.root, x, baseY + (stage === 5 ? 0.012 : -0.01), z, 0, yaw, 0, rootScale, rootScale, rootScale, '#e06e1e', tone * 0.35);
      }

      for (let k = 0; k < fronds; k++) {
        const a = yaw + (k / fronds) * Math.PI * 2 + (h01(r, c, k + 81) - 0.5) * 0.3;
        const tilt = 0.28 + (k % 2) * 0.34 + h01(r, c, k + 91) * 0.16;
        const scH = frondH * (0.82 + h01(r, c, k + 101) * 0.36);
        const colUse = k % 2 === 0 ? frondCol : '#5ea63e';
        b.addGeo(P.blade, x, baseY + (stage >= 4 ? 0.04 : 0), z, tilt, a, 0, 1.15, scH, 1.0, colUse, tone);
      }
    }
  }

  const geo = b.build();
  geoCache.set(key, geo);
  return geo;
}

// Materiales compartidos para suelo seco/húmedo y follaje de cultivos
function getSharedMaterials(matFn, hd) {
  if (!matSoilDry) {
    const tex = getSoilTexture();
    matSoilDry = matFn('#c7a482', { map: tex, vertexColors: true, roughness: 0.96 });
    matSoilWet = matFn('#755942', { map: tex, vertexColors: true, roughness: 0.82 });
    matCropFoliage = new THREE.MeshLambertMaterial({
      color: '#ffffff',
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    if (hd) {
      matCropFoliage = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.84,
        metalness: 0.0,
        side: THREE.DoubleSide,
      });
    }
  }
  return { matSoilDry, matSoilWet, matCropFoliage };
}

// Construye una parcela agrícola medieval realista (marco de madera + tierra con 4 surcos + contenedor de cultivo)
export function buildCropPlot(parent, { mat, mesh, boxG, woodMat, hd }) {
  const { matSoilDry: dryM, matCropFoliage: cropM } = getSharedMaterials(mat, hd);
  const frameMat = woodMat;
  const postMat = mat('#5b412a');

  // Marco bajo de tablones de roble encajado en la tierra (evita el aspecto de caja flotante)
  const W = 2.06, H = 0.17, T = 0.09;
  mesh(boxG(W, H, T), frameMat, 0, H * 0.45, -1.0, parent);
  mesh(boxG(W, H, T), frameMat, 0, H * 0.45,  1.0, parent);
  mesh(boxG(T, H, W - T), frameMat, -1.0, H * 0.45, 0, parent);
  mesh(boxG(T, H, W - T), frameMat,  1.0, H * 0.45, 0, parent);
  for (const sx of [-1.0, 1.0]) {
    for (const sz of [-1.0, 1.0]) {
      mesh(boxG(0.13, 0.24, 0.13), postMat, sx, 0.11, sz, parent);
    }
  }

  // Cama de tierra labrada con 4 surcos esculpidos
  const soilMesh = new THREE.Mesh(getFurrowedSoilGeo(1.94, 1.94, 4), dryM);
  soilMesh.name = 'cropSoil';
  soilMesh.receiveShadow = hd;
  parent.add(soilMesh);

  // Malla única de plantas (geometría intercambiable desde caché por especie y etapa)
  const cropMesh = new THREE.Mesh(new THREE.BufferGeometry(), cropM);
  cropMesh.name = 'cropPlants';
  cropMesh.visible = false;
  cropMesh.castShadow = hd;
  cropMesh.receiveShadow = hd;
  parent.add(cropMesh);

  parent.userData.cropSig = '';
}

// Actualiza visualmente una parcela según el estado real del servidor (s.crop = { seed, p, water })
export function updateCropPlot(group, crop, { mat, hd } = {}) {
  const soilMesh = group.getObjectByName('cropSoil');
  const cropMesh = group.getObjectByName('cropPlants');
  if (!soilMesh || !cropMesh) return;

  const { matSoilDry: dryM, matSoilWet: wetM } = getSharedMaterials(mat, hd);
  const wet = Boolean(crop && (crop.water ?? 0) > 0);
  const seed = crop?.seed ?? '';
  const stage = crop ? cropStageFromProgress(crop.p ?? 0) : 0;
  const sig = `${seed}|${stage}|${wet ? 1 : 0}`;
  if (group.userData.cropSig === sig) return;
  group.userData.cropSig = sig;

  soilMesh.material = wet ? wetM : dryM;
  if (!crop || stage === 0) {
    cropMesh.visible = false;
    return;
  }
  cropMesh.geometry = getCropStageGeometry(seed, stage, 1.78, 1.76, 4);
  cropMesh.visible = true;
}

// Construye un cantero decorativo medieval (usado en la huerta de Clara en el pueblo)
export function buildVillageGardenBed(parent, { width, depth, species, stage = 5, rows = 2, x = 0, z = 0, mat, mesh, boxG, woodMat, hd }) {
  const { matSoilWet: wetM, matCropFoliage: cropM } = getSharedMaterials(mat, hd);
  const bed = new THREE.Group();
  bed.position.set(x, 0, z);
  parent.add(bed);

  const H = 0.18, T = 0.08;
  const postMat = mat('#543b25');
  mesh(boxG(width + T, H, T), woodMat, 0, H * 0.45, -depth / 2, bed);
  mesh(boxG(width + T, H, T), woodMat, 0, H * 0.45,  depth / 2, bed);
  mesh(boxG(T, H, depth), woodMat, -width / 2, H * 0.45, 0, bed);
  mesh(boxG(T, H, depth), woodMat,  width / 2, H * 0.45, 0, bed);
  for (const sx of [-width / 2, width / 2]) {
    for (const sz of [-depth / 2, depth / 2]) {
      mesh(boxG(0.11, 0.24, 0.11), postMat, sx, 0.11, sz, bed);
    }
  }

  const soilMesh = new THREE.Mesh(getFurrowedSoilGeo(width - 0.04, depth - 0.04, rows), wetM);
  soilMesh.receiveShadow = hd;
  bed.add(soilMesh);

  const plantMesh = new THREE.Mesh(getCropStageGeometry(species, stage, width - 0.16, depth - 0.16, rows), cropM);
  plantMesh.castShadow = hd;
  plantMesh.receiveShadow = hd;
  bed.add(plantMesh);
  return bed;
}
