import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { initLedgerTables } from './storage/ledger-db.js';
import { initNpcAiTables } from './storage/npc-ai-db.js';
import { initProvenanceTables } from './storage/provenance-db.js';

export const DOCS = ['characters', 'structures', 'animals', 'nodes', 'listings', 'bags', 'boats', 'carts', 'shoals', 'parcels', 'parcel_tx', 'npcs'];

export function openDb(path) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS accounts(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, salt BLOB, hash BLOB);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, account INTEGER, expires INTEGER);
    CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);`);
  for (const t of DOCS) db.exec(`CREATE TABLE IF NOT EXISTS ${t}(id TEXT PRIMARY KEY, data TEXT NOT NULL)`);
  initLedgerTables(db);
  initNpcAiTables(db);
  initProvenanceTables(db);
  return db;
}

// Estado en memoria + escritura diferida. Todo lo pendiente se guarda en UNA transacción:
// ante una caída nunca queda media operación (p. ej. un ítem en dos inventarios).
export class Store {
  constructor(db) {
    this.db = db;
    this.dirty = new Map();
    for (const t of DOCS) {
      this[t] = new Map();
      for (const row of db.prepare(`SELECT id,data FROM ${t}`).all()) this[t].set(row.id, JSON.parse(row.data));
    }
    this.put = Object.fromEntries(DOCS.map(t => [t, db.prepare(`INSERT INTO ${t}(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data`)]));
    this.del = Object.fromEntries(DOCS.map(t => [t, db.prepare(`DELETE FROM ${t} WHERE id=?`)]));
  }
  save(table, obj) { this[table].set(obj.id, obj); this.dirty.set(`${table}|${obj.id}`, [table, obj.id]); }
  remove(table, id) { this[table].delete(id); this.dirty.set(`${table}|${id}`, [table, id]); }
  flush() {
    if (!this.dirty.size) return;
    if (this.db.isTransaction) {
      for (const [table, id] of this.dirty.values()) {
        const o = this[table].get(id);
        if (o) this.put[table].run(id, JSON.stringify(o)); else this.del[table].run(id);
      }
      this.dirty.clear();
      return;
    }
    this.db.exec('BEGIN');
    try {
      for (const [table, id] of this.dirty.values()) {
        const o = this[table].get(id);
        if (o) this.put[table].run(id, JSON.stringify(o)); else this.del[table].run(id);
      }
      this.db.exec('COMMIT');
      this.dirty.clear();
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  checkpoint() {
    this.flush();
    try { this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch {}
  }
  // Transacción inmediata atómica para operaciones globales críticas (parcelas/traspasos)
  transaction(fn) {
    this.flush();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const res = fn();
      this.db.exec('COMMIT');
      return res;
    } catch (e) {
      try { this.db.exec('ROLLBACK'); } catch {}
      throw e;
    }
  }
  close() {
    this.checkpoint();
    try { this.db.close(); } catch {}
  }
}
