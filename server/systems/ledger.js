// Sistema autoritativo de Contabilidad de Doble Entrada, Idempotencia y Auditoría del Oro.
// Garantiza que cada moneda tiene origen trazable y que ninguna operación repetida duplique oro.
import { randomUUID } from 'node:crypto';
import {
  runAtomic, postJournalEntry, getEconomyAccount, auditGoldInvariant,
} from '../storage/ledger-db.js';
import { withResourceLock } from '../storage/lock.js';

export const ledgerSystem = {
  // Garantiza idempotencia estricta por opId: si llega una operación repetida, devuelve el resultado previo sin re-ejecutar
  withIdempotency(charId, opKind, opId, fn) {
    const cleanOp = (typeof opId === 'string' && opId.trim().length >= 4 && opId.trim().length <= 96)
      ? opId.trim()
      : null;
    const db = this.store.db;
    if (cleanOp) {
      const prev = db.prepare('SELECT result_json FROM op_idempotency WHERE op_id = ?').get(cleanOp);
      if (prev) return { replayed: true, result: JSON.parse(prev.result_json) };
    }
    return withResourceLock(cleanOp ? `op:${cleanOp}` : `char:${charId}:${opKind}`, () => {
      if (cleanOp) {
        const prev = db.prepare('SELECT result_json FROM op_idempotency WHERE op_id = ?').get(cleanOp);
        if (prev) return { replayed: true, result: JSON.parse(prev.result_json) };
      }
      const result = runAtomic(db, () => {
        const out = fn(cleanOp);
        if (cleanOp) {
          db.prepare('INSERT INTO op_idempotency(op_id, char_id, op_kind, result_json, created_ms) VALUES(?, ?, ?, ?, ?)')
            .run(cleanOp, String(charId), opKind, JSON.stringify(out ?? { ok: true }), Date.now());
        }
        return out;
      });
      this.store.flush();
      return { replayed: false, result };
    });
  },

  // Asiento de doble entrada genérico (nunca modifica saldo sin asiento contable)
  postGoldEntry({ opId = null, txType, debitAcct, creditAcct, amount, category, reason, meta = null }) {
    if (!amount || amount <= 0) return null;
    return postJournalEntry(this.store.db, {
      opId, txType, debitAcct, creditAcct, amount, category, reason, meta,
    });
  },

  ledgerGenesis(c, amount, reason = 'Dotación inicial de personaje') {
    if (!amount || amount <= 0) return;
    this.postGoldEntry({
      txType: 'genesis',
      debitAcct: 'genesis:initial',
      creditAcct: `player:${c.id}`,
      amount,
      category: 'genesis',
      reason,
      meta: { charName: c.name },
    });
  },

  ledgerMint(c, amount, reason = 'Acuñación de lingote de oro', opId = null) {
    if (!amount || amount <= 0) return;
    this.postGoldEntry({
      opId,
      txType: 'mint',
      debitAcct: 'mint:gold',
      creditAcct: `player:${c.id}`,
      amount,
      category: 'mint',
      reason,
      meta: { charId: c.id },
    });
  },

  // Clasifica explícitamente salidas de oro: destruido vs transferido a fondo institucional
  ledgerSpend(c, amount, targetAcct, category, reason, opId = null) {
    if (!amount || amount <= 0) return;
    this.postGoldEntry({
      opId,
      txType: targetAcct === 'sink:destroyed' ? 'destroy' : 'transfer_fund',
      debitAcct: `player:${c.id}`,
      creditAcct: targetAcct,
      amount,
      category,
      reason,
      meta: { charId: c.id },
    });
  },

  ledgerPlayerTransfer(fromChar, toChar, amount, category, reason, opId = null) {
    if (!amount || amount <= 0) return;
    this.postGoldEntry({
      opId,
      txType: 'transfer_p2p',
      debitAcct: `player:${fromChar.id}`,
      creditAcct: `player:${toChar.id}`,
      amount,
      category,
      reason,
    });
  },

  // Tasa de mercado: 60% se destruye como sumidero anti-inflación, 40% alimenta el Tesoro Parroquial (financia tareas sin emitir oro)
  ledgerMarketTax(fromChar, taxAmount, reason, opId = null) {
    if (!taxAmount || taxAmount <= 0) return;
    const toParish = Math.floor(taxAmount * 0.40);
    const destroyed = taxAmount - toParish;
    if (destroyed > 0) this.ledgerSpend(fromChar, destroyed, 'sink:destroyed', 'market_tax_destroyed', reason, opId);
    if (toParish > 0) this.ledgerSpend(fromChar, toParish, 'fund:parish', 'market_tax_parish', reason, opId);
  },

  // Paga recompensa de tarea parroquial ÚNICAMENTE si hay respaldo real en fund:parish (nunca imprime oro ficticio)
  payFromParishFund(c, requestedGold, reason) {
    if (!requestedGold || requestedGold <= 0) return 0;
    const avail = getEconomyAccount(this.store.db, 'fund:parish').balance;
    const paid = Math.min(avail, requestedGold);
    if (paid <= 0) return 0;
    c.coins += paid;
    this.postGoldEntry({
      txType: 'fund_payout',
      debitAcct: 'fund:parish',
      creditAcct: `player:${c.id}`,
      amount: paid,
      category: 'parish_task',
      reason,
    });
    this.recordGold(c, paid, reason);
    return paid;
  },

  auditEconomy() {
    const report = auditGoldInvariant(this.store.db, this.store);
    if (!report.ok) {
      console.error('[ECONOMY AUDIT ALERT] Desbalance detectado:', JSON.stringify({ diff: report.diff, bankBalanceDiff: report.bankBalanceDiff }));
    }
    return report;
  },

  recordAdminAudit(adminId, action, amount, reason, meta = null) {
    const id = randomUUID();
    this.store.db.prepare(
      'INSERT INTO admin_audit_log(id, admin_id, action, amount, reason, meta, created_ms) VALUES(?, ?, ?, ?, ?, ?, ?)',
    ).run(id, String(adminId), String(action), Math.round(amount || 0), String(reason || ''), meta ? JSON.stringify(meta) : null, Date.now());
    return id;
  },
};
