// Discrete HUD Quest Tracker & Optional 10-Mission Board UI for Isla Primitiva.
// Renders only when the optional introductory tutorial is active; disappears completely upon completion.
import { ITEMS } from '/shared/data.js';
import { GUIDE_DIALOGUE } from '/shared/tutorial.js';

function formatReward(rw) {
  if (!rw) return '';
  const parts = [];
  if (rw.xp) parts.push(`+${rw.xp} XP`);
  for (const [k, q] of Object.entries(rw.items ?? {})) {
    parts.push(`${q} ${ITEMS[k]?.n ?? k}`);
  }
  return parts.join(' · ');
}

export function createQuestHud({ S, el, onOpenBoard }) {
  const host = document.getElementById('quest-tracker');
  let collapsed = false;

  function update() {
    if (!host) return;
    const tut = S.me?.tutorial;
    if (!S.playing || !tut || tut.status !== 'active' || !tut.currentMission) {
      host.classList.add('hidden');
      return;
    }

    const m = tut.currentMission;
    host.classList.remove('hidden');
    host.classList.toggle('collapsed', collapsed);

    const toggleBtn = el('button', {
      type: 'button',
      className: 'qt-btn',
      title: collapsed ? 'Expandir misión' : 'Minimizar misión',
      textContent: collapsed ? '+' : '−',
      onclick: e => { e.stopPropagation(); collapsed = !collapsed; update(); },
    });
    const boardBtn = el('button', {
      type: 'button',
      className: 'qt-btn',
      title: 'Ver las 10 misiones del entrenamiento opcional',
      textContent: 'Misiones',
      onclick: e => { e.stopPropagation(); onOpenBoard?.(); },
    });

    const head = el('div', { className: 'qt-head' },
      el('div', { className: 'qt-title-wrap' },
        el('span', { className: 'qt-kicker', textContent: `Entrenamiento · Misión ${m.id}/${tut.total ?? 10}` }),
        el('span', { className: 'qt-title', textContent: m.title })),
      el('div', { className: 'qt-btns' }, boardBtn, toggleBtn));

    const objs = el('ul', { className: 'qt-objs' },
      ...(m.objectives ?? []).map(o => el('li', { className: `qt-obj${o.done ? ' done' : ''}` },
        el('span', { textContent: `${o.done ? '[OK] ' : '· '}${o.label}` }),
        el('span', { className: 'qt-obj-count', textContent: `${o.cur}/${o.target}` }))));

    const rwText = formatReward(m.reward);
    const foot = el('div', { className: 'qt-foot' },
      el('span', { textContent: rwText ? `Recompensa: ${rwText}` : 'Entrenamiento opcional' }));

    host.replaceChildren(head, el('div', { className: 'qt-body' }, objs, foot));
  }

  return { update };
}

export function createMissionsView({ S, el, btn, send }) {
  return function renderMissions() {
    const tut = S.me?.tutorial;
    if (!tut) return [el('p', { textContent: 'Sin datos de entrenamiento.' })];

    const doneCount = tut.completed?.length ?? 0;
    const total = tut.total ?? 10;
    const pct = Math.round((doneCount / Math.max(1, total)) * 100);
    const statusLabel = tut.status === 'completed' ? 'Completado — Mundo libre'
      : tut.status === 'active' ? `En curso (Misión ${tut.step}/${total})`
      : tut.status === 'paused' ? `En pausa (Misión ${tut.step}/${total})`
      : tut.status === 'declined' ? 'Rechazado (exploración libre)'
      : 'No iniciado — Hablá con Maese Aldric en la Plaza Central';

    const ctrlRow = el('div', { className: 'row', style: 'margin:0;gap:6px' },
      tut.status === 'active' ? btn('Pausar', () => send({ t: 'tutorialOp', op: 'pause' })) : null,
      tut.status === 'paused' ? btn('Retomar', () => send({ t: 'tutorialOp', op: 'resume' })) : null);

    const summary = el('div', { className: 'qb-summary' },
      el('div', {},
        el('b', { textContent: `Entrenamiento inicial opcional: ${doneCount}/${total} completadas` }),
        el('div', { style: 'font-size:12px;color:#c9bba0', textContent: statusLabel })),
      ctrlRow,
      el('div', { className: 'qb-progress-bar' }, el('i', { style: `width:${pct}%` })));

    const freeBanner = tut.status === 'completed'
      ? el('div', { className: 'qb-card done' },
          el('b', { textContent: 'Entrenamiento finalizado' }),
          el('p', { className: 'qb-desc', style: 'margin-top:4px', textContent: GUIDE_DIALOGUE.farewell }))
      : null;

    const cards = (tut.missions ?? []).map(m => {
      const badge = m.state === 'done' ? 'Completada' : m.state === 'active' ? 'En curso' : 'Pendiente';
      const rw = formatReward(m.reward);
      return el('div', { className: `qb-card ${m.state}` },
        el('div', { className: 'qb-card-head' },
          el('b', { textContent: `${m.id}. ${m.title}` }),
          el('span', { className: 'qb-badge', textContent: badge })),
        el('p', { className: 'qb-desc', textContent: m.desc }),
        el('div', { className: 'qb-objs' },
          ...(m.objectives ?? []).map(o => el('div', { className: `qb-obj-row${o.done ? ' done' : ''}` },
            el('span', { textContent: `${o.done ? '[OK] ' : '· '}${o.label}` }),
            el('b', { textContent: `${o.cur}/${o.target}` })))),
        rw ? el('div', { className: 'qb-reward', textContent: `Recompensa: ${rw}` }) : null);
    });

    return [
      el('h2', { textContent: 'Camino del Colono — 10 Misiones Opcionales' }),
      summary,
      freeBanner,
      el('div', { className: 'qb-list' }, ...cards),
    ].filter(Boolean);
  };
}
