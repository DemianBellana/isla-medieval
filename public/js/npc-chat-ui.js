// Componente visual de conversación libre con NPCs con IA integrada en paneles de comercio, parroquia y banco.

const QUICK_PROMPTS = {
  npc_pescador: ['¿Cómo estás?', '¿Dónde pican mejor los peces?', '¿Qué pasó en el pueblo?', '¿Qué opinás de Tomás?'],
  npc_carnicero: ['¿Cómo estás?', '¿Qué carne vendés hoy?', '¿Hay lobos cerca?', '¿Qué opinás de Mateo?'],
  npc_herrero: ['¿Cómo estás?', '¿Dónde puedo conseguir hierro?', '¿Qué herramientas tenés?', '¿Tenés trabajo para mí?'],
  npc_agricultor: ['¿Cómo estás?', '¿Qué pasó ayer en el pueblo?', '¿Cómo riego los cultivos?', '¿Qué opinás del sacerdote?'],
  npc_carpintero: ['¿Cómo estás?', '¿Cómo protejo mi casa?', '¿Qué vendés hoy?', '¿Qué opinás de Borin?'],
  npc_sacerdote: ['¿Cómo estás?', '¿Tenés trabajo para mí?', '¿Qué pasó en el pueblo?', '¿Te acordás de mí?'],
  npc_banquero: ['¿Cómo funciona el préstamo inicial?', '¿Cuánta liquidez tiene el banco?', '¿Cómo está mi cuenta?', '¿Qué opinás del pueblo?'],
  npc_guia: ['¿Cómo empiezo a sobrevivir?', '¿Cómo funciona el préstamo de 100 oro?', '¿Dónde están el banco y el herrero?', '¿Qué opinás de la ciudad?'],
};

export function createNpcChatSection({ npc, ai, el, btn, send, onAction }) {
  const state = ai ?? { mood: 'sereno', activity: 'atendiendo', trust: 0, trustLabel: 'Forastero', history: [], memories: [] };
  const history = Array.isArray(state.history) ? state.history : [];
  const actions = Array.isArray(state.lastActions) ? state.lastActions : [];
  const quick = QUICK_PROMPTS[npc.id] ?? ['¿Cómo estás?', '¿Qué pasó en el pueblo?', '¿Tenés trabajo para mí?'];

  const meta = el('div', { className: 'npc-ai-meta' },
    state.age ? el('span', { className: 'npc-ai-pill', textContent: `${state.age} años` }) : null,
    el('span', { className: 'npc-ai-pill mood', textContent: `Ánimo: ${state.mood} · ${state.activity}` }),
    el('span', { className: 'npc-ai-pill trust', textContent: `Relación: ${state.trustLabel} (${state.trust >= 0 ? '+' : ''}${state.trust})` }),
    state.tradesCount > 0 ? el('span', { className: 'npc-ai-pill', textContent: `Tratos: ${state.tradesCount}` }) : null,
    state.favorsDone > 0 ? el('span', { className: 'npc-ai-pill', textContent: `Favores: ${state.favorsDone}` }) : null);

  const log = el('div', { className: 'npc-ai-log' },
    ...(history.length
      ? history.map(h => el('div', { className: `npc-msg ${h.role}` },
          el('b', { textContent: h.role === 'npc' ? npc.name : 'Vos' }),
          el('span', { textContent: h.text })))
      : [el('div', { className: 'npc-msg npc' },
          el('b', { textContent: npc.name }),
          el('span', { textContent: npc.greeting }))]));
  queueMicrotask(() => { log.scrollTop = log.scrollHeight; });

  const inp = el('input', {
    type: 'text',
    maxLength: 220,
    placeholder: `Escribile libremente a ${npc.name}...`,
    onkeydown: e => {
      if (e.key === 'Escape') { e.stopPropagation(); inp.blur(); return; }
      e.stopPropagation();
    },
  });

  inp.dataset.npc = npc.id;

  const submitMsg = text => {
    const clean = String(text ?? inp.value ?? '').trim();
    if (!clean) return;
    if (send({ t: 'npcChat', id: npc.id, text: clean }) !== false) inp.value = '';
  };

  const form = el('form', {
    className: 'npc-ai-form',
    onsubmit: e => { e.preventDefault(); submitMsg(); },
  }, inp, el('button', { type: 'submit', textContent: 'Hablar' }));

  const quickRow = el('div', { className: 'npc-ai-quick' },
    ...quick.map(q => btn(q, () => submitMsg(q))));

  const actRow = actions.length
    ? el('div', { className: 'npc-ai-actions' },
        ...actions.map(a => btn(a.label, () => onAction?.(a))))
    : null;

  const memHint = state.memories?.length
    ? el('div', { className: 'npc-ai-mems', textContent: `Recuerdo reciente: ${state.memories[0].summary}` })
    : null;

  return el('div', { className: 'npc-ai-box' },
    el('div', { className: 'npc-ai-head' },
      el('strong', { textContent: `Conversar con ${npc.name}` }),
      el('small', { textContent: state.traits?.slice(0, 3).join(' · ') ?? '' })),
    meta,
    log,
    actRow,
    quickRow,
    form,
    memHint);
}
