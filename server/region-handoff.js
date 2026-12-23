// Protocolo atómico de traspaso de jugadores entre regiones del mismo mundo global.
// Usa tokens de un solo uso y versión de personaje para impedir duplicación de ítems o sesiones.
import { randomBytes } from 'node:crypto';
import { isResourceLocked } from './storage/lock.js';

export function initHandoffTable(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS handoffs(
    token TEXT PRIMARY KEY,
    charId TEXT NOT NULL,
    account INTEGER NOT NULL,
    targetRegion TEXT NOT NULL,
    version INTEGER NOT NULL,
    bankVersion INTEGER NOT NULL DEFAULT 0,
    starterClaimed INTEGER NOT NULL DEFAULT 0,
    expires INTEGER NOT NULL
  )`);
  try { db.exec('ALTER TABLE handoffs ADD COLUMN bankVersion INTEGER NOT NULL DEFAULT 0'); } catch {}
  try { db.exec('ALTER TABLE handoffs ADD COLUMN starterClaimed INTEGER NOT NULL DEFAULT 0'); } catch {}
}

export function issueHandoff(db, store, char, targetRegion, ttlMs = 20_000) {
  initHandoffTable(db);
  if (isResourceLocked('bank:global-pool') || isResourceLocked(`char:${char.id}:bank`)) {
    throw new Error('Esperá a que finalice la operación bancaria en curso antes de cambiar de región');
  }
  const token = randomBytes(24).toString('hex');
  char.version = (char.version ?? 0) + 1;
  store.save('characters', char);
  store.flush();
  const bankVer = db.prepare('SELECT version FROM bank_accounts WHERE char_id=?').get(char.id)?.version ?? 0;
  const starterClaimed = db.prepare('SELECT 1 FROM bank_starter_loans WHERE account_id=?').get(char.account) ? 1 : 0;
  const expires = Date.now() + ttlMs;
  db.prepare('INSERT INTO handoffs(token,charId,account,targetRegion,version,bankVersion,starterClaimed,expires) VALUES(?,?,?,?,?,?,?,?)')
    .run(token, char.id, char.account, targetRegion, char.version, bankVer, starterClaimed, expires);
  return { token, version: char.version, bankVersion: bankVer, starterClaimed: Boolean(starterClaimed), expires };
}

export function consumeHandoff(db, store, token, expectedRegion = null) {
  initHandoffTable(db);
  if (typeof token !== 'string' || token.length < 16) return null;
  db.exec('BEGIN IMMEDIATE');
  let row = null;
  try {
    row = db.prepare('SELECT * FROM handoffs WHERE token=?').get(token);
    if (row) db.prepare('DELETE FROM handoffs WHERE token=?').run(token);
    db.prepare('DELETE FROM handoffs WHERE expires<?').run(Date.now());
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    throw e;
  }
  if (!row || row.expires < Date.now()) return null;
  if (expectedRegion && row.targetRegion !== expectedRegion) return null;

  // Recargar última versión autoritativa del personaje y parcelas desde la base global compartida
  const charRow = db.prepare('SELECT data FROM characters WHERE id=?').get(row.charId);
  if (!charRow) return null;
  const latestChar = JSON.parse(charRow.data);
  if ((latestChar.version ?? 0) < row.version) return null;
  const curBankVer = db.prepare('SELECT version FROM bank_accounts WHERE char_id=?').get(row.charId)?.version ?? 0;
  if (curBankVer < (row.bankVersion ?? 0)) return null;
  const curStarter = db.prepare('SELECT 1 FROM bank_starter_loans WHERE account_id=?').get(row.account) ? 1 : 0;
  if ((row.starterClaimed ?? 0) && !curStarter) return null;
  store.characters.set(latestChar.id, latestChar);
  for (const pr of db.prepare('SELECT id,data FROM parcels').all()) {
    store.parcels.set(pr.id, JSON.parse(pr.data));
  }
  return { account: row.account, charId: row.charId, version: row.version, bankVersion: curBankVer, starterClaimed: Boolean(curStarter) };
}
