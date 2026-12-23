// Resaltador 3D ligero de límites reales de parcelas (16x16 m) adaptado al terreno.
// Muestra postes medievales en las 4 esquinas, línea perimetral sobre el relieve y banda translúcida
// diferenciando parcelas libres, propias, en venta y ocupadas sin afectar el rendimiento.
import * as THREE from 'three';
import {
  PARCEL_SIZE, PARCEL_CATEGORY_META,
  parcelCoord, parseParcelId, parcelBuyable, parcelPrice, parcelCategory,
} from '/shared/parcels.js';
import { height, SPAWN, TOWN_R } from '/shared/world.js';

const STATUS_STYLE = {
  available: { color: 0x52e07e, hex: '#52e07e', label: 'Libre' },
  mine:      { color: 0xf4c856, hex: '#f4c856', label: 'Tu propiedad' },
  forSale:   { color: 0xff9c3b, hex: '#ff9c3b', label: 'En venta' },
  owned:     { color: 0xe55b4e, hex: '#e55b4e', label: 'Ocupada' },
};

const SAMPLES_PER_SIDE = 8; // 32 vértices por perímetro (suave sobre pendientes, 1 draw call)

export function createParcelHighlight(scene, hooks = {}) {
  const group = new THREE.Group();
  group.name = 'parcel-highlight-3d';
  group.visible = false;
  scene.add(group);

  // Geometrías compartidas de postes de esquina (reutilizadas sin re-alocar)
  const stakeGeo = new THREE.CylinderGeometry(0.07, 0.09, 1.05, 6);
  const capGeo = new THREE.OctahedronGeometry(0.16, 0);
  const stakeMat = new THREE.MeshLambertMaterial({ color: 0x5c3e24 });
  const capMat = new THREE.MeshBasicMaterial({ color: 0x52e07e, transparent: true, opacity: 0.9 });
  const lineMat = new THREE.LineBasicMaterial({ color: 0x52e07e, transparent: true, opacity: 0.92 });
  const ribbonMat = new THREE.MeshBasicMaterial({
    color: 0x52e07e,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const stakes = [];
  const caps = [];
  for (let i = 0; i < 4; i++) {
    const post = new THREE.Mesh(stakeGeo, stakeMat);
    const cap = new THREE.Mesh(capGeo, capMat);
    group.add(post, cap);
    stakes.push(post);
    caps.push(cap);
  }

  let borderLine = null;
  let ribbonMesh = null;

  let pinnedId = null;     // ID "px,pz" fijado manualmente desde [J]
  let autoNearby = true;   // Identificación automática al caminar fuera de la plaza
  let renderedSig = '';
  let activeInfo = null;   // estado actual visible para HUD pill / debug
  let checkAcc = 0;

  const pillEl = document.getElementById('parcel-pill');

  function disposeDynamic() {
    if (borderLine) { group.remove(borderLine); borderLine.geometry.dispose(); borderLine = null; }
    if (ribbonMesh) { group.remove(ribbonMesh); ribbonMesh.geometry.dispose(); ribbonMesh = null; }
  }

  function buildGeometry(info, status) {
    disposeDynamic();
    const st = STATUS_STYLE[status] ?? STATUS_STYLE.available;
    capMat.color.setHex(st.color);
    lineMat.color.setHex(st.color);
    ribbonMat.color.setHex(st.color);

    const { minX, maxX, minZ, maxZ } = info;
    const inset = 0.18;
    const corners = [
      [minX + inset, minZ + inset],
      [maxX - inset, minZ + inset],
      [maxX - inset, maxZ - inset],
      [minX + inset, maxZ - inset],
    ];

    for (let i = 0; i < 4; i++) {
      const [cx, cz] = corners[i];
      const gy = height(cx, cz);
      stakes[i].position.set(cx, gy + 0.50, cz);
      caps[i].position.set(cx, gy + 1.18, cz);
    }

    // Muestrear el perímetro siguiendo el relieve exacto del terreno
    const pts = [];
    for (let side = 0; side < 4; side++) {
      const [x0, z0] = corners[side];
      const [x1, z1] = corners[(side + 1) % 4];
      for (let s = 0; s < SAMPLES_PER_SIDE; s++) {
        const f = s / SAMPLES_PER_SIDE;
        const x = x0 + (x1 - x0) * f;
        const z = z0 + (z1 - z0) * f;
        pts.push(new THREE.Vector3(x, height(x, z) + 0.14, z));
      }
    }

    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    borderLine = new THREE.LineLoop(lineGeo, lineMat);
    borderLine.renderOrder = 4;
    group.add(borderLine);

    // Banda vertical translúcida de 0.30 m sobre el perímetro
    const n = pts.length;
    const positions = new Float32Array(n * 2 * 3);
    const indices = [];
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      positions[i * 6 + 0] = p.x;
      positions[i * 6 + 1] = p.y - 0.04;
      positions[i * 6 + 2] = p.z;
      positions[i * 6 + 3] = p.x;
      positions[i * 6 + 4] = p.y + 0.28;
      positions[i * 6 + 5] = p.z;
      const next = (i + 1) % n;
      const a = i * 2, b = i * 2 + 1, c = next * 2, d = next * 2 + 1;
      indices.push(a, c, b, b, c, d);
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    rGeo.setIndex(indices);
    ribbonMesh = new THREE.Mesh(rGeo, ribbonMat);
    ribbonMesh.renderOrder = 3;
    group.add(ribbonMesh);
  }

  function renderPill() {
    if (!pillEl) return;
    if (!activeInfo) {
      pillEl.classList.add('hidden');
      return;
    }
    const st = STATUS_STYLE[activeInfo.status] ?? STATUS_STYLE.available;
    const catMeta = PARCEL_CATEGORY_META[activeInfo.category];
    const ownerPart = activeInfo.status === 'mine' ? 'Tu propiedad'
      : activeInfo.status === 'forSale' ? `En venta (${activeInfo.price} oro · ${activeInfo.ownerName})`
      : activeInfo.status === 'owned' ? `De ${activeInfo.ownerName}`
      : `Libre · ${activeInfo.price} oro`;
    const distTxt = activeInfo.pinned && activeInfo.dist > 14 ? ` · ${activeInfo.dist} m` : '';

    pillEl.classList.remove('hidden');
    pillEl.replaceChildren();

    const dot = document.createElement('span');
    dot.className = 'pp-dot';
    dot.style.background = st.hex;

    const txt = document.createElement('span');
    txt.className = 'pp-text';
    txt.textContent = `Parcela (${activeInfo.id}) · ${catMeta?.label ?? activeInfo.category} · ${ownerPart}${distTxt}`;

    const btnInspect = document.createElement('button');
    btnInspect.type = 'button';
    btnInspect.className = 'pp-btn';
    btnInspect.textContent = 'Ver';
    btnInspect.onclick = () => hooks.onInspect?.(activeInfo.id);

    const btnClear = document.createElement('button');
    btnClear.type = 'button';
    btnClear.className = 'pp-btn';
    btnClear.textContent = activeInfo.pinned ? 'Quitar' : 'Ocultar';
    btnClear.onclick = () => {
      if (activeInfo.pinned) clearPin();
      else { autoNearby = false; clearVisual(); }
    };

    pillEl.append(dot, txt, btnInspect, btnClear);
  }

  function clearVisual() {
    group.visible = false;
    renderedSig = '';
    activeInfo = null;
    renderPill();
  }

  function resolveParcelState(id, parcelsMap, myId, playerPos) {
    const info = parseParcelId(id);
    if (!info) return null;
    const existing = parcelsMap?.get(info.id) ?? null;
    if (!existing) {
      const check = parcelBuyable(info.px, info.pz);
      if (!check.ok) return null;
    }
    const category = existing?.category || parcelCategory(info.px, info.pz);
    const status = !existing ? 'available' : existing.owner === myId ? 'mine' : existing.forSale ? 'forSale' : 'owned';
    const price = existing?.forSale ?? parcelPrice(info.px, info.pz);
    const dist = playerPos ? Math.round(Math.hypot(info.cx - playerPos.x, info.cz - playerPos.z)) : 0;
    return {
      id: info.id,
      info,
      category,
      status,
      price,
      ownerName: existing?.ownerName ?? null,
      dist,
      pinned: pinnedId === info.id,
    };
  }

  function pin(id) {
    const parsed = parseParcelId(String(id ?? ''));
    if (!parsed) return false;
    pinnedId = parsed.id;
    renderedSig = '';
    return true;
  }

  function clearPin() {
    pinnedId = null;
    renderedSig = '';
    clearVisual();
  }

  function setAutoNearby(enabled) {
    autoNearby = Boolean(enabled);
    if (!autoNearby && !pinnedId) clearVisual();
  }

  function update(t, dt, playerPos, parcelsMap, myId, playing = true) {
    if (!playing || !playerPos) {
      if (group.visible) clearVisual();
      return;
    }

    // Animación sutil de los cristales de esquina (costo mínimo)
    if (group.visible) {
      const pulse = 0.78 + Math.sin(t * 2.6) * 0.14;
      capMat.opacity = pulse;
      ribbonMat.opacity = 0.13 + Math.sin(t * 2.0) * 0.035;
      for (let i = 0; i < 4; i++) caps[i].rotation.y = t * 0.9 + i * 0.8;
    }

    // Reevaluar parcela objetivo cada ~0.25s (nunca por frame innecesariamente)
    checkAcc += dt;
    if (checkAcc < 0.25 && renderedSig) return;
    checkAcc = 0;

    let targetId = pinnedId;
    if (!targetId && autoNearby) {
      const distPlaza = Math.hypot(playerPos.x - SPAWN.x, playerPos.z - SPAWN.z);
      if (distPlaza >= TOWN_R + 4) {
        targetId = parcelCoord(playerPos.x, playerPos.z).id;
      }
    }

    if (!targetId) {
      if (group.visible) clearVisual();
      return;
    }

    const resolved = resolveParcelState(targetId, parcelsMap, myId, playerPos);
    if (!resolved || (!resolved.pinned && resolved.dist > 30)) {
      if (group.visible) clearVisual();
      return;
    }

    const sig = `${resolved.id}|${resolved.status}|${resolved.price}|${resolved.ownerName ?? ''}|${resolved.pinned ? 1 : 0}`;
    if (sig !== renderedSig) {
      buildGeometry(resolved.info, resolved.status);
      renderedSig = sig;
      group.visible = true;
      activeInfo = resolved;
      renderPill();
    } else {
      const prevDist = activeInfo?.dist;
      activeInfo = resolved;
      if (prevDist !== resolved.dist || !pillEl || pillEl.classList.contains('hidden')) {
        renderPill();
      }
    }
  }

  return {
    group,
    pin,
    clearPin,
    setAutoNearby,
    update,
    get pinnedId() { return pinnedId; },
    get autoNearby() { return autoNearby; },
    get active() { return activeInfo; },
  };
}
