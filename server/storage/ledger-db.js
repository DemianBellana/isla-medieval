// Capa transaccional de Contabilidad de Doble Entrada, Idempotencia y Banco Global.
// Usa SQLite con transacciones BEGIN IMMEDIATE para desarrollo local / nodo único,
// con esquema SQL estándar preparado para migración directa a PostgreSQL (SERIALIZABLE / FOR UPDATE)
// en despliegues distribuidos multi-servidor (nunca compartir SQLite WAL entre nodos independientes).
import { randomUUID } from 'node:crypto';
import { BANK_CONFIG } from '../../shared/bank.js';
import { NPC_MERCHANT_IDS, NPC_ECONOMY, npcLedgerAcct } from '../../shared/npc-economy.js';

export const INSTITUTIONAL_ACCOUNTS = [
  'genesis:initial',   // saldo inicial auditable al crear personajes
  'mint:gold',         // acuñación legítima desde lingotes de oro minados y fundidos
  'sink:destroyed',    // oro legítimamente destruido (mermas, impuestos destruidos, escrituras, refuerzos)
  'fund:parish',       // Tesoro Parroquial (financia recompensas de oro de Padre Anselmo)
  'fund:npc',          // Cuenta histórica general de comercio NPC (conservada por compatibilidad)
  ...NPC_MERCHANT_IDS.map(npcLedgerAcct), // Cuentas económicas individuales por cada taller NPC
  'fund:city',         // Tesoro de la ciudad (multas de guardia y tasas municipales)
  'bank:pool',         // Efectivo físico en bóveda bancaria (depósitos líquidos - préstamos activos)
  'bank:revenue',      // Ingresos reales del banco por intereses cobrados (respalda intereses a ahorristas)
  'bank:reserve',      // Reserva propia de capital/beneficios acumulados del banco
];

export function initLedgerTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS economy_accounts (
      acct TEXT PRIMARY KEY,
      balance INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS ledger_entries (
      id TEXT PRIMARY KEY,
      op_id TEXT,
      tx_type TEXT NOT NULL,
      debit_acct TEXT NOT NULL,
      credit_acct TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK(amount > 0),
      category TEXT NOT NULL,
      reason TEXT NOT NULL,
      meta TEXT,
      created_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ledger_op ON ledger_entries(op_id);
    CREATE INDEX IF NOT EXISTS idx_ledger_time ON ledger_entries(created_ms);

    CREATE TABLE IF NOT EXISTS op_idempotency (
      op_id TEXT PRIMARY KEY,
      char_id TEXT NOT NULL,
      op_kind TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bank_config (
      k TEXT PRIMARY KEY,
      v TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bank_accounts (
      char_id TEXT PRIMARY KEY,
      account_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      demand_bal INTEGER NOT NULL DEFAULT 0 CHECK(demand_bal >= 0),
      pending_interest INTEGER NOT NULL DEFAULT 0 CHECK(pending_interest >= 0),
      last_interest_ms INTEGER NOT NULL,
      credit_score INTEGER NOT NULL DEFAULT 10,
      loans_repaid INTEGER NOT NULL DEFAULT 0,
      loans_defaulted INTEGER NOT NULL DEFAULT 0,
      locked_until_ms INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      created_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bank_deposits (
      id TEXT PRIMARY KEY,
      char_id TEXT NOT NULL,
      principal INTEGER NOT NULL CHECK(principal > 0),
      plan_id TEXT NOT NULL,
      annual_rate REAL NOT NULL,
      committed_interest INTEGER NOT NULL DEFAULT 0,
      paid_interest INTEGER NOT NULL DEFAULT 0,
      start_ms INTEGER NOT NULL,
      maturity_ms INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active'
    );
    CREATE INDEX IF NOT EXISTS idx_bdep_char ON bank_deposits(char_id);
    CREATE INDEX IF NOT EXISTS idx_bdep_status_mat ON bank_deposits(status, maturity_ms);

    CREATE TABLE IF NOT EXISTS bank_loans (
      id TEXT PRIMARY KEY,
      char_id TEXT NOT NULL,
      loan_type TEXT NOT NULL DEFAULT 'commercial',
      principal INTEGER NOT NULL CHECK(principal > 0),
      interest_rate REAL NOT NULL,
      total_interest INTEGER NOT NULL,
      principal_remaining INTEGER NOT NULL CHECK(principal_remaining >= 0),
      interest_remaining INTEGER NOT NULL CHECK(interest_remaining >= 0),
      mora_fee INTEGER NOT NULL DEFAULT 0 CHECK(mora_fee >= 0),
      accepted_terms INTEGER NOT NULL DEFAULT 1,
      collateral_parcel TEXT,
      start_ms INTEGER NOT NULL,
      due_ms INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      installments_paid INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_bloan_char ON bank_loans(char_id);
    CREATE INDEX IF NOT EXISTS idx_bloan_status_due ON bank_loans(status, loan_type, due_ms);

    CREATE TABLE IF NOT EXISTS bank_starter_loans (
      account_id INTEGER PRIMARY KEY,
      loan_id TEXT NOT NULL UNIQUE,
      char_id TEXT NOT NULL,
      char_name TEXT NOT NULL,
      principal INTEGER NOT NULL CHECK(principal > 0),
      repaid_amount INTEGER NOT NULL DEFAULT 0 CHECK(repaid_amount >= 0),
      status TEXT NOT NULL DEFAULT 'active',
      created_ms INTEGER NOT NULL,
      paid_ms INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS bank_starter_funders (
      id TEXT PRIMARY KEY,
      loan_id TEXT NOT NULL,
      account_id INTEGER NOT NULL,
      borrower_char_id TEXT NOT NULL,
      borrower_name TEXT NOT NULL,
      funder_char_id TEXT NOT NULL,
      funder_name TEXT NOT NULL,
      share_amount INTEGER NOT NULL CHECK(share_amount > 0),
      repaid_share INTEGER NOT NULL DEFAULT 0 CHECK(repaid_share >= 0),
      created_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bsf_loan ON bank_starter_funders(loan_id);
    CREATE INDEX IF NOT EXISTS idx_bsf_funder ON bank_starter_funders(funder_char_id);

    CREATE TABLE IF NOT EXISTS bank_loan_events (
      id TEXT PRIMARY KEY,
      loan_id TEXT NOT NULL,
      char_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      total_cents INTEGER NOT NULL DEFAULT 0,
      principal_cents INTEGER NOT NULL DEFAULT 0,
      interest_cents INTEGER NOT NULL DEFAULT 0,
      debt_after_cents INTEGER NOT NULL DEFAULT 0,
      source TEXT,
      week_index INTEGER NOT NULL DEFAULT 0,
      world_time REAL NOT NULL DEFAULT 0,
      created_ms INTEGER NOT NULL,
      note TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ble_loan ON bank_loan_events(loan_id, created_ms DESC);

    CREATE TABLE IF NOT EXISTS admin_audit_log (
      id TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL,
      action TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      meta TEXT,
      created_ms INTEGER NOT NULL
    );
  `);

  const insAcct = db.prepare('INSERT OR IGNORE INTO economy_accounts(acct, balance, version) VALUES(?, 0, 1)');
  for (const a of INSTITUTIONAL_ACCOUNTS) insAcct.run(a);
  // Migraciones aditivas seguras para DBs preexistentes (nunca duplica tablas ni borra datos)
  const ensureCols = (table, defs) => {
    const existing = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(col => col.name));
    for (const [col, ddl] of defs) {
      if (!existing.has(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
    }
  };
  ensureCols('bank_loans', [
    ['loan_type', "TEXT NOT NULL DEFAULT 'commercial'"],
    ['principal_cents', 'INTEGER NOT NULL DEFAULT 0'],
    ['interest_cents', 'INTEGER NOT NULL DEFAULT 0'],
    ['initial_interest_cents', 'INTEGER NOT NULL DEFAULT 0'],
    ['weekly_rate', 'REAL NOT NULL DEFAULT 0'],
    ['world_time_start', 'REAL NOT NULL DEFAULT 0'],
    ['last_interest_world_time', 'REAL NOT NULL DEFAULT 0'],
    ['weeks_processed', 'INTEGER NOT NULL DEFAULT 0'],
  ]);
  ensureCols('bank_starter_loans', [
    ['initial_interest_cents', 'INTEGER NOT NULL DEFAULT 1500'],
    ['initial_debt_cents', 'INTEGER NOT NULL DEFAULT 11500'],
    ['repaid_principal_cents', 'INTEGER NOT NULL DEFAULT 0'],
    ['repaid_interest_cents', 'INTEGER NOT NULL DEFAULT 0'],
    ['last_interest_world_time', 'REAL NOT NULL DEFAULT 0'],
    ['weeks_processed', 'INTEGER NOT NULL DEFAULT 0'],
  ]);
  // Sincronizar filas heredadas sin centésimos si existieran de una versión anterior
  db.exec(`UPDATE bank_loans
    SET principal_cents = principal_remaining * 100,
        interest_cents = interest_remaining * 100
    WHERE loan_type = 'starter' AND status = 'active' AND principal_cents = 0 AND principal_remaining > 0`);
  db.prepare('INSERT OR IGNORE INTO bank_config(k, v) VALUES(?, ?)').run('reserveRatio', String(BANK_CONFIG.reserveRatio));
  db.prepare('INSERT OR IGNORE INTO bank_config(k, v) VALUES(?, ?)').run('demandAnnualRate', String(BANK_CONFIG.demandAnnualRate));
}

// Ejecuta una transacción atómica (admite anidación segura mediante SAVEPOINT)
export function runAtomic(db, fn) {
  const sp = `sp_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const inTx = db.isTransaction;
  if (inTx) db.exec(`SAVEPOINT ${sp}`);
  else db.exec('BEGIN IMMEDIATE');
  try {
    const res = fn();
    if (inTx) db.exec(`RELEASE SAVEPOINT ${sp}`);
    else db.exec('COMMIT');
    return res;
  } catch (e) {
    try {
      if (inTx) db.exec(`ROLLBACK TO SAVEPOINT ${sp}; RELEASE SAVEPOINT ${sp}`);
      else db.exec('ROLLBACK');
    } catch {}
    throw e;
  }
}

export function getEconomyAccount(db, acct) {
  return db.prepare('SELECT balance, version FROM economy_accounts WHERE acct = ?').get(acct) ?? { balance: 0, version: 1 };
}

export function adjustEconomyAccount(db, acct, delta) {
  db.prepare('INSERT OR IGNORE INTO economy_accounts(acct, balance, version) VALUES(?, 0, 1)').run(acct);
  const cur = db.prepare('SELECT balance FROM economy_accounts WHERE acct = ?').get(acct);
  const next = (cur?.balance ?? 0) + delta;
  // Cuentas fuente/sumidero (genesis, mint, sink) llevan acumulado; cuentas de fondos/banco nunca pueden ser negativas
  const nonNegative = !acct.startsWith('genesis:') && !acct.startsWith('mint:') && !acct.startsWith('sink:');
  if (nonNegative && next < 0) throw new Error(`Fondos insuficientes en cuenta ${acct}`);
  db.prepare('UPDATE economy_accounts SET balance = ?, version = version + 1 WHERE acct = ?').run(next, acct);
  return next;
}

// Registra un asiento contable inmutable de doble entrada (débito -> crédito)
export function postJournalEntry(db, { opId = null, txType, debitAcct, creditAcct, amount, category, reason, meta = null, nowMs = Date.now() }) {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('Monto contable inválido');
  const id = randomUUID();
  db.prepare(`INSERT INTO ledger_entries(id, op_id, tx_type, debit_acct, credit_acct, amount, category, reason, meta, created_ms)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    id, opId, txType, debitAcct, creditAcct, amount, category, reason, meta ? JSON.stringify(meta) : null, nowMs,
  );
  // Actualizar cuentas institucionales si participan en el asiento
  if (INSTITUTIONAL_ACCOUNTS.includes(debitAcct)) adjustEconomyAccount(db, debitAcct, -amount);
  if (INSTITUTIONAL_ACCOUNTS.includes(creditAcct)) adjustEconomyAccount(db, creditAcct, amount);
  return id;
}

// Concilia saldos preexistentes al migrar una DB vieja para que el libro mayor parta 100% cuadrado
export function bootstrapExistingEconomy(db, store) {
  const hasEntries = db.prepare('SELECT 1 FROM ledger_entries LIMIT 1').get();
  if (!hasEntries) {
    let existing = 0;
    for (const c of store.characters.values()) existing += Math.max(0, Math.floor(c.coins ?? 0));
    for (const s of store.structures.values()) {
      existing += Math.max(0, Math.floor(s.gold ?? 0));
      existing += Math.max(0, Math.floor(s.mint?.coins ?? 0));
    }
    if (existing > 0) {
      runAtomic(db, () => {
        postJournalEntry(db, {
          opId: 'bootstrap:initial-world-gold',
          txType: 'genesis',
          debitAcct: 'genesis:initial',
          creditAcct: 'world:bootstrap',
          amount: existing,
          category: 'genesis',
          reason: 'Conciliación inicial de oro preexistente en el mundo',
        });
      });
    }
    // Dotación fundacional única y finita del Tesoro Parroquial (250 oro auditados en genesis:initial, nunca se vuelve a emitir)
    const parish = getEconomyAccount(db, 'fund:parish').balance;
    if (parish === 0 && !db.prepare("SELECT 1 FROM ledger_entries WHERE op_id = 'bootstrap:parish-endowment' LIMIT 1").get()) {
      runAtomic(db, () => {
        postJournalEntry(db, {
          opId: 'bootstrap:parish-endowment',
          txType: 'genesis',
          debitAcct: 'genesis:initial',
          creditAcct: 'fund:parish',
          amount: 250,
          category: 'genesis_parish',
          reason: 'Dotación fundacional finita del Tesoro Parroquial de la ciudad',
        });
      });
    }
  }
  // Dotación fundacional única y finita del capital de trabajo de cada taller NPC (auditado en genesis:initial, nunca se vuelve a emitir)
  for (const npcId of NPC_MERCHANT_IDS) {
    const cap = NPC_ECONOMY[npcId]?.initialCapital ?? 0;
    if (cap <= 0) continue;
    const opId = `bootstrap:npc-capital:${npcId}`;
    const already = db.prepare('SELECT 1 FROM ledger_entries WHERE op_id = ? LIMIT 1').get(opId);
    if (!already) {
      runAtomic(db, () => {
        postJournalEntry(db, {
          opId,
          txType: 'genesis',
          debitAcct: 'genesis:initial',
          creditAcct: npcLedgerAcct(npcId),
          amount: cap,
          category: 'genesis_npc',
          reason: `Capital fundacional finito del taller ${npcId}`,
          meta: { npcId },
        });
      });
    }
  }
}

export function getBankConfigValue(db, key, fallback) {
  const row = db.prepare('SELECT v FROM bank_config WHERE k = ?').get(key);
  if (!row) return fallback;
  const n = Number(row.v);
  return Number.isFinite(n) ? n : fallback;
}

export function setBankConfigValue(db, key, value) {
  db.prepare('INSERT INTO bank_config(k, v) VALUES(?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(key, String(value));
}

// Auditoría completa de conservación del oro y balance contable del banco
export function auditGoldInvariant(db, store) {
  let playersGold = 0;
  for (const c of store.characters.values()) playersGold += Math.max(0, Math.floor(c.coins ?? 0));

  let chestsGold = 0, mintWaitingGold = 0;
  for (const s of store.structures.values()) {
    chestsGold += Math.max(0, Math.floor(s.gold ?? 0));
    mintWaitingGold += Math.max(0, Math.floor(s.mint?.coins ?? 0));
  }

  let bagsGold = 0;
  for (const b of store.bags.values()) bagsGold += Math.max(0, Math.floor(b.gold ?? 0));

  const acct = k => getEconomyAccount(db, k).balance;
  const bankPool = acct('bank:pool');
  const bankRevenue = acct('bank:revenue');
  const bankReserve = acct('bank:reserve');
  const fundParish = acct('fund:parish');
  const fundNpc = acct('fund:npc');
  const npcAccounts = Object.fromEntries(NPC_MERCHANT_IDS.map(id => [id, acct(npcLedgerAcct(id))]));
  const npcGoldTotal = Object.values(npcAccounts).reduce((a, b) => a + b, 0);
  const fundCity = acct('fund:city');

  // Cuentas de origen/destrucción (en doble entrada: debitar genesis/mint deja balance negativo = total emitido; acreditar sink deja positivo = total destruido)
  const totalGenesis = Math.abs(acct('genesis:initial'));
  const totalMinted = Math.abs(acct('mint:gold'));
  const totalDestroyed = acct('sink:destroyed');

  const expectedTotal = totalGenesis + totalMinted - totalDestroyed;
  const actualTotal = playersGold + chestsGold + mintWaitingGold + bankPool + bankRevenue + bankReserve + fundParish + fundNpc + npcGoldTotal + fundCity + bagsGold;
  const diff = actualTotal - expectedTotal;

  const demandRow = db.prepare('SELECT COALESCE(SUM(demand_bal), 0) AS s, COALESCE(SUM(pending_interest), 0) AS pi FROM bank_accounts').get();
  const termRow = db.prepare("SELECT COALESCE(SUM(principal), 0) AS s, COALESCE(SUM(committed_interest), 0) AS ci FROM bank_deposits WHERE status = 'active'").get();
  const loanRow = db.prepare("SELECT COALESCE(SUM(principal_remaining), 0) AS p, COALESCE(SUM(interest_remaining), 0) AS ir, COALESCE(SUM(mora_fee), 0) AS m FROM bank_loans WHERE status IN ('active', 'overdue')").get();
  const starterRow = db.prepare(`SELECT COUNT(*) AS cnt,
    COALESCE(SUM(principal), 0) AS disbursed,
    COALESCE(SUM(repaid_amount), 0) AS repaid,
    COALESCE(SUM(CASE WHEN status = 'active' THEN principal - repaid_amount ELSE 0 END), 0) AS outstanding
    FROM bank_starter_loans`).get();

  const totalDeposits = (demandRow?.s ?? 0) + (termRow?.s ?? 0);
  const activeLoansPrincipal = loanRow?.p ?? 0;
  const bankBalanceDiff = (bankPool + activeLoansPrincipal) - totalDeposits;

  return {
    ok: diff === 0 && bankBalanceDiff === 0,
    diff,
    bankBalanceDiff,
    expectedTotal,
    actualTotal,
    supply: { totalGenesis, totalMinted, totalDestroyed },
    holdings: {
      playersGold,
      chestsGold,
      mintWaitingGold,
      bagsGold,
      bankPool,
      bankRevenue,
      bankReserve,
      fundParish,
      fundNpc,
      npcGoldTotal,
      npcAccounts,
      fundCity,
    },
    bank: {
      demandDeposits: demandRow?.s ?? 0,
      termDeposits: termRow?.s ?? 0,
      totalDeposits,
      cashPool: bankPool,
      activeLoansPrincipal,
      activeLoansInterest: loanRow?.ir ?? 0,
      activeLoansMora: loanRow?.m ?? 0,
      pendingDepositorInterest: demandRow?.pi ?? 0,
      committedTermInterest: termRow?.ci ?? 0,
      revenue: bankRevenue,
      reserve: bankReserve,
      reserveRatio: getBankConfigValue(db, 'reserveRatio', BANK_CONFIG.reserveRatio),
      starterLoans: {
        issuedCount: starterRow?.cnt ?? 0,
        totalDisbursed: starterRow?.disbursed ?? 0,
        totalRepaid: starterRow?.repaid ?? 0,
        outstanding: starterRow?.outstanding ?? 0,
      },
    },
    entriesCount: db.prepare('SELECT COUNT(*) AS n FROM ledger_entries').get()?.n ?? 0,
  };
}
