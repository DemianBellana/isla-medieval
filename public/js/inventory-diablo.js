// Inventario medieval estilo Diablo: cuadrícula reorganizable, personaje 3D interactivo,
// 9 casilleros de equipamiento alrededor, Drag & Drop completo y buscador global.
import * as THREE from 'three';
import * as M from './models.js';
import {
  ITEMS, EQUIP_SLOTS, PROFESSIONS, itemInfo, itemEquipSlot, calcGearStats, profLevelInfo,
} from '/shared/data.js';
import { NETS } from '/shared/fishing.js';
import { sanitizeLook, packLook } from '/shared/look.js';
import { iconOf, slotPlaceholderIcon } from './icons.js';

const GRID_MIN = 36; // 6x6 casilleros medievales
const LEFT_SLOTS = ['head', 'chest', 'legs', 'feet'];
const RIGHT_SLOTS = ['back', 'hands', 'mainHand', 'offHand', 'accessory'];
const SLOT_MAP = Object.fromEntries(EQUIP_SLOTS.map(s => [s.id, s]));

const CAT_FILTERS = [
  ['todo', 'Todo'],
  ['equipo', 'Equipo'],
  ['armas', 'Armas/Herr.'],
  ['comida', 'Comida'],
  ['material', 'Materiales'],
  ['llaves', 'Llaves'],
];

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.flat().filter(k => k != null && k !== false));
  return n;
};
const listCost = obj => Object.entries(obj).map(([k, q]) => `${q} ${ITEMS[k]?.n ?? k}`).join(', ');
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function createDiabloInventory(S, send, hooks = {}) {
  const { bindTooltip, hideTooltip, onClose, onToggleOpen, onInspectProvenance } = hooks;
  const overlay = el('div', { id: 'diablo-inv', className: 'hidden' });
  document.querySelector('#hud').append(overlay);

  let open = false;
  let searchQuery = '';
  let catFilter = 'todo';
  let selectedItem = null;
  let dragState = null;       // { source: 'inv'|'equip', item, slot?, fromIdx? }
  let lastGearSnap = {};      // para animar el casillero recién equipado

  // Escena 3D dedicada del personaje central
  let renderer, scene, camera, doll, pedestal, yaw = 0.32, camDist = 3.65, rotDrag = null;
  let vpWrap = null, vpCanvas = null;

  function ensure3D() {
    if (renderer) return;
    vpCanvas = el('canvas', { className: 'di-canvas', title: 'Arrastrá para rotar · Rueda para acercar/alejar' });
    renderer = new THREE.WebGLRenderer({ canvas: vpCanvas, antialias: true, alpha: true });
    renderer.setSize(320, 440, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    scene = new THREE.Scene();
    const key = new THREE.DirectionalLight('#ffdfaa', 2.4); key.position.set(-2.2, 3.4, -3.2);
    const rim = new THREE.DirectionalLight('#8eb8ff', 1.15); rim.position.set(2.8, 2.2, 2.6);
    const fill = new THREE.PointLight('#ff9b42', 0.9, 6); fill.position.set(0, 0.9, -2.0);
    scene.add(new THREE.HemisphereLight('#e6eefc', '#4a3a2a', 1.35), key, rim, fill);

    // Pedestal de piedra medieval bajo los pies del personaje
    const pedGeo = new THREE.CylinderGeometry(0.58, 0.68, 0.14, 10);
    const pedMat = new THREE.MeshStandardMaterial({ color: '#463d34', roughness: 0.92, metalness: 0.12 });
    pedestal = new THREE.Mesh(pedGeo, pedMat);
    pedestal.position.y = -0.07;
    const ringGeo = new THREE.TorusGeometry(0.60, 0.025, 6, 16);
    const ringMat = new THREE.MeshStandardMaterial({ color: '#b88f46', roughness: 0.4, metalness: 0.72 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.01;
    pedestal.add(ring);
    scene.add(pedestal);

    camera = new THREE.PerspectiveCamera(30, 320 / 440, 0.1, 20);

    vpCanvas.addEventListener('pointerdown', e => {
      rotDrag = e.clientX;
      vpCanvas.setPointerCapture(e.pointerId);
    });
    vpCanvas.addEventListener('pointermove', e => {
      if (rotDrag == null) return;
      yaw += (e.clientX - rotDrag) * 0.015;
      rotDrag = e.clientX;
    });
    vpCanvas.addEventListener('pointerup', () => (rotDrag = null));
    vpCanvas.addEventListener('pointercancel', () => (rotDrag = null));
    vpCanvas.addEventListener('wheel', e => {
      e.preventDefault();
      e.stopPropagation();
      const step = Math.sign(e.deltaY) * 0.25;
      camDist = Math.max(2.3, Math.min(5.2, camDist + step));
    }, { passive: false });
  }

  function syncDoll() {
    if (!open || !S.me) return;
    ensure3D();
    const look = sanitizeLook(S.me.look);
    if (!doll || doll.userData.color !== S.color) {
      if (doll) scene.remove(doll);
      doll = M.humanoid(S.color, look);
      scene.add(doll);
    }
    const gear = S.me.gear ?? {};
    M.setEquipment(doll, { look: packLook(look), armor: S.me.armor ?? null, gear });
    M.setTool(doll, gear.mainHand ?? S.me.equip ?? null);
  }

  // Calcula la cuadrícula estable de objetos NO equipados (respetando posiciones guardadas en invSlots)
  function buildGridCells() {
    const inv = S.me?.inv ?? {};
    const gear = S.me?.gear ?? {};
    const saved = S.me?.invSlots ?? {};

    // Contar cuántas unidades de cada ítem están actualmente equipadas en casilleros
    const eqCount = {};
    for (const id of Object.values(gear)) if (id) eqCount[id] = (eqCount[id] ?? 0) + 1;

    const bagItems = [];
    for (const [k, q] of Object.entries(inv)) {
      const rem = q - (eqCount[k] ?? 0);
      if (rem > 0) bagItems.push([k, rem]);
    }

    const totalCells = Math.max(GRID_MIN, Math.ceil((bagItems.length + 6) / 6) * 6);
    const cells = new Array(totalCells).fill(null);
    const unplaced = [];

    for (const [k, qty] of bagItems) {
      const idx = saved[k];
      if (Number.isInteger(idx) && idx >= 0 && idx < totalCells && !cells[idx]) {
        cells[idx] = { item: k, qty };
      } else {
        unplaced.push({ item: k, qty });
      }
    }
    let cursor = 0;
    for (const entry of unplaced) {
      while (cursor < totalCells && cells[cursor]) cursor++;
      if (cursor < totalCells) cells[cursor++] = entry;
    }
    return cells;
  }

  function matchesSearch(itemId, keyObj = null) {
    const q = norm(searchQuery).trim();
    if (keyObj) {
      if (catFilter !== 'todo' && catFilter !== 'llaves') return false;
      if (!q) return true;
      return norm(`llave ${keyObj.label} ${keyObj.ownerName}`).includes(q);
    }
    const d = itemInfo(itemId);
    const slot = itemEquipSlot(itemId);
    if (catFilter === 'equipo' && (!slot || slot === 'mainHand')) return false;
    if (catFilter === 'armas' && slot !== 'mainHand' && d.cat !== 'arma' && d.cat !== 'herramienta') return false;
    if (catFilter === 'comida' && d.cat !== 'alimento' && d.cat !== 'medicina') return false;
    if (catFilter === 'material' && !['material', 'construccion', 'semilla'].includes(d.cat)) return false;
    if (catFilter === 'llaves') return false;
    if (!q) return true;
    const slotName = slot ? (SLOT_MAP[slot]?.n ?? '') : '';
    const hay = norm(`${d.n} ${itemId} ${d.cat} ${d.desc} ${d.use} ${slotName}`);
    return hay.includes(q);
  }

  function updateDropHighlights(activeDrag) {
    overlay.querySelectorAll('.di-eslot').forEach(node => {
      node.classList.remove('drop-valid', 'drop-invalid');
      if (!activeDrag) return;
      const slotId = node.dataset.slot;
      const compat = itemEquipSlot(activeDrag.item) === slotId;
      node.classList.add(compat ? 'drop-valid' : 'drop-invalid');
    });
    overlay.querySelectorAll('.di-cell').forEach(node => {
      node.classList.remove('drop-valid', 'drop-invalid');
      if (!activeDrag) return;
      if (activeDrag.source === 'equip') {
        const occ = node.dataset.item;
        const ok = !occ || itemEquipSlot(occ) === activeDrag.slot;
        node.classList.add(ok ? 'drop-valid' : 'drop-invalid');
      }
    });
    document.querySelectorAll('#hotbar .hslot').forEach(node => {
      node.classList.toggle('drop-target', !!activeDrag);
    });
  }

  function makeEquipSlot(slotId, gear) {
    const def = SLOT_MAP[slotId];
    const itemId = gear[slotId] || null;
    const d = itemId ? itemInfo(itemId) : null;
    const durPct = (itemId && d?.maxDur) ? Math.max(0, Math.min(100, Math.round(((S.me.dur?.[itemId] ?? d.maxDur) / d.maxDur) * 100))) : null;
    const qMatch = searchQuery.trim() ? (itemId ? matchesSearch(itemId) : norm(def.n).includes(norm(searchQuery))) : true;
    const justEquipped = itemId && lastGearSnap[slotId] !== itemId;

    const box = el('div', {
      className: `di-eslot${itemId ? ` filled rarity-${d.rarity ?? 'comun'}` : ' empty'}${!qMatch ? ' dimmed' : ''}${justEquipped ? ' equip-pop' : ''}`,
      draggable: !!itemId,
      title: itemId ? `${d.n} — Arrastrá al inventario o hacé clic derecho para desequipar` : `${def.n}: ${def.hint}`,
    },
      el('div', { className: 'di-eslot-label', textContent: def.n }),
      itemId
        ? el('img', { className: 'di-eslot-img', src: iconOf(itemId), alt: d.n })
        : el('img', { className: 'di-eslot-ph', src: slotPlaceholderIcon(slotId), alt: def.n }),
      durPct != null ? el('div', { className: 'idur' }, el('i', { style: `width:${durPct}%;background:${durPct > 50 ? '#6fd44e' : durPct > 25 ? '#e5a934' : '#e04238'}` })) : null);
    box.dataset.slot = slotId;
    if (itemId) box.dataset.item = itemId;

    if (itemId && bindTooltip) bindTooltip(box, itemId);

    // Clic derecho o doble clic para desequipar rápido
    const quickUnequip = e => {
      if (!itemId) return;
      e.preventDefault();
      hideTooltip?.();
      send({ t: 'equipOp', op: 'unequip', slot: slotId });
    };
    box.addEventListener('contextmenu', quickUnequip);
    box.addEventListener('dblclick', quickUnequip);

    // Drag desde casillero de equipamiento hacia el inventario
    box.addEventListener('dragstart', e => {
      if (!itemId) { e.preventDefault(); return; }
      hideTooltip?.();
      dragState = { source: 'equip', item: itemId, slot: slotId };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', JSON.stringify(dragState));
      box.classList.add('dragging');
      setTimeout(() => updateDropHighlights(dragState), 0);
    });
    box.addEventListener('dragend', () => {
      box.classList.remove('dragging');
      dragState = null;
      updateDropHighlights(null);
      overlay.querySelectorAll('.drop-over').forEach(x => x.classList.remove('drop-over'));
    });

    // Drop sobre casillero de equipamiento
    box.addEventListener('dragover', e => {
      if (!dragState) return;
      const ok = itemEquipSlot(dragState.item) === slotId;
      e.preventDefault();
      e.dataTransfer.dropEffect = ok ? 'move' : 'none';
      box.classList.add('drop-over');
    });
    box.addEventListener('dragleave', () => box.classList.remove('drop-over'));
    box.addEventListener('drop', e => {
      e.preventDefault();
      box.classList.remove('drop-over');
      let payload = dragState;
      if (!payload) { try { payload = JSON.parse(e.dataTransfer.getData('text/plain')); } catch {} }
      if (!payload?.item) return;
      if (itemEquipSlot(payload.item) !== slotId) {
        box.classList.add('shake');
        setTimeout(() => box.classList.remove('shake'), 320);
        return;
      }
      if (payload.source === 'equip' && payload.slot === slotId) return;
      send({ t: 'equipOp', op: 'equip', item: payload.item, slot: slotId, fromIdx: payload.fromIdx });
    });

    return box;
  }

  function makeGridCell(entry, idx) {
    const itemId = entry?.item ?? null;
    const qty = entry?.qty ?? 0;
    const d = itemId ? itemInfo(itemId) : null;
    const durPct = (itemId && d?.maxDur) ? Math.max(0, Math.min(100, Math.round(((S.me.dur?.[itemId] ?? d.maxDur) / d.maxDur) * 100))) : null;
    const matched = itemId ? matchesSearch(itemId) : true;
    const hasFilter = !!(searchQuery.trim() || catFilter !== 'todo');
    const slotTarget = itemId ? itemEquipSlot(itemId) : null;

    const cell = el('div', {
      className: `di-cell${itemId ? ` filled rarity-${d.rarity ?? 'comun'}` : ' empty'}${itemId && selectedItem === itemId ? ' selected' : ''}${itemId && hasFilter && !matched ? ' dimmed' : ''}${itemId && hasFilter && matched ? ' match-glow' : ''}`,
      draggable: !!itemId,
      onclick: () => { if (!itemId) return; selectedItem = itemId; render(); },
    },
      itemId ? el('img', { src: iconOf(itemId), alt: d.n }) : null,
      itemId && qty > 1 ? el('span', { className: 'iqty', textContent: `×${qty}` }) : null,
      itemId && d.tier ? el('span', { className: 'di-tier', textContent: `N${d.tier}` }) : null,
      durPct != null ? el('div', { className: 'idur' }, el('i', { style: `width:${durPct}%;background:${durPct > 50 ? '#6fd44e' : durPct > 25 ? '#e5a934' : '#e04238'}` })) : null);
    cell.dataset.idx = String(idx);
    if (itemId) cell.dataset.item = itemId;

    if (itemId && bindTooltip) bindTooltip(cell, itemId);

    // Clic derecho o doble clic: equipar / consumir / desplegar al instante
    const quickUse = e => {
      if (!itemId) return;
      e.preventDefault();
      hideTooltip?.();
      if (slotTarget) {
        send({ t: 'equipOp', op: 'equip', item: itemId, slot: slotTarget, fromIdx: idx });
      } else if (d.food || d.water || d.heal || d.buff || d.deploy || itemId === 'cantimplora') {
        send({ t: 'use', item: itemId });
        if (d.deploy) close();
      }
    };
    cell.addEventListener('contextmenu', quickUse);
    cell.addEventListener('dblclick', quickUse);

    // Drag desde casillero de inventario
    cell.addEventListener('dragstart', e => {
      if (!itemId) { e.preventDefault(); return; }
      hideTooltip?.();
      dragState = { source: 'inv', item: itemId, fromIdx: idx };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', JSON.stringify(dragState));
      cell.classList.add('dragging');
      setTimeout(() => updateDropHighlights(dragState), 0);
    });
    cell.addEventListener('dragend', () => {
      cell.classList.remove('dragging');
      dragState = null;
      updateDropHighlights(null);
      overlay.querySelectorAll('.drop-over').forEach(x => x.classList.remove('drop-over'));
    });

    // Drop sobre casillero de inventario (mover/intercambiar, desequipar o quitar de barra rápida)
    cell.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      cell.classList.add('drop-over');
    });
    cell.addEventListener('dragleave', () => cell.classList.remove('drop-over'));
    cell.addEventListener('drop', e => {
      e.preventDefault();
      cell.classList.remove('drop-over');
      let payload = dragState;
      if (!payload) { try { payload = JSON.parse(e.dataTransfer.getData('text/plain')); } catch {} }
      if (!payload) return;
      if (payload.source === 'hotbar') {
        send({ t: 'equipOp', op: 'hotbarClear', slot: payload.hidx });
      } else if (payload.source === 'equip') {
        const swapItem = (itemId && itemEquipSlot(itemId) === payload.slot) ? itemId : null;
        send({ t: 'equipOp', op: 'unequip', slot: payload.slot, toIdx: idx, swapItem });
      } else if (payload.source === 'inv' && payload.fromIdx !== idx) {
        send({ t: 'equipOp', op: 'move', item: payload.item, toIdx: idx });
      }
    });

    return cell;
  }

  function render() {
    if (!open || !S.me) return;
    ensure3D();
    const gear = S.me.gear ?? {};
    const gs = S.me.gearStats ?? calcGearStats(gear);
    const cells = buildGridCells();
    const keys = S.me.keys ?? [];
    const wDef = gear.mainHand ? ITEMS[gear.mainHand] : null;
    const baseAtk = (wDef?.dmg ?? 6) + (wDef?.ammo ? 0 : (gs.dmgBonus || 0));
    const maxHp = S.status?.maxHp ?? (100 + (gs.hpBonus || 0));
    const maxEn = S.status?.maxEnergy ?? (100 + (gs.energyBonus || 0));

    // Preservar foco y selección del buscador si el usuario está escribiendo
    const wasSearchFocused = document.activeElement?.id === 'di-search-input';
    const selStart = wasSearchFocused ? document.activeElement.selectionStart : null;

    // Header con buscador + botón "Buscar"
    const searchInput = el('input', {
      id: 'di-search-input',
      type: 'search',
      placeholder: 'Buscar ítems, armas, armaduras, accesorios, llaves...',
      value: searchQuery,
      oninput: e => { searchQuery = e.target.value; render(); },
      onkeydown: e => {
        if (e.key === 'Enter') { e.preventDefault(); searchQuery = searchInput.value; render(); }
        if (e.key === 'Escape') { e.stopPropagation(); searchInput.blur(); }
      },
    });
    const searchBtn = el('button', {
      id: 'di-search-btn',
      className: 'di-btn-search',
      textContent: '🔍 Buscar',
      onclick: () => { searchQuery = searchInput.value; render(); searchInput.focus(); },
    });
    const clearBtn = searchQuery ? el('button', {
      className: 'di-btn-clear',
      textContent: '✕',
      title: 'Limpiar búsqueda',
      onclick: () => { searchQuery = ''; catFilter = 'todo'; render(); },
    }) : null;

    const header = el('div', { className: 'di-header' },
      el('div', { className: 'di-title-wrap' },
        el('h1', { textContent: 'INVENTARIO Y EQUIPAMIENTO' }),
        el('span', { className: 'di-sub', textContent: `${S.name || 'Superviviente'} · Nivel ${S.me.level ?? 1} (${S.me.curXp ?? 0}/${S.me.nextXp ?? 100} XP)` })),
      el('div', { className: 'di-search-box' }, searchInput, searchBtn, clearBtn),
      el('div', { className: 'di-meta-right' },
        el('span', { className: 'di-coins' }, el('img', { src: iconOf('moneda'), alt: '' }), el('b', { textContent: `${S.me.coins}` })),
        el('button', { className: 'di-close-btn', textContent: '✕ Cerrar [TAB]', onclick: close })));

    // --- SECTOR IZQUIERDO: INVENTARIO EN CUADRÍCULA ---
    const catBar = el('div', { className: 'di-cats' },
      ...CAT_FILTERS.map(([cid, label]) => el('button', {
        className: `di-cat${catFilter === cid ? ' active' : ''}`,
        textContent: label,
        onclick: () => { catFilter = cid; render(); },
      })));

    const matchCount = (searchQuery.trim() || catFilter !== 'todo')
      ? cells.filter(c => c && matchesSearch(c.item)).length
        + Object.values(gear).filter(id => id && matchesSearch(id)).length
        + keys.filter(k => matchesSearch('llave', k)).length
      : null;

    const grid = el('div', { className: 'di-grid' }, ...cells.map((c, idx) => makeGridCell(c, idx)));

    // Permitir soltar un ítem equipado en cualquier espacio del panel izquierdo para desequipar rápido
    grid.addEventListener('dragover', e => {
      if (dragState?.source === 'equip') { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
    });
    grid.addEventListener('drop', e => {
      if (e.target.closest('.di-cell')) return;
      if (dragState?.source === 'equip') {
        e.preventDefault();
        send({ t: 'equipOp', op: 'unequip', slot: dragState.slot });
      }
    });

    const wornNets = Object.entries(S.me.inv ?? {}).filter(([k]) => NETS[k] && (S.me.dur?.[k] ?? ITEMS[k].maxDur) < ITEMS[k].maxDur);
    const repairRows = wornNets.map(([k]) => {
      const max = ITEMS[k].maxDur, missing = (max - S.me.dur[k]) / max;
      const cost = Object.fromEntries(Object.entries(NETS[k].repair).map(([m, q]) => [m, Math.ceil(q * missing)]));
      const lacks = Object.entries(cost).some(([m, q]) => (S.me.inv[m] ?? 0) < q);
      return el('div', { className: 'di-repair-row' },
        el('span', { textContent: `${ITEMS[k].n} (${S.me.dur[k]}/${max}) · ${listCost(cost)}` }),
        el('button', { textContent: 'Remendar', disabled: lacks, onclick: () => send({ t: 'fish', op: 'repair', item: k }) }));
    });

    const keySection = keys.length ? el('div', { className: 'di-keys' },
      el('div', { className: 'di-sec-title', textContent: `Llaves (${keys.length})` }),
      el('div', { className: 'di-key-grid' }, ...keys.map(k => {
        const km = matchesSearch('llave', k);
        const ks = el('div', { className: `di-cell filled rarity-raro${(searchQuery.trim() || catFilter !== 'todo') && !km ? ' dimmed' : ''}` },
          el('img', { src: iconOf('llave'), alt: k.label }),
          el('span', { className: 'iqty', textContent: k.ownerName.slice(0, 6) }));
        return bindTooltip ? bindTooltip(ks, 'llave', { keyObj: k }) : ks;
      }))) : null;

    const wPct = Math.min(100, Math.round((S.me.weight / Math.max(1, S.me.maxWeight)) * 100));
    const leftSector = el('div', { className: 'di-col di-left' },
      el('div', { className: 'di-col-head' },
        el('span', { textContent: 'MOCHILA E INVENTARIO' }),
        el('span', { className: `di-weight${wPct > 90 ? ' high' : ''}`, textContent: `Peso ${S.me.weight} / ${S.me.maxWeight} kg` })),
      el('div', { className: 'di-wbar' }, el('i', { style: `width:${wPct}%` })),
      catBar,
      matchCount != null ? el('div', { className: 'di-match-info', textContent: `${matchCount} coincidencia${matchCount === 1 ? '' : 's'} (mochila, equipo y llaves)` }) : null,
      el('div', { className: 'di-grid-scroll' }, grid, ...repairRows, keySection),
      selectedItem && S.me.inv?.[selectedItem]
        ? el('div', { className: 'di-prov-bar' },
            el('span', { textContent: `Seleccionado: ${ITEMS[selectedItem]?.n ?? selectedItem}` }),
            el('button', {
              type: 'button',
              textContent: 'Ver historia',
              onclick: () => onInspectProvenance?.(selectedItem),
            }))
        : null,
      el('div', { className: 'di-hint', textContent: 'Clic: seleccionar (Ver historia) · Arrastrá a equipo o barra 1–9 · Doble clic / clic der.: usar.' }));

    // --- SECTOR CENTRAL: PERSONAJE 3D + 9 CASILLEROS DE EQUIPAMIENTO ALREDEDOR ---
    if (!vpWrap) {
      vpWrap = el('div', { className: 'di-vp-wrap' },
        vpCanvas,
        el('div', { className: 'di-vp-controls' },
          el('button', { title: 'Girar izquierda', textContent: '◀', onclick: () => (yaw -= 0.45) }),
          el('button', { title: 'Acercar', textContent: '+', onclick: () => (camDist = Math.max(2.3, camDist - 0.35)) }),
          el('button', { title: 'Alejar', textContent: '−', onclick: () => (camDist = Math.min(5.2, camDist + 0.35)) }),
          el('button', { title: 'Girar derecha', textContent: '▶', onclick: () => (yaw += 0.45) })),
        el('div', { className: 'di-vp-tip', textContent: 'Arrastrá para rotar · Rueda para zoom' }));
    }

    const leftPaper = el('div', { className: 'di-slot-col' }, ...LEFT_SLOTS.map(s => makeEquipSlot(s, gear)));
    const rightPaper = el('div', { className: 'di-slot-col' }, ...RIGHT_SLOTS.map(s => makeEquipSlot(s, gear)));

    const centerSector = el('div', { className: 'di-col di-center' },
      el('div', { className: 'di-col-head' },
        el('span', { textContent: 'EQUIPAMIENTO Y PERSONAJE' }),
        el('span', { className: 'di-eq-count', textContent: `${Object.values(gear).filter(Boolean).length}/9 equipados` })),
      el('div', { className: 'di-doll-stage' }, leftPaper, vpWrap, rightPaper));

    // --- SECTOR DERECHO: ATRIBUTOS DE COMBATE/SUPERVIVENCIA Y PROFESIONES ---
    const statRow = (k, v, cls = '') => el('div', { className: `di-stat ${cls}` }, el('span', { textContent: k }), el('b', { textContent: v }));
    const profList = el('div', { className: 'di-prof-list' },
      ...PROFESSIONS.map(pr => {
        const info = profLevelInfo(S.me.xp?.[pr] ?? 0);
        const pct = Math.min(100, Math.round((info.curXp / Math.max(1, info.nextXp)) * 100));
        return el('div', { className: `di-prof${S.me.profession === pr ? ' main' : ''}` },
          el('div', { className: 'di-prof-top' },
            el('span', { textContent: pr[0].toUpperCase() + pr.slice(1) + (S.me.profession === pr ? ' ★' : '') }),
            el('b', { textContent: `Niv. ${info.level}` })),
          el('div', { className: 'di-prof-bar' }, el('i', { style: `width:${pct}%` })));
      }));

    const rightSector = el('div', { className: 'di-col di-right' },
      el('div', { className: 'di-col-head' }, el('span', { textContent: 'ATRIBUTOS DEL HÉROE' })),
      el('div', { className: 'di-stats-card' },
        statRow('Vida máxima', `${Math.round(S.status?.hp ?? maxHp)} / ${maxHp}${gs.hpBonus ? ` (+${gs.hpBonus})` : ''}`, 'st-hp'),
        statRow('Energía máxima', `${Math.round(S.status?.energy ?? maxEn)} / ${maxEn}${gs.energyBonus ? ` (+${gs.energyBonus})` : ''}`, 'st-en'),
        statRow('Defensa total', `${Math.round((gs.armor || 0) * 100)}%`, 'st-def'),
        statRow('Daño cuerpo a cuerpo', `${baseAtk}${gs.dmgBonus ? ` (+${gs.dmgBonus})` : ''}`, 'st-atk'),
        statRow('Bloqueo (clic der.)', `${Math.round((1 - Math.max(0.18, 0.45 - (gs.blockBonus || 0))) * 100)}% mitigación`, 'st-blk'),
        statRow('Abrigo térmico', `+${gs.warm || 0}°C`, 'st-warm'),
        statRow('Carga máxima', `${S.me.maxWeight} kg${gs.weightBonus ? ` (+${gs.weightBonus})` : ''}`, 'st-wt')),
      el('div', { className: 'di-sec-title', textContent: 'Profesiones y experiencia' }),
      profList);

    overlay.replaceChildren(
      el('div', { className: 'di-frame' },
        header,
        el('div', { className: 'di-body' }, leftSector, centerSector, rightSector)));

    lastGearSnap = { ...gear };
    syncDoll();

    if (wasSearchFocused) {
      const inp = overlay.querySelector('#di-search-input');
      if (inp) { inp.focus(); if (selStart != null) inp.setSelectionRange(selStart, selStart); }
    }
  }

  function close(restorePointer = false) {
    if (!open) return;
    open = false;
    dragState = null;
    hideTooltip?.();
    overlay.classList.add('hidden');
    onClose?.(restorePointer);
    onToggleOpen?.(false);
  }

  function show() {
    if (!S.me) return;
    document.exitPointerLock?.();
    open = true;
    lastGearSnap = { ...(S.me.gear ?? {}) };
    overlay.classList.remove('hidden');
    render();
    onToggleOpen?.(true);
  }

  function toggle() {
    if (open) close(true);
    else show();
  }

  return {
    get open() { return open; },
    openView: show,
    close,
    toggle,
    render,
    setSearch(q) { searchQuery = String(q || ''); render(); },
    update(dt) {
      if (!open || !doll || !renderer) return;
      M.animateHumanoid(doll, M.ANIM.IDLE, performance.now() / 1000, dt, { speed: 0 });
      doll.rotation.y = 0;
      pedestal.rotation.y = yaw * 0.25;
      const focusY = 0.94 + (3.65 - camDist) * 0.08;
      camera.position.set(Math.sin(yaw) * camDist, 1.08 + (camDist - 3.65) * 0.06, -Math.cos(yaw) * camDist);
      camera.lookAt(0, focusY, 0);
      renderer.render(scene, camera);
    },
  };
}
