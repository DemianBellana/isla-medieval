// Esquema SQLite persistente para el Sistema de IA de NPCs:
// memoria resumida por jugador, relaciones jugador-NPC, relaciones entre NPCs,
// acontecimientos del pueblo y estado interno de necesidades/ánimo.
import { NPC_PERSONAS } from '../../shared/npc-personas.js';

export function initNpcAiTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS npc_memories (
      id TEXT PRIMARY KEY,
      npc_id TEXT NOT NULL,
      char_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      summary TEXT NOT NULL,
      importance INTEGER NOT NULL DEFAULT 1,
      created_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_npcmem_pair ON npc_memories(npc_id, char_id, created_ms DESC);

    CREATE TABLE IF NOT EXISTS npc_player_relations (
      npc_id TEXT NOT NULL,
      char_id TEXT NOT NULL,
      player_name TEXT NOT NULL,
      trust INTEGER NOT NULL DEFAULT 0,
      interactions INTEGER NOT NULL DEFAULT 0,
      trades_count INTEGER NOT NULL DEFAULT 0,
      gold_spent INTEGER NOT NULL DEFAULT 0,
      favors_done INTEGER NOT NULL DEFAULT 0,
      conflicts INTEGER NOT NULL DEFAULT 0,
      promise_text TEXT,
      last_seen_ms INTEGER NOT NULL,
      PRIMARY KEY (npc_id, char_id)
    );

    CREATE TABLE IF NOT EXISTS npc_relations (
      npc_id TEXT NOT NULL,
      other_npc_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      score INTEGER NOT NULL DEFAULT 50,
      note TEXT NOT NULL DEFAULT '',
      last_chat_ms INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (npc_id, other_npc_id)
    );

    CREATE TABLE IF NOT EXISTS npc_world_events (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      actor_name TEXT NOT NULL DEFAULT '',
      npc_id TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL,
      importance INTEGER NOT NULL DEFAULT 1,
      created_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_npcevt_time ON npc_world_events(created_ms DESC);

    CREATE TABLE IF NOT EXISTS npc_runtime_state (
      npc_id TEXT PRIMARY KEY,
      hunger REAL NOT NULL DEFAULT 88,
      energy REAL NOT NULL DEFAULT 92,
      mood TEXT NOT NULL DEFAULT 'sereno',
      activity TEXT NOT NULL DEFAULT 'trabajando',
      last_thought TEXT NOT NULL DEFAULT '',
      updated_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS npc_ai_usage (
      day_key TEXT PRIMARY KEY,
      requests INTEGER NOT NULL DEFAULT 0,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      est_cost_usd_micros INTEGER NOT NULL DEFAULT 0,
      updated_ms INTEGER NOT NULL
    );
  `);

  const now = Date.now();
  const insRel = db.prepare(`INSERT OR IGNORE INTO npc_relations(npc_id, other_npc_id, kind, score, note, last_chat_ms)
    VALUES(?, ?, ?, ?, ?, 0)`);
  const insState = db.prepare(`INSERT OR IGNORE INTO npc_runtime_state(npc_id, hunger, energy, mood, activity, last_thought, updated_ms)
    VALUES(?, 88, 92, 'sereno', 'trabajando', '', ?)`);

  for (const p of Object.values(NPC_PERSONAS)) {
    insState.run(p.id, now);
    for (const r of p.initialRelations ?? []) {
      insRel.run(p.id, r.otherId, r.kind, r.score, r.note);
    }
  }
}
