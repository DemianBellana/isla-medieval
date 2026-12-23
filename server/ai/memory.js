// Gestión de memoria resumida, reputación por jugador, relaciones entre NPCs y sucesos del pueblo.
// Poda automáticamente recuerdos poco relevantes para evitar crecimiento infinito en la base de datos.
import { randomUUID } from 'node:crypto';
import { getNpcPersona } from '../../shared/npc-personas.js';

const MAX_MEMORIES_PER_PAIR = 12;
const MAX_WORLD_EVENTS = 24;

export function trustLabel(trust = 0) {
  if (trust >= 45) return 'Amigo de confianza';
  if (trust >= 20) return 'Conocido apreciado';
  if (trust >= 5) return 'Trato cordial';
  if (trust <= -25) return 'Desconfianza marcada';
  if (trust <= -8) return 'Recelo';
  return 'Forastero';
}

export function ensurePlayerRelation(db, npcId, charId, playerName, nowMs = Date.now()) {
  let row = db.prepare('SELECT * FROM npc_player_relations WHERE npc_id = ? AND char_id = ?').get(npcId, charId);
  if (!row) {
    db.prepare(`INSERT INTO npc_player_relations(npc_id, char_id, player_name, trust, interactions, trades_count, gold_spent, favors_done, conflicts, promise_text, last_seen_ms)
      VALUES(?, ?, ?, 0, 0, 0, 0, 0, 0, NULL, ?)`).run(npcId, charId, playerName || 'Viajero', nowMs);
    row = db.prepare('SELECT * FROM npc_player_relations WHERE npc_id = ? AND char_id = ?').get(npcId, charId);
  } else if (playerName && row.player_name !== playerName) {
    db.prepare('UPDATE npc_player_relations SET player_name = ? WHERE npc_id = ? AND char_id = ?').run(playerName, npcId, charId);
    row.player_name = playerName;
  }
  return row;
}

export function recordNpcMemory(db, {
  npcId, charId, playerName = 'Viajero', kind = 'chat', summary = '',
  importance = 1, trustDelta = 0, tradeDelta = 0, goldSpent = 0,
  favorDelta = 0, conflictDelta = 0, promiseText = undefined, nowMs = Date.now(),
}) {
  if (!npcId || !charId) return null;
  const rel = ensurePlayerRelation(db, npcId, charId, playerName, nowMs);
  const nextTrust = Math.max(-100, Math.min(100, (rel.trust ?? 0) + trustDelta));
  const nextPromise = promiseText === undefined ? rel.promise_text : (promiseText || null);

  db.prepare(`UPDATE npc_player_relations
    SET trust = ?, interactions = interactions + 1, trades_count = trades_count + ?,
        gold_spent = gold_spent + ?, favors_done = favors_done + ?, conflicts = conflicts + ?,
        promise_text = ?, last_seen_ms = ?
    WHERE npc_id = ? AND char_id = ?`).run(
    nextTrust, tradeDelta, goldSpent, favorDelta, conflictDelta, nextPromise, nowMs, npcId, charId,
  );

  const clean = String(summary || '').trim().slice(0, 220);
  let memId = null;
  if (clean) {
    // Evitar duplicar el mismo recuerdo reciente de forma idéntica
    const recent = db.prepare('SELECT id, summary FROM npc_memories WHERE npc_id = ? AND char_id = ? ORDER BY created_ms DESC LIMIT 1').get(npcId, charId);
    if (!recent || recent.summary !== clean) {
      memId = randomUUID();
      db.prepare(`INSERT INTO npc_memories(id, npc_id, char_id, kind, summary, importance, created_ms)
        VALUES(?, ?, ?, ?, ?, ?, ?)`).run(memId, npcId, charId, kind, clean, Math.max(1, Math.min(5, importance)), nowMs);
      // Poda: conservar siempre los recuerdos más importantes y recientes
      const all = db.prepare('SELECT id FROM npc_memories WHERE npc_id = ? AND char_id = ? ORDER BY importance DESC, created_ms DESC').all(npcId, charId);
      if (all.length > MAX_MEMORIES_PER_PAIR) {
        const del = db.prepare('DELETE FROM npc_memories WHERE id = ?');
        for (const extra of all.slice(MAX_MEMORIES_PER_PAIR)) del.run(extra.id);
      }
    }
  }
  return { memId, trust: nextTrust, trustLabel: trustLabel(nextTrust) };
}

export function recordWorldEvent(db, { kind = 'town', actorName = '', npcId = '', summary = '', importance = 2, nowMs = Date.now() }) {
  const clean = String(summary || '').trim().slice(0, 220);
  if (!clean) return null;
  const last = db.prepare('SELECT summary, created_ms FROM npc_world_events ORDER BY created_ms DESC LIMIT 1').get();
  if (last && last.summary === clean && nowMs - last.created_ms < 60_000) return null;
  const id = randomUUID();
  db.prepare(`INSERT INTO npc_world_events(id, kind, actor_name, npc_id, summary, importance, created_ms)
    VALUES(?, ?, ?, ?, ?, ?, ?)`).run(id, kind, actorName, npcId, clean, Math.max(1, Math.min(5, importance)), nowMs);
  const all = db.prepare('SELECT id FROM npc_world_events ORDER BY created_ms DESC').all();
  if (all.length > MAX_WORLD_EVENTS) {
    const del = db.prepare('DELETE FROM npc_world_events WHERE id = ?');
    for (const extra of all.slice(MAX_WORLD_EVENTS)) del.run(extra.id);
  }
  return id;
}

export function updateNpcRelation(db, npcId, otherNpcId, scoreDelta = 0, note = null, nowMs = Date.now()) {
  const cur = db.prepare('SELECT * FROM npc_relations WHERE npc_id = ? AND other_npc_id = ?').get(npcId, otherNpcId);
  if (!cur) {
    db.prepare('INSERT INTO npc_relations(npc_id, other_npc_id, kind, score, note, last_chat_ms) VALUES(?, ?, ?, ?, ?, ?)')
      .run(npcId, otherNpcId, scoreDelta >= 0 ? 'confianza' : 'desconfianza', Math.max(0, Math.min(100, 50 + scoreDelta)), note || '', nowMs);
    return;
  }
  const next = Math.max(0, Math.min(100, cur.score + scoreDelta));
  const kind = next >= 75 ? 'amistad' : next >= 55 ? 'confianza' : next <= 30 ? 'desconfianza' : cur.kind;
  db.prepare('UPDATE npc_relations SET score = ?, kind = ?, note = COALESCE(?, note), last_chat_ms = ? WHERE npc_id = ? AND other_npc_id = ?')
    .run(next, kind, note, nowMs, npcId, otherNpcId);
}

export function getNpcMemorySnapshot(db, npcId, charId) {
  const relation = db.prepare('SELECT * FROM npc_player_relations WHERE npc_id = ? AND char_id = ?').get(npcId, charId) ?? null;
  const playerMemories = db.prepare('SELECT kind, summary, importance, created_ms FROM npc_memories WHERE npc_id = ? AND char_id = ? ORDER BY created_ms DESC LIMIT 8').all(npcId, charId);
  const npcRelations = db.prepare('SELECT other_npc_id, kind, score, note, last_chat_ms FROM npc_relations WHERE npc_id = ? ORDER BY score DESC').all(npcId)
    .map(r => ({ ...r, otherName: getNpcPersona(r.other_npc_id)?.name ?? r.other_npc_id, otherRole: getNpcPersona(r.other_npc_id)?.role ?? '' }));
  const worldEvents = db.prepare('SELECT kind, actor_name, npc_id, summary, created_ms FROM npc_world_events ORDER BY created_ms DESC LIMIT 6').all();
  const state = db.prepare('SELECT * FROM npc_runtime_state WHERE npc_id = ?').get(npcId) ?? { hunger: 88, energy: 92, mood: 'sereno', activity: 'trabajando' };
  return {
    relation: relation ? { ...relation, label: trustLabel(relation.trust) } : { trust: 0, interactions: 0, trades_count: 0, gold_spent: 0, favors_done: 0, conflicts: 0, promise_text: null, label: 'Forastero' },
    playerMemories,
    npcRelations,
    worldEvents,
    state,
  };
}
