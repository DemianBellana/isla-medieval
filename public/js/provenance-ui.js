// Ficha visual «Historia del Objeto» (Procedencia Real P1 + Economía P2).
// Muestra exclusivamente información autoritativa recibida del servidor.
import { ITEMS } from '/shared/data.js';
import { iconOf } from './icons.js';

const ORIGIN_LABELS = {
  gather: 'Recolección en la isla',
  hunt: 'Caza silvestre',
  fish: 'Pesca real',
  harvest: 'Cosecha agrícola',
  husbandry: 'Cría / ganadería',
  craft: 'Fabricación artesanal',
  smelt: 'Fundición en horno',
  npc_work: 'Producción de taller',
  parish_reward: 'Entrega parroquial',
  tutorial_reward: 'Dotación de entrenamiento',
  salvage: 'Recuperado de demolición',
  genesis: 'Existencia fundacional',
  legacy_sync: 'Registro sincronizado',
};

const STATUS_LABELS = {
  active: 'Activo',
  consumed: 'Consumido',
  broken: 'Roto por desgaste',
  destroyed: 'Destruido',
};

const EVENT_LABELS = {
  created: 'Origen',
  split: 'División de lote',
  transfer: 'Traspaso',
  sold_to_npc: 'Vendido a comerciante',
  bought_from_npc: 'Comprado a comerciante',
  npc_trade: 'Comercio entre talleres',
  market_list: 'Publicado en mercado',
  market_buy: 'Comprado en mercado',
  market_cancel: 'Retirado del mercado',
  p2p_trade: 'Intercambio entre jugadores',
  chest_put: 'Guardado en cofre',
  chest_take: 'Retirado de cofre',
  boat_cargo_put: 'Cargado en barco',
  boat_cargo_take: 'Descargado de barco',
  cart_cargo_put: 'Cargado en carreta',
  cart_cargo_take: 'Descargado de carreta',
  smelt_collect: 'Retirado de horno',
  drop_bag: 'Caído en bolsa',
  loot_bag: 'Saqueado de bolsa',
  theft: 'Sustraído',
  deploy: 'Desplegado en mundo',
  pack: 'Guardado en mochila',
  demolish_recover: 'Recuperado al demoler',
  consumed: 'Consumido',
  broken: 'Roto por desgaste',
  destroyed: 'Destruido',
};

export function createProvenanceModal({ el }) {
  const host = document.getElementById('prov-modal');
  let curPayload = null;
  let selectedIdx = 0;

  function close() {
    curPayload = null;
    host?.classList.add('hidden');
  }

  host?.addEventListener('click', e => {
    if (e.target === host) close();
  });

  function renderMaterials(mats = []) {
    if (!mats.length) return el('p', { className: 'prov-sub', textContent: 'Sin materiales compuestos (recurso base o fundacional).' });
    return el('ul', { className: 'prov-mat-list' }, ...mats.map(m => {
      const originTxt = m.crafter
        ? `fabricado por ${m.crafter}`
        : m.originActor
          ? `obtenido por ${m.originActor}${m.biome ? ` (${m.biome})` : ''}`
          : (ORIGIN_LABELS[m.originKind] ?? m.originKind);
      const parentsEl = m.parents?.length
        ? el('div', { className: 'prov-mat-parents' },
            ...m.parents.map(p => el('div', {
              textContent: `← ${p.itemName} ×${p.qtyUsed}: ${p.originActor ? `${p.originActor}${p.biome ? ` (${p.biome})` : ''}` : (ORIGIN_LABELS[p.originKind] ?? p.originKind)}`,
            })))
        : null;
      return el('li', { className: 'prov-mat-item' },
        el('div', {}, el('b', { textContent: `${m.itemName} ×${m.qtyUsed}` }), el('span', { textContent: ` — ${originTxt}` })),
        parentsEl);
    }));
  }

  function renderEvents(events = []) {
    if (!events.length) return el('p', { className: 'prov-sub', textContent: 'Sin transacciones registradas.' });
    return el('ul', { className: 'prov-ev-list' }, ...events.map(ev => {
      const label = EVENT_LABELS[ev.event_type] ?? ev.event_type;
      const route = ev.from_name && ev.to_name && ev.from_name !== ev.to_name
        ? `${ev.from_name} → ${ev.to_name}`
        : (ev.to_name || ev.from_name || '');
      const metaParts = [];
      if (ev.qty > 1) metaParts.push(`×${ev.qty}`);
      if (ev.gold_amount > 0) metaParts.push(`${ev.gold_amount} oro`);
      return el('li', { className: 'prov-ev-item' },
        el('div', {},
          el('b', { textContent: label }),
          route ? el('span', { textContent: ` · ${route}` }) : null,
          ev.note ? el('div', { className: 'prov-sub', textContent: ev.note }) : null),
        metaParts.length ? el('span', { className: 'prov-ev-meta', textContent: metaParts.join(' · ') }) : null);
    }));
  }

  function render() {
    if (!host || !curPayload) return;
    const assets = curPayload.assets ?? [];
    const itemKey = curPayload.itemKey;
    const itemDef = ITEMS[itemKey];
    const closeBtn = el('button', { type: 'button', textContent: 'Cerrar', onclick: close });

    if (!assets.length) {
      host.replaceChildren(el('div', { className: 'prov-card' },
        el('div', { className: 'prov-head' },
          el('div', { className: 'prov-head-left' },
            itemKey ? el('img', { src: iconOf(itemKey), alt: itemDef?.n ?? itemKey }) : null,
            el('div', {},
              el('h3', { className: 'prov-title', textContent: `Historia — ${itemDef?.n ?? itemKey}` }),
              el('div', { className: 'prov-sub', textContent: 'Sin registros activos disponibles.' }))),
          closeBtn)));
      host.classList.remove('hidden');
      return;
    }

    if (selectedIdx >= assets.length) selectedIdx = 0;
    const a = assets[selectedIdx];
    const shortId = String(a.id).slice(0, 12);
    const kindLabel = a.kind === 'artifact' ? 'Artefacto único' : `Lote de recurso (${a.qtyRemaining}/${a.qtyInitial} u.)`;
    const lastEv = a.events?.[a.events.length - 1];
    const currentOwner = lastEv?.to_name || a.holderId;

    const tabs = assets.length > 1
      ? el('div', { className: 'prov-tabs' }, ...assets.map((it, idx) => el('button', {
          type: 'button',
          className: `prov-tab${idx === selectedIdx ? ' on' : ''}`,
          textContent: it.kind === 'artifact' ? `Pieza #${idx + 1}` : `Lote #${idx + 1} (${it.qtyRemaining} u.)`,
          onclick: () => { selectedIdx = idx; render(); },
        })))
      : null;

    const kv = (k, v) => el('div', { className: 'prov-kv' }, el('span', { textContent: k }), el('b', { textContent: v || '—' }));

    const card = el('div', { className: 'prov-card' },
      el('div', { className: 'prov-head' },
        el('div', { className: 'prov-head-left' },
          el('img', { src: iconOf(a.itemKey), alt: a.itemName }),
          el('div', {},
            el('h3', { className: 'prov-title', textContent: `Historia del Objeto — ${a.itemName}` }),
            el('div', { className: 'prov-sub', textContent: `${kindLabel} · ID ${shortId} · Estado: ${STATUS_LABELS[a.status] ?? a.status}` }))),
        closeBtn),
      tabs,
      el('div', { className: 'prov-grid' },
        kv('Origen', ORIGIN_LABELS[a.originKind] ?? a.originKind),
        kv('Recolector / Origen', a.originActorName || 'Mundo'),
        kv('Fabricante', a.crafterName ? `${a.crafterName}${a.meta?.station || a.meta?.workshop ? ` (${a.meta.station || a.meta.workshop})` : ''}` : 'No aplica (recurso natural)'),
        kv('Propietario actual', currentOwner),
        kv('Bioma de origen', a.originBiome || 'Ciudad / Taller'),
        kv('Unidades registradas', `${a.qtyRemaining} / ${a.qtyInitial}`)),
      el('div', { className: 'prov-sec-title', textContent: 'Materiales utilizados (linaje real)' }),
      renderMaterials(a.materials),
      a.merchantsPassed?.length ? el('div', { className: 'prov-sec-title', textContent: 'Comerciantes por los que pasó' }) : null,
      a.merchantsPassed?.length ? el('div', { className: 'prov-pills' }, ...a.merchantsPassed.map(m => el('span', { className: 'prov-pill', textContent: m }))) : null,
      el('div', { className: 'prov-sec-title', textContent: 'Historial de propietarios y transacciones' }),
      renderEvents(a.events));

    host.replaceChildren(card);
    host.classList.remove('hidden');
  }

  function show(payload) {
    curPayload = payload;
    selectedIdx = 0;
    render();
  }

  return { show, close, get open() { return !!curPayload; } };
}
