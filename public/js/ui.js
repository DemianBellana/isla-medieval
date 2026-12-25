import {
  ITEMS, ITEM_CATEGORIES, TIER_NAMES, RECIPES, PIECES, CROPS, PROFESSIONS, BOATS,
  CART_MAX_WEIGHT, LOCKS, REPAIR_MAT, ANIMALS, EQUIP_SLOTS, levelOf, profLevelInfo, itemInfo, itemEquipSlot, recipesUsingItem,
} from '/shared/data.js';
import { NETS, NET_RULES, FISH_HOLD } from '/shared/fishing.js';
import { SMELT_FUEL, SMELT_MAX_FUEL, SMELT_RECIPES, MINT_RULES, GOLD_SINKS, REINFORCE_COST, THEFT_RULES, marketTaxRate } from '/shared/gold.js';
import { PARCEL_SIZE, PARCEL_ROLES, PARCEL_ROLE_LABELS, PARCEL_CATEGORIES, PARCEL_CATEGORY_META } from '/shared/parcels.js';
import { CITY_NPCS } from '/shared/npcs.js';
import { fmtGold2, fmtWorldDuration, WORLD_DAY_SECONDS } from '/shared/bank.js';
import { WORLD_HALF, SPAWN, CAVES, height, biome } from '/shared/world.js';
import { biomeColor } from './world-view.js';
import { iconOf } from './icons.js';
import { createCraftingView } from './crafting-ui.js';
import { createQtyControl } from './qty-control.js';
import { createBuildingView } from './building-ui.js';
import { createNpcChatSection } from './npc-chat-ui.js';
import { createQuestHud, createMissionsView } from './quests-ui.js';
import { createProvenanceModal } from './provenance-ui.js';
import { buildMapBase } from './map-base.js';

export const $ = s => document.querySelector(s);
export function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);   // textContent: sin inyección de HTML
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
}
const btn = (text, onclick, disabled, className = '') => el('button', { textContent: text, onclick, disabled: !!disabled, className });
const row = (left, ...right) => el('div', { className: 'row' }, el('span', {}, ...[left].flat()), el('span', {}, ...right));
const stat = (label, value, cls = '') => el('div', { className: 'stat ' + cls }, el('small', { textContent: label }), cls === 'money' ? el('img', { src: iconOf('moneda'), alt: '' }) : null, el('b', { textContent: value }));
const stats = (...k) => el('div', { className: 'stats' }, ...k.filter(Boolean));
const small = t => el('small', { textContent: ' ' + t });
const list = o => Object.entries(o).map(([k, q]) => `${q} ${ITEMS[k]?.n ?? k}`).join(', ');
const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const RARITY_LABELS = { comun: 'Común', poco_comun: 'Poco común', raro: 'Raro', epico: 'Épico' };
const ANIMAL_STATES = [
  ['Pacífico', 'peaceful'],
  ['Hostil', 'hostile'],
  ['En combate', 'hostile'],
  ['Huyendo', 'peaceful'],
  ['Domesticado', 'tamed'],
  ['¡Hambriento!', 'hungry'],
];

export function createUI(S, send, actions) {
  const panel = $('#panel');
  const tooltip = $('#tooltip');
  let current = null, mapBase = null, mapZoom = 1, lastHp = null, hitTimer = null, lvlTimer = null, xpTimer = null;
  let hotbarItems = [];
  let trackedRecipe = null;
  let npcShopTab = 'buy';
  let lastNpcShopId = null;
  const provModal = createProvenanceModal({ el });
  const makeOpId = pfx => `${pfx}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let craftQuery = '', buildQuery = '';
  const normTxt = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const makeSearchBar = (id, placeholder, getVal, setVal) => {
    const inp = el('input', {
      id, type: 'search', className: 'panel-search-in', placeholder, value: getVal(),
      oninput: e => { setVal(e.target.value); render(); },
      onkeydown: e => {
        if (e.key === 'Enter') { e.preventDefault(); setVal(inp.value); render(); }
        if (e.key === 'Escape') { e.stopPropagation(); inp.blur(); }
      },
    });
    const go = el('button', {
      type: 'button', className: 'panel-search-btn', textContent: '🔍 Buscar',
      onclick: () => { setVal(inp.value); render(); inp.focus(); },
    });
    const clr = getVal() ? el('button', {
      type: 'button', className: 'panel-search-clr', textContent: '✕', title: 'Limpiar búsqueda',
      onclick: () => { setVal(''); render(); },
    }) : null;
    return el('div', { className: 'panel-search' }, inp, go, clr);
  };
  try {
    const savedTrack = localStorage.getItem('craftTrack');
    if (savedTrack && RECIPES[savedTrack]) trackedRecipe = savedTrack;
  } catch {}
  function setTrackedRecipe(key) {
    trackedRecipe = (key && RECIPES[key]) ? key : null;
    try { trackedRecipe ? localStorage.setItem('craftTrack', trackedRecipe) : localStorage.removeItem('craftTrack'); } catch {}
    updateCraftTrack();
    if (current?.name === 'crafting') render();
  }
  function updateCraftTrack() {
    const box = $('#crafttrack');
    if (!box) return;
    if (!trackedRecipe || !S.me || !RECIPES[trackedRecipe]) {
      box.classList.add('hidden');
      return;
    }
    const r = RECIPES[trackedRecipe], d = itemInfo(trackedRecipe);
    const inv = S.me.inv ?? {};
    const lockReason = recipeLockReason(r);
    let canCraft = !lockReason;
    const ingNodes = Object.entries(r.in).map(([mat, need]) => {
      const have = inv[mat] ?? 0;
      const ok = have >= need;
      if (!ok) canCraft = false;
      const md = itemInfo(mat);
      const chip = el('span', { className: `ct-ing ${ok ? 'ok' : 'miss'}` },
        el('img', { src: iconOf(mat), alt: md.n }),
        el('span', { textContent: `${md.n} ${have}/${need}${ok ? ' ✔' : ''}` }));
      return bindTooltip(chip, mat);
    });
    const title = el('span', { className: 'ct-title' },
      el('img', { src: iconOf(trackedRecipe), alt: d.n }),
      el('span', { textContent: `${d.n}${r.out ? ` ×${r.out}` : ''}:` }));
    bindTooltip(title, trackedRecipe);
    const metaParts = [];
    if (r.station) metaParts.push(`en ${PIECES[r.station].n}`);
    if (lockReason) metaParts.push(`🔒 ${lockReason}`);
    else if (r.reqProf) metaParts.push(`${r.reqProf} niv.${r.reqLvl ?? 1} ✔`);
    else if (r.prof) metaParts.push(`oficio: ${r.prof}${r.lvl ? ` niv.${r.lvl}` : ''}`);
    box.replaceChildren(...[
      title,
      el('span', { className: 'ct-reqs' }, ...ingNodes),
      metaParts.length ? el('span', { className: 'ct-meta', textContent: `(${metaParts.join(' · ')})` }) : null,
      canCraft ? btn('Fabricar', () => send({ t: 'craft', recipe: trackedRecipe })) : null,
      btn('✕', () => setTrackedRecipe(null)),
    ].filter(Boolean));
    box.classList.remove('hidden');
  }

  function recipeLockReason(r) {
    if (!r || !S.me) return null;
    if (r.prof && r.prof !== S.me.profession) return `Oficio ${r.prof}`;
    if (r.lvl && levelOf(S.me.xp?.[r.prof]) < r.lvl) return `${r.prof} niv. ${r.lvl} (tenés ${levelOf(S.me.xp?.[r.prof])})`;
    if (r.reqProf && levelOf(S.me.xp?.[r.reqProf]) < (r.reqLvl ?? 1)) {
      return `${r.reqProf} niv. ${r.reqLvl ?? 1} (tenés ${levelOf(S.me.xp?.[r.reqProf])})`;
    }
    return null;
  }

  function renderProfGrid() {
    return el('div', { className: 'prof-grid' }, ...PROFESSIONS.map(p => {
      const info = profLevelInfo(S.me.xp?.[p]);
      const pct = Math.max(0, Math.min(100, (info.curXp / Math.max(1, info.nextXp)) * 100));
      const isMain = p === S.me.profession;
      return el('div', { className: `prof-card${isMain ? ' main' : ''}` },
        el('div', { className: 'prof-top' },
          el('b', { textContent: p + (isMain ? ' ★' : '') }),
          el('span', { textContent: `Niv. ${info.level}` })),
        el('div', { className: 'prof-bar' }, el('i', { style: `width:${pct.toFixed(1)}%` })),
        el('div', { className: 'prof-xp', textContent: `${info.curXp} / ${info.nextXp} XP` }));
    }));
  }

  // ---------- Tooltip rico y obligatorio para TODOS los objetos ----------
  function hideTooltip() { tooltip?.classList.add('hidden'); }
  function positionTooltip(x, y) {
    if (!tooltip || tooltip.classList.contains('hidden')) return;
    const pad = 14, w = tooltip.offsetWidth || 300, h = tooltip.offsetHeight || 200;
    let tx = x + pad, ty = y + pad;
    if (tx + w > innerWidth - 8) tx = Math.max(8, x - w - pad);
    if (ty + h > innerHeight - 8) ty = Math.max(8, y - h - pad);
    tooltip.style.left = tx + 'px';
    tooltip.style.top = ty + 'px';
  }
  function showTooltip(e, itemId, extra = {}) {
    if (!tooltip) return;
    if (extra.keyObj) {
      const k = extra.keyObj;
      tooltip.replaceChildren(
        el('div', { className: 'tt-head' },
          el('img', { src: iconOf('llave'), alt: 'Llave' }),
          el('div', {},
            el('div', { className: 'tt-title', textContent: `Llave: ${k.label}` }),
            el('div', { className: 'tt-meta tt-rarity-raro', textContent: 'Seguridad · Llave única' }))),
        el('div', { className: 'tt-desc', textContent: 'Llave asociada de forma exclusiva a una cerradura específica.' }),
        el('div', { className: 'tt-use', textContent: 'Uso: Acercate a la puerta o cofre correspondiente y pulsá [E] para abrir. Si el dueño cambia o revoca la cerradura, deja de funcionar.' }),
        el('div', { className: 'tt-stats' },
          el('div', {}, el('span', { textContent: 'Cerradura' }), el('b', { textContent: k.label })),
          el('div', {}, el('span', { textContent: 'Propietario' }), el('b', { textContent: k.ownerName })),
          el('div', {}, el('span', { textContent: 'Código' }), el('b', { textContent: String(k.id).slice(0, 8) }))),
      );
      tooltip.classList.remove('hidden');
      positionTooltip(e.clientX, e.clientY);
      return;
    }

    tooltip.replaceChildren(...itemSheet(itemId, extra));
    tooltip.classList.remove('hidden');
    positionTooltip(e.clientX, e.clientY);
  }

  // Ficha del objeto: la comparten el tooltip y el panel de fabricación
  function itemSheet(itemId, extra = {}, withRecipe = true) {
    const d = itemInfo(itemId);
    const rec = RECIPES[itemId];
    const usedIn = recipesUsingItem(itemId);
    const stats = [];

    if (d.tier) stats.push(['Calidad / Nivel', TIER_NAMES[d.tier] ?? `Nivel ${d.tier}`]);
    if (d.dmg) stats.push(['Daño de ataque', `${d.dmg}`]);
    if (d.structDmg) stats.push(['Daño a estructuras', `${d.structDmg}`]);
    if (d.bonus) stats.push(['Bonif. recolección/caza', `+${d.bonus}`]);
    if (d.repairBonus) stats.push(['Bonif. reparación', `+${d.repairBonus} HP`]);
    if (d.fishTier) stats.push(['Nivel de pesca', `Caña Nivel ${d.fishTier} / 5`]);
    if (d.fishBonus != null) stats.push(['Bonif. calidad peces', `+${Math.round(d.fishBonus * 100)}%`]);
    if (d.reelBonus != null) stats.push(['Estabilidad de sedal', `+${Math.round(d.reelBonus * 100)}%`]);
    if (NETS[itemId]) {
      const net = NETS[itemId];
      stats.push(['Capacidad', `${net.cap} peces por lance`], ['Llenado (zona normal)', fmtTime(net.soak)], ['Requiere', `Pesca niv. ${net.tier}`]);
    } else if (d.range) stats.push(['Alcance', `${d.range} m`]);
    if (d.maxDur) {
      const cur = S.me?.dur?.[itemId] ?? d.maxDur;
      stats.push(['Durabilidad', `${cur} / ${d.maxDur}`]);
    }
    if (d.armor) stats.push(['Protección', `${Math.round(d.armor * 100)}% reducción`]);
    if (d.warm) stats.push(['Abrigo térmico', `+${d.warm}°C`]);
    if (d.hpBonus) stats.push(['Vida máxima', `+${d.hpBonus}`]);
    if (d.energyBonus) stats.push(['Energía máxima', `+${d.energyBonus}`]);
    if (d.weightBonus) stats.push(['Capacidad de carga', `+${d.weightBonus} kg`]);
    if (d.dmgBonus) stats.push(['Daño adicional', `+${d.dmgBonus}`]);
    if (d.blockBonus) stats.push(['Bloqueo con escudo', `+${Math.round(d.blockBonus * 100)}% mitigación`]);
    const eqSlotId = itemEquipSlot(itemId);
    if (eqSlotId) {
      const sl = EQUIP_SLOTS.find(x => x.id === eqSlotId);
      if (sl) stats.push(['Ranura de equipo', sl.n]);
    }
    if (d.ammo) stats.push(['Munición', ITEMS[d.ammo]?.n ?? d.ammo]);
    if (d.lockTier && LOCKS[d.lockTier]) stats.push(['Resistencia cerradura', `${LOCKS[d.lockTier].hp} HP`]);
    if (d.boatType && BOATS[d.boatType]) {
      const b = BOATS[d.boatType];
      stats.push(['Bodega / Vida', `${b.cargo} kg · ${b.hp} HP`]);
      stats.push(['Tripulación / Calado', `${b.crew} jug. · ${b.draft} m`]);
    }
    if (d.deploy === 'cart') stats.push(['Capacidad carreta', `${CART_MAX_WEIGHT} kg`]);
    if (d.food) stats.push(['Hambre', `+${d.food}`]);
    if (d.water) stats.push(['Sed', `+${d.water}`]);
    if (d.heal) stats.push(['Curación inmediata', `+${d.heal} Vida`]);
    if (d.hurt) stats.push(['Advertencia (crudo)', `-${d.hurt} Vida`]);

    const buffLines = [];
    if (d.buff) {
      if (d.buff.hp) buffLines.push(`+${d.buff.hp} Vida máx.`);
      if (d.buff.energy) buffLines.push(`+${d.buff.energy} Energía máx.`);
      if (d.buff.hpRegen) buffLines.push(`+${d.buff.hpRegen}/s regen. vida`);
      if (d.buff.enRegen) buffLines.push(`+${d.buff.enRegen}/s regen. energía`);
      buffLines.push(`Duración: ${fmtTime(d.buff.dur)}`);
    }
    if (extra.rem != null) buffLines.push(`Restante: ${fmtTime(extra.rem)}`);

    const nodes = [
      el('div', { className: 'tt-head' },
        el('img', { src: iconOf(itemId), alt: d.n }),
        el('div', {},
          el('div', { className: 'tt-title', textContent: d.n }),
          el('div', {
            className: `tt-meta tt-rarity-${d.rarity ?? 'comun'}`,
            textContent: `${ITEM_CATEGORIES[d.cat] ?? 'Objeto'} · ${RARITY_LABELS[d.rarity ?? 'comun'] ?? 'Común'}`,
          }))),
      el('div', { className: 'tt-desc', textContent: d.desc }),
      el('div', { className: 'tt-use', textContent: `Uso: ${d.use}` }),
    ];
    if (stats.length) {
      nodes.push(el('div', { className: 'tt-stats' }, ...stats.map(([k, v]) => el('div', {}, el('span', { textContent: k }), el('b', { textContent: v })))));
    }
    if (buffLines.length) {
      nodes.push(el('div', { className: 'tt-buff', textContent: 'Efecto temporal: ' + buffLines.join(' · ') }));
    }
    if (rec && withRecipe) {
      const lockMsg = recipeLockReason(rec);
      const req = [
        `Materiales: ${list(rec.in)}`,
        rec.station ? `Estación: ${PIECES[rec.station].n}` : null,
        rec.reqProf ? `Habilidad: ${rec.reqProf} niv. ${rec.reqLvl ?? 1}` : null,
        rec.prof ? `Oficio: ${rec.prof}${rec.lvl ? ` (niv. ${rec.lvl})` : ''}` : null,
        rec.xp ? `Otorga XP de ${rec.xp}` : null,
      ].filter(Boolean).join(' · ');
      nodes.push(el('div', { className: 'tt-rec', textContent: `Fabricación — ${req}${lockMsg ? ` · 🔒 Bloqueada (${lockMsg})` : ''}` }));
    }
    if (usedIn.length) {
      const preview = usedIn.slice(0, 6).join(', ') + (usedIn.length > 6 ? ` y ${usedIn.length - 6} más` : '');
      nodes.push(el('div', { className: 'tt-rec', textContent: `Se usa en: ${preview}` }));
    }
    nodes.push(el('div', { className: 'tt-foot' },
      el('span', { textContent: `Peso: ${d.w} kg` }),
      el('span', { textContent: `Valor est.: ${d.val ?? 1} monedas` })));
    return nodes;
  }
  function bindTooltip(node, itemId, extra = {}) {
    node.addEventListener('mouseenter', e => showTooltip(e, itemId, extra));
    node.addEventListener('mousemove', e => positionTooltip(e.clientX, e.clientY));
    node.addEventListener('mouseleave', hideTooltip);
    return node;
  }
  function itemChip(itemId, labelText) {
    const d = itemInfo(itemId);
    const chip = el('span', { className: 'item-chip' },
      el('img', { src: iconOf(itemId), alt: d.n }),
      el('span', { textContent: labelText ?? d.n }));
    return bindTooltip(chip, itemId);
  }

  function note(text) {
    const n = el('div', { textContent: text });
    $('#notes').append(n);
    while ($('#notes').children.length > 4) $('#notes').firstChild.remove();
    setTimeout(() => n.remove(), 3500);
  }
  function updateGoldHud() {
    const pill = $('#goldpill');
    if (!pill || !S.me) return;
    pill.onclick = () => toggle('economia');
    const stored = S.me.storedGold ?? 0;
    const bounty = S.me.bounty ?? 0;
    pill.replaceChildren(...[
      el('img', { src: iconOf('moneda'), alt: 'Oro' }),
      el('span', { textContent: `${S.me.coins ?? 0} oro` }),
      stored > 0 ? el('span', { className: 'gp-stored', textContent: `(${stored} en cofres)` }) : null,
      bounty > 0 ? el('span', { className: 'gp-bounty', textContent: `⚔ Buscado: ${bounty}` }) : null,
    ].filter(Boolean));
  }
  function goldToast(m) {
    const host = $('#goldtoast');
    if (!host || !m?.delta) return;
    const sign = m.delta > 0 ? '+' : '';
    const n = el('div', { className: `gtoast${m.delta < 0 ? ' neg' : ''}`, textContent: `${sign}${m.delta} oro · ${m.reason || ''}` });
    host.append(n);
    setTimeout(() => n.remove(), 3300);
  }
  function chat(m) {
    const line = el('div', { className: m.to ? 'pm' : m.from ? '' : 'sys', textContent: m.to ? `[privado] ${m.from} → ${m.to}: ${m.text}` : m.from ? `${m.from}: ${m.text}` : m.text });
    const log = $('#log');
    const followLatest = log.scrollHeight - log.clientHeight - log.scrollTop < 24;
    log.append(line);
    while (log.children.length > 40) log.firstChild.remove();
    if (followLatest) log.scrollTop = log.scrollHeight;
  }

  // ---------- Esquina superior izquierda: Vida, Energía, Supervivencia y Buffs de comida ----------
  function bars(st) {
    const maxHp = Math.max(1, st.maxHp ?? 100);
    const maxEn = Math.max(1, st.maxEnergy ?? 100);
    const hpPct = Math.max(0, Math.min(100, (st.hp / maxHp) * 100));
    const enPct = Math.max(0, Math.min(100, (st.energy / maxEn) * 100));
    const lowHp = hpPct <= 25;
    const hit = lastHp != null && st.hp < lastHp - 0.5;
    lastHp = st.hp;

    const hpBar = el('div', { className: `bar hp${lowHp ? ' low' : ''}${hit ? ' hit' : ''}` },
      el('i', { style: `width:${hpPct.toFixed(1)}%` }),
      el('span', {},
        el('b', { textContent: lowHp ? 'VIDA BAJA' : 'VIDA' }),
        el('b', { textContent: `${Math.ceil(st.hp)} / ${Math.round(maxHp)} (${Math.round(hpPct)}%)` })));

    const enBar = el('div', { className: `bar stamina${st.exhausted ? ' exhausted' : enPct > 35 ? ' ok' : ''}` },
      el('i', { style: `width:${enPct.toFixed(1)}%` }),
      el('span', {},
        el('b', { textContent: st.exhausted ? 'AGOTADO' : 'ENERGÍA' }),
        el('b', { textContent: `${Math.ceil(st.energy)} / ${Math.round(maxEn)}` })));

    const cold = st.temp < 5;
    const mini = el('div', { className: 'mini-vitals' },
      el('div', { className: 'bar mini', title: 'Hambre' },
        el('i', { style: `width:${Math.max(0, Math.min(100, st.hunger))}%;background:#c97a2b` }),
        el('span', { textContent: `Hambre ${Math.ceil(st.hunger)}%` })),
      el('div', { className: 'bar mini', title: 'Sed' },
        el('i', { style: `width:${Math.max(0, Math.min(100, st.thirst))}%;background:#2e84c9` }),
        el('span', { textContent: `Sed ${Math.ceil(st.thirst)}%` })),
      el('div', { className: `temp-pill${cold ? ' cold' : ''}`, textContent: `${Math.round(st.temp)}°C${cold ? ' ¡FRÍO!' : ''}` }));

    $('#bars').replaceChildren(hpBar, enBar, mini);
    if (hit) { clearTimeout(hitTimer); hitTimer = setTimeout(() => hpBar.classList.remove('hit'), 300); }

    // Efectos activos de alimentación (hasta 3 ranuras estilo Valheim)
    const buffs = st.buffs ?? [];
    const buffNodes = [];
    for (let i = 0; i < 3; i++) {
      const b = buffs[i];
      if (b) {
        const pct = Math.max(0, Math.min(100, (b.rem / Math.max(1, b.dur)) * 100));
        const slot = el('div', { className: 'buff-slot' },
          el('img', { src: iconOf(b.item), alt: ITEMS[b.item]?.n ?? b.item }),
          el('span', { className: 'buff-rem', textContent: fmtTime(b.rem) }),
          el('i', { className: 'buff-prog', style: `width:${pct.toFixed(0)}%` }));
        bindTooltip(slot, b.item, { rem: b.rem });
        buffNodes.push(slot);
      } else {
        buffNodes.push(el('div', { className: 'buff-slot buff-empty', title: 'Ranura de alimento vacía — comé para potenciar vida y energía' }));
      }
    }
    $('#buffs').replaceChildren(...buffNodes);

    if (st.level != null) updateXp(st);
  }

  // ---------- Centro inferior: Barra horizontal de Nivel y Experiencia ----------
  function updateXp(info, gain = null) {
    const lvl = info.level ?? 1, cur = info.curXp ?? 0, next = Math.max(1, info.nextXp ?? 100);
    const pct = Math.max(0, Math.min(100, (cur / next) * 100));
    const lbl = $('#xplvl'), fill = $('#xpfill'), txt = $('#xptext'), bar = $('#xpbar');
    if (lbl) lbl.textContent = `NIVEL ${lvl}`;
    if (fill) fill.style.width = `${pct.toFixed(1)}%`;
    if (txt) txt.textContent = `${cur} / ${next} XP`;
    if (gain && bar) {
      bar.classList.add('pulse');
      clearTimeout(xpTimer);
      xpTimer = setTimeout(() => bar.classList.remove('pulse'), 500);
      const fl = $('#xpfloat');
      if (fl) {
        fl.textContent = `+${gain.amount} XP${gain.source ? ` (${gain.source})` : ''}`;
        setTimeout(() => { if (fl.textContent.startsWith(`+${gain.amount}`)) fl.textContent = ''; }, 2200);
      }
    }
  }
  function levelUp(m) {
    const b = $('#lvlup');
    if (!b) return;
    b.classList.remove('hidden');
    b.replaceChildren(
      el('strong', { textContent: `¡SUBISTE A NIVEL ${m.level}!` }),
      el('small', { textContent: `Bonificaciones totales: +${m.hpBonus} Vida máx. · +${m.energyBonus} Energía máx. · +${m.weightBonus} kg carga` }));
    b.style.animation = 'none';
    void b.offsetWidth;
    b.style.animation = '';
    clearTimeout(lvlTimer);
    lvlTimer = setTimeout(() => b.classList.add('hidden'), 3700);
  }

  // ---------- Parte inferior: Barra rápida de 9 ranuras (teclas 1-9) con Drag & Drop ----------
  function updateHotbar() {
    const bar = $('#hotbar');
    if (!bar || !S.me) return;
    const inv = S.me.inv ?? {};
    const gear = S.me.gear ?? {};
    if (Array.isArray(S.me.hotbar)) {
      hotbarItems = Array.from({ length: 9 }, (_, i) => {
        const k = S.me.hotbar[i];
        return (k && inv[k]) ? k : null;
      });
    } else {
      const score = k => {
        const d = ITEMS[k];
        if (!d) return 9;
        if (S.me.equip === k || S.me.armor === k) return 0;
        if (d.equip === 'tool') return 1;
        if (d.cat === 'arma') return 2;
        if (d.equip === 'armor' || d.equip === 'gear') return 3;
        if (d.heal || d.buff || d.food || d.water || k === 'cantimplora') return 4;
        if (d.deploy) return 5;
        return 6;
      };
      const auto = Object.keys(inv)
        .filter(k => {
          const d = ITEMS[k];
          return d && (d.equip || d.food || d.water || d.heal || d.buff || d.deploy || k === 'cantimplora');
        })
        .sort((a, b) => score(a) - score(b))
        .slice(0, 9);
      hotbarItems = Array.from({ length: 9 }, (_, i) => auto[i] ?? null);
    }

    const isEquipped = k => Object.values(gear).includes(k) || S.me.equip === k || S.me.armor === k;
    const parseDrag = e => {
      try { return JSON.parse(e.dataTransfer.getData('text/plain')); } catch { return null; }
    };

    const slots = [];
    for (let i = 0; i < 9; i++) {
      const k = hotbarItems[i];
      const d = k ? itemInfo(k) : null;
      const q = k ? inv[k] : 0;
      const eq = k ? isEquipped(k) : false;
      const durPct = (k && d.maxDur) ? Math.max(0, Math.min(100, ((S.me.dur?.[k] ?? d.maxDur) / d.maxDur) * 100)) : null;

      const slot = el('div', {
        className: `hslot${k ? (eq ? ' eq' : '') : ' empty'}`,
        draggable: !!k,
        title: k ? `${d.n} [${i + 1}] — Arrastrá para mover · Clic derecho para quitar` : `Ranura rápida [${i + 1}] — Arrastrá un objeto acá`,
        onclick: () => k && useHotbarSlot(i),
      },
        el('span', { className: 'hkey', textContent: String(i + 1) }),
        k ? el('img', { src: iconOf(k), alt: d.n }) : null,
        k && q > 1 ? el('span', { className: 'hqty', textContent: String(q) }) : null,
        durPct != null ? el('div', { className: 'hdur' }, el('i', { style: `width:${durPct}%;background:${durPct > 50 ? '#6fd44e' : durPct > 25 ? '#e5a934' : '#e04238'}` })) : null);
      slot.dataset.hidx = String(i);
      if (k) {
        slot.dataset.item = k;
        bindTooltip(slot, k);
      }

      // Clic derecho limpia la ranura de la barra rápida
      slot.addEventListener('contextmenu', e => {
        if (!k) return;
        e.preventDefault();
        hideTooltip();
        send({ t: 'equipOp', op: 'hotbarClear', slot: i, base: hotbarItems });
      });

      // Arrastrar desde la barra rápida hacia otra ranura o afuera
      slot.addEventListener('dragstart', e => {
        if (!k) { e.preventDefault(); return; }
        hideTooltip();
        const payload = { source: 'hotbar', item: k, hidx: i };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', JSON.stringify(payload));
        slot.classList.add('dragging');
      });
      slot.addEventListener('dragend', () => {
        slot.classList.remove('dragging');
        bar.querySelectorAll('.drop-over').forEach(x => x.classList.remove('drop-over'));
      });

      // Soltar cualquier ítem desde inventario, equipamiento u otra ranura rápida
      slot.addEventListener('dragover', e => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        slot.classList.add('drop-over');
      });
      slot.addEventListener('dragleave', () => slot.classList.remove('drop-over'));
      slot.addEventListener('drop', e => {
        e.preventDefault();
        slot.classList.remove('drop-over');
        const payload = parseDrag(e);
        if (!payload?.item) return;
        if (payload.source === 'hotbar') {
          if (payload.hidx !== i) send({ t: 'equipOp', op: 'hotbarSwap', from: payload.hidx, to: i, base: hotbarItems });
        } else {
          send({ t: 'equipOp', op: 'hotbarSet', slot: i, item: payload.item, base: hotbarItems });
        }
      });

      slots.push(slot);
    }
    bar.replaceChildren(...slots);
  }
  function useHotbarSlot(index) {
    const k = hotbarItems[index];
    if (!k) return;
    send({ t: 'use', item: k });
  }

  // ---------- Centro superior: Identificador de animal / estructura ----------
  function updateTargetBar(animalTgt, structTgt) {
    const bar = $('#targetbar');
    if (!bar) return;
    if (animalTgt) {
      const def = ANIMALS[animalTgt.type] ?? { n: animalTgt.type, hp: 50 };
      const maxHp = Math.max(1, animalTgt.maxHp ?? def.hp ?? 50);
      const hp = Math.max(0, animalTgt.hp ?? maxHp);
      const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
      const [stText, stCls] = ANIMAL_STATES[animalTgt.state ?? 0] ?? ANIMAL_STATES[0];
      const ownerTag = animalTgt.owner === S.id ? 'Tuyo' : animalTgt.ownerName ? `de ${animalTgt.ownerName}` : null;
      $('#targetname').textContent = `${def.n}${animalTgt.young ? ' (cría)' : ''}${ownerTag ? ` · ${ownerTag}` : ''}`;
      const stEl = $('#targetstate');
      stEl.textContent = stText;
      stEl.className = stCls;
      const barColor = stCls === 'hostile' ? 'linear-gradient(180deg,#e0483a,#961c16)'
        : stCls === 'tamed' ? 'linear-gradient(180deg,#4ea8e8,#246a9c)'
        : stCls === 'hungry' ? 'linear-gradient(180deg,#e5a034,#9e6312)'
        : 'linear-gradient(180deg,#6bc445,#3b7d20)';
      $('#targetfill').style.cssText = `width:${pct.toFixed(1)}%;background:${barColor}`;
      $('#targethp').textContent = `Vida ${Math.ceil(hp)} / ${maxHp} (${Math.round(pct)}%)`;
      $('#targetsub').textContent = animalTgt.owner
        ? `Hambre ${animalTgt.hunger ?? 100}%${(animalTgt.hunger ?? 100) < 30 ? ' · ¡Alimentalo o morirá!' : ''} · Comida: ${ITEMS[def.food]?.n ?? def.food}`
        : `Alimento preferido: ${ITEMS[def.food]?.n ?? def.food} · [F] dar comida · Clic atacar`;
      bar.classList.remove('hidden');
      return;
    }
    if (structTgt && structTgt.hp != null) {
      const pDef = PIECES[structTgt.type];
      const pct = Math.max(0, Math.min(100, (structTgt.hp / Math.max(1, structTgt.maxHp)) * 100));
      $('#targetname').textContent = `${pDef.n} de ${structTgt.ownerName}`;
      const stEl = $('#targetstate');
      stEl.textContent = structTgt.lock ? `🔒 ${structTgt.lock.tier}` : pDef.lockable ? '🔓 Libre' : (pDef.mat ?? 'madera');
      stEl.className = 'struct';
      $('#targetfill').style.cssText = `width:${pct.toFixed(1)}%;background:${pct > 50 ? '#5aa02c' : pct > 25 ? '#d48b26' : '#c0392b'}`;
      $('#targethp').textContent = `Resistencia ${structTgt.hp} / ${structTgt.maxHp} HP`;
      $('#targetsub').textContent = structTgt.lock ? `Cerradura: ${structTgt.lock.hp}/${structTgt.lock.maxHp} HP · [F] gestionar` : '[F] gestionar / reparar · Clic atacar';
      bar.classList.remove('hidden');
      return;
    }
    bar.classList.add('hidden');
  }

  function close() { panel.classList.add('hidden'); panel.classList.remove('craft-mode', 'map-mode'); current = null; hideTooltip(); }
  function open(name, data) {
    if (name === 'close') return close();
    actions.onPanelOpen?.();
    current = { name, data };
    panel.classList.add('hidden');
    panel.classList.remove('hidden');
    document.exitPointerLock?.();
    render();
  }
  function toggle(name) {
    if (name === 'inventario') {
      const tut = S.me?.tutorial;
      if (tut?.status === 'active' && tut.step === 1 && !tut.progress?.open_inv) {
        send({ t: 'tutorialOp', op: 'event', event: 'open_inv' });
      }
      if (actions.inventory) { close(); return actions.inventory(); }
    }
    if (current?.name === name) return close();
    if (name === 'mercado') return send({ t: 'market', op: 'list', stall: null });
    if (name === 'terreno') return send({ t: 'parcelOp', op: 'inspect' });
    open(name);
  }

  const sellForm = stall => {
    const items = Object.keys(S.me.inv);
    const sel = el('select', {}, items.map(k => el('option', { value: k, textContent: `${ITEMS[k].n} (${S.me.inv[k]})` })));
    const q = el('input', { type: 'number', min: 1, value: 1, title: 'Cantidad' }), p = el('input', { type: 'number', min: 1, value: 10, title: 'Precio total' });
    return el('div', {}, el('h2', { textContent: 'Publicar (objeto, cantidad, precio total)' }), sel, q, p,
      btn('Publicar', () => send({ t: 'market', op: 'sell', stall, item: sel.value, qty: +q.value, price: +p.value }), !items.length));
  };

  function makeInvSlot(k, q) {
    const d = itemInfo(k);
    const on = S.me.equip === k || S.me.armor === k;
    const durPct = d.maxDur ? Math.max(0, Math.min(100, ((S.me.dur?.[k] ?? d.maxDur) / d.maxDur) * 100)) : null;
    const usable = !!(d.deploy || d.equip || d.food || d.water || d.heal || d.buff || k === 'cantimplora');
    const slot = el('div', {
      className: `islot rarity-${d.rarity ?? 'comun'}${on ? ' eq' : ''}`,
      onclick: () => {
        if (!usable) return;
        send({ t: 'use', item: k });
        if (d.deploy) close();
      },
    },
      el('img', { src: iconOf(k), alt: d.n }),
      on ? el('span', { className: 'ieq', textContent: 'EQ' }) : null,
      el('span', { className: 'iqty', textContent: `×${q}` }),
      durPct != null ? el('div', { className: 'idur' }, el('i', { style: `width:${durPct}%;background:${durPct > 50 ? '#6fd44e' : durPct > 25 ? '#e5a934' : '#e04238'}` })) : null);
    return bindTooltip(slot, k);
  }

  const views = {
    inventario() {
      const inv = Object.entries(S.me.inv);
      const keys = S.me.keys ?? [];
      const grid = el('div', { className: 'inv-grid' }, ...inv.map(([k, q]) => makeInvSlot(k, q)));
      const keyGrid = keys.length ? el('div', { className: 'inv-grid' }, ...keys.map(k => {
        const slot = el('div', { className: 'islot rarity-raro' },
          el('img', { src: iconOf('llave'), alt: k.label }),
          el('span', { className: 'iqty', textContent: k.ownerName.slice(0, 6) }));
        return bindTooltip(slot, 'llave', { keyObj: k });
      })) : null;
      return [
        el('div', { className: 'inv-header' },
          el('span', { textContent: `Inventario [TAB / I] · Nivel ${S.me.level ?? 1} (${S.me.curXp ?? 0}/${S.me.nextXp ?? 100} XP)` }),
          el('span', { textContent: `Peso ${S.me.weight}/${S.me.maxWeight} kg` }),
          el('span', { className: 'item-chip' }, el('img', { src: iconOf('moneda'), alt: 'Monedas' }), el('b', { textContent: `${S.me.coins} monedas` }))),
        el('p', { style: 'font-size:11px;color:#bfb59c', textContent: 'Pasá el mouse por cualquier objeto para ver su descripción completa · Clic para equipar, consumir o desplegar.' }),
        inv.length ? grid : el('p', { textContent: 'Tu inventario está vacío.' }),
        ...inv.filter(([k]) => NETS[k] && (S.me.dur?.[k] ?? ITEMS[k].maxDur) < ITEMS[k].maxDur).map(([k]) => {
          const max = ITEMS[k].maxDur, missing = (max - S.me.dur[k]) / max;
          const cost = Object.fromEntries(Object.entries(NETS[k].repair).map(([m, q]) => [m, Math.ceil(q * missing)]));
          return row([itemChip(k), small(`${S.me.dur[k]}/${max} lances · remendar: ${list(cost)}`)],
            btn('Remendar red', () => send({ t: 'fish', op: 'repair', item: k }), Object.entries(cost).some(([m, q]) => (S.me.inv[m] ?? 0) < q)));
        }),
        keys.length ? el('h2', { textContent: `Llaves (${keys.length})` }) : null,
        keyGrid,
        el('h2', { textContent: 'Profesiones y experiencia' }),
        renderProfGrid(),
      ];
    },
    crafting: () => craftingView(),
    construccion: () => buildingView(),
    mapa() {
      const N = 768, world = WORLD_HALF * 2, span = world / mapZoom;
      const clamp = v => Math.max(-WORLD_HALF + span / 2, Math.min(WORLD_HALF - span / 2, v));
      const cv = el('canvas', { id: 'map', width: N, height: N, onwheel: e => { e.preventDefault(); zoomMap(e.deltaY < 0 ? 2 : .5); } });
      drawMap(cv.getContext('2d'), N, clamp(S.pos.x), clamp(S.pos.z), span, true);
      const legend = [['#ff3030', 'Vos'], ['#5f5', 'Jugadores'], ['#3ff', 'Barcos'], ['#fa0', 'Carretas'], ['#ff0', 'Tus construcciones'], ['#f5d26b', 'Habitantes'], ['#111', 'Cuevas']];
      return [
        el('h2', { textContent: `Isla Primitiva — x ${Math.round(S.pos.x)}, z ${Math.round(S.pos.z)}` }),
        el('div', { className: 'map-tools' }, btn('− Alejar', () => zoomMap(.5), mapZoom <= 1), el('b', { textContent: `×${mapZoom}` }), btn('+ Acercar', () => zoomMap(2), mapZoom >= 8)),
        cv,
        el('div', { className: 'map-legend' }, ...legend.map(([c, n]) => el('span', {}, el('i', { style: `background:${c}` }), n))),
      ];
    },
    bodega({ b, inv }) {
      const spec = BOATS[b.type] ?? BOATS.balsa;
      const move = (item, qty, put) => send({ t: 'boat', op: 'cargo', id: b.id, item, qty, put });
      const wUsed = Object.entries(inv).reduce((a, [k, q]) => a + (ITEMS[k]?.w ?? 0) * q, 0);
      return [
        el('h2', { textContent: `${spec.n} de ${b.ownerName} — HP ${b.hp}/${b.maxHp} · Carga ${wUsed.toFixed(1)}/${spec.cargo} kg` }),
        el('div', { className: 'row' },
          btn('Reparar (+50 HP, 2 madera)', () => send({ t: 'boat', op: 'repair', id: b.id }), b.hp >= b.maxHp),
          spec.carriesAnimals ? btn('Subir/Bajar animal', () => send({ t: 'boat', op: 'boardAnimal', id: b.id })) : null,
          FISH_HOLD[b.type] ? btn(`Mantener aparejos (${b.gear}%, ${list(NET_RULES.gearCost)})`, () => send({ t: 'boat', op: 'maintain', id: b.id }), b.gear >= 100) : null,
          b.packable && b.owner === S.id ? btn('Recoger barco', () => { send({ t: 'boat', op: 'pack', id: b.id }); close(); }) : null),
        el('h2', { textContent: 'Bodega' }),
        ...Object.entries(inv).map(([k, q]) => row(itemChip(k, `${ITEMS[k].n} × ${q}`), btn('Sacar 1', () => move(k, 1, false)), btn('Todo', () => move(k, q, false)))),
        !Object.keys(inv).length ? el('p', { textContent: 'Bodega vacía.' }) : null,
        el('h2', { textContent: 'Tu inventario' }),
        ...Object.entries(S.me.inv).map(([k, q]) => row(itemChip(k, `${ITEMS[k].n} × ${q}`), btn('Guardar 1', () => move(k, 1, true)), btn('Todo', () => move(k, q, true)))),
      ];
    },
    carreta({ cart, inv }) {
      const move = (item, qty, put) => send({ t: 'cart', op: 'cargo', id: cart.id, item, qty, put });
      const wUsed = Object.entries(inv).reduce((a, [k, q]) => a + (ITEMS[k]?.w ?? 0) * q, 0);
      return [
        el('h2', { textContent: `Carreta de ${cart.ownerName} — Carga ${wUsed.toFixed(1)}/${CART_MAX_WEIGHT} kg` }),
        el('div', { className: 'row' },
          btn(S.cart === cart.id ? 'Soltar carreta' : 'Enganchar carreta', () => { send({ t: 'cart', op: 'hitch', id: cart.id }); close(); }),
          cart.owner === S.id ? btn('Guardar carreta', () => { send({ t: 'cart', op: 'pack', id: cart.id }); close(); }) : null),
        el('h2', { textContent: 'Carga de la carreta' }),
        ...Object.entries(inv).map(([k, q]) => row(itemChip(k, `${ITEMS[k].n} × ${q}`), btn('Sacar 1', () => move(k, 1, false)), btn('Todo', () => move(k, q, false)))),
        !Object.keys(inv).length ? el('p', { textContent: 'Carreta vacía.' }) : null,
        el('h2', { textContent: 'Tu inventario' }),
        ...Object.entries(S.me.inv).map(([k, q]) => row(itemChip(k, `${ITEMS[k].n} × ${q}`), btn('Guardar 1', () => move(k, 1, true)), btn('Todo', () => move(k, q, true)))),
      ];
    },
    mercado({ list: offers, stall }) {
      const mineStall = !stall || S.structures.get(stall)?.owner === S.id;
      const taxPct = Math.round(marketTaxRate(!!stall, levelOf(S.me.xp?.comercio), !!S.me.hasPatent) * 100);
      return [el('h2', { textContent: `${stall ? 'Puesto de venta' : 'Mercado de la plaza'} — tenés ${S.me.coins} oro (tasa de venta: ${taxPct}%)` }),
        el('div', { className: 'row' },
          el('span', { style: 'font-size:11px;color:#cfc2a4', textContent: 'El oro circula entre jugadores · Sin compra infinita del sistema.' }),
          btn('Libro de cuentas y Servicios', () => open('economia'))),
        ...offers.map(l => row([itemChip(l.item, `${ITEMS[l.item].n} × ${l.qty}`), small(`de ${l.sellerName} · ${l.price} oro`)],
          l.mine ? btn('Retirar', () => send({ t: 'market', op: 'cancel', stall, id: l.id })) : btn('Comprar', () => send({ t: 'market', op: 'buy', stall, id: l.id }), S.me.coins < l.price))),
        offers.length ? null : el('p', { textContent: 'No hay publicaciones.' }),
        mineStall ? sellForm(stall) : null,
        stall && mineStall ? btn('Demoler puesto', () => { send({ t: 'demolish', id: stall }); close(); }) : null];
    },
    bolsa({ bag }) {
      const entries = Object.entries(bag.inv ?? {}).filter(([, q]) => q > 0);
      const freeW = Math.max(0, (S.me.maxWeight ?? 60) - (S.me.weight ?? 0));
      const title = bag.isDeathBag
        ? (bag.owner === S.id ? 'Tus pertenencias caídas' : `Pertenencias de ${bag.ownerName || 'jugador'}`)
        : 'Bolsa en el suelo';
      const sub = [
        bag.cause ? `Causa: ${bag.cause}` : null,
        `Ubicación: X:${bag.x} Z:${bag.z}`,
        `Capacidad libre: ${freeW.toFixed(1)} kg`,
        bag.gold > 0 ? `Oro en bolsa: ${bag.gold}` : null,
      ].filter(Boolean).join(' · ');
      return [
        el('h2', { textContent: title }),
        el('p', { style: 'font-size:12px;color:#d8c8a4', textContent: sub }),
        el('div', { className: 'row' },
          btn('Recuperar todo lo posible', () => send({ t: 'bagOp', op: 'takeAll', id: bag.id, opId: makeOpId('bagall') }), !entries.length && !(bag.gold > 0))),
        entries.length
          ? el('div', { className: 'npc-shop-list' }, ...entries.map(([k, q]) => {
            const def = ITEMS[k];
            if (!def) return null;
            const itemW = def.w ?? 0;
            const maxTake = itemW > 0 ? Math.min(q, Math.floor((freeW + 1e-6) / itemW)) : q;
            return el('div', { className: `npc-shop-row${maxTake < 1 ? ' soldout' : ''}` },
              el('div', { className: 'npc-shop-item' },
                el('img', { src: iconOf(k), alt: def.n }),
                el('div', { className: 'npc-shop-meta' },
                  el('b', { textContent: `${def.n} ×${q}` }),
                  el('small', { textContent: maxTake < 1 ? `Sin peso libre (${itemW} kg/u)` : `Peso: ${itemW} kg/u · Podés llevar: ${maxTake}` }))),
              createQtyControl({
                el, key: `bag_${bag.id}_${k}`, verb: 'Recuperar', max: maxTake, disabled: maxTake < 1, compact: true,
                onSubmit: (qty, opId) => send({ t: 'bagOp', op: 'take', id: bag.id, item: k, qty, opId }),
              }));
          }).filter(Boolean))
          : el('p', { textContent: 'La bolsa está vacía.' }),
      ];
    },
    horno({ s, smelt }) {
      const fuelPct = Math.min(100, Math.round(((smelt.fuel ?? 0) / SMELT_MAX_FUEL) * 100));
      const outEntries = Object.entries(smelt.out ?? {});
      const job = smelt.job;
      const fundLvl = levelOf(S.me.xp?.fundicion);
      const batchTxt = job?.batchTotal > 1 ? ` (${(job.batchTotal - (job.batchLeft ?? 1)) + 1}/${job.batchTotal})` : '';
      return [
        el('h2', { textContent: `Horno de fundición de ${s.ownerName} — Fundición niv. ${fundLvl}` }),
        el('p', { textContent: `Combustible: ${Math.floor(smelt.fuel ?? 0)} / ${SMELT_MAX_FUEL} s` }),
        el('div', { className: 'fuel-bar' }, el('i', { style: `width:${fuelPct}%` })),
        el('div', { className: 'row' },
          ...Object.entries(SMELT_FUEL).flatMap(([k, sec]) => {
            const have = S.me.inv[k] ?? 0;
            const maxAdd = Math.min(have, Math.max(0, Math.ceil((SMELT_MAX_FUEL - (smelt.fuel ?? 0)) / sec)));
            return [
              btn(`+1 ${ITEMS[k].n} (+${sec}s) [${have}]`, () => send({ t: 'smeltOp', id: s.id, op: 'fuel', item: k, qty: 1 }), maxAdd < 1),
              maxAdd > 1 ? btn(`Llenar (${maxAdd})`, () => send({ t: 'smeltOp', id: s.id, op: 'fuel', item: k, qty: maxAdd })) : null,
            ];
          }).filter(Boolean)),
        job ? el('p', { style: 'color:#ffd97a;font-weight:bold', textContent: `🔥 Fundiendo ${ITEMS[job.out].n}${batchTxt} — restan ${Math.ceil(job.left)} s` })
          : el('p', { style: 'font-size:11px;color:#b8aa8c', textContent: 'Horno inactivo. Cargá combustible y elegí cantidad a fundir:' }),
        ...Object.entries(SMELT_RECIPES).map(([rk, rec]) => {
          const dur = Math.max(6, Math.round(rec.secs * Math.max(0.55, 1 - (fundLvl - 1) * 0.04)));
          const maxByMats = Math.min(50, ...Object.entries(rec.in).map(([k, q]) => Math.floor((S.me.inv[k] ?? 0) / q)));
          const maxByFuel = Math.floor((smelt.fuel ?? 0) / dur);
          const maxBatch = job ? 0 : Math.max(0, Math.min(maxByMats, maxByFuel));
          return el('div', { className: 'npc-shop-row' },
            el('div', { className: 'npc-shop-item' },
              itemChip(rec.out, rec.label),
              small(`${list(rec.in)} · ${dur}s/u · Máx: ${maxBatch}`)),
            createQtyControl({
              el, key: `smelt_${s.id}_${rk}`, verb: 'Fundir', max: maxBatch, disabled: !!job || maxBatch < 1, compact: true,
              onSubmit: (qty, opId) => send({ t: 'smeltOp', id: s.id, op: 'start', recipe: rk, qty, opId }),
            }));
        }),
        el('h2', { textContent: 'Lingotes terminados' }),
        outEntries.length
          ? row(outEntries.map(([k, q]) => itemChip(k, `${ITEMS[k].n} × ${q}`)), btn('Retirar todo', () => send({ t: 'smeltOp', id: s.id, op: 'collect' })))
          : el('p', { textContent: 'Todavía no hay lingotes listos.' }),
      ];
    },
    acunadora({ s, mint, capLeft }) {
      const job = mint.job;
      const hasMold = (S.me.inv[MINT_RULES.mold] ?? 0) > 0;
      const hasIngot = (S.me.inv[MINT_RULES.ingot] ?? 0) > 0;
      const herrLvl = levelOf(S.me.xp?.herreria);
      const canStart = !job && hasMold && hasIngot && herrLvl >= MINT_RULES.reqLvl && capLeft >= MINT_RULES.netCoins;
      return [
        el('h2', { textContent: `Prensa de acuñación de ${s.ownerName}` }),
        el('p', { textContent: `Convierte 1 Lingote de oro → ${MINT_RULES.netCoins} monedas de oro (tasa/merma: ${MINT_RULES.feeCoins} oro · ${MINT_RULES.secs} s).` }),
        el('p', { style: 'font-size:11px;color:#cfc2a4', textContent: `Requisitos: Herrería niv. ${MINT_RULES.reqLvl} (tenés ${herrLvl}) · Molde de monedas (${hasMold ? '✔' : 'falta'}) · Lingote de oro (${S.me.inv[MINT_RULES.ingot] ?? 0}) · Cupo horario restante: ${capLeft} oro.` }),
        job ? el('p', { style: 'color:#ffd97a;font-weight:bold', textContent: `🪙 Acuñando ${job.coins} monedas de oro — restan ${Math.ceil(job.left)} s` })
          : el('div', { className: 'row' }, el('span', { textContent: 'Prensa lista para acuñar' }), btn(`Acuñar ${MINT_RULES.netCoins} oro`, () => send({ t: 'mintOp', id: s.id, op: 'start' }), !canStart)),
        el('h2', { textContent: `Monedas listas para retirar: ${mint.coins ?? 0} oro` }),
        btn('Retirar monedas de oro', () => send({ t: 'mintOp', id: s.id, op: 'collect' }), !(mint.coins > 0)),
      ];
    },
    economia() {
      const stored = S.me.storedGold ?? 0;
      const bounty = S.me.bounty ?? 0;
      const deeds = S.me.deeds ?? 0;
      const taxPct = Math.round(marketTaxRate(false, levelOf(S.me.xp?.comercio), !!S.me.hasPatent) * 100);
      const ledger = S.me.ledger ?? [];
      return [
        el('h2', { textContent: 'Economía, Oro y Libro de Cuentas' }),
        stats(stat('En mano', `${S.me.coins} oro`, 'money'), stat('En cofres', `${stored} oro`, 'money'), stat('Total', `${S.me.coins + stored} oro`, 'money')),
        stats(stat('Comercio', `Nivel ${levelOf(S.me.xp?.comercio)}`), stat('Tasa de plaza', `${taxPct}%`), stat('Dominio de terreno', `${8 + deeds * 4} m`),
          stat('Escrituras', `${deeds}/${GOLD_SINKS.terreno.max}`), stat('Sigilo', `Nivel ${levelOf(S.me.xp?.sigilo)}`)),
        bounty > 0 ? row(el('b', { style: 'color:#f0786c', textContent: `⚔ Buscado por la Guardia · Multa pendiente: ${bounty} oro` }),
          btn(`Pagar multa (${bounty} oro)`, () => send({ t: 'goldOp', op: 'payBounty' }), S.me.coins < bounty)) : null,
        el('h2', { textContent: 'Servicios, tierras y licencias (gastos de oro)' }),
        ...Object.entries(GOLD_SINKS).map(([k, d]) => {
          const maxed = (k === 'terreno' && deeds >= d.max) || (k === 'licencia_comercio' && S.me.hasPatent);
          return row([el('b', { textContent: d.n }), small(`${d.desc} · ${d.cost} oro`)],
            btn(maxed ? 'Adquirido' : `Pagar ${d.cost} oro`, () => send({ t: 'goldOp', op: 'service', kind: k }), maxed || S.me.coins < d.cost));
        }),
        el('h2', { textContent: `Historial de transacciones (${ledger.length})` }),
        ledger.length ? el('div', { className: 'ledger-list' }, ...ledger.map(r => el('div', { className: 'ledger-row' },
          el('span', { textContent: r.reason }),
          el('span', { className: r.delta >= 0 ? 'pos' : 'neg', textContent: `${r.delta >= 0 ? '+' : ''}${r.delta} oro (saldo: ${r.bal})` }))))
          : el('p', { textContent: 'Sin movimientos registrados todavía.' }),
      ];
    },
    cofre({ s, inv, gold = 0 }) {
      const move = (item, qty, put) => send({ t: 'chest', id: s.id, item, qty, put });
      const cap = PIECES[s.type]?.capacity ?? 600;
      const wUsed = Object.entries(inv).reduce((a, [k, q]) => a + (ITEMS[k]?.w ?? 0) * q, 0);
      const goldAmt = el('input', { type: 'number', min: 1, value: 10, title: 'Monedas de oro' });
      return [
        el('h2', { textContent: `${PIECES[s.type].n} de ${s.ownerName} — ${wUsed.toFixed(1)}/${cap} kg · HP ${s.hp}/${s.maxHp}` }),
        el('div', { className: 'row' },
          el('span', { textContent: s.lock ? `🔒 Cerradura: ${LOCKS[s.lock.tier]?.n ?? s.lock.tier} (${s.lock.hp}/${s.lock.maxHp})` : '🔓 Sin cerradura (acceso libre)' }),
          btn('Cerradura / Reparar', () => send({ t: 'structOp', id: s.id, op: 'inspect' }))),
        el('div', { className: 'row' },
          el('span', { className: 'item-chip' }, el('img', { src: iconOf('moneda'), alt: '' }), el('b', { textContent: `Oro en cofre: ${gold} (en mano: ${S.me.coins})` })),
          el('span', { style: 'display:inline-flex;gap:4px;align-items:center' },
            goldAmt,
            btn('Depositar', () => send({ t: 'goldOp', op: 'chestDeposit', id: s.id, amount: +goldAmt.value }), S.me.coins <= 0),
            btn('Retirar', () => send({ t: 'goldOp', op: 'chestWithdraw', id: s.id, amount: +goldAmt.value }), gold <= 0))),
        ...Object.entries(inv).map(([k, q]) => row(itemChip(k, `${ITEMS[k].n} × ${q}`), btn('Sacar 1', () => move(k, 1, false)), btn('Todo', () => move(k, q, false)))),
        !Object.keys(inv).length ? el('p', { textContent: 'Vacío.' }) : null,
        el('h2', { textContent: 'Tu inventario' }),
        ...Object.entries(S.me.inv).map(([k, q]) => row(itemChip(k, `${ITEMS[k].n} × ${q}`), btn('Guardar 1', () => move(k, 1, true)), btn('Todo', () => move(k, q, true))))];
    },
    parcela({ info, buyable, reason, biome: bName, category, categoryMeta, basePrice, parcel, role, structs, history = [], catalog }) {
      const catMeta = categoryMeta ?? PARCEL_CATEGORY_META[category] ?? { label: category ?? 'Terreno', color: '#d6b26e', desc: '' };
      const op = (o, extra = {}) => send({ t: 'parcelOp', id: info.id, op: o, category: catalog?.category ?? 'all', status: catalog?.status ?? 'all', ...extra });
      const isOwner = role === 'owner';
      const isPinned = actions.isParcelPinned?.(info.id);
      const autoOn = actions.getParcelAuto?.() ?? true;
      const priceInp = el('input', { type: 'number', min: 10, max: 50000, value: parcel?.forSale ?? Math.max(50, basePrice), style: 'width:90px' });
      const memberName = el('input', { placeholder: 'Nombre del jugador', maxlength: 16 });
      const memberRole = el('select', {}, ...PARCEL_ROLES.map(r => el('option', { value: r, textContent: PARCEL_ROLE_LABELS[r] })));
      const transferName = el('input', { placeholder: 'Transferir a (nombre)', maxlength: 16 });
      const membersList = Object.entries(parcel?.members ?? {});

      // Catálogo global filtrado por categoría (4 categorías oficiales) y estado
      const catCur = catalog?.category ?? 'all';
      const stCur = catalog?.status ?? 'all';
      const counts = catalog?.counts ?? {};
      const catFilters = el('div', { className: 'pcl-filters' },
        ...[['all', `Todas (${counts.all ?? 0})`], ...PARCEL_CATEGORIES.map(k => [k, `${PARCEL_CATEGORY_META[k].label} (${counts[k] ?? 0})`])]
          .map(([k, lbl]) => el('button', {
            type: 'button',
            className: `pcl-fbtn${catCur === k ? ' active' : ''}`,
            textContent: lbl,
            onclick: () => send({ t: 'parcelOp', op: 'catalog', id: info.id, category: k, status: stCur }),
          })));
      const stFilters = el('div', { className: 'pcl-filters' },
        ...[['all', 'Cualquier estado'], ['available', `Libres (${counts.available ?? 0})`], ['owned', `Ocupadas (${counts.owned ?? 0})`], ['mine', `Mías (${counts.mine ?? 0})`], ['forSale', `En venta (${counts.forSale ?? 0})`]]
          .map(([k, lbl]) => el('button', {
            type: 'button',
            className: `pcl-fbtn${stCur === k ? ' active' : ''}`,
            textContent: lbl,
            onclick: () => send({ t: 'parcelOp', op: 'catalog', id: info.id, category: catCur, status: k }),
          })));

      const catRows = (catalog?.items ?? []).map(item => {
        const cm = PARCEL_CATEGORY_META[item.category] ?? { label: item.category, color: '#d6b26e' };
        const stCls = item.status === 'available' ? 'pcl-st-free' : item.status === 'mine' ? 'pcl-st-mine' : item.status === 'forSale' ? 'pcl-st-sale' : 'pcl-st-owned';
        const stTxt = item.status === 'available' ? `Libre · ${item.price} oro`
          : item.status === 'mine' ? `Tu propiedad (${item.structs} constr.)`
          : item.status === 'forSale' ? `En venta · ${item.price} oro (${item.ownerName})`
          : `Ocupada por ${item.ownerName}`;
        return el('div', { className: `pcl-row${item.id === info.id ? ' selected' : ''}` },
          el('div', { className: 'pcl-row-info' },
            el('div', {},
              el('span', { className: 'pcl-cat-badge', style: `color:${cm.color}`, textContent: cm.label }),
              el('b', { textContent: `(${item.id})` }),
              el('small', { style: 'color:#b8aa8c', textContent: ` · ${item.biome} · ${item.dist} m` })),
            el('span', { className: stCls, textContent: stTxt })),
          el('div', { className: 'pcl-row-actions' },
            btn('Ver', () => send({ t: 'parcelOp', op: 'inspect', id: item.id, category: catCur, status: stCur })),
            btn('3D', () => { actions.highlightParcel?.(item.id); close(); })));
      });

      return [
        el('h2', { textContent: 'Parcela mundial' }),
        stats(stat('Coordenadas', String(info.id)), stat('Dimensiones', `${PARCEL_SIZE}×${PARCEL_SIZE} m`), stat('Bioma', bName || 'terreno')),
        !parcel && buyable ? stats(stat('Precio oficial', `${basePrice} oro`, 'money'), stat('Tu oro', `${S.me.coins} oro`, 'money')) : stats(stat('Tu oro', `${S.me.coins} oro`, 'money')),
        el('p', {},
          el('span', { className: 'pcl-cat-badge', style: `color:${catMeta.color}`, textContent: catMeta.label }),
          el('span', { style: 'color:#cfc2a4;font-size:12px', textContent: catMeta.desc })),
        el('p', { textContent: parcel
          ? `Propietario global: ${parcel.ownerName} · Tu rol: ${PARCEL_ROLE_LABELS[role] ?? role} · Construcciones vinculadas: ${structs}${parcel.forSale ? ` · En venta por ${parcel.forSale} oro` : ''}`
          : buyable ? 'Parcela libre en el mundo global' : `No disponible para compra: ${reason}` }),
        el('div', { className: 'row' },
          btn(isPinned ? 'Quitar resaltado 3D' : 'Resaltar límites en 3D', () => {
            if (isPinned) actions.clearParcelHighlight?.();
            else { actions.highlightParcel?.(info.id); close(); }
            render();
          }, !isPinned && !parcel && !buyable),
          btn(autoOn ? 'Límites al caminar: ON' : 'Límites al caminar: OFF', () => {
            actions.setParcelAuto?.(!autoOn);
            render();
          })),
        !parcel && buyable ? btn(`Comprar parcela (${basePrice} oro)`, () => op('buy'), S.me.coins < basePrice, 'buy') : null,
        parcel && !isOwner && parcel.forSale ? btn(`Comprar parcela a ${parcel.ownerName} (${parcel.forSale} oro)`, () => op('buy'), S.me.coins < parcel.forSale, 'buy') : null,
        isOwner ? el('h2', { textContent: 'Venta y transferencia de escritura' }) : null,
        isOwner ? el('div', { className: 'row' },
          el('span', { textContent: 'Poner en venta (oro):' }),
          el('span', { style: 'display:inline-flex;gap:4px' },
            priceInp,
            btn('Publicar venta', () => op('listSale', { price: +priceInp.value })),
            parcel?.forSale ? btn('Quitar venta', () => op('listSale', { price: 0 })) : null)) : null,
        isOwner ? el('div', { className: 'row' }, transferName, btn('Transferir propiedad', () => transferName.value.trim() && op('transfer', { name: transferName.value.trim() }))) : null,
        isOwner ? el('h2', { textContent: 'Permisos de la parcela' }) : null,
        isOwner ? el('div', { className: 'row' }, memberName, memberRole, btn('Asignar', () => memberName.value.trim() && op('setRole', { name: memberName.value.trim(), role: memberRole.value }))) : null,
        ...membersList.map(([uid, infoM]) => row(`${infoM.name} — ${PARCEL_ROLE_LABELS[infoM.role] ?? infoM.role}`, isOwner ? btn('Quitar', () => op('setRole', { name: infoM.name, role: 'remove' })) : null)),
        el('h2', { textContent: `Catálogo global de parcelas (${catalog?.totalMatched ?? catRows.length})` }),
        catFilters,
        stFilters,
        catRows.length ? el('div', { className: 'pcl-list' }, ...catRows) : el('p', { textContent: 'No hay parcelas en esta categoría/filtro dentro del área consultada.' }),
        el('h2', { textContent: `Registro mundial de propiedad (${history.length})` }),
        history.length ? el('div', { className: 'ledger-list deeds' }, ...history.map(tx => el('div', { className: 'ledger-row' },
          el('span', { textContent: `${tx.kind === 'claim' ? 'Registro' : tx.kind === 'sale' ? 'Compraventa' : 'Transferencia'}: ${tx.fromName} → ${tx.toName}` }),
          el('span', { className: 'pos', textContent: tx.price ? `${tx.price} oro` : 'Traspaso' }))))
          : el('p', { textContent: 'Sin escrituras previas registradas.' }),
      ];
    },
    estructura({ s, canOpen, isOwner, isAlly }) {
      const p = PIECES[s.type];
      const repMat = REPAIR_MAT[p.mat] ?? 'madera';
      const op = (o, extra = {}) => send({ t: 'structOp', id: s.id, op: o, ...extra });
      const keyInput = el('input', { placeholder: 'Nombre del jugador', maxlength: 16 });
      const lockBtns = p.lockable && isOwner ? Object.entries(LOCKS).map(([tier, def]) =>
        btn(`${s.lock ? 'Cambiar a' : 'Instalar'} ${def.n} (${S.me.inv[def.item] ?? 0})`, () => op(s.lock ? 'changeLock' : 'installLock', { tier }), !(S.me.inv[def.item] > 0))
      ) : [];
      const refLvl = s.reinforce ?? 0;
      return [
        el('h2', { textContent: `${p.n} — Propietario: ${s.ownerName}` }),
        el('p', { textContent: `Material: ${p.mat ?? 'madera'} · Resistencia: ${s.hp}/${s.maxHp} HP${refLvl ? ` · Refuerzo +${refLvl}` : ''}${p.door ? (s.open ? ' · ABIERTA' : ' · CERRADA') : ''}` }),
        el('p', { textContent: s.lock ? `🔒 Cerradura de ${LOCKS[s.lock.tier]?.n ?? s.lock.tier} (${s.lock.hp}/${s.lock.maxHp} HP)` : '🔓 Sin cerradura (cualquiera puede abrir)' }),
        el('div', { className: 'row' },
          p.door ? btn(s.open ? 'Cerrar puerta' : 'Abrir puerta', () => op('toggle'), !canOpen) : null,
          isAlly ? btn(`Reparar (+120 HP, 2 ${ITEMS[repMat].n})`, () => op('repair'), s.hp >= s.maxHp && (!s.lock || s.lock.hp >= s.lock.maxHp)) : null,
          isOwner && refLvl < REINFORCE_COST.maxLevel ? btn(`Reforzar (+30% HP, ${REINFORCE_COST.gold} oro)`, () => send({ t: 'goldOp', op: 'reinforce', id: s.id }), S.me.coins < REINFORCE_COST.gold) : null,
          !isOwner && s.lock ? btn(`Forzar cerradura (${S.me.inv[THEFT_RULES.lockpickItem] ?? 0} ganzúas)`, () => send({ t: 'theftOp', op: 'picklock', id: s.id }), !(S.me.inv[THEFT_RULES.lockpickItem] > 0)) : null,
          !isOwner ? btn('Atacar con herramienta', () => { close(); send({ t: 'attack' }); }) : null),
        p.lockable && isOwner ? el('h2', { textContent: 'Cerraduras y llaves' }) : null,
        ...lockBtns,
        s.lock && isOwner ? el('div', { className: 'row' }, keyInput, btn('Dar copia de llave', () => keyInput.value.trim() && op('giveKey', { name: keyInput.value.trim() }))) : null,
        s.lock && isOwner ? el('div', { className: 'row' },
          btn('Revocar llaves antiguas', () => op('revokeKeys')),
          btn('Quitar cerradura', () => op('removeLock'))) : null,
      ];
    },
    guide({ npc, ai, tutorial, bankLendable = 0, starterAmount = 100, canClaimPendingLoan = false }) {
      const myCoins = S.me?.coins ?? 0;
      const st = tutorial?.status ?? 'unoffered';
      const sl = tutorial?.starterLoan ?? null;
      const cur = tutorial?.currentMission ?? null;
      const chatBox = createNpcChatSection({
        npc, ai, el, btn, send,
        onAction: () => {},
      });

      const actionCard = el('div', { className: 'bank-card' });
      if (st === 'unoffered' || st === 'declined') {
        const hasFunds = bankLendable >= starterAmount;
        actionCard.append(
          el('h2', { textContent: 'Entrenamiento opcional de inicio (10 misiones)' }),
          el('p', { textContent: npc.greeting }),
          el('p', { style: `font-size:12px;color:${hasFunds ? '#b8e094' : '#e8b878'}`, textContent: sl
            ? `Tu cuenta ya recibió su único préstamo inicial de ${sl.principal} oro (deuda actual: ${fmtGold2(sl.currentDebtCents ?? 0)} oro · estado: ${sl.status === 'paid' ? 'saldado' : 'activo'}).`
            : hasFunds
              ? `Préstamo inicial del Banco Real disponible: ${starterAmount} oro (15% interés inicial → deuda 115,00 oro · +5% compuesto semanal del mundo · liquidez actual: ${bankLendable} oro).`
              : `Aviso del Banco Real: temporalmente sin ${starterAmount} oro prestables en bóveda (disponible: ${bankLendable} oro). No se crea dinero artificial; podés entrenar igual y reclamarlo luego.` }),
          el('div', { className: 'row' },
            btn('Aceptar el entrenamiento', () => send({ t: 'tutorialOp', op: 'accept' })),
            st === 'unoffered' ? btn('Ahora no, quiero explorar', () => send({ t: 'tutorialOp', op: 'decline' })) : btn('Seguir explorando libremente', () => close())),
        );
      } else if (st === 'active' || st === 'paused') {
        actionCard.append(
          el('h2', { textContent: st === 'paused' ? `Entrenamiento en pausa (Misión ${tutorial.step}/10)` : `Misión activa ${tutorial.step}/10 — ${cur?.title ?? ''}` }),
          cur ? el('p', { textContent: cur.desc }) : null,
          ...(cur?.objectives ?? []).map(o => el('div', { className: 'row' },
            el('span', { style: o.done ? 'color:#a9cf6b;text-decoration:line-through' : '', textContent: `${o.done ? '✔ ' : '• '}${o.label}` }),
            el('b', { textContent: `${o.cur}/${o.target}` }))),
          sl ? el('p', { style: 'font-size:11.5px;color:#cfc2a4', textContent: sl.status === 'paid'
            ? `Préstamo inicial bancario: CANCELADO (capital ${sl.principal},00 + intereses ${fmtGold2(sl.repaidInterestCents ?? 0)} oro).`
            : `Préstamo inicial bancario (15% inicial + 5% compuesto semanal): deuda actual ${fmtGold2(sl.currentDebtCents ?? 0)} oro (capital ${fmtGold2(sl.principalRemainingCents ?? 0)} + intereses ${fmtGold2(sl.interestRemainingCents ?? 0)}) · próxima actualización en ${fmtWorldDuration(sl.secondsToNextWeek ?? 0)}.` })
            : canClaimPendingLoan
              ? el('div', { className: 'row' }, el('span', { style: 'color:#b8e094', textContent: `¡Ya hay liquidez en el Banco Real (${bankLendable} oro)!` }), btn(`Reclamar préstamo inicial (${starterAmount} oro)`, () => send({ t: 'tutorialOp', op: 'claimPendingLoan' })))
              : el('p', { style: 'font-size:11.5px;color:#e8b878', textContent: `Préstamo inicial pendiente de liquidez bancaria (${bankLendable}/${starterAmount} oro disponibles).` }),
          el('div', { className: 'row' },
            st === 'active' ? btn('Pausar entrenamiento', () => send({ t: 'tutorialOp', op: 'pause' })) : btn('Retomar entrenamiento', () => send({ t: 'tutorialOp', op: 'resume' }))),
        );
      } else {
        actionCard.append(
          el('h2', { textContent: 'Entrenamiento completado — Mundo libre' }),
          el('p', { textContent: npc.greeting }),
          sl ? el('p', { style: 'font-size:12px;color:#cfc2a4', textContent: sl.status === 'paid'
            ? `Préstamo inicial independiente: cancelado por completo.`
            : `Préstamo inicial independiente: deuda actual ${fmtGold2(sl.currentDebtCents ?? 0)} oro (interés semanal compuesto 5%, gestionable con Don Aurelio en el Banco Real).` }) : null,
        );
      }

      return [
        el('div', { className: 'npc-shop-head' },
          el('div', {},
            el('h2', { style: 'margin:0;border:none;padding:0', textContent: `${npc.name} — ${npc.role}` }),
            el('small', { style: 'color:#b8aa8c', textContent: `Estado: ${npc.state}` })),
          el('div', { className: 'npc-shop-gold', textContent: `Tu oro: ${myCoins} monedas` })),
        actionCard,
        chatBox,
      ];
    },
    npc({ npc, ai, offers, buyOffers, shortages, aidTask, contractData }) {
      if (lastNpcShopId !== npc.id) { lastNpcShopId = npc.id; npcShopTab = 'buy'; }
      const myCoins = S.me?.coins ?? 0;
      const myInv = S.me?.inv ?? {};
      const npcGold = npc.gold ?? 0;
      const aidBanner = aidTask ? el('div', { className: 'priest-task active' },
        el('div', { className: 'pt-head' },
          el('b', { textContent: `Encargo de Padre Anselmo: ${aidTask.title}` }),
          btn('Entregar provisiones', () => send({ t: 'npcOp', op: 'deliverAid', id: npc.id, taskId: aidTask.id }), !aidTask.canDeliver)),
        el('small', { textContent: `Requiere: ${list(aidTask.need)}` })) : null;
      const chatBox = createNpcChatSection({
        npc, ai, el, btn, send,
        onAction: a => {
          if (a.type === 'suggest_item' && a.item) send({ t: 'npcOp', op: 'buy', id: npc.id, item: a.item, qty: 1, opId: makeOpId('npcbuy') });
          else if (a.type === 'open_sell') { npcShopTab = 'sell'; render(); }
          else if (a.type === 'open_shop') { npcShopTab = 'buy'; render(); }
          else if (a.type === 'offer_contract' && a.contractId) send({ t: 'npcOp', op: 'acceptContract', id: npc.id, contractId: a.contractId });
          else if (a.type === 'reject_contract' && a.contractId) send({ t: 'npcOp', op: 'rejectContract', id: npc.id, contractId: a.contractId });
          else if (a.type === 'counter_contract' && a.contractId) send({ t: 'npcOp', op: 'negotiateContract', id: npc.id, contractId: a.contractId, requestQty: a.requestQty });
        },
      });

      const contract = contractData?.contract;
      const contractCard = contract ? (() => {
        const statusText = {
          available: 'Disponible',
          active: 'En curso',
          claimed: 'Aceptado por otro jugador',
          rejected: 'Rechazado',
        }[contract.status] ?? contract.status;
        const actions = contract.status === 'available'
          ? [
              btn('Aceptar encargo', () => send({ t: 'npcOp', op: 'acceptContract', id: npc.id, contractId: contract.id })),
              btn('Rechazar', () => send({ t: 'npcOp', op: 'rejectContract', id: npc.id, contractId: contract.id })),
            ]
          : contract.status === 'active'
            ? [
                btn('Entregar y recibir', () => send({ t: 'npcOp', op: 'completeContract', id: npc.id, contractId: contract.id, opId: makeOpId('npccontract') }), !contract.canComplete),
                contract.counterOffer ? btn(`Negociar: ${contract.counterOffer.request.qty} ${contract.counterOffer.request.name} por ${contract.counterOffer.reward.qty} ${contract.counterOffer.reward.name}`, () => send({ t: 'npcOp', op: 'negotiateContract', id: npc.id, contractId: contract.id, requestQty: contract.counterOffer.request.qty })) : null,
                btn('Cancelar encargo', () => send({ t: 'npcOp', op: 'rejectContract', id: npc.id, contractId: contract.id })),
              ]
            : [];
        return el('div', { className: `priest-task npc-contract ${contract.status}` },
          el('div', { className: 'pt-head' },
            el('b', { textContent: `Encargo dinámico · ${statusText}` }),
            contract.status === 'active' ? el('span', { className: 'pt-hint', textContent: `Vence en ${fmtTime(contract.remainingSec)} de juego` }) : null),
          el('div', { className: 'pt-meta' },
            el('span', { textContent: `Necesita: ${contract.request.qty} ${contract.request.name}` }),
            el('span', { className: 'pt-rw', textContent: `Trueque: ${contract.reward.qty} ${contract.reward.name} · sin oro` })),
          el('div', { className: 'npc-shop-actions' }, ...actions.filter(Boolean)));
      })() : null;
      const contractHistory = (contractData?.history ?? []).slice(0, 2).map(row =>
        el('small', { className: 'npc-contract-history', textContent: `Encargo anterior: ${row.status} · ${row.request.qty} ${row.request.name} → ${row.reward.qty} ${row.reward.name}` }));

      const sellableCarry = (buyOffers ?? []).filter(b => (myInv[b.item] ?? 0) > 0).length;
      const tabBar = (buyOffers ?? []).length
        ? el('div', { className: 'npc-shop-tabs' },
            el('button', {
              type: 'button',
              className: `npc-tab-btn${npcShopTab === 'buy' ? ' active' : ''}`,
              textContent: 'Comprar mercadería',
              onclick: () => { npcShopTab = 'buy'; render(); },
            }),
            el('button', {
              type: 'button',
              className: `npc-tab-btn${npcShopTab === 'sell' ? ' active' : ''}`,
              textContent: `Vender insumos${sellableCarry ? ` (${sellableCarry})` : ''}`,
              onclick: () => { npcShopTab = 'sell'; render(); },
            }))
        : null;

      let tabBody;
      if (npcShopTab === 'sell' && (buyOffers ?? []).length) {
        const shortBanner = (shortages ?? []).length
          ? el('div', { className: 'npc-shortage-banner', textContent: `Faltantes del taller (frenan producción): ${shortages.map(s => `${s.name} (${s.have}/${s.need})`).join(', ')}` })
          : null;
        const sellRows = (buyOffers ?? []).map(b => {
          const def = ITEMS[b.item];
          if (!def) return null;
          const have = myInv[b.item] ?? 0;
          const full = b.roomLeft <= 0;
          const maxByGold = b.unitPrice > 0 ? Math.floor(npcGold / b.unitPrice) : have;
          const maxSell = Math.max(0, Math.min(50, have, b.roomLeft, maxByGold));
          const reason = have < 1 ? 'No llevás este material'
            : full ? 'Depósito del taller lleno'
            : npcGold < b.unitPrice ? `${npc.name} no tiene oro suficiente (${npcGold} oro)` : '';
          const itemBox = el('div', { className: 'npc-shop-item' },
            el('img', { src: iconOf(b.item), alt: def.n }),
            el('div', { className: 'npc-shop-meta' },
              el('b', {}, def.n, b.urgent ? el('span', { className: 'npc-badge-urgent', textContent: 'Urgente' }) : null),
              el('small', { textContent: `Tenés: ${have} · Depósito: ${b.curQty}/${b.max}${reason ? ` · ${reason}` : ''}` })));
          bindTooltip(itemBox, b.item);
          return el('div', { className: `npc-shop-row${maxSell < 1 ? ' soldout' : ''}` },
            itemBox,
            el('span', { className: 'npc-shop-price', textContent: `+${b.unitPrice} oro` }),
            el('div', { className: 'npc-shop-actions' },
              have > 0 ? el('button', { type: 'button', className: 'npc-hist-btn', textContent: 'Historia', onclick: () => send({ t: 'provenanceOp', op: 'inspect', item: b.item }) }) : null,
              createQtyControl({
                el, key: `npcsell_${npc.id}_${b.item}`, verb: 'Vender', max: maxSell, disabled: maxSell < 1, compact: true,
                summaryFn: q => [{ label: 'Recibís', value: `+${q * b.unitPrice} oro` }],
                onSubmit: (qty, opId) => send({ t: 'npcOp', op: 'sell', id: npc.id, item: b.item, qty, opId }),
              })));
        }).filter(Boolean);
        tabBody = [
          shortBanner,
          el('h2', { textContent: `Vender materias primas a ${npc.name} (precios dinámicos reales)` }),
          el('div', { className: 'npc-shop-list' }, ...sellRows),
        ];
      } else {
        const freeW = Math.max(0, (S.me.maxWeight ?? 60) - (S.me.weight ?? 0));
        const rows = (offers ?? []).map(o => {
          const def = ITEMS[o.item];
          if (!def) return null;
          const soldOut = o.stock <= 0;
          const scarce = !soldOut && o.basePrice && o.price > o.basePrice;
          const maxByGold = o.price > 0 ? Math.floor(myCoins / o.price) : o.stock;
          const itemW = def.w ?? 0;
          const maxByWeight = itemW > 0 ? Math.floor((freeW + 1e-6) / itemW) : o.stock;
          const maxBuy = Math.max(0, Math.min(50, o.stock, maxByGold, maxByWeight));
          const limitHint = soldOut ? 'Sin existencias (requiere materias primas)'
            : maxByGold < 1 ? `Oro insuficiente (${o.price} oro/u)`
            : maxByWeight < 1 ? 'Sin capacidad de peso en inventario'
            : `Disponible: ${o.stock} / ${o.max}`;
          const itemBox = el('div', { className: 'npc-shop-item' },
            el('img', { src: iconOf(o.item), alt: def.n }),
            el('div', { className: 'npc-shop-meta' },
              el('b', {}, def.n, scarce ? el('span', { className: 'npc-badge-scarce', textContent: '(escaso)' }) : null),
              el('small', { textContent: limitHint })));
          bindTooltip(itemBox, o.item);
          return el('div', { className: `npc-shop-row${maxBuy < 1 ? ' soldout' : ''}` },
            itemBox,
            el('span', { className: 'npc-shop-price', textContent: `${o.price} oro` }),
            el('div', { className: 'npc-shop-actions' },
              !soldOut ? el('button', { type: 'button', className: 'npc-hist-btn', textContent: 'Historia', onclick: () => send({ t: 'provenanceOp', op: 'inspect', item: o.item, npcId: npc.id }) }) : null,
              createQtyControl({
                el, key: `npcbuy_${npc.id}_${o.item}`, verb: 'Comprar', max: maxBuy, disabled: maxBuy < 1, compact: true,
                summaryFn: q => [{ label: 'Total', value: `${q * o.price} oro` }],
                onSubmit: (qty, opId) => send({ t: 'npcOp', op: 'buy', id: npc.id, item: o.item, qty, opId }),
              })));
        }).filter(Boolean);
        tabBody = [
          el('h2', { textContent: 'Mercadería disponible' }),
          el('div', { className: 'npc-shop-list' }, ...rows),
        ];
      }

      return [
        el('div', { className: 'npc-shop-head' },
          el('div', {},
            el('h2', { style: 'margin:0;border:none;padding:0', textContent: `${npc.name} — ${npc.role}` }),
            el('small', { style: 'color:#b8aa8c', textContent: `Estado: ${npc.state}` })),
          el('div', { className: 'npc-shop-meta-bar' },
            el('div', { className: 'npc-shop-treasury', textContent: `Caja taller: ${npcGold} oro` }),
            el('div', { className: 'npc-shop-gold', textContent: `Tu oro: ${myCoins} monedas` }))),
        aidBanner,
        tabBar,
        ...tabBody,
        contractCard,
        ...contractHistory,
        chatBox,
      ];
    },
    priest({ npc, ai, rep, rank, tasks }) {
      const myCoins = S.me?.coins ?? 0;
      const chatBox = createNpcChatSection({
        npc, ai, el, btn, send,
        onAction: a => {
          if (a.type === 'offer_task' && a.taskId) send({ t: 'npcOp', op: 'acceptTask', id: npc.id, taskId: a.taskId });
        },
      });
      const cards = (tasks ?? []).map(tk => {
        const needTxt = list(tk.need);
        const rwParts = [];
        if (tk.reward?.gold) rwParts.push(`${tk.reward.gold} oro`);
        if (tk.reward?.items) rwParts.push(list(tk.reward.items));
        if (tk.reward?.rep) rwParts.push(`+${tk.reward.rep} reconocimiento`);
        if (tk.ringsBell) rwParts.push('repique de campana');

        let actionEl;
        if (tk.status === 'cooldown') {
          actionEl = btn(`Disponible en ${fmtTime(tk.remSec)}`, () => {}, true);
        } else if (tk.status === 'available') {
          actionEl = btn('Aceptar encargo', () => send({ t: 'npcOp', op: 'acceptTask', id: npc.id, taskId: tk.id }));
        } else if (tk.deliverTo && tk.status === 'active') {
          actionEl = el('span', { className: 'pt-hint', textContent: `Llevar a ${tk.deliverTo}` });
        } else {
          actionEl = btn('Entregar y completar', () => send({ t: 'npcOp', op: 'completeTask', id: npc.id, taskId: tk.id }), !tk.canComplete);
        }

        return el('div', { className: `priest-task ${tk.status}` },
          el('div', { className: 'pt-head' },
            el('b', { textContent: tk.title }),
            actionEl),
          el('p', { className: 'pt-desc', textContent: tk.desc }),
          el('div', { className: 'pt-meta' },
            el('span', { textContent: `Necesita: ${needTxt}` }),
            el('span', { className: 'pt-rw', textContent: `Recompensa: ${rwParts.join(' · ')}` })));
      });

      return [
        el('div', { className: 'npc-shop-head' },
          el('div', {},
            el('h2', { style: 'margin:0;border:none;padding:0', textContent: `${npc.name} — ${npc.role}` }),
            el('small', { style: 'color:#b8aa8c', textContent: `${npc.state} · Reconocimiento: ${rank} (${rep} pts)` })),
          el('div', { className: 'npc-shop-gold', textContent: `Tu oro: ${myCoins}` })),
        chatBox,
        el('div', { className: 'row', style: 'margin-bottom:8px' },
          btn('🔔 Tocar la campana de la iglesia', () => send({ t: 'npcOp', op: 'ringBell', id: npc.id }))),
        el('h2', { textContent: 'Encargos opcionales de la parroquia (6)' }),
        el('div', { className: 'npc-shop-list' }, ...cards),
      ];
    },
    bank({ npc, ai, tab = 'cuenta', nowMs = Date.now(), account, starterLoan = null, canClaimStarterLoan = false, starterFundMissing = false, myIndirectFunding = { lent: 0, repaid: 0, helped: 0 }, tier, deposits = [], loans = [], movements = [], metrics = {}, ownedParcels = [], plans = {} }) {
      const myCoins = S.me?.coins ?? 0;
      const newOp = tag => `${tag}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const bankSend = (op, extra = {}) => send({ t: 'bankOp', op, opId: newOp(op), ...extra });
      const fmtDate = ms => {
        if (!ms) return 'Sin vencimiento ni mora';
        const diff = Math.max(0, ms - nowMs);
        const days = Math.floor(diff / 86400000);
        const hrs = Math.floor((diff % 86400000) / 3600000);
        return diff === 0 ? 'Vencido' : (days > 0 ? `${days}d ${hrs}h` : `${hrs}h`);
      };

      const starterBanner = canClaimStarterLoan
        ? el('div', { className: 'bank-card' },
            el('h2', { textContent: `Préstamo inicial disponible (${plans.starterLoanAmount ?? 100} oro · 0% interés)` }),
            el('p', { textContent: 'Tu cuenta aún no recibió el capital inicial financiado por el fondo común de ahorristas. Es sin intereses obligatorios y se devuelve total o parcialmente al banco.' }),
            btn(`🏦 Recibir préstamo inicial (${plans.starterLoanAmount ?? 100} oro)`, () => bankSend('claimStarterLoan')))
        : starterFundMissing
          ? el('div', { className: 'bank-card' },
              el('h2', { textContent: 'Préstamo inicial sin liquidez temporal' }),
              el('p', { style: 'color:#e8b878', textContent: `El Banco Real no dispone temporalmente de ${plans.starterLoanAmount ?? 100} oro prestables para nuevos jugadores (disponible: ${metrics.lendable ?? 0} oro). No se crea dinero ficticio; volvé cuando otros jugadores depositen en el fondo común.` }))
          : null;

      const header = el('div', { className: 'npc-shop-head' },
        el('div', {},
          el('h2', { style: 'margin:0;border:none;padding:0', textContent: `${npc.name} — ${npc.role} (Banco Real)` }),
          el('small', { style: 'color:#b8aa8c', textContent: account ? `Historial crediticio: ${tier?.label ?? 'Cliente'} (${account.credit_score} pts · ${account.loans_repaid} pagados)` : 'Sin cuenta abierta aún' })),
        el('div', { className: 'npc-shop-gold', textContent: `En mano: ${myCoins} oro` }));

      const quote = el('p', { className: 'npc-shop-quote', textContent: `«${npc.greeting}»` });

      const bankChatBox = () => createNpcChatSection({
        npc, ai, el, btn, send,
        onAction: a => {
          if (a.type === 'open_bank') send({ t: 'bankOp', op: 'open', tab: 'cuenta' });
        },
      });

      if (!account) {
        return [
          header, quote, starterBanner, bankChatBox(),
          el('div', { className: 'bank-card' },
            el('h2', { textContent: '1. Abrir cuenta bancaria personal' }),
            el('p', { textContent: 'Tu cuenta es única en todo el mundo global. Permite depositar oro de forma segura, ganar intereses respaldados por préstamos reales, constituir plazos fijos y solicitar créditos.' }),
            btn('🏦 Abrir cuenta en el Banco Real', () => bankSend('openAccount'))),
          el('div', { className: 'bank-card' },
            el('h2', { textContent: 'Resumen del Fondo Bancario Global' }),
            el('div', { className: 'bank-grid' },
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Fondo depositado' }), el('b', { textContent: `${metrics.totalDeposits ?? 0} oro` })),
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Efectivo en bóveda' }), el('b', { textContent: `${metrics.cashPool ?? 0} oro` })),
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Reserva obligatoria' }), el('b', { textContent: `${Math.round((metrics.reserveRatio ?? 0.3) * 100)}%` })),
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Cupo prestable' }), el('b', { textContent: `${metrics.lendable ?? 0} oro` })))),
        ];
      }

      const activeTerms = deposits.filter(d => d.status === 'active');
      const termTotal = activeTerms.reduce((a, d) => a + d.principal, 0);
      const activeLoans = loans.filter(l => l.status === 'active' || l.status === 'overdue');
      const activeCommercialLoans = activeLoans.filter(l => l.loan_type !== 'starter');
      const totalDebtCents = activeLoans.reduce((a, l) => a + (l.loan_type === 'starter'
        ? ((l.principal_cents || 0) + (l.interest_cents || 0))
        : (l.principal_remaining + l.interest_remaining + l.mora_fee) * 100), 0);
      const totalDebtLabel = activeLoans.some(l => l.loan_type === 'starter') ? `${fmtGold2(totalDebtCents)} oro` : `${Math.round(totalDebtCents / 100)} oro`;
      const withdrawableMine = Math.min(account.demand_bal, metrics.withdrawable ?? 0);

      const tabs = [
        ['cuenta', 'Cuenta y Ahorros'],
        ['plazos', `Plazos fijos (${activeTerms.length})`],
        ['prestamos', `Préstamos (${activeLoans.length})`],
        ['movimientos', 'Movimientos'],
        ['tasas', 'Tasas y Fondo Global'],
        ['conversar', 'Conversar'],
      ];
      const tabBar = el('div', { className: 'bank-tabs' }, ...tabs.map(([id, lbl]) => {
        const b = btn(lbl, () => send({ t: 'bankOp', op: 'open', tab: id }));
        if (tab === id) b.classList.add('active');
        return b;
      }));

      const summary = el('div', { className: 'bank-grid' },
        el('div', { className: 'bank-stat' }, el('span', { textContent: 'Cuenta disponible' }), el('b', { textContent: `${account.demand_bal} oro` })),
        el('div', { className: 'bank-stat' }, el('span', { textContent: 'En plazos fijos' }), el('b', { textContent: `${termTotal} oro` })),
        el('div', { className: 'bank-stat' }, el('span', { textContent: 'Interés pendiente' }), el('b', { textContent: `${account.pending_interest ?? 0} oro` })),
        el('div', { className: 'bank-stat' }, el('span', { textContent: 'Retirable hoy' }), el('b', { textContent: `${withdrawableMine} oro` })),
        el('div', { className: 'bank-stat' }, el('span', { textContent: 'Deuda activa' }), el('b', { style: totalDebtCents ? 'color:#f0786c' : '', textContent: totalDebtLabel })));

      const body = [];

      if (tab === 'cuenta') {
        if (starterBanner) body.push(starterBanner);
        const depIn = el('input', { type: 'number', min: 1, max: Math.max(1, myCoins), value: Math.min(50, Math.max(1, myCoins)), style: 'width:110px' });
        const witIn = el('input', { type: 'number', min: 1, max: Math.max(1, withdrawableMine), value: Math.min(50, Math.max(1, withdrawableMine)), style: 'width:110px' });
        body.push(
          el('div', { className: 'bank-card' },
            el('h2', { textContent: '2. Depositar oro · 3. Retirar oro · 4. Ahorros' }),
            el('div', { className: 'row' },
              el('span', { textContent: 'Depositar:' }), depIn,
              btn('Depositar', () => bankSend('deposit', { amount: +depIn.value }), myCoins <= 0),
              btn('Todo', () => bankSend('deposit', { amount: myCoins }), myCoins <= 0)),
            el('div', { className: 'row' },
              el('span', { textContent: 'Retirar:' }), witIn,
              btn('Retirar', () => bankSend('withdraw', { amount: +witIn.value }), withdrawableMine <= 0),
              btn('Máximo', () => bankSend('withdraw', { amount: withdrawableMine }), withdrawableMine <= 0)),
            el('small', { style: 'color:#b8aa8c', textContent: `Tasa cuenta disponible: ${(metrics.demandAnnualRate * 100).toFixed(1)}% anual por tiempo real, pagada con ingresos reales del banco.` })),
        );
      } else if (tab === 'plazos') {
        const amtIn = el('input', { type: 'number', min: 10, max: Math.max(10, account.demand_bal), value: Math.min(100, Math.max(10, account.demand_bal)), style: 'width:110px' });
        const planSel = el('select', {}, ...(plans.terms ?? []).map(p => el('option', { value: p.id, textContent: `${p.label} · ${(p.annualRate * 100).toFixed(1)}% anual` })));
        body.push(
          el('div', { className: 'bank-card' },
            el('h2', { textContent: '5. Crear depósito a plazo fijo' }),
            el('div', { className: 'row' }, amtIn, planSel,
              btn('Constituir plazo', () => bankSend('createTerm', { amount: +amtIn.value, planId: planSel.value }), account.demand_bal < 10)),
            el('small', { style: 'color:#b8aa8c', textContent: 'El monto se toma de tu cuenta disponible. Rescate anticipado aplica penalización según el plan.' })),
        );
        body.push(el('h2', { textContent: `Tus depósitos a plazo (${deposits.length})` }));
        if (!deposits.length) body.push(el('p', { textContent: 'Todavía no constituiste depósitos a plazo.' }));
        for (const d of deposits) {
          const matured = nowMs >= d.maturity_ms;
          const penChk = el('input', { type: 'checkbox' });
          body.push(el('div', { className: 'priest-task' },
            el('div', { className: 'pt-head' },
              el('b', { textContent: `${d.principal} oro · ${(d.annual_rate * 100).toFixed(1)}% anual (${d.status})` }),
              d.status === 'active'
                ? (matured
                    ? btn('Cobrar vencido', () => bankSend('redeemTerm', { depositId: d.id, acceptPenalty: false }))
                    : el('div', { className: 'row' },
                        el('label', { style: 'font-size:11px;display:flex;align-items:center;gap:4px' }, penChk, 'Acepto penalización'),
                        btn('Rescate anticipado', () => bankSend('redeemTerm', { depositId: d.id, acceptPenalty: penChk.checked }))))
                : el('span', { className: 'pt-rw', textContent: d.status === 'matured' ? `Cobrado (+${d.paid_interest} interés)` : 'Rescatado anticipadamente' })),
            el('div', { className: 'pt-meta' },
              el('span', { textContent: `Interés comprometido: +${d.committed_interest} oro` }),
              el('span', { textContent: d.status === 'active' ? `Vence en: ${fmtDate(d.maturity_ms)}` : 'Finalizado' }))));
        }
      } else if (tab === 'prestamos') {
        const loanAmt = el('input', { type: 'number', min: 20, max: Math.max(20, Math.min(tier?.maxLoan ?? 250, metrics.lendable ?? 0)), value: Math.min(100, Math.max(20, Math.min(tier?.maxLoan ?? 250, metrics.lendable ?? 20))), style: 'width:110px' });
        const loanSel = el('select', {}, ...(plans.loans ?? []).map(p => el('option', { value: p.id, textContent: `${p.label} · ${(p.rate * 100).toFixed(0)}% interés` })));
        const colSel = el('select', {}, el('option', { value: '', textContent: 'Sin garantía adicional' }), ...ownedParcels.map(pid => el('option', { value: pid, textContent: `Ofrecer parcela (${pid}) como garantía` })));
        const acceptChk = el('input', { type: 'checkbox' });
        const requestLoanCard = el('div', { className: 'bank-card' },
          el('h2', { textContent: '6. Solicitar préstamo desde el fondo global' }),
          el('div', { className: 'row' }, loanAmt, loanSel),
          el('div', { className: 'row' }, colSel),
          el('label', { style: 'font-size:11.5px;display:flex;align-items:center;gap:6px;margin:4px 0' }, acceptChk, `Acepto expresamente devolver capital + interés y el recargo por mora del ${Math.round((plans.moraRate ?? 0.05) * 100)}% si vence sin pago.`),
          el('div', { className: 'row' },
            btn('Solicitar préstamo', () => bankSend('requestLoan', { amount: +loanAmt.value, planId: loanSel.value, acceptedTerms: acceptChk.checked, collateralParcel: colSel.value || null }), (metrics.lendable ?? 0) < 20 || activeCommercialLoans.length >= 1),
            el('small', { style: 'color:#b8aa8c', textContent: `Tu tope: ${tier?.maxLoan ?? 250} oro · Disponible en fondo: ${metrics.lendable ?? 0} oro` })));
        const loanItems = [];
        if (starterBanner) loanItems.push(starterBanner);
        loanItems.push(el('h2', { textContent: `7. Tus préstamos y 8. Pago de deuda (${loans.length})` }));
        if (!loans.length) loanItems.push(el('p', { textContent: 'No registrás préstamos en el Banco Real.' }));
        for (const ln of loans) {
          const isStarter = ln.loan_type === 'starter';
          const debtCents = isStarter ? ((ln.principal_cents || 0) + (ln.interest_cents || 0)) : (ln.principal_remaining + ln.interest_remaining + ln.mora_fee) * 100;
          const left = isStarter ? Math.ceil(debtCents / 100) : (ln.principal_remaining + ln.interest_remaining + ln.mora_fee);
          const srcSel = el('select', { style: 'width:155px' },
            el('option', { value: 'inventory', textContent: `Inventario (${myCoins} oro)` }),
            el('option', { value: 'bank_account', textContent: `Cuenta bancaria (${account.demand_bal} oro)` }));
          const availForSrc = () => (srcSel.value === 'bank_account' ? account.demand_bal : myCoins);
          const payIn = el('input', { type: 'number', min: 1, max: Math.max(1, left), value: Math.min(left, Math.max(1, myCoins)), style: 'width:90px' });
          const bPart = btn(isStarter ? 'Devolver parte' : 'Pagar cuota', () => bankSend('repayLoan', { loanId: ln.id, amount: +payIn.value, source: srcSel.value }), availForSrc() <= 0);
          const bFull = btn(isStarter ? `Cancelar deuda (${left} oro)` : `Pagar total (${left})`, () => bankSend('repayLoan', { loanId: ln.id, payAll: true, source: srcSel.value }), availForSrc() < left);
          srcSel.onchange = () => {
            const av = availForSrc();
            bPart.disabled = av <= 0;
            bFull.disabled = av < left;
            if (av > 0) payIn.value = String(Math.min(left, av));
          };
          const fundersTxt = isStarter && starterLoan?.funders?.length
            ? `Financiado por ahorristas del fondo común: ${starterLoan.funders.map(f => `${f.name} (${f.share} oro)`).join(', ')}`
            : null;
          if (isStarter && starterLoan) {
            const nextDayNum = Math.floor((starterLoan.nextInterestWorldTime || 0) / WORLD_DAY_SECONDS) + 1;
            const nextWeekNum = (starterLoan.weeksProcessed || 0) + 1;
            const evList = (starterLoan.events ?? []).slice(0, 10);
            loanItems.push(el('div', { className: `priest-task ${ln.status === 'active' ? 'active' : ''}` },
              el('div', { className: 'pt-head' },
                el('b', { textContent: `Préstamo inicial del Banco Real · ${ln.status === 'paid' ? 'Cancelado' : 'Activo'}` }),
                left > 0
                  ? el('div', { className: 'row', style: 'flex-wrap:wrap;gap:6px' }, srcSel, payIn, bPart, bFull)
                  : el('span', { className: 'pt-rw', textContent: 'Saldado' })),
              el('div', { className: 'bank-grid', style: 'margin-top:6px' },
                el('div', { className: 'bank-stat' }, el('span', { textContent: 'Capital recibido' }), el('b', { textContent: `${fmtGold2(ln.principal * 100)} oro` })),
                el('div', { className: 'bank-stat' }, el('span', { textContent: 'Interés inicial (15%)' }), el('b', { textContent: `${fmtGold2(starterLoan.initialInterestCents)} oro` })),
                el('div', { className: 'bank-stat' }, el('span', { textContent: 'Deuda inicial' }), el('b', { textContent: `${fmtGold2(starterLoan.initialDebtCents)} oro` })),
                el('div', { className: 'bank-stat' }, el('span', { textContent: 'Interés semanal' }), el('b', { textContent: `${Math.round((starterLoan.weeklyRate ?? 0.05) * 100)}% compuesto` })),
                el('div', { className: 'bank-stat' }, el('span', { textContent: 'Deuda actual' }), el('b', { style: debtCents ? 'color:#f0786c' : 'color:#a9cf6b', textContent: `${fmtGold2(debtCents)} oro` })),
                el('div', { className: 'bank-stat' }, el('span', { textContent: 'Capital pendiente' }), el('b', { textContent: `${fmtGold2(starterLoan.principalCents)} oro` })),
                el('div', { className: 'bank-stat' }, el('span', { textContent: 'Intereses acumulados' }), el('b', { textContent: `${fmtGold2(starterLoan.interestCents)} oro` })),
                el('div', { className: 'bank-stat' }, el('span', { textContent: 'Próxima actualización' }), el('b', { textContent: left > 0 ? `Semana ${nextWeekNum} (Día ${nextDayNum} del mundo)` : 'Sin pendientes' })),
                el('div', { className: 'bank-stat' }, el('span', { textContent: 'Tiempo restante' }), el('b', { textContent: left > 0 ? fmtWorldDuration(starterLoan.secondsToNextWeek) : 'Préstamo cerrado' }))),
              el('small', { style: 'color:#b8aa8c;display:block;margin-top:4px', textContent: `Imputación de pagos: primero intereses acumulados y luego capital. Total pagado: capital ${fmtGold2(starterLoan.repaid_principal_cents ?? 0)} + intereses ${fmtGold2(starterLoan.repaid_interest_cents ?? 0)} oro.` }),
              fundersTxt ? el('small', { style: 'color:#cfc2a4;display:block;margin-top:3px', textContent: fundersTxt }) : null,
              evList.length ? el('div', { className: 'ledger-list', style: 'margin-top:6px' },
                ...evList.map(ev => el('div', { className: 'ledger-row' },
                  el('span', { textContent: ev.note }),
                  el('span', { className: ev.kind === 'payment' ? 'pos' : 'neg', textContent: `Saldo: ${fmtGold2(ev.debt_after_cents)} oro` })))) : null));
          } else {
            loanItems.push(el('div', { className: `priest-task ${ln.status === 'overdue' ? 'active' : ''}` },
              el('div', { className: 'pt-head' },
                el('b', { textContent: `Préstamo ${ln.principal} oro (${Math.round(ln.interest_rate * 100)}%) · Estado: ${ln.status}` }),
                left > 0
                  ? el('div', { className: 'row', style: 'flex-wrap:wrap;gap:6px' },
                      srcSel, payIn,
                      btn('Pagar cuota', () => bankSend('repayLoan', { loanId: ln.id, amount: +payIn.value, source: srcSel.value }), availForSrc() <= 0),
                      btn(`Pagar total (${left})`, () => bankSend('repayLoan', { loanId: ln.id, payAll: true, source: srcSel.value }), availForSrc() < left))
                  : el('span', { className: 'pt-rw', textContent: 'Saldado' })),
              el('div', { className: 'pt-meta' },
                el('span', { textContent: `Capital pendiente: ${ln.principal_remaining} · Interés: ${ln.interest_remaining} · Mora: ${ln.mora_fee}` }),
                el('span', { textContent: left > 0 ? `Vencimiento: ${fmtDate(ln.due_ms)}` : `Pagos realizados: ${ln.installments_paid}` }))));
          }
        }
        if (activeLoans.length > 0) body.push(...loanItems, requestLoanCard);
        else body.push(requestLoanCard, ...loanItems);
      } else if (tab === 'movimientos') {
        body.push(el('h2', { textContent: '9. Movimientos contables registrados (doble entrada)' }));
        body.push(el('div', { className: 'ledger-list' },
          ...(movements.length ? movements.map(mv => {
            const isIn = mv.credit_acct === `player:${S.id}` || (mv.tx_type === 'interest_payout');
            return el('div', { className: 'ledger-row' },
              el('span', { textContent: `${mv.reason}` }),
              el('span', { className: isIn ? 'pos' : 'neg', textContent: `${isIn ? '+' : '−'}${mv.amount} oro` }));
          }) : [el('p', { textContent: 'Todavía no tenés movimientos registrados en el libro mayor.' })])));
      } else if (tab === 'conversar') {
        body.push(bankChatBox());
      } else {
        body.push(
          el('div', { className: 'bank-card' },
            el('h2', { textContent: '10. Tasas, condiciones y Fondo Global (agregado)' }),
            el('div', { className: 'bank-grid' },
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Cuentas abiertas' }), el('b', { textContent: `${metrics.accountsCount ?? 0}` })),
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Depósitos totales' }), el('b', { textContent: `${metrics.totalDeposits ?? 0} oro` })),
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Efectivo en bóveda' }), el('b', { textContent: `${metrics.cashPool ?? 0} oro` })),
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Reserva obligatoria' }), el('b', { textContent: `${metrics.requiredReserve ?? 0} oro (${Math.round((metrics.reserveRatio ?? 0.3) * 100)}%)` })),
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Oro prestado activo' }), el('b', { textContent: `${metrics.activeLoansPrincipal ?? 0} oro` })),
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Disponible p/ prestar' }), el('b', { textContent: `${metrics.lendable ?? 0} oro` })),
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Ingresos del banco' }), el('b', { textContent: `${metrics.revenue ?? 0} oro` })),
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Reservas propias' }), el('b', { textContent: `${metrics.reserve ?? 0} oro` }))),
            el('p', { style: 'font-size:11.5px;color:#cfc2a4;margin-top:6px', textContent: 'El banco nunca emite dinero ficticio. Los préstamos salen únicamente del excedente sobre la reserva obligatoria y los intereses de ahorristas se pagan con los intereses cobrados a prestatarios. Nunca se embargan casas ni inventarios automáticamente.' })),
          el('div', { className: 'bank-card' },
            el('h2', { textContent: 'Préstamos iniciales a nuevos jugadores (Fondo Común)' }),
            el('div', { className: 'bank-grid' },
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Nuevos financiados' }), el('b', { textContent: `${metrics.starterLoans?.issuedCount ?? 0}` })),
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Capital entregado' }), el('b', { textContent: `${metrics.starterLoans?.totalDisbursed ?? 0} oro` })),
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Capital devuelto' }), el('b', { textContent: `${metrics.starterLoans?.totalRepaid ?? 0} oro` })),
              el('div', { className: 'bank-stat' }, el('span', { textContent: 'Pendiente de retorno' }), el('b', { textContent: `${metrics.starterLoans?.outstanding ?? 0} oro` }))),
            el('p', { style: 'font-size:11.5px;color:#d6c7a5;margin:6px 0 4px', textContent: `Tu aporte indirecto a nuevos jugadores: ${myIndirectFunding.lent} oro (ayudó a ${myIndirectFunding.helped} jugadores · devuelto: ${myIndirectFunding.repaid} oro).` }),
            ...(metrics.starterLoans?.topFunders?.length
              ? [el('div', { className: 'ledger-list' }, ...metrics.starterLoans.topFunders.map(f =>
                  el('div', { className: 'ledger-row' },
                    el('span', { textContent: `${f.name} · financió a ${f.helped} jugador(es)` }),
                    el('span', { className: 'pos', textContent: `${f.lent} oro (devuelto: ${f.repaid})` }))))]
              : [el('small', { style: 'color:#b8aa8c', textContent: 'Todavía no se otorgaron préstamos iniciales desde el fondo común.' })])),
        );
      }

      return [header, quote, tabBar, summary, ...body];
    },
    cultivo({ s, mine }) {
      const op = (o, seed) => send({ t: 'plot', id: s.id, op: o, seed });
      const c = s.crop;
      return [el('h2', { textContent: 'Parcela de cultivo' }),
        c ? el('p', { textContent: `${ITEMS[c.seed].n}: ${Math.round(c.p * 100)}% · ${c.water ? 'regada' : 'SECA (no crece sin riego)'}` }) : el('p', { textContent: 'Sin sembrar' }),
        ...(!mine ? [] : c ? [btn('Regar (usa 1 cantimplora llena)', () => op('water')), btn('Cosechar', () => op('harvest'), c.p < 1)]
          : Object.keys(CROPS).map(k => btn(`Plantar ${ITEMS[k].n} (tenés ${S.me.inv[k] ?? 0})`, () => op('plant', k), !S.me.inv[k])))];
    },
    intercambio(t) {
      const offer = { items: { ...t.mine.items }, coins: t.mine.coins };
      const push = () => send({ t: 'trade', op: 'offer', ...offer });
      const coins = el('input', { type: 'number', min: 0, value: offer.coins, onchange: () => { offer.coins = +coins.value; push(); } });
      return [el('h2', { textContent: `Intercambio con ${t.with}` }),
        el('h2', { textContent: `Tu oferta ${t.ok[0] ? '✔' : ''}` }),
        ...Object.entries(S.me.inv).map(([k, q]) => row(itemChip(k, `${ITEMS[k].n}: ofrecés ${offer.items[k] ?? 0} de ${q}`),
          btn('−', () => { if (--offer.items[k] <= 0) delete offer.items[k]; push(); }, !offer.items[k]),
          btn('+', () => { offer.items[k] = (offer.items[k] ?? 0) + 1; push(); }, (offer.items[k] ?? 0) >= q))),
        row('Monedas', coins),
        el('h2', { textContent: `Oferta de ${t.with} ${t.ok[1] ? '✔' : ''}` }),
        el('p', { textContent: `${list(t.theirs.items) || 'nada'} · ${t.theirs.coins} monedas` }),
        btn('Confirmar', () => send({ t: 'trade', op: 'confirm', seen: t.theirs })), btn('Cancelar', () => send({ t: 'trade', op: 'cancel' }))];
    },
    ajustes() {
      const range = (label, key, min, max, step) => row(label, el('input', { type: 'range', min, max, step, value: S.cfg[key], oninput: e => actions.config(key, +e.target.value) }));
      const hd = actions.isHD;
      const look = [el('h2', { textContent: 'Gráficos y controles' }),
        btn(hd ? 'Cambiar a estilo PS1' : 'Cambiar a estilo realista', () => actions.style(hd ? 'ps1' : 'realista'))];
      if (actions.isMobile) {
        const select = el('select', { className: 'mobile-quality-select' },
          el('option', { value: 'baja', textContent: 'BAJA' }),
          el('option', { value: 'media', textContent: 'MEDIA' }),
          el('option', { value: 'alta', textContent: 'ALTA' }),
          el('option', { value: 'auto', textContent: `AUTO (recomendada: ${actions.recommendedMobileQuality().toUpperCase()})` }));
        select.value = actions.mobileQualityMode();
        select.setAttribute('aria-label', 'Calidad gráfica móvil');
        select.onchange = () => {
          actions.setMobileQualityMode(select.value);
          render();
        };
        look.push(row('Calidad gráfica móvil', select));
      }
      const camControls = [
        range('Sensibilidad del mouse', 'sens', 1, 6, .5),
        range('Distancia máx. cámara', 'camMax', 2.5, 10, .5),
        range('Velocidad de zoom', 'camZoomSpeed', .2, 1.5, .1),
        range('Altura de cámara', 'camHeight', -.2, .8, .05),
      ];
      const audioControls = [
        el('h2', { textContent: 'Audio y música medieval' }),
        row('Silenciar sonido', btn(S.cfg.muted ? '🔇 Silenciado (clic para activar)' : '🔊 Activo (clic para silenciar)', () => {
          actions.config('muted', S.cfg.muted ? 0 : 1);
          render();
        })),
        range('Volumen general', 'volMaster', 0, 1, .05),
        range('Volumen de música', 'volMusic', 0, 1, .05),
        range('Volumen ambiental', 'volAmbient', 0, 1, .05),
        range('Volumen de efectos', 'volSfx', 0, 1, .05),
        range('Volumen de combate', 'volCombat', 0, 1, .05),
      ];
      const help = [
        el('h2', { textContent: 'Controles' }),
        el('p', { textContent: 'WASD moverse/navegar · Shift correr/galopar · Espacio saltar/velas/ancla/red · Ctrl / C agacharse · Z sentarse · Q beber · X llenar cantimplora · N montar/bajar caballo · U vestuario · 1–9 barra rápida · Rueda zoom cámara (3ª ↔ 1ª) · V alternar cámara · Clic atacar/pescar · Clic der. defenderse · E subir-bajar barco/enganchar carreta/recolectar · F timón/cerradura/alimentar animal · G soltar carreta/producto animal · R bodega-carga/rotar · TAB/I inventario · K fabricar · B construir · L economía · M mapa · P mercado · Enter chat' }),
      ];
      if (hd) return [...look,
        range('Escala de resolución', 'scale', .5, 1, .1), range('Sombras (0 = sin)', 'shadows', 0, 1, 1),
        range('Distancia de visión (sectores)', 'view', 1, 5, 1), ...camControls, ...audioControls, ...help,
        btn('Salir al menú', () => actions.quit())];
      return [...look,
        range('Resolución vertical', 'res', 180, 720, 30), range('Distancia de visión (sectores)', 'view', 1, 5, 1),
        range('Temblor de polígonos (0 = sin)', 'jitter', 0, 320, 40),
        range('Deformación de texturas', 'affine', 0, 1, .1), range('Tramado de color (0 = sin)', 'dither', 0, 1, 1),
        range('Pantalla: 4:3 o ancha', 'wide', 0, 1, 1), ...camControls, ...audioControls, ...help,
        btn('Salir al menú', () => actions.quit())];
    },
  };

  // Vista del mapa centrada en (cx, cz) que abarca "span" metros; la usan el mapa grande y el minimapa
  function drawMap(g, N, cx, cz, span, labels) {
    mapBase ??= buildMapBase();
    const scale = N / span, k = mapBase.width / (WORLD_HALF * 2), u = N / (labels ? 768 : 272);
    const X = x => (x - cx) * scale + N / 2, Y = z => (z - cz) * scale + N / 2;
    g.fillStyle = '#20445a'; g.fillRect(0, 0, N, N);
    g.imageSmoothingEnabled = true;
    g.drawImage(mapBase, (cx - span / 2 + WORLD_HALF) * k, (cz - span / 2 + WORLD_HALF) * k, span * k, span * k, 0, 0, N, N);
    const dot = (x, z, c, label, sz = 4) => {
      const px = X(x), py = Y(z);
      g.fillStyle = c; g.strokeStyle = '#1a1008'; g.lineWidth = 2.5 * u;
      g.beginPath(); g.arc(px, py, sz * u, 0, 7); g.stroke(); g.fill();
      if (labels && label) {
        g.font = 'bold 17px "Palatino Linotype", "Book Antiqua", serif'; g.lineWidth = 4; g.lineJoin = 'round';
        g.strokeText(label, px + 9, py + 5); g.fillStyle = '#fff1cf'; g.fillText(label, px + 9, py + 5);
      }
    };
    for (const pr of (S.parcels?.values() ?? [])) {
      const x0 = X(pr.px * PARCEL_SIZE), y0 = Y(pr.pz * PARCEL_SIZE), sz = Math.max(4, PARCEL_SIZE * scale);
      g.fillStyle = pr.owner === S.id ? 'rgba(90,220,110,0.38)' : pr.forSale ? 'rgba(245,205,70,0.38)' : 'rgba(220,90,70,0.35)';
      g.fillRect(x0, y0, sz, sz);
      g.strokeStyle = pr.owner === S.id ? '#6eff82' : pr.forSale ? '#ffd858' : '#ff7b66';
      g.lineWidth = 1; g.strokeRect(x0, y0, sz, sz);
    }
    dot(SPAWN.x, SPAWN.z, '#fff', 'Plaza', 5);
    dot(112, 0, '#d8a464', 'Muelle / Puerto', 5);
    for (const n of CITY_NPCS) dot(n.home.x, n.home.z, '#f5d26b', '', 2.5);
    CAVES.forEach(c => dot(c.x, c.z, '#111', 'Cueva', 5));
    for (const s of S.structures.values()) if (s.owner === S.id) dot(s.x, s.z, '#ff0', '', 3);
    for (const b of S.boats.values()) dot(b.tx, b.tz, b.npc ? '#f4c' : '#3ff', b.owner === S.id ? 'Barco' : '');
    for (const ct of S.carts.values()) dot(ct.tx, ct.tz, '#fa0', ct.owner === S.id ? 'Carreta' : '');
    for (const b of S.bags.values()) if (b.isDeathBag && b.owner === S.id) dot(b.tx, b.tz, '#ff9f2e', 'Pertenencias', 5);
    for (const o of S.players.values()) dot(o.tx, o.tz, '#5f5', o.name);
    g.save(); g.translate(X(S.pos.x), Y(S.pos.z)); g.rotate(-S.yaw); g.scale(u * 1.7, u * 1.7);
    g.fillStyle = '#ff3030'; g.strokeStyle = '#fff'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -8); g.lineTo(5.5, 6); g.lineTo(0, 3); g.lineTo(-5.5, 6); g.closePath(); g.fill(); g.stroke();
    g.restore();
    if (labels) return;
    g.font = 'bold 26px serif'; g.textAlign = 'center'; g.lineWidth = 5; g.strokeStyle = '#1a1008';
    g.strokeText('N', N / 2, 28); g.fillStyle = '#ffe08a'; g.fillText('N', N / 2, 28); g.textAlign = 'start';
  }
  function zoomMap(f) { mapZoom = Math.max(1, Math.min(8, mapZoom * f)); render(); }
  function updateMinimap() {
    const cv = $('#minimap');
    if (cv) drawMap(cv.getContext('2d'), cv.width, S.pos.x, S.pos.z, 384, false);
  }
  $('#minimap')?.addEventListener('click', () => toggle('mapa'));

  const questHud = createQuestHud({ S, el, onOpenBoard: () => toggle('misiones') });
  const missionsView = createMissionsView({ S, el, btn, send });
  views.misiones = () => missionsView();

  const craftingView = createCraftingView({
    S, el, send, render, bindTooltip, norm: normTxt, professions: renderProfGrid, lockReason: recipeLockReason,
    itemSheet: k => itemSheet(k, {}, false),
    getTracked: () => trackedRecipe, setTracked: setTrackedRecipe,
    getQuery: () => craftQuery, clearQuery: () => (craftQuery = ''),
    search: () => makeSearchBar('craft-search', 'Buscar objeto o material...', () => craftQuery, v => (craftQuery = v)),
  });
  const buildingView = createBuildingView({
    S, el, close, place: k => actions.place(k), render, bindTooltip, norm: normTxt,
    getQuery: () => buildQuery, clearQuery: () => (buildQuery = ''),
    search: () => makeSearchBar('build-search', 'Buscar estructura, taller, muelle o material...', () => buildQuery, v => (buildQuery = v)),
  });

  function render() {
    if (!current || !S.me) return;
    panel.classList.toggle('craft-mode', current.name === 'crafting' || current.name === 'construccion');
    panel.classList.toggle('reino', current.name === 'parcela' || current.name === 'economia');
    panel.classList.toggle('map-mode', current.name === 'mapa');
    hideTooltip();
    const activeId = (document.activeElement?.classList?.contains('panel-search-in')) ? document.activeElement.id : null;
    const selPos = activeId ? document.activeElement.selectionStart : null;
    const scroll = panel.scrollTop;
    // conservar lo que se está escribiendo a un NPC cuando el panel se redibuja
    const talk = panel.querySelector('.npc-ai-form input');
    const draft = talk && { npc: talk.dataset.npc, value: talk.value, focus: document.activeElement === talk };
    panel.replaceChildren(btn('Cerrar', close), ...views[current.name](current.data).filter(Boolean));
    if (panel.classList.contains('reino')) { // columnas tipo Fabricación: resumen a la izquierda, el resto a la derecha
      const box = () => el('div', { className: 'r-box' }), [, , ...rest] = panel.children, left = box(), right = box();
      let dest = left;
      for (const n of rest) { if (n.tagName === 'H2') dest = right; dest.append(n); }
      panel.append(el('div', { className: 'r-cols' }, left, right));
    }
    panel.scrollTop = scroll;
    const next = panel.querySelector('.npc-ai-form input');
    if (draft && next && next.dataset.npc === draft.npc) {
      next.value = draft.value;
      if (draft.focus) next.focus({ preventScroll: true });
    }
    if (activeId) {
      const inp = panel.querySelector(`#${activeId}`);
      if (inp) { inp.focus(); if (selPos != null) inp.setSelectionRange(selPos, selPos); }
    }
  }
  $('#menubar').replaceChildren(...[['inventario', 'TAB'], ['crafting', 'K'], ['construccion', 'B'], ['terreno', 'J'], ['mercado', 'P'], ['economia', 'L'], ['mapa', 'M'], ['ajustes', 'O']]
    .map(([n, k]) => btn(`${n} [${k}]`, e => { e.target.blur(); toggle(n); })),
    btn('vestuario [U]', e => { e.target.blur(); close(); actions.wardrobe(); }));
  function onNpcReply(m) {
    if (!current || !current.data?.npc || current.data.npc.id !== m.npcId) return;
    current.data.ai = {
      ...(current.data.ai ?? {}),
      mood: m.mood ?? current.data.ai?.mood ?? 'sereno',
      activity: m.activity ?? current.data.ai?.activity ?? 'atendiendo',
      trust: m.trust ?? current.data.ai?.trust ?? 0,
      trustLabel: m.trustLabel ?? current.data.ai?.trustLabel ?? 'Forastero',
      history: m.history ?? [],
      lastActions: m.actions ?? [],
    };
    render();
  }

  return {
    note, chat, bars, open, close, toggle, render, onNpcReply, updateMinimap, updateGoldHud, goldToast,
    updateQuestHud: () => questHud.update(),
    onProvenance: m => provModal.show(m),
    closeProvenance: () => provModal.close(),
    updateXp, levelUp, updateHotbar, useHotbarSlot, updateTargetBar, updateCraftTrack, setTrackedRecipe, showTooltip, hideTooltip, bindTooltip,
    get current() { return current?.name; },
  };
}
