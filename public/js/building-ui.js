// Vista de construcción estilo tablero de taller (mismo diseño visual que Fabricación).
// Solo presentación: la validación de materiales, parcela y colocación sigue siendo 100% del servidor.
import { ITEMS, PIECES, itemInfo } from '/shared/data.js';
import { iconOf } from './icons.js';

const CATS = [
  ['estructuras', 'Estructuras', 'pared'],
  ['talleres', 'Talleres y Forja', 'forja'],
  ['almacen', 'Almacén y Hogar', 'cofre'],
  ['granja', 'Granja y Corrales', 'cultivo'],
  ['defensa', 'Defensa y Luz', 'torre'],
  ['muelles', 'Muelles y Puertos', 'muelle'],
];

const PIECE_DESC = {
  piso: 'Base firme de tablas para nivelar interiores y sostener muros.',
  pared: 'Muro estructural de madera para cerrar casas y refugios.',
  pared_piedra: 'Muro reforzado de piedra con alta resistencia a asedios PvP.',
  ventana: 'Pared con abertura para iluminación y vigilancia del exterior.',
  puerta: 'Acceso abatible de madera compatible con cerraduras y llaves.',
  puerta_reforzada: 'Puerta blindada con hierro y clavos para máxima seguridad.',
  techo: 'Cubierta protectora contra el frío y la lluvia.',
  cerca: 'Cerco bajo ideal para encerrar animales y delimitar corrales.',
  'portón': 'Puerta de corral para entrar y sacar ganado cómodamente.',
  cofre: 'Contenedor seguro para guardar ítems y monedas de oro (admite cerradura).',
  granero: 'Almacén de gran capacidad para cosechas, madera y reservas.',
  taller: 'Estación de carpintería para fabricar tablas, carros, barcos y muebles.',
  forja: 'Estación de herrería para forjar armas, escudos y armaduras.',
  horno: 'Horno de fundición para transformar minerales auríferos y hierro en lingotes.',
  acunadora: 'Prensa de herrería para acuñar lingotes de oro en monedas oficiales.',
  fogata: 'Fuego de campamento para cocinar alimentos y dar abrigo térmico.',
  cultivo: 'Surco de tierra fértil para plantar y regar trigo o zanahorias.',
  comedero: 'Alimentador para mantener satisfechos a los animales domesticados.',
  puesto: 'Puesto comercial propio para vender mercadería con menor tasa de mercado.',
  cama: 'Punto de descanso que define tu lugar de reaparición al morir.',
  torre: 'Torre elevada de piedra para vigilar propiedades y caminos.',
  trampa: 'Trampa defensiva de pinchos contra intrusos y saqueadores.',
  antorcha: 'Iluminación nocturna permanente para patios, caminos y entradas.',
};

const MAT_LABEL = { madera: 'Madera', piedra: 'Piedra', hierro: 'Hierro reforzado' };

// Íconos SVG nítidos para piezas de construcción que no existen como ítem de inventario
const svgUri = body => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`
);
const PIECE_SVG = {
  piso: svgUri('<rect x="8" y="24" width="48" height="18" rx="2" fill="#8b5d34" stroke="#3a2310" stroke-width="3"/><line x1="8" y1="33" x2="56" y2="33" stroke="#533318" stroke-width="2"/><line x1="24" y1="24" x2="24" y2="42" stroke="#533318" stroke-width="2"/><line x1="42" y1="24" x2="42" y2="42" stroke="#533318" stroke-width="2"/>'),
  pared: svgUri('<rect x="10" y="10" width="44" height="44" rx="2" fill="#9a683b" stroke="#3b2310" stroke-width="3"/><path d="M10 21h44M10 32h44M10 43h44M26 10v11M40 21v11M22 32v11M38 43v11" stroke="#5a3819" stroke-width="2.2"/>'),
  pared_piedra: svgUri('<rect x="10" y="10" width="44" height="44" rx="2" fill="#8e8a80" stroke="#3b3934" stroke-width="3"/><path d="M10 21h44M10 32h44M10 43h44M28 10v11M42 21v11M20 21v11M34 32v11M24 43v11" stroke="#56524b" stroke-width="2.4"/>'),
  ventana: svgUri('<rect x="10" y="10" width="44" height="44" rx="2" fill="#946238" stroke="#3b2310" stroke-width="3"/><rect x="20" y="18" width="24" height="22" fill="#77b6d9" stroke="#3b2310" stroke-width="3"/><path d="M32 18v22M20 29h24" stroke="#3b2310" stroke-width="2.5"/>'),
  puerta: svgUri('<rect x="16" y="8" width="32" height="48" rx="3" fill="#82532c" stroke="#331d0c" stroke-width="3"/><path d="M26 8v48M38 8v48" stroke="#533217" stroke-width="2"/><circle cx="41" cy="34" r="3" fill="#e2b64c"/>'),
  puerta_reforzada: svgUri('<rect x="16" y="8" width="32" height="48" rx="3" fill="#5e432d" stroke="#23262b" stroke-width="3.5"/><rect x="16" y="16" width="32" height="6" fill="#636b75"/><rect x="16" y="42" width="32" height="6" fill="#636b75"/><circle cx="41" cy="32" r="3.5" fill="#e2b64c"/>'),
  techo: svgUri('<polygon points="6,38 32,12 58,38" fill="#7c472b" stroke="#321a0d" stroke-width="3"/><rect x="12" y="38" width="40" height="14" fill="#9c6c41" stroke="#321a0d" stroke-width="3"/>'),
  cerca: svgUri('<rect x="10" y="16" width="8" height="36" fill="#8c5e35" stroke="#3a2310" stroke-width="2.5"/><rect x="28" y="16" width="8" height="36" fill="#8c5e35" stroke="#3a2310" stroke-width="2.5"/><rect x="46" y="16" width="8" height="36" fill="#8c5e35" stroke="#3a2310" stroke-width="2.5"/><rect x="6" y="24" width="52" height="6" fill="#a87544" stroke="#3a2310" stroke-width="2"/><rect x="6" y="38" width="52" height="6" fill="#a87544" stroke="#3a2310" stroke-width="2"/>'),
  'portón': svgUri('<rect x="10" y="16" width="44" height="34" fill="#8c5e35" stroke="#3a2310" stroke-width="3"/><line x1="12" y1="18" x2="52" y2="48" stroke="#533318" stroke-width="4"/><circle cx="46" cy="33" r="3" fill="#e2b64c"/>'),
  cofre: svgUri('<rect x="10" y="20" width="44" height="30" rx="3" fill="#8a592e" stroke="#331d0b" stroke-width="3"/><line x1="10" y1="30" x2="54" y2="30" stroke="#331d0b" stroke-width="3"/><rect x="28" y="26" width="8" height="10" rx="1.5" fill="#e2b64c" stroke="#331d0b" stroke-width="2"/>'),
  granero: svgUri('<polygon points="8,28 32,10 56,28" fill="#8d3326" stroke="#34140e" stroke-width="3"/><rect x="12" y="28" width="40" height="26" fill="#a34935" stroke="#34140e" stroke-width="3"/><rect x="24" y="36" width="16" height="18" fill="#633c1e" stroke="#34140e" stroke-width="2.5"/>'),
  taller: svgUri('<rect x="8" y="24" width="48" height="8" fill="#a47142" stroke="#3b2310" stroke-width="2.5"/><rect x="12" y="32" width="7" height="22" fill="#744b28" stroke="#3b2310" stroke-width="2.5"/><rect x="45" y="32" width="7" height="22" fill="#744b28" stroke="#3b2310" stroke-width="2.5"/><rect x="22" y="14" width="20" height="8" fill="#7e8791" stroke="#2c3036" stroke-width="2"/>'),
  forja: svgUri('<rect x="12" y="30" width="40" height="24" fill="#7d7870" stroke="#32302d" stroke-width="3"/><rect x="20" y="10" width="24" height="20" fill="#6d6962" stroke="#32302d" stroke-width="3"/><ellipse cx="32" cy="36" rx="11" ry="6" fill="#ff7a1f"/><ellipse cx="32" cy="35" rx="6" ry="3.5" fill="#ffd95a"/>'),
  horno: svgUri('<path d="M14 52V28a18 18 0 0 1 36 0v24z" fill="#7e776f" stroke="#2e2b28" stroke-width="3"/><path d="M24 52V38a8 8 0 0 1 16 0v14z" fill="#ff731a" stroke="#2e2b28" stroke-width="2.5"/>'),
  acunadora: svgUri('<rect x="14" y="34" width="36" height="18" fill="#5b626c" stroke="#23262b" stroke-width="3"/><rect x="27" y="10" width="10" height="24" fill="#79828e" stroke="#23262b" stroke-width="2.5"/><circle cx="32" cy="43" r="6" fill="#e8be4a" stroke="#5a4310" stroke-width="2"/>'),
  fogata: svgUri('<path d="M14 48l36-8M14 40l36 8" stroke="#6c4322" stroke-width="6" stroke-linecap="round"/><path d="M32 12c9 10 12 18 8 27-3 6-13 6-16 0-4-9-1-17 8-27z" fill="#ff6d14"/><path d="M32 22c5 6 6 11 4 16-2 3-6 3-8 0-2-5-1-10 4-16z" fill="#ffd952"/>'),
  cultivo: svgUri('<rect x="8" y="32" width="48" height="20" rx="3" fill="#634529" stroke="#301e0e" stroke-width="3"/><path d="M18 34V18M32 34V14M46 34V18" stroke="#5c9b38" stroke-width="4" stroke-linecap="round"/><circle cx="18" cy="18" r="4" fill="#d8b546"/><circle cx="32" cy="14" r="4" fill="#d8b546"/><circle cx="46" cy="18" r="4" fill="#d8b546"/>'),
  comedero: svgUri('<polygon points="10,24 54,24 48,44 16,44" fill="#8c5c32" stroke="#36200d" stroke-width="3"/><ellipse cx="32" cy="24" rx="18" ry="5" fill="#d8b24c"/>'),
  puesto: svgUri('<rect x="10" y="32" width="44" height="22" fill="#8b5b31" stroke="#341e0c" stroke-width="3"/><polygon points="6,24 58,24 54,12 10,12" fill="#a83428" stroke="#34140e" stroke-width="3"/><path d="M22 12v12M36 12v12M48 12v12" stroke="#f0dfc0" stroke-width="4"/>'),
  cama: svgUri('<rect x="8" y="28" width="48" height="18" rx="2" fill="#8a5a30" stroke="#331d0c" stroke-width="3"/><rect x="12" y="24" width="12" height="10" rx="2" fill="#e8dfc8"/><rect x="24" y="24" width="30" height="12" rx="2" fill="#8d2f28"/>'),
  torre: svgUri('<rect x="18" y="18" width="28" height="38" fill="#8c8880" stroke="#33312d" stroke-width="3"/><path d="M14 18h36v-8h-8v4h-6v-4h-8v4h-6v-4h-8z" fill="#9c9890" stroke="#33312d" stroke-width="2.5"/><rect x="28" y="28" width="8" height="12" fill="#2c2925"/>'),
  trampa: svgUri('<rect x="10" y="42" width="44" height="10" fill="#7c522c" stroke="#301c0b" stroke-width="2.5"/><polygon points="16,42 22,18 28,42" fill="#9aa2ab" stroke="#2c3138" stroke-width="2"/><polygon points="26,42 32,14 38,42" fill="#9aa2ab" stroke="#2c3138" stroke-width="2"/><polygon points="36,42 42,18 48,42" fill="#9aa2ab" stroke="#2c3138" stroke-width="2"/>'),
  antorcha: svgUri('<rect x="29" y="26" width="6" height="30" fill="#744924" stroke="#2e1b0b" stroke-width="2.5"/><path d="M32 8c6 7 7 12 4 17-2 3-6 3-8 0-3-5-2-10 4-17z" fill="#ff841a"/><circle cx="32" cy="19" r="3.5" fill="#ffe169"/>'),
};

function pieceIcon(k) {
  if (PIECE_SVG[k]) return PIECE_SVG[k];
  return iconOf(k.startsWith('muelle') ? k : 'madera');
}

function catOfPiece(k, p) {
  if (p.dock || p.dockAcc || k.startsWith('muelle')) return 'muelles';
  if (['taller', 'forja', 'horno', 'acunadora', 'fogata', 'puesto'].includes(k)) return 'talleres';
  if (['cofre', 'granero', 'cama'].includes(k)) return 'almacen';
  if (['cultivo', 'comedero', 'cerca', 'portón'].includes(k)) return 'granja';
  if (['torre', 'trampa', 'antorcha'].includes(k)) return 'defensa';
  return 'estructuras';
}

export function createBuildingView({ S, el, close, place, bindTooltip, search, getQuery, clearQuery, norm, render }) {
  let cat = 'estructuras', sel = null, gridScroll = 0;
  const img = (k, alt = '') => el('img', { src: pieceIcon(k), alt });
  const lacking = p => Object.entries(p.cost ?? {}).filter(([m, n]) => (S.me.inv?.[m] ?? 0) < n);

  return function view() {
    const q = norm(getQuery()).trim();
    const list = Object.entries(PIECES).filter(([k, p]) => {
      if (!q) return catOfPiece(k, p) === cat;
      const hay = norm([
        k, p.n, p.mat, PIECE_DESC[k] ?? '',
        p.dock || p.dockAcc ? 'muelle puerto agua barco' : 'casa refugio estructura',
        ...Object.keys(p.cost ?? {}).map(m => `${m} ${ITEMS[m]?.n ?? ''}`),
      ].join(' '));
      return hay.includes(q);
    }).sort((a, b) => (lacking(a[1]).length > 0) - (lacking(b[1]).length > 0));

    const key = list.some(([k]) => k === sel) ? sel : list[0]?.[0];

    const nav = el('nav', { className: 'cf-cats' }, ...CATS.map(([id, name, iconKey]) =>
      el('button', {
        className: !q && cat === id ? 'on' : '',
        onclick: () => { cat = id; sel = null; gridScroll = 0; clearQuery(); render(); },
      }, img(iconKey), el('span', { textContent: name }))));

    const grid = el('div', { className: 'cf-grid', onscroll: e => (gridScroll = e.target.scrollTop) }, ...list.map(([k, p]) => {
      const miss = lacking(p).length;
      const state = miss ? 'miss' : 'ok';
      return el('button', {
        className: `cf-card ${state}${k === key ? ' on' : ''}`,
        onclick: () => { sel = k; if (!q) cat = catOfPiece(k, p); render(); },
      },
      img(k, p.n),
      el('b', { textContent: p.n }),
      el('em', { textContent: `${p.hp} HP` }),
      el('small', { textContent: miss ? '✖ Faltan materiales' : '✔ Disponible' }));
    }));
    if (!list.length) grid.append(el('p', { textContent: q ? `No hay construcciones para “${getQuery()}”.` : 'No hay piezas en esta categoría.' }));
    queueMicrotask(() => (grid.scrollTop = gridScroll));

    const detail = el('aside', { className: 'cf-detail' });
    if (key) {
      const p = PIECES[key], miss = lacking(p);
      const specs = [
        ['Resistencia', `${p.hp} HP`],
        ['Material', MAT_LABEL[p.mat] ?? p.mat ?? 'Madera'],
        ['Cerradura', p.lockable ? 'Compatible con cerraduras y llaves' : null],
        ['Capacidad', p.capacity ? `${p.capacity} kg` : null],
        ['Ubicación', p.dock ? 'Sobre agua o ribera' : p.dockAcc ? 'Sobre muelle o costa' : 'Terreno firme (fuera de la plaza)'],
      ].filter(x => x[1]);
      const why = miss.length
        ? 'Te falta: ' + miss.map(([m, n]) => `${n - (S.me.inv?.[m] ?? 0)} ${itemInfo(m).n}`).join(', ')
        : 'R rota · Verde=válido / Rojo=inválido · Clic coloca · Esc cancela';
      const desc = PIECE_DESC[key] ?? (p.dock ? 'Sección estructural de muelle sobre pilotes.' : p.dockAcc ? 'Accesorio funcional para muelles y puertos.' : 'Estructura edificable persistente en el mundo global.');

      detail.append(
        el('div', { className: 'cf-scroll' },
          el('div', { className: 'tt-head' },
            img(key, p.n),
            el('div', {},
              el('div', { className: 'tt-title', textContent: p.n }),
              el('div', { className: 'tt-meta', textContent: `${MAT_LABEL[p.mat] ?? 'Construcción'} · ${p.hp} HP` }))),
          el('div', { className: 'tt-desc', textContent: desc }),
          el('div', { className: 'cf-need' }, ...specs.map(([a, b]) => el('div', {}, el('span', { textContent: a }), el('b', { textContent: b }))))),
        el('div', { className: 'cf-mats' }, ...Object.entries(p.cost ?? {}).map(([m, n]) => {
          const have = S.me.inv?.[m] ?? 0;
          return bindTooltip(el('div', { className: have >= n ? 'ok' : 'miss' },
            el('img', { src: iconOf(m), alt: itemInfo(m).n }),
            el('span', { textContent: itemInfo(m).n }),
            el('b', { textContent: `${have}/${n}` })), m);
        })),
        el('p', { className: 'cf-why', style: miss.length ? '' : 'color:#cfc2a4;font-size:12px', textContent: why }),
        el('div', { className: 'cf-actions' },
          el('button', {
            className: 'cf-craft',
            textContent: 'CONSTRUIR',
            disabled: miss.length > 0,
            onclick: () => { close(); place(key); },
          })),
      );
    }

    return [el('h2', { textContent: 'Construcción [B]' }), search(), el('div', { className: 'cf-cols' }, nav, grid, detail)];
  };
}
