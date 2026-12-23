// Vista de fabricación estilo tablero de taller. Solo presentación: el servidor valida y fabrica.
import { ITEMS, RECIPES, PIECES, TIER_NAMES, itemInfo } from '/shared/data.js';
import { iconOf } from './icons.js';

const CATS = [
  ['herramientas', 'Herramientas', 'hacha'], ['armas', 'Armas', 'espada'], ['armaduras', 'Armaduras', 'casco_hierro'],
  ['escudos', 'Escudos', 'escudo_madera'], ['agricultura', 'Agricultura', 'azada'], ['cocina', 'Cocina', 'pan'],
  ['materiales', 'Materiales', 'lingote'], ['otros', 'Otros objetos', 'cantimplora'],
];
function catOf(k) {
  const d = itemInfo(k);
  if (k.startsWith('azada') || d.cat === 'semilla') return 'agricultura';
  if (d.equipSlot === 'offHand' && d.cat === 'armadura') return 'escudos';
  return { herramienta: 'herramientas', arma: 'armas', armadura: 'armaduras', alimento: 'cocina', material: 'materiales', recurso: 'materiales' }[d.cat] ?? 'otros';
}

export function createCraftingView({ S, el, send, lockReason, itemSheet, bindTooltip, getTracked, setTracked, search, getQuery, clearQuery, norm, render, professions }) {
  let cat = 'herramientas', sel, gridScroll = 0, profOpen = false;
  const img = (k, alt = '') => el('img', { src: iconOf(k), alt });
  const lacking = r => Object.entries(r.in).filter(([m, n]) => (S.me.inv?.[m] ?? 0) < n);

  return function view() {
    if (sel === undefined) { sel = getTracked(); if (sel) cat = catOf(sel); }
    const q = norm(getQuery()).trim();
    const list = Object.entries(RECIPES).filter(([k, r]) => {
      if (!q) return catOf(k) === cat;
      const d = itemInfo(k);
      return norm([d.n, d.desc, d.use, r.station ? PIECES[r.station].n : 'a mano', ...Object.keys(r.in).map(m => ITEMS[m]?.n)].join(' ')).includes(q);
    }).sort((a, b) => !!lockReason(a[1]) - !!lockReason(b[1]));
    const key = list.some(([k]) => k === sel) ? sel : list[0]?.[0];

    const nav = el('nav', { className: 'cf-cats' }, ...CATS.map(([id, name, icon]) =>
      el('button', { className: !q && cat === id ? 'on' : '', onclick: () => {
        cat = id; sel = null; gridScroll = 0;
        clearQuery(); render();
      } }, img(icon), el('span', { textContent: name }))));

    const grid = el('div', { className: 'cf-grid', onscroll: e => (gridScroll = e.target.scrollTop) }, ...list.map(([k, r]) => {
      const d = itemInfo(k), lock = lockReason(r), miss = lacking(r).length;
      const state = lock ? 'lock' : miss ? 'miss' : 'ok';
      return el('button', { className: `cf-card ${state}${k === key ? ' on' : ''}`, onclick: () => { sel = k; if (!q) cat = catOf(k); render(); } },
        img(k), el('b', { textContent: d.n + (r.out ? ` ×${r.out}` : '') }),
        d.tier ? el('em', { textContent: `Niv. ${d.tier}` }) : null,
        el('small', { textContent: { ok: '✔ Disponible', miss: '✖ Faltan materiales', lock: '🔒 Bloqueada' }[state] }));
    }));
    if (!list.length) grid.append(el('p', { textContent: q ? `No hay recetas para “${getQuery()}”.` : 'No hay recetas en esta categoría.' }));
    queueMicrotask(() => (grid.scrollTop = gridScroll));

    let detail = el('aside', { className: 'cf-detail' });
    if (key) {
      const r = RECIPES[key], d = itemInfo(key), lock = lockReason(r), miss = lacking(r);
      const need = [
        ['Nivel del objeto', d.tier ? TIER_NAMES[d.tier] : null],
        ['Estación', r.station ? PIECES[r.station].n : 'A mano'],
        ['Habilidad', r.reqProf ? `${r.reqProf} niv. ${r.reqLvl ?? 1}` : null],
        ['Oficio exclusivo', r.prof ? `${r.prof}${r.lvl ? ` niv. ${r.lvl}` : ''}` : null],
      ].filter(x => x[1]);
      const why = lock ? `Requiere ${lock}` : miss.length ? 'Te falta: ' + miss.map(([m, n]) => `${n - (S.me.inv?.[m] ?? 0)} ${itemInfo(m).n}`).join(', ') : '';
      detail.append(
        el('div', { className: 'cf-scroll' },
          ...itemSheet(key),
          el('div', { className: 'cf-need' }, ...need.map(([a, b]) => el('div', {}, el('span', { textContent: a }), el('b', { textContent: b }))))),
        el('div', { className: 'cf-mats' }, ...Object.entries(r.in).map(([m, n]) => {
          const have = S.me.inv?.[m] ?? 0;
          return bindTooltip(el('div', { className: have >= n ? 'ok' : 'miss' }, img(m), el('span', { textContent: itemInfo(m).n }), el('b', { textContent: `${have}/${n}` })), m);
        })),
        el('p', { className: 'cf-why', textContent: why }),
        el('div', { className: 'cf-actions' },
          el('button', { className: 'cf-craft', textContent: 'FABRICAR', disabled: !!(lock || miss.length), onclick: () => send({ t: 'craft', recipe: key }) }),
          el('button', { textContent: getTracked() === key ? 'Dejar de seguir' : 'Seguir en pantalla', onclick: () => { sel = key; setTracked(getTracked() === key ? null : key); } })));
    }

    const prof = el('details', { className: 'cf-prof', open: profOpen, ontoggle: e => (profOpen = e.target.open) },
      el('summary', { textContent: `Oficio: ${S.me.profession}. Ver progreso de profesiones` }), professions());

    return [el('h2', { textContent: 'Fabricación' }), search(), el('div', { className: 'cf-cols' }, nav, grid, detail), prof];
  };
}
