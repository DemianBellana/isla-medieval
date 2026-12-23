// Orquestador multijugador del Sistema de NPC con IA Real:
// gestiona conversaciones libres aisladas por jugador, rate-limiting, memoria persistente,
// validación estricta de acciones y ganchos con comercio/parroquia/banco.
import { CITY_NPC_BY_ID } from '../../shared/npcs.js';
import { getNpcPersona } from '../../shared/npc-personas.js';
import { perceiveNpcWorld } from './perception.js';
import { getNpcMemorySnapshot, recordNpcMemory, recordWorldEvent } from './memory.js';
import { generateNpcReply } from './llm-client.js';
import { getQuotaLimits } from './quota-guard.js';
import { validateNpcProposedActions } from './actions.js';
import { stepNpcAiBehavior } from './behavior.js';

const fail = msg => { throw new Error(msg); };
const MAX_HISTORY_TURNS = 10;

export const npcAiSystem = {
  tickNpcAi(dt) {
    stepNpcAiBehavior(this, dt);
  },

  _chatHistoryKey(npcId, charId) {
    return `${npcId}:${charId}`;
  },

  getNpcChatHistory(npcId, charId) {
    this._npcChatHist ??= new Map();
    return this._npcChatHist.get(this._chatHistoryKey(npcId, charId)) ?? [];
  },

  _pushNpcChatHistory(npcId, charId, role, text) {
    this._npcChatHist ??= new Map();
    const k = this._chatHistoryKey(npcId, charId);
    let arr = this._npcChatHist.get(k);
    if (!arr) { arr = []; this._npcChatHist.set(k, arr); }
    arr.push({ role, text, at: Date.now() });
    if (arr.length > MAX_HISTORY_TURNS) arr.splice(0, arr.length - MAX_HISTORY_TURNS);
    return arr;
  },

  // Resumen seguro de personalidad, estado, relación e historial para incluir en el panel del NPC
  getNpcAiSummary(npcId, charId) {
    const persona = getNpcPersona(npcId);
    if (!persona) return null;
    const mem = getNpcMemorySnapshot(this.store.db, npcId, charId);
    return {
      age: persona.age,
      traits: persona.traits,
      mood: mem.state.mood,
      activity: mem.state.activity,
      trust: mem.relation.trust,
      trustLabel: mem.relation.label,
      interactions: mem.relation.interactions,
      tradesCount: mem.relation.trades_count,
      favorsDone: mem.relation.favors_done,
      promise: mem.relation.promise_text,
      memories: mem.playerMemories.slice(0, 4),
      history: this.getNpcChatHistory(npcId, charId),
    };
  },

  recordNpcInteractionEvent(npcId, char, opts) {
    try {
      recordNpcMemory(this.store.db, {
        npcId,
        charId: char.id,
        playerName: char.name,
        ...opts,
      });
      if (opts.worldSummary) {
        recordWorldEvent(this.store.db, {
          kind: opts.kind || 'town',
          actorName: char.name,
          npcId,
          summary: opts.worldSummary,
          importance: opts.importance ?? 2,
        });
      }
    } catch {}
  },

  async npcChat(sess, m = {}) {
    const c = sess.c;
    const npcId = String(m.id ?? '');
    const text = String(m.text ?? '').trim().slice(0, 220);
    if (!text) fail('Escribí un mensaje para conversar');

    const def = CITY_NPC_BY_ID[npcId];
    const persona = getNpcPersona(npcId);
    const rt = this.npcRuntime?.get(npcId);
    if (!def || !persona || !rt) fail('Habitante no encontrado');
    if (Math.hypot(c.x - rt.x, c.z - rt.z) > 7.5) fail(`Acercate a ${def.name} para conversar`);

    // Límite de frecuencia por jugador (anti-spam y control de costo API)
    const nowMs = Date.now();
    const cooldownMs = getQuotaLimits().playerCooldownMs;
    sess._npcChatAt ??= 0;
    if (!m._bypassRateLimit && nowMs - sess._npcChatAt < cooldownMs) {
      fail('Esperá un instante antes de volver a hablar');
    }
    sess._npcChatAt = nowMs;

    const perception = perceiveNpcWorld(this, npcId, c);
    const mem = getNpcMemorySnapshot(this.store.db, npcId, c.id);
    const recentHistory = this.getNpcChatHistory(npcId, c.id);

    this._pushNpcChatHistory(npcId, c.id, 'player', text);
    const aiOut = await generateNpcReply(persona, perception, mem, text, recentHistory, {
      db: this.store.db,
      playerKey: String(c.id),
    });
    const safeActions = validateNpcProposedActions(this, npcId, c, perception, aiOut.actions);
    const replyText = String(aiOut.text || def.greeting).trim().slice(0, 360);
    const history = this._pushNpcChatHistory(npcId, c.id, 'npc', replyText);

    // Guardar recuerdo resumido (no cada charla trivial, sí primer encuentro, promesas y temas importantes)
    const isImportant = mem.relation.interactions === 0 || Boolean(aiOut.promiseDetected) || /ayuda|trabajo|promet|gracias|comprar|prestamo|hierro|oro|pesca/.test(text.toLowerCase());
    const memSummary = aiOut.promiseDetected
      ? `${c.name} prometió: "${aiOut.promiseDetected}"`
      : mem.relation.interactions === 0
        ? `Conoció a ${c.name} (${c.profession}), quien preguntó: "${text.slice(0, 90)}"`
        : isImportant
          ? `${c.name} conversó sobre "${text.slice(0, 90)}"`
          : '';

    const savedMem = recordNpcMemory(this.store.db, {
      npcId,
      charId: c.id,
      playerName: c.name,
      kind: aiOut.promiseDetected ? 'promise' : 'chat',
      summary: memSummary,
      importance: aiOut.promiseDetected ? 4 : mem.relation.interactions === 0 ? 3 : 2,
      trustDelta: aiOut.trustDelta ?? (mem.relation.interactions === 0 ? 2 : 1),
      promiseText: aiOut.promiseDetected ? aiOut.promiseDetected : undefined,
      nowMs,
    });

    // Enviar respuesta privada/aislada al jugador que habló
    this.send(sess, {
      t: 'npcReply',
      npcId,
      npcName: def.name,
      role: def.role,
      reply: replyText,
      mood: mem.state.mood,
      activity: mem.state.activity,
      trust: savedMem.trust,
      trustLabel: savedMem.trustLabel,
      actions: safeActions,
      source: aiOut.source,
      history,
    });

    // Burbuja pública breve solo para ambientación (omitiendo datos bancarios privados de Don Aurelio)
    if (!def.isBanker) {
      this.near(rt.x, rt.z, { t: 'npcSay', npcId, name: def.name, text: replyText.slice(0, 120) });
    }
    return {
      reply: replyText,
      actions: safeActions,
      trust: savedMem.trust,
      source: aiOut.source,
      model: aiOut.model,
      fallbackReason: aiOut.fallbackReason,
    };
  },
};
