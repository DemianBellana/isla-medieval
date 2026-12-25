// Utilidades de rendimiento GPU para Three.js: fusión de geometrías estáticas por material y liberación limpia.
import * as THREE from 'three';

function mergeGeos(geos) {
  let totalVerts = 0;
  let allHaveUv = true;
  const nonIndexed = geos.map(g => {
    const ni = g.index ? g.toNonIndexed() : g;
    totalVerts += ni.attributes.position.count;
    if (!ni.attributes.uv) allHaveUv = false;
    return ni;
  });

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = allHaveUv ? new Float32Array(totalVerts * 2) : null;

  let vOff = 0;
  for (const g of nonIndexed) {
    const p = g.attributes.position;
    const count = p.count;
    pos.set(p.array, vOff * 3);
    const n = g.attributes.normal;
    if (n) {
      norm.set(n.array, vOff * 3);
    } else {
      g.computeVertexNormals();
      norm.set(g.attributes.normal.array, vOff * 3);
    }
    if (uv && g.attributes.uv) uv.set(g.attributes.uv.array, vOff * 2);
    vOff += count;
    if (g !== geos[nonIndexed.indexOf(g)]) g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

/**
 * Fusiona todos los meshes estáticos dentro de `root` agrupados por (material, castShadow).
 * Conserva intactos los objetos en `skipSet`, luces, InstancedMesh y subárboles con `userData.dynamic` o `name === 'fireRig'`.
 */
export function mergeStaticMeshes(root, { skip = [], castShadowMinRadius = 0.42 } = {}) {
  const skipSet = new Set(skip);
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();
  const buckets = new Map(); // key -> { material, castShadow, receiveShadow, geos: [] }
  const toRemove = [];

  const isDynamicBranch = obj => {
    let cur = obj;
    while (cur && cur !== root) {
      if (skipSet.has(cur) || cur.userData?.dynamic || cur.name === 'fireRig') return true;
      cur = cur.parent;
    }
    return false;
  };

  root.traverse(obj => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
    if (isDynamicBranch(obj)) return;
    if (!obj.geometry || Array.isArray(obj.material)) return;

    const localMat = invRoot.clone().multiply(obj.matrixWorld);
    const g = obj.geometry.clone();
    g.applyMatrix4(localMat);
    if (!g.boundingSphere) g.computeBoundingSphere();
    const r = g.boundingSphere?.radius ?? 0;
    const cast = Boolean(obj.castShadow && r >= castShadowMinRadius);
    const recv = Boolean(obj.receiveShadow);

    const key = `${obj.material.uuid}|${cast ? 1 : 0}|${recv ? 1 : 0}`;
    let b = buckets.get(key);
    if (!b) {
      b = { material: obj.material, castShadow: cast, receiveShadow: recv, geos: [] };
      buckets.set(key, b);
    }
    b.geos.push(g);
    toRemove.push(obj);
  });

  for (const obj of toRemove) obj.parent?.remove(obj);

  for (const b of buckets.values()) {
    const mergedGeo = mergeGeos(b.geos);
    for (const g of b.geos) g.dispose();
    const m = new THREE.Mesh(mergedGeo, b.material);
    m.castShadow = b.castShadow;
    m.receiveShadow = b.receiveShadow;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    root.add(m);
  }
}

/**
 * Libera geometrías y materiales marcados como propios (ownGeo / ownMat) al eliminar un objeto de la escena.
 */
export function disposeOwned(obj) {
  if (!obj) return;
  obj.traverse?.(o => {
    if (o.userData?.ownGeo && o.geometry) o.geometry.dispose();
    if (o.userData?.ownMat && o.material) {
      if (Array.isArray(o.material)) o.material.forEach(m => m?.dispose());
      else o.material.dispose();
    }
  });
}
