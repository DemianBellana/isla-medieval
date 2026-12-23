// Sistema autoritativo del Banco Real de Isla Primitiva.
// Administra cuentas personales globales, fondo único de depósitos, reserva mínima obligatoria,
// depósitos a plazo, préstamos con historial de crédito, devoluciones, mora y pago de intereses
// respaldados estrictamente por ingresos reales del banco (jamás crea oro ficticio).
import { randomUUID } from 'node:crypto';
import {
  BANK_CONFIG, DAY_MS, WORLD_WEEK_SECONDS, creditTierFor, calcProratedInterest, calcTermInterest, calcBankLiquidity,
  compoundStarterWeekly, fmtGold2,
} from '../../shared/bank.js';
import {
  getEconomyAccount, getBankConfigValue, setBankConfigValue, postJournalEntry, runAtomic,
} from '../storage/ledger-db.js';
import { withResourceLock } from '../storage/lock.js';

const fail = msg => { throw new Error(msg); };
const posInt = (v, label = 'Monto') => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0 || n > 1e8) fail(`${label} inválido`);
  return n;
};

export const bankSystem = {
  realNow() {
    return this._nowOverrideMs ?? Date.now();
  },

  bankMetrics(nowMs = this.realNow()) {
    const db = this.store.db;
    const reserveRatio = getBankConfigValue(db, 'reserveRatio', BANK_CONFIG.reserveRatio);
    const demandAnnualRate = getBankConfigValue(db, 'demandAnnualRate', BANK_CONFIG.demandAnnualRate);
    const cashPool = getEconomyAccount(db, 'bank:pool').balance;
    const revenue = getEconomyAccount(db, 'bank:revenue').balance;
    const reserve = getEconomyAccount(db, 'bank:reserve').balance;
    const demandDeposits = db.prepare('SELECT COALESCE(SUM(demand_bal), 0) AS s FROM bank_accounts').get()?.s ?? 0;
    const termDeposits = db.prepare("SELECT COALESCE(SUM(principal), 0) AS s FROM bank_deposits WHERE status = 'active'").get()?.s ?? 0;
    const upcoming24h = db.prepare("SELECT COALESCE(SUM(principal), 0) AS s FROM bank_deposits WHERE status = 'active' AND maturity_ms <= ?").get(nowMs + DAY_MS)?.s ?? 0;
    const loanAgg = db.prepare("SELECT COALESCE(SUM(principal_remaining), 0) AS p, COALESCE(SUM(interest_remaining), 0) AS i, COALESCE(SUM(mora_fee), 0) AS m, COUNT(*) AS n FROM bank_loans WHERE status IN ('active', 'overdue')").get();
    const pendingInterest = db.prepare('SELECT COALESCE(SUM(pending_interest), 0) AS s FROM bank_accounts').get()?.s ?? 0;
    const accountsCount = db.prepare('SELECT COUNT(*) AS n FROM bank_accounts').get()?.n ?? 0;
    const starterAgg = db.prepare(`SELECT COUNT(*) AS issued,
      COALESCE(SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END), 0) AS active_cnt,
      COALESCE(SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END), 0) AS paid_cnt,
      COALESCE(SUM(principal), 0) AS disbursed,
      COALESCE(SUM(repaid_amount), 0) AS repaid,
      COALESCE(SUM(CASE WHEN status = 'active' THEN principal - repaid_amount ELSE 0 END), 0) AS outstanding
      FROM bank_starter_loans`).get();
    const topFunders = db.prepare(`SELECT funder_char_id AS charId, funder_name AS name,
      COALESCE(SUM(share_amount), 0) AS lent,
      COALESCE(SUM(repaid_share), 0) AS repaid,
      COUNT(DISTINCT loan_id) AS helped
      FROM bank_starter_funders
      GROUP BY funder_char_id, funder_name
      ORDER BY lent DESC LIMIT 10`).all();

    const totalDeposits = demandDeposits + termDeposits;
    const liq = calcBankLiquidity(totalDeposits, cashPool, reserveRatio, upcoming24h);
    return {
      reserveRatio,
      demandAnnualRate,
      accountsCount,
      demandDeposits,
      termDeposits,
      totalDeposits,
      cashPool,
      requiredReserve: liq.requiredReserve,
      protectedCash: liq.protectedCash,
      lendable: liq.lendable,
      withdrawable: liq.withdrawable,
      activeLoansPrincipal: loanAgg?.p ?? 0,
      activeLoansInterest: loanAgg?.i ?? 0,
      activeLoansMora: loanAgg?.m ?? 0,
      activeLoansCount: loanAgg?.n ?? 0,
      pendingInterest,
      revenue,
      reserve,
      starterLoans: {
        issuedCount: starterAgg?.issued ?? 0,
        activeCount: starterAgg?.active_cnt ?? 0,
        paidCount: starterAgg?.paid_cnt ?? 0,
        totalDisbursed: starterAgg?.disbursed ?? 0,
        totalRepaid: starterAgg?.repaid ?? 0,
        outstanding: starterAgg?.outstanding ?? 0,
        topFunders,
      },
    };
  },

  // Calcula participación proporcional exacta (método de restos mayores) de los ahorristas actuales del fondo común
  _apportionIndirectFunders(db, amount) {
    const depositors = db.prepare(`
      SELECT a.char_id, a.name,
             a.demand_bal + COALESCE((SELECT SUM(d.principal) FROM bank_deposits d WHERE d.char_id = a.char_id AND d.status = 'active'), 0) AS total_dep
      FROM bank_accounts a
      WHERE a.demand_bal + COALESCE((SELECT SUM(d.principal) FROM bank_deposits d WHERE d.char_id = a.char_id AND d.status = 'active'), 0) > 0
      ORDER BY total_dep DESC, a.created_ms ASC
    `).all();
    const total = depositors.reduce((s, d) => s + d.total_dep, 0);
    if (!depositors.length || total <= 0) return [];
    const items = depositors.map(d => {
      const exact = (amount * d.total_dep) / total;
      const floor = Math.floor(exact);
      return { char_id: d.char_id, name: d.name, share: floor, rem: exact - floor };
    });
    let left = amount - items.reduce((s, it) => s + it.share, 0);
    const byRem = [...items].sort((a, b) => b.rem - a.rem);
    for (let i = 0; i < byRem.length && left > 0; i++) { byRem[i].share += 1; left -= 1; }
    return items.filter(it => it.share > 0);
  },

  // Distribuye proporcionalmente la devolución de capital de un préstamo inicial entre los ahorristas que lo financiaron
  _distributeStarterRepaymentToFunders(db, loanId, payPrin) {
    if (payPrin <= 0) return;
    const rows = db.prepare('SELECT id, share_amount, repaid_share FROM bank_starter_funders WHERE loan_id = ? AND share_amount > repaid_share ORDER BY (share_amount - repaid_share) DESC, id ASC').all(loanId);
    const totalRem = rows.reduce((s, r) => s + (r.share_amount - r.repaid_share), 0);
    if (!rows.length || totalRem <= 0) return;
    const alloc = rows.map(r => {
      const rem = r.share_amount - r.repaid_share;
      const exact = (payPrin * rem) / totalRem;
      const floor = Math.min(rem, Math.floor(exact));
      return { id: r.id, rem, add: floor, frac: exact - floor };
    });
    let left = Math.min(payPrin, totalRem) - alloc.reduce((s, a) => s + a.add, 0);
    const byFrac = [...alloc].sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < byFrac.length && left > 0; i++) {
      if (byFrac[i].add < byFrac[i].rem) { byFrac[i].add += 1; left -= 1; }
    }
    const upd = db.prepare('UPDATE bank_starter_funders SET repaid_share = repaid_share + ? WHERE id = ?');
    for (const a of alloc) if (a.add > 0) upd.run(a.add, a.id);
  },

  // Otorga el préstamo inicial único por cuenta (100 oro, 0% interés) estrictamente desde el fondo prestable del banco global.
  // Si el banco no tiene liquidez prestable suficiente, NO inventa oro y devuelve { ok: false, reason: 'no_funds' }.
  tryIssueStarterLoan(c, { nowMs = this.realNow() } = {}) {
    const db = this.store.db;
    const amount = BANK_CONFIG.starterLoanAmount;
    return withResourceLock('bank:global-pool', () => {
      const existing = db.prepare('SELECT * FROM bank_starter_loans WHERE account_id = ?').get(c.account);
      if (existing) return { ok: false, reason: 'already_claimed', existing };

      const metrics = this.bankMetrics(nowMs);
      if (metrics.lendable < amount) {
        return { ok: false, reason: 'no_funds', lendable: metrics.lendable, required: amount };
      }

      const opKey = `starter_loan:account:${c.account}`;
      const { replayed, result } = this.withIdempotency(c.id, 'bank:starterLoan', opKey, opId => {
        const again = db.prepare('SELECT * FROM bank_starter_loans WHERE account_id = ?').get(c.account);
        if (again) return { ok: false, reason: 'already_claimed', existing: again };

        const curMetrics = this.bankMetrics(nowMs);
        if (curMetrics.lendable < amount) {
          return { ok: false, reason: 'no_funds', lendable: curMetrics.lendable, required: amount };
        }

        // Asegurar cuenta bancaria personal para que el préstamo inicial quede registrado en su historial
        const acct = db.prepare('SELECT 1 FROM bank_accounts WHERE char_id = ?').get(c.id);
        if (!acct) {
          db.prepare(`INSERT INTO bank_accounts(char_id, account_id, name, demand_bal, pending_interest, last_interest_ms, credit_score, version, created_ms)
            VALUES(?, ?, ?, 0, 0, ?, 10, 1, ?)`).run(c.id, c.account, c.name, nowMs, nowMs);
        }

        const loanId = randomUUID();
        const funders = this._apportionIndirectFunders(db, amount);
        const principalCents = amount * 100;
        const initialInterestCents = Math.round(principalCents * BANK_CONFIG.starterInitialRate);
        const initialDebtCents = principalCents + initialInterestCents;
        const initialInterestCoins = Math.ceil(initialInterestCents / 100);
        const weeklyRate = BANK_CONFIG.starterWeeklyRate;
        const worldNow = Number(this.time) || 0;

        db.prepare(`INSERT INTO bank_loans(
            id, char_id, loan_type, principal, interest_rate, total_interest,
            principal_remaining, interest_remaining, mora_fee, accepted_terms, collateral_parcel,
            start_ms, due_ms, status, installments_paid,
            principal_cents, interest_cents, initial_interest_cents, weekly_rate,
            world_time_start, last_interest_world_time, weeks_processed)
          VALUES(?, ?, 'starter', ?, ?, ?, ?, ?, 0, 1, NULL, ?, 0, 'active', 0, ?, ?, ?, ?, ?, ?, 0)`).run(
          loanId, c.id, amount, BANK_CONFIG.starterInitialRate, initialInterestCoins,
          amount, initialInterestCoins, nowMs,
          principalCents, initialInterestCents, initialInterestCents, weeklyRate,
          worldNow, worldNow,
        );
        db.prepare(`INSERT INTO bank_starter_loans(
            account_id, loan_id, char_id, char_name, principal, repaid_amount, status, created_ms, paid_ms,
            initial_interest_cents, initial_debt_cents, repaid_principal_cents, repaid_interest_cents,
            last_interest_world_time, weeks_processed)
          VALUES(?, ?, ?, ?, ?, 0, 'active', ?, 0, ?, ?, 0, 0, ?, 0)`).run(
          c.account, loanId, c.id, c.name, amount, nowMs,
          initialInterestCents, initialDebtCents, worldNow,
        );
        db.prepare(`INSERT INTO bank_loan_events(
            id, loan_id, char_id, kind, total_cents, principal_cents, interest_cents,
            debt_after_cents, source, week_index, world_time, created_ms, note)
          VALUES(?, ?, ?, 'disburse', ?, ?, ?, ?, 'bank_pool', 0, ?, ?, ?)`).run(
          randomUUID(), loanId, c.id, initialDebtCents, principalCents, initialInterestCents,
          initialDebtCents, worldNow, nowMs,
          `Préstamo inicial otorgado: 100,00 capital + 15,00 interés inicial (15%) = ${fmtGold2(initialDebtCents)} oro`,
        );

        const insFunder = db.prepare(`INSERT INTO bank_starter_funders(id, loan_id, account_id, borrower_char_id, borrower_name, funder_char_id, funder_name, share_amount, repaid_share, created_ms)
          VALUES(?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`);
        for (const f of funders) {
          insFunder.run(randomUUID(), loanId, c.account, c.id, c.name, f.char_id, f.name, f.share, nowMs);
        }

        c.coins = (c.coins ?? 0) + amount;
        c.version = (c.version ?? 0) + 1;
        postJournalEntry(db, {
          opId,
          txType: 'bank_starter_loan_disburse',
          debitAcct: 'bank:pool',
          creditAcct: `player:${c.id}`,
          amount,
          category: 'starter_loan',
          reason: `Préstamo inicial bancario (${c.name} · capital 100, deuda inicial ${fmtGold2(initialDebtCents)})`,
          meta: {
            charId: c.id, accountId: c.account, loanId,
            initialInterestCents, initialDebtCents, weeklyRate,
            funders: funders.map(f => ({ name: f.name, share: f.share })),
          },
          nowMs,
        });
        this.recordGold(c, amount, `Préstamo inicial del Banco Real (100 oro · deuda inicial ${fmtGold2(initialDebtCents)})`);
        this.store.save('characters', c);
        return { ok: true, loanId, amount, initialDebtCents, funders };
      });
      return replayed ? { ok: false, reason: 'already_claimed', replayed: true } : result;
    });
  },

  // Paga intereses reales a un depositante exclusivamente desde bank:revenue (y bank:reserve si hace falta).
  // Si el banco no tiene ingresos suficientes, registra el saldo restante en pending_interest sin crear oro.
  _payBackedInterest(db, charId, owed, reason, opId = null, nowMs = this.realNow()) {
    if (owed <= 0) return { paid: 0, unpaid: 0 };
    let remaining = owed;
    let totalPaid = 0;

    for (const sourceAcct of ['bank:revenue', 'bank:reserve']) {
      if (remaining <= 0) break;
      const avail = getEconomyAccount(db, sourceAcct).balance;
      const take = Math.min(avail, remaining);
      if (take > 0) {
        postJournalEntry(db, {
          opId,
          txType: 'interest_payout',
          debitAcct: sourceAcct,
          creditAcct: 'bank:pool',
          amount: take,
          category: 'depositor_interest',
          reason,
          meta: { charId },
          nowMs,
        });
        totalPaid += take;
        remaining -= take;
      }
    }
    if (totalPaid > 0) {
      db.prepare('UPDATE bank_accounts SET demand_bal = demand_bal + ?, version = version + 1 WHERE char_id = ?')
        .run(totalPaid, charId);
    }
    return { paid: totalPaid, unpaid: remaining };
  },

  // Actualiza mora de préstamos vencidos e intereses de cuentas disponibles por tiempo real transcurrido
  tickBank(nowMs = this.realNow()) {
    const db = this.store.db;
    const demandRate = getBankConfigValue(db, 'demandAnnualRate', BANK_CONFIG.demandAnnualRate);

    runAtomic(db, () => {
      // 1) Préstamos comerciales vencidos -> mora sin quitar casas ni inventarios automáticamente (préstamos iniciales nunca generan mora)
      const overdue = db.prepare("SELECT * FROM bank_loans WHERE status = 'active' AND loan_type != 'starter' AND due_ms > 0 AND due_ms < ?").all(nowMs);
      for (const ln of overdue) {
        const mora = Math.max(1, Math.round(ln.principal_remaining * BANK_CONFIG.moraRate));
        db.prepare("UPDATE bank_loans SET status = 'overdue', mora_fee = mora_fee + ? WHERE id = ?").run(mora, ln.id);
        const lockUntil = nowMs + BANK_CONFIG.defaultLockDays * DAY_MS;
        db.prepare(`UPDATE bank_accounts
          SET credit_score = MAX(0, credit_score - 25), loans_defaulted = loans_defaulted + 1,
              locked_until_ms = MAX(locked_until_ms, ?), version = version + 1
          WHERE char_id = ?`).run(lockUntil, ln.char_id);
      }

      // 1b) Interés compuesto semanal del calendario del mundo (5%) para préstamos iniciales activos
      // Nunca se acredita oro ficticio al banco: solo se registra la deuda devengada del jugador.
      const worldNow = Number(this.time) || 0;
      const starters = db.prepare("SELECT * FROM bank_loans WHERE loan_type = 'starter' AND status = 'active' AND weekly_rate > 0").all();
      const updLoan = db.prepare(`UPDATE bank_loans
        SET interest_cents = ?, interest_remaining = ?, total_interest = ?,
            last_interest_world_time = ?, weeks_processed = ?
        WHERE id = ?`);
      const updStarter = db.prepare(`UPDATE bank_starter_loans
        SET last_interest_world_time = ?, weeks_processed = ?
        WHERE loan_id = ?`);
      const insEvt = db.prepare(`INSERT INTO bank_loan_events(
          id, loan_id, char_id, kind, total_cents, principal_cents, interest_cents,
          debt_after_cents, source, week_index, world_time, created_ms, note)
        VALUES(?, ?, ?, 'weekly_interest', ?, 0, ?, ?, 'world_calendar', ?, ?, ?, ?)`);
      for (const ln of starters) {
        const curDebtCents = (ln.principal_cents || 0) + (ln.interest_cents || 0);
        if (curDebtCents <= 0) continue;
        const lastWT = Number(ln.last_interest_world_time) || 0;
        const elapsed = Math.max(0, worldNow - lastWT);
        const wholeWeeks = Math.floor(elapsed / WORLD_WEEK_SECONDS);
        if (wholeWeeks < 1) continue;
        const { addedTotalCents, history } = compoundStarterWeekly(curDebtCents, wholeWeeks, ln.weekly_rate);
        if (addedTotalCents <= 0) continue;
        const nextIntCents = (ln.interest_cents || 0) + addedTotalCents;
        const nextLastWT = lastWT + wholeWeeks * WORLD_WEEK_SECONDS;
        const baseWeek = ln.weeks_processed || 0;
        const nextWeeks = baseWeek + wholeWeeks;
        const nextTotalIntCoins = Math.ceil(((ln.total_interest || 0) * 100 + addedTotalCents) / 100);
        updLoan.run(nextIntCents, Math.ceil(nextIntCents / 100), nextTotalIntCoins, nextLastWT, nextWeeks, ln.id);
        updStarter.run(nextLastWT, nextWeeks, ln.id);
        for (const h of history) {
          const wk = baseWeek + h.step;
          insEvt.run(
            randomUUID(), ln.id, ln.char_id, h.addedCents, h.addedCents, h.debtAfterCents,
            wk, lastWT + h.step * WORLD_WEEK_SECONDS, nowMs,
            `Interés compuesto semanal (+${Math.round(ln.weekly_rate * 100)}% · semana ${wk} del mundo): +${fmtGold2(h.addedCents)} oro`,
          );
        }
      }

      // 2) Intereses por tiempo real en cuentas disponibles (financiados solo con ingresos reales del banco)
      const accts = db.prepare('SELECT * FROM bank_accounts WHERE demand_bal > 0 OR pending_interest > 0').all();
      for (const a of accts) {
        const elapsed = Math.max(0, nowMs - (a.last_interest_ms || nowMs));
        const earned = calcProratedInterest(a.demand_bal, demandRate, elapsed);
        const totalOwed = (a.pending_interest ?? 0) + earned;
        if (earned > 0 || (a.pending_interest > 0 && (getEconomyAccount(db, 'bank:revenue').balance > 0 || getEconomyAccount(db, 'bank:reserve').balance > 0))) {
          const { paid, unpaid } = this._payBackedInterest(
            db, a.char_id, totalOwed, `Interés de ahorro respaldado (${a.name})`, null, nowMs,
          );
          db.prepare('UPDATE bank_accounts SET pending_interest = ?, last_interest_ms = ?, version = version + 1 WHERE char_id = ?')
            .run(unpaid, earned > 0 ? nowMs : a.last_interest_ms, a.char_id);
          if (paid > 0) {
            const os = this.online.get(a.char_id);
            if (os) this.note(os, `🏦 El Banco Real acreditó +${paid} oro de interés en tu cuenta`);
          }
        }
      }
    });
  },

  _checkBankProximity(c) {
    const banker = this.npcRuntime?.get('npc_banquero');
    if (banker && Math.hypot(c.x - banker.x, c.z - banker.z) > 7.5) {
      fail('Acercate al mostrador de Don Aurelio dentro del Banco Real');
    }
  },

  sendBankPanel(sess, activeTab = 'cuenta') {
    const c = sess.c;
    const nowMs = this.realNow();
    this.tickBank(nowMs);
    const db = this.store.db;
    const acct = db.prepare('SELECT * FROM bank_accounts WHERE char_id = ?').get(c.id) ?? null;
    const starterLoanRow = db.prepare('SELECT * FROM bank_starter_loans WHERE account_id = ?').get(c.account) ?? null;
    const starterLoanObj = starterLoanRow ? db.prepare('SELECT * FROM bank_loans WHERE id = ?').get(starterLoanRow.loan_id) : null;
    const starterFunders = starterLoanRow
      ? db.prepare('SELECT funder_name AS name, share_amount AS share, repaid_share AS repaid FROM bank_starter_funders WHERE loan_id = ? ORDER BY share_amount DESC').all(starterLoanRow.loan_id)
      : [];
    const starterEvents = starterLoanRow
      ? db.prepare('SELECT * FROM bank_loan_events WHERE loan_id = ? ORDER BY created_ms DESC, week_index DESC LIMIT 30').all(starterLoanRow.loan_id)
      : [];
    const worldNow = Number(this.time) || 0;
    const starterNextWT = starterLoanObj ? (Number(starterLoanObj.last_interest_world_time) || 0) + WORLD_WEEK_SECONDS : 0;
    const starterDetail = starterLoanRow && starterLoanObj ? {
      ...starterLoanRow,
      principalCents: starterLoanObj.status === 'paid' ? 0 : (starterLoanObj.principal_cents || 0),
      interestCents: starterLoanObj.status === 'paid' ? 0 : (starterLoanObj.interest_cents || 0),
      currentDebtCents: starterLoanObj.status === 'paid' ? 0 : ((starterLoanObj.principal_cents || 0) + (starterLoanObj.interest_cents || 0)),
      initialInterestCents: starterLoanObj.initial_interest_cents ?? starterLoanRow.initial_interest_cents ?? 1500,
      initialDebtCents: starterLoanRow.initial_debt_cents ?? 11500,
      weeklyRate: starterLoanObj.weekly_rate ?? BANK_CONFIG.starterWeeklyRate,
      weeksProcessed: starterLoanObj.weeks_processed ?? 0,
      worldTimeStart: starterLoanObj.world_time_start ?? 0,
      lastInterestWorldTime: starterLoanObj.last_interest_world_time ?? 0,
      nextInterestWorldTime: starterNextWT,
      secondsToNextWeek: starterLoanObj.status === 'active' ? Math.max(0, Math.ceil(starterNextWT - worldNow)) : 0,
      worldTimeNow: worldNow,
      funders: starterFunders,
      events: starterEvents,
    } : null;
    const deposits = acct ? db.prepare('SELECT * FROM bank_deposits WHERE char_id = ? ORDER BY start_ms DESC LIMIT 20').all(c.id) : [];
    const loans = db.prepare(`SELECT * FROM bank_loans
      WHERE char_id = ? OR (loan_type = 'starter' AND id = COALESCE((SELECT loan_id FROM bank_starter_loans WHERE account_id = ?), ''))
      ORDER BY CASE WHEN loan_type = 'starter' THEN 0 ELSE 1 END, start_ms DESC LIMIT 20`).all(c.id, c.account);
    const movements = db.prepare(`SELECT tx_type, debit_acct, credit_acct, amount, category, reason, created_ms
      FROM ledger_entries WHERE debit_acct = ? OR credit_acct = ? OR meta LIKE ?
      ORDER BY created_ms DESC LIMIT 25`).all(`player:${c.id}`, `player:${c.id}`, `%"${c.id}"%`);
    const myFundingRow = db.prepare(`SELECT COALESCE(SUM(share_amount), 0) AS lent,
      COALESCE(SUM(repaid_share), 0) AS repaid, COUNT(DISTINCT loan_id) AS helped
      FROM bank_starter_funders WHERE funder_char_id = ?`).get(c.id);
    const metrics = this.bankMetrics(nowMs);
    const tier = creditTierFor(acct?.credit_score ?? 0);
    const ownedParcels = [...this.store.parcels.values()].filter(p => p.owner === c.id).map(p => p.id);

    const tutAccepted = Boolean(c.tutorial && ['active', 'paused', 'completed'].includes(c.tutorial.status));
    this.send(sess, {
      t: 'panel',
      kind: 'bank',
      tab: activeTab,
      nowMs,
      npc: {
        id: 'npc_banquero',
        name: 'Don Aurelio',
        role: 'Banquero',
        greeting: 'Bienvenido al Banco Real de Isla Primitiva. Cada moneda aquí tiene asiento contable y respaldo real.',
      },
      ai: this.getNpcAiSummary?.('npc_banquero', c.id) ?? null,
      account: acct,
      starterLoan: starterDetail,
      worldTimeNow: worldNow,
      worldWeekSeconds: WORLD_WEEK_SECONDS,
      canClaimStarterLoan: tutAccepted && !starterLoanRow && metrics.lendable >= BANK_CONFIG.starterLoanAmount,
      starterFundMissing: tutAccepted && !starterLoanRow && metrics.lendable < BANK_CONFIG.starterLoanAmount,
      myIndirectFunding: {
        lent: myFundingRow?.lent ?? 0,
        repaid: myFundingRow?.repaid ?? 0,
        helped: myFundingRow?.helped ?? 0,
      },
      tier,
      deposits,
      loans,
      movements,
      metrics,
      ownedParcels,
      plans: {
        terms: Object.values(BANK_CONFIG.termPlans),
        loans: Object.values(BANK_CONFIG.loanPlans),
        moraRate: BANK_CONFIG.moraRate,
        defaultLockDays: BANK_CONFIG.defaultLockDays,
        starterLoanAmount: BANK_CONFIG.starterLoanAmount,
      },
    });
    this.onTutorialEvent?.(c, 'check_bank');
  },

  bankOp(sess, m = {}) {
    const c = sess.c;
    if (!m._skipProximity) this._checkBankProximity(c);
    const op = String(m.op ?? 'open');
    const nowMs = this.realNow();

    if (op === 'open') {
      return this.sendBankPanel(sess, m.tab ?? 'cuenta');
    }

    const db = this.store.db;

    if (op === 'claimStarterLoan') {
      const tutAccepted = Boolean(c.tutorial && ['active', 'paused', 'completed'].includes(c.tutorial.status));
      if (!tutAccepted) {
        fail('El préstamo inicial de 100 oro se otorga únicamente al aceptar el entrenamiento con Maese Aldric en la Plaza Central.');
      }
      const res = this.tryIssueStarterLoan(c, { nowMs });
      if (!res.ok) {
        if (res.reason === 'already_claimed') fail('Tu cuenta ya recibió su único préstamo inicial de 100 monedas de oro');
        fail(`El Banco Real no dispone temporalmente de ${BANK_CONFIG.starterLoanAmount} oro prestables para nuevos jugadores (disponible: ${res.lendable ?? 0} oro). No se crea dinero ficticio.`);
      }
      this.invChanged(c);
      this.note(sess, `🏦 Recibiste el préstamo inicial de ${res.amount} oro del Banco Real (sin intereses, a devolver al fondo global)`);
      return this.sendBankPanel(sess, 'prestamos');
    }

    if (op === 'openAccount') {
      const { replayed } = this.withIdempotency(c.id, 'bank:openAccount', m.opId, () => {
        const exists = db.prepare('SELECT 1 FROM bank_accounts WHERE char_id = ?').get(c.id);
        if (exists) fail('Ya tenés una cuenta abierta en el Banco Real');
        db.prepare(`INSERT INTO bank_accounts(char_id, account_id, name, demand_bal, pending_interest, last_interest_ms, credit_score, version, created_ms)
          VALUES(?, ?, ?, 0, 0, ?, 10, 1, ?)`).run(c.id, c.account, c.name, nowMs, nowMs);
        return { opened: true };
      });
      if (!replayed) this.note(sess, '🏦 Abriste tu cuenta personal en el Banco Real de Isla Primitiva');
      return this.sendBankPanel(sess, 'cuenta');
    }

    if (op === 'deposit') {
      const amount = posInt(m.amount, 'Monto a depositar');
      if (amount < BANK_CONFIG.minDeposit) fail(`El depósito mínimo es ${BANK_CONFIG.minDeposit} oro`);
      const { replayed } = this.withIdempotency(c.id, 'bank:deposit', m.opId, opId => {
        return withResourceLock('bank:global-pool', () => {
          const acct = db.prepare('SELECT * FROM bank_accounts WHERE char_id = ?').get(c.id);
          if (!acct) fail('Primero debés abrir una cuenta bancaria');
          if (c.coins < amount) fail(`No tenés ${amount} monedas de oro en tu inventario (tenés ${c.coins})`);
          c.coins -= amount;
          c.version = (c.version ?? 0) + 1;
          db.prepare('UPDATE bank_accounts SET demand_bal = demand_bal + ?, version = version + 1 WHERE char_id = ?').run(amount, c.id);
          postJournalEntry(db, {
            opId,
            txType: 'bank_deposit',
            debitAcct: `player:${c.id}`,
            creditAcct: 'bank:pool',
            amount,
            category: 'bank_deposit',
            reason: `Depósito bancario de ${c.name}`,
            meta: { charId: c.id },
            nowMs,
          });
          this.recordGold(c, -amount, 'Depósito en Banco Real');
          this.store.save('characters', c);
          return { amount };
        });
      });
      if (!replayed) {
        this.invChanged(c);
        this.recordNpcInteractionEvent?.('npc_banquero', c, {
          kind: 'bank',
          summary: `${c.name} depositó ${amount} oro en el Banco Real`,
          importance: amount >= 200 ? 3 : 2,
          trustDelta: amount >= 200 ? 5 : 2,
          tradeDelta: 1,
          goldSpent: amount,
          worldSummary: amount >= 300 ? `El fondo del Banco Real creció gracias a un importante depósito de ahorristas` : '',
        });
        this.note(sess, `🏦 Depositaste ${amount} monedas de oro en tu cuenta`);
      }
      return this.sendBankPanel(sess, 'cuenta');
    }

    if (op === 'withdraw') {
      const amount = posInt(m.amount, 'Monto a retirar');
      const { replayed } = this.withIdempotency(c.id, 'bank:withdraw', m.opId, opId => {
        return withResourceLock('bank:global-pool', () => {
          this.tickBank(nowMs);
          const acct = db.prepare('SELECT * FROM bank_accounts WHERE char_id = ?').get(c.id);
          if (!acct) fail('No tenés cuenta bancaria');
          if (acct.demand_bal < amount) fail(`Saldo disponible insuficiente (tenés ${acct.demand_bal} oro)`);
          const cashPool = getEconomyAccount(db, 'bank:pool').balance;
          if (cashPool < amount) {
            fail(`Liquidez temporalmente insuficiente en bóveda por préstamos activos (disponible para retirar ahora: ${cashPool} oro)`);
          }
          db.prepare('UPDATE bank_accounts SET demand_bal = demand_bal - ?, version = version + 1 WHERE char_id = ?').run(amount, c.id);
          c.coins += amount;
          c.version = (c.version ?? 0) + 1;
          postJournalEntry(db, {
            opId,
            txType: 'bank_withdraw',
            debitAcct: 'bank:pool',
            creditAcct: `player:${c.id}`,
            amount,
            category: 'bank_withdraw',
            reason: `Retiro bancario de ${c.name}`,
            meta: { charId: c.id },
            nowMs,
          });
          this.recordGold(c, amount, 'Retiro del Banco Real');
          this.store.save('characters', c);
          return { amount };
        });
      });
      if (!replayed) {
        this.invChanged(c);
        this.note(sess, `🏦 Retiraste ${amount} monedas de oro hacia tu inventario`);
      }
      return this.sendBankPanel(sess, 'cuenta');
    }

    if (op === 'createTerm') {
      const amount = posInt(m.amount, 'Monto del plazo fijo');
      const plan = BANK_CONFIG.termPlans[String(m.planId ?? '')];
      if (!plan) fail('Plazo de depósito inválido');
      const { replayed, result } = this.withIdempotency(c.id, 'bank:createTerm', m.opId, () => {
        return withResourceLock('bank:global-pool', () => {
          const acct = db.prepare('SELECT * FROM bank_accounts WHERE char_id = ?').get(c.id);
          if (!acct) fail('Primero abrí una cuenta bancaria');
          if (acct.demand_bal < amount) fail(`Necesitás ${amount} oro en tu cuenta disponible para constituir este plazo fijo`);
          const depId = randomUUID();
          const committed = calcTermInterest(amount, plan.id);
          const maturity = nowMs + plan.days * DAY_MS;
          db.prepare('UPDATE bank_accounts SET demand_bal = demand_bal - ?, version = version + 1 WHERE char_id = ?').run(amount, c.id);
          db.prepare(`INSERT INTO bank_deposits(id, char_id, principal, plan_id, annual_rate, committed_interest, paid_interest, start_ms, maturity_ms, status)
            VALUES(?, ?, ?, ?, ?, ?, 0, ?, ?, 'active')`).run(depId, c.id, amount, plan.id, plan.annualRate, committed, nowMs, maturity);
          return { depId, amount, committed, maturity };
        });
      });
      if (!replayed) {
        this.note(sess, `📜 Plazo fijo constituido: ${amount} oro (${plan.label}, interés est. +${result.committed} oro)`);
      }
      return this.sendBankPanel(sess, 'plazos');
    }

    if (op === 'redeemTerm') {
      const depId = String(m.depositId ?? '');
      const acceptPenalty = Boolean(m.acceptPenalty);
      const { replayed, result } = this.withIdempotency(c.id, 'bank:redeemTerm', m.opId, opId => {
        return withResourceLock('bank:global-pool', () => {
          const dep = db.prepare('SELECT * FROM bank_deposits WHERE id = ? AND char_id = ?').get(depId, c.id);
          if (!dep || dep.status !== 'active') fail('Depósito a plazo no encontrado o ya liquidado');
          const matured = nowMs >= dep.maturity_ms;
          if (!matured) {
            if (!acceptPenalty) fail('Este plazo fijo todavía no venció. Confirmá si aceptás la penalización por rescate anticipado');
            const plan = BANK_CONFIG.termPlans[dep.plan_id] ?? { earlyPenalty: 0.05 };
            const penalty = Math.max(1, Math.floor(dep.principal * plan.earlyPenalty));
            const netPrincipal = Math.max(0, dep.principal - penalty);
            const cashPool = getEconomyAccount(db, 'bank:pool').balance;
            if (cashPool < penalty) fail('No hay liquidez suficiente para liquidar la penalización en este momento');
            postJournalEntry(db, {
              opId,
              txType: 'term_early_penalty',
              debitAcct: 'bank:pool',
              creditAcct: 'bank:reserve',
              amount: penalty,
              category: 'bank_penalty',
              reason: `Penalización por rescate anticipado de plazo fijo (${c.name})`,
              meta: { charId: c.id, depId },
              nowMs,
            });
            db.prepare("UPDATE bank_deposits SET status = 'redeemed_early', paid_interest = 0 WHERE id = ?").run(depId);
            db.prepare('UPDATE bank_accounts SET demand_bal = demand_bal + ?, version = version + 1 WHERE char_id = ?').run(netPrincipal, c.id);
            return { matured: false, netPrincipal, penalty, paidInterest: 0, unpaidInterest: 0 };
          }

          // Vencido: devuelve el capital íntegro a cuenta disponible + paga interés estrictamente respaldado
          db.prepare("UPDATE bank_deposits SET status = 'matured' WHERE id = ?").run(depId);
          db.prepare('UPDATE bank_accounts SET demand_bal = demand_bal + ?, version = version + 1 WHERE char_id = ?').run(dep.principal, c.id);
          const { paid, unpaid } = this._payBackedInterest(
            db, c.id, dep.committed_interest, `Interés de plazo fijo vencido (${dep.plan_id})`, opId, nowMs,
          );
          db.prepare('UPDATE bank_deposits SET paid_interest = ? WHERE id = ?').run(paid, depId);
          if (unpaid > 0) {
            db.prepare('UPDATE bank_accounts SET pending_interest = pending_interest + ? WHERE char_id = ?').run(unpaid, c.id);
          }
          return { matured: true, netPrincipal: dep.principal, penalty: 0, paidInterest: paid, unpaidInterest: unpaid };
        });
      });
      if (!replayed) {
        if (result.matured) {
          const extra = result.unpaidInterest > 0 ? ` (${result.unpaidInterest} oro pendiente hasta que ingresen nuevos intereses de préstamos)` : '';
          this.note(sess, `📜 Plazo fijo vencido: +${result.netPrincipal} capital y +${result.paidInterest} interés respaldado${extra}`);
        } else {
          this.note(sess, `📜 Rescate anticipado: +${result.netPrincipal} oro acreditados (penalización ${result.penalty} oro)`);
        }
      }
      return this.sendBankPanel(sess, 'plazos');
    }

    if (op === 'requestLoan') {
      const amount = posInt(m.amount, 'Monto del préstamo');
      const plan = BANK_CONFIG.loanPlans[String(m.planId ?? 'medio')];
      if (!plan) fail('Modalidad de préstamo inválida');
      if (!m.acceptedTerms) fail('Debés aceptar expresamente las tasas, vencimiento y condiciones de mora antes de recibir el préstamo');
      const collateral = m.collateralParcel ? String(m.collateralParcel) : null;

      const { replayed, result } = this.withIdempotency(c.id, 'bank:requestLoan', m.opId, opId => {
        return withResourceLock('bank:global-pool', () => {
          this.tickBank(nowMs);
          const acct = db.prepare('SELECT * FROM bank_accounts WHERE char_id = ?').get(c.id);
          if (!acct) fail('Debés abrir una cuenta bancaria antes de solicitar un préstamo');
          if ((acct.locked_until_ms ?? 0) > nowMs) fail('Tu crédito está restringido temporalmente por un incumplimiento reciente');
          const activeCount = db.prepare("SELECT COUNT(*) AS n FROM bank_loans WHERE char_id = ? AND loan_type != 'starter' AND status IN ('active', 'overdue')").get(c.id)?.n ?? 0;
          if (activeCount >= BANK_CONFIG.maxActiveLoans) fail('Ya tenés un préstamo comercial activo pendiente de devolución');
          if (amount < BANK_CONFIG.minLoan) fail(`El préstamo mínimo es ${BANK_CONFIG.minLoan} oro`);
          const tier = creditTierFor(acct.credit_score);
          if (amount > tier.maxLoan) fail(`Tu límite crediticio actual (${tier.label}) es de hasta ${tier.maxLoan} oro`);
          if (collateral) {
            const pr = this.store.parcels.get(collateral);
            if (!pr || pr.owner !== c.id) fail('Solo podés ofrecer como garantía una parcela que te pertenezca');
          }

          const metrics = this.bankMetrics(nowMs);
          if (amount > metrics.lendable) {
            fail(`Sin liquidez suficiente para prestar ${amount} oro respetando la reserva mínima obligatoria del ${Math.round(metrics.reserveRatio * 100)}% (disponible para préstamos: ${metrics.lendable} oro)`);
          }

          const loanId = randomUUID();
          const totalInterest = Math.max(1, Math.round(amount * plan.rate));
          const dueMs = nowMs + plan.days * DAY_MS;

          db.prepare(`INSERT INTO bank_loans(id, char_id, principal, interest_rate, total_interest, principal_remaining, interest_remaining, mora_fee, accepted_terms, collateral_parcel, start_ms, due_ms, status, installments_paid)
            VALUES(?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?, 'active', 0)`).run(
            loanId, c.id, amount, plan.rate, totalInterest, amount, totalInterest, collateral, nowMs, dueMs,
          );
          c.coins += amount;
          c.version = (c.version ?? 0) + 1;
          postJournalEntry(db, {
            opId,
            txType: 'bank_loan_disburse',
            debitAcct: 'bank:pool',
            creditAcct: `player:${c.id}`,
            amount,
            category: 'bank_loan',
            reason: `Desembolso de préstamo bancario (${plan.id}) a ${c.name}`,
            meta: { charId: c.id, loanId, totalInterest },
            nowMs,
          });
          this.recordGold(c, amount, `Préstamo del Banco Real (${Math.round(plan.rate * 100)}% interés)`);
          this.store.save('characters', c);
          return { loanId, amount, totalInterest, totalDue: amount + totalInterest, dueMs };
        });
      });
      if (!replayed) {
        this.invChanged(c);
        this.note(sess, `🏦 Préstamo aprobado: recibiste ${result.amount} oro (total a devolver: ${result.totalDue} oro)`);
      }
      return this.sendBankPanel(sess, 'prestamos');
    }

    if (op === 'repayLoan') {
      const loanId = String(m.loanId ?? '');
      const source = m.source === 'bank_account' ? 'bank_account' : 'inventory';
      const payAll = Boolean(m.payAll);
      const amountReq = payAll ? 0 : posInt(m.amount, 'Monto de pago');
      const { replayed, result } = this.withIdempotency(c.id, 'bank:repayLoan', m.opId, opId => {
        return withResourceLock('bank:global-pool', () => {
          this.tickBank(nowMs);
          const ln = db.prepare(`SELECT * FROM bank_loans
            WHERE id = ? AND status IN ('active', 'overdue')
              AND (char_id = ? OR (loan_type = 'starter' AND id = COALESCE((SELECT loan_id FROM bank_starter_loans WHERE account_id = ?), '')))`)
            .get(loanId, c.id, c.account);
          if (!ln) fail('Préstamo activo no encontrado');

          const acct = source === 'bank_account'
            ? db.prepare('SELECT * FROM bank_accounts WHERE char_id = ?').get(c.id)
            : null;
          if (source === 'bank_account' && !acct) fail('No tenés cuenta bancaria abierta para pagar desde saldo bancario');

          const isStarter = ln.loan_type === 'starter';
          const worldNow = Number(this.time) || 0;

          if (isStarter) {
            const prinCents = ln.principal_cents || 0;
            const intCents = ln.interest_cents || 0;
            const debtCents = prinCents + intCents;
            if (debtCents <= 0) fail('Este préstamo ya fue cancelado por completo');

            const maxPayCoins = Math.ceil(debtCents / 100);
            const pay = payAll ? maxPayCoins : amountReq;
            if (pay > maxPayCoins) {
              fail(`El pago (${pay} oro) supera la deuda pendiente (${fmtGold2(debtCents)} oro)`);
            }
            if (source === 'bank_account') {
              if (acct.demand_bal < pay) fail(`Tu cuenta bancaria solo tiene ${acct.demand_bal} oro disponibles (necesitás ${pay})`);
            } else if (c.coins < pay) {
              fail(`Necesitás ${pay} monedas de oro en tu inventario (tenés ${c.coins})`);
            }

            // Imputación estricta y transparente: primero intereses acumulados, luego capital.
            // Una devolución parcial jamás borra intereses ya devengados.
            const fullyPaid = pay === maxPayCoins;
            let payIntCents = 0, payPrinCents = 0, newIntCents = 0, newPrinCents = 0;
            if (fullyPaid) {
              payIntCents = intCents;
              payPrinCents = prinCents;
              newIntCents = 0;
              newPrinCents = 0;
            } else {
              const payCents = pay * 100;
              payIntCents = Math.min(payCents, intCents);
              payPrinCents = Math.min(payCents - payIntCents, prinCents);
              newIntCents = intCents - payIntCents;
              newPrinCents = prinCents - payPrinCents;
            }

            const oldPrinRem = ln.principal_remaining;
            const newPrinRem = newPrinCents > 0 ? Math.ceil(newPrinCents / 100) : 0;
            const prinLedgerCoins = Math.max(0, oldPrinRem - newPrinRem);
            const intLedgerCoins = pay - prinLedgerCoins;
            const newIntRem = newIntCents > 0 ? Math.ceil(newIntCents / 100) : 0;

            if (source === 'bank_account') {
              if (intLedgerCoins > 0 && getEconomyAccount(db, 'bank:pool').balance < intLedgerCoins) {
                fail('Liquidez insuficiente en bóveda para liquidar los intereses desde tu cuenta; podés pagar desde tu inventario');
              }
              db.prepare('UPDATE bank_accounts SET demand_bal = demand_bal - ?, version = version + 1 WHERE char_id = ?').run(pay, c.id);
              if (prinLedgerCoins > 0) {
                // Compensación directa de depósito con capital del préstamo (no altera bank:pool; bankPool + activeLoansPrincipal - totalDeposits = 0)
                postJournalEntry(db, {
                  opId: opId ? `${opId}:prin` : null,
                  txType: 'bank_loan_repay_principal_deposit',
                  debitAcct: `deposit:${c.id}`,
                  creditAcct: `loan_offset:${loanId}`,
                  amount: prinLedgerCoins,
                  category: 'loan_principal_repay',
                  reason: `Amortización de capital de préstamo inicial desde cuenta (${c.name})`,
                  meta: { charId: c.id, loanId, source, payPrinCents },
                  nowMs,
                });
              }
              if (intLedgerCoins > 0) {
                const toRev = Math.floor(intLedgerCoins * BANK_CONFIG.revenueToInterestShare);
                const toRes = intLedgerCoins - toRev;
                if (toRev > 0) {
                  postJournalEntry(db, {
                    opId: opId ? `${opId}:rev` : null,
                    txType: 'bank_loan_repay_interest',
                    debitAcct: 'bank:pool',
                    creditAcct: 'bank:revenue',
                    amount: toRev,
                    category: 'loan_interest_revenue',
                    reason: `Intereses cobrados de préstamo inicial desde cuenta (${c.name})`,
                    meta: { charId: c.id, loanId, source, payIntCents },
                    nowMs,
                  });
                }
                if (toRes > 0) {
                  postJournalEntry(db, {
                    opId: opId ? `${opId}:res` : null,
                    txType: 'bank_loan_repay_reserve',
                    debitAcct: 'bank:pool',
                    creditAcct: 'bank:reserve',
                    amount: toRes,
                    category: 'bank_reserve_build',
                    reason: `Reserva bancaria por intereses de préstamo inicial (${c.name})`,
                    meta: { charId: c.id, loanId, source, payIntCents },
                    nowMs,
                  });
                }
              }
            } else {
              c.coins -= pay;
              c.version = (c.version ?? 0) + 1;
              if (prinLedgerCoins > 0) {
                postJournalEntry(db, {
                  opId: opId ? `${opId}:prin` : null,
                  txType: 'bank_loan_repay_principal',
                  debitAcct: `player:${c.id}`,
                  creditAcct: 'bank:pool',
                  amount: prinLedgerCoins,
                  category: 'loan_principal_repay',
                  reason: `Devolución de capital de préstamo inicial (${c.name})`,
                  meta: { charId: c.id, loanId, source, payPrinCents },
                  nowMs,
                });
              }
              if (intLedgerCoins > 0) {
                const toRev = Math.floor(intLedgerCoins * BANK_CONFIG.revenueToInterestShare);
                const toRes = intLedgerCoins - toRev;
                if (toRev > 0) {
                  postJournalEntry(db, {
                    opId: opId ? `${opId}:rev` : null,
                    txType: 'bank_loan_repay_interest',
                    debitAcct: `player:${c.id}`,
                    creditAcct: 'bank:revenue',
                    amount: toRev,
                    category: 'loan_interest_revenue',
                    reason: `Intereses cobrados de préstamo inicial (${c.name})`,
                    meta: { charId: c.id, loanId, source, payIntCents },
                    nowMs,
                  });
                }
                if (toRes > 0) {
                  postJournalEntry(db, {
                    opId: opId ? `${opId}:res` : null,
                    txType: 'bank_loan_repay_reserve',
                    debitAcct: `player:${c.id}`,
                    creditAcct: 'bank:reserve',
                    amount: toRes,
                    category: 'bank_reserve_build',
                    reason: `Reserva bancaria por intereses de préstamo inicial (${c.name})`,
                    meta: { charId: c.id, loanId, source, payIntCents },
                    nowMs,
                  });
                }
              }
            }

            db.prepare(`UPDATE bank_loans
              SET principal_cents = ?, interest_cents = ?, principal_remaining = ?, interest_remaining = ?,
                  mora_fee = 0, status = ?, installments_paid = installments_paid + 1
              WHERE id = ?`).run(newPrinCents, newIntCents, newPrinRem, newIntRem, fullyPaid ? 'paid' : 'active', loanId);

            db.prepare(`UPDATE bank_starter_loans
              SET repaid_amount = repaid_amount + ?,
                  repaid_principal_cents = repaid_principal_cents + ?,
                  repaid_interest_cents = repaid_interest_cents + ?,
                  status = ?,
                  paid_ms = CASE WHEN ? THEN ? ELSE paid_ms END
              WHERE loan_id = ?`).run(
              prinLedgerCoins, payPrinCents, payIntCents,
              fullyPaid ? 'paid' : 'active', fullyPaid ? 1 : 0, nowMs, loanId,
            );
            this._distributeStarterRepaymentToFunders(db, loanId, prinLedgerCoins);

            const debtAfterCents = newPrinCents + newIntCents;
            db.prepare(`INSERT INTO bank_loan_events(
                id, loan_id, char_id, kind, total_cents, principal_cents, interest_cents,
                debt_after_cents, source, week_index, world_time, created_ms, note)
              VALUES(?, ?, ?, 'payment', ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
              randomUUID(), loanId, c.id, pay * 100, payPrinCents, payIntCents,
              debtAfterCents, source, ln.weeks_processed || 0, worldNow, nowMs,
              `${fullyPaid ? 'Cancelación total' : 'Devolución parcial'} (${source === 'bank_account' ? 'cuenta bancaria' : 'inventario'}): ${pay} oro (interés ${fmtGold2(payIntCents)} + capital ${fmtGold2(payPrinCents)})`,
            );

            if (fullyPaid) {
              db.prepare('UPDATE bank_accounts SET credit_score = credit_score + 10, loans_repaid = loans_repaid + 1, version = version + 1 WHERE char_id = ?')
                .run(ln.char_id);
            }
            const payLabel = fullyPaid
              ? `Cancelación total préstamo inicial (${source === 'bank_account' ? 'cuenta' : 'inventario'})`
              : `Pago parcial préstamo inicial (int ${fmtGold2(payIntCents)} + cap ${fmtGold2(payPrinCents)})`;
            if (source === 'inventory') this.recordGold(c, -pay, payLabel);
            this.store.save('characters', c);
            return {
              pay, payPrin: prinLedgerCoins, payInt: intLedgerCoins, payMora: 0,
              payPrinCents, payIntCents, debtAfterCents, fullyPaid, isStarter: true,
              remaining: Math.ceil(debtAfterCents / 100),
            };
          }

          // Préstamos comerciales existentes (comportamiento preservado + soporte de source y tope sin sobrepago)
          const totalLeft = ln.mora_fee + ln.interest_remaining + ln.principal_remaining;
          const pay = payAll ? totalLeft : amountReq;
          if (pay > totalLeft) fail(`El pago (${pay} oro) supera la deuda pendiente (${totalLeft} oro)`);
          if (source === 'bank_account') {
            if (acct.demand_bal < pay) fail(`Tu cuenta bancaria solo tiene ${acct.demand_bal} oro disponibles`);
          } else if (c.coins < pay) {
            fail(`Necesitás ${pay} monedas de oro en tu inventario (tenés ${c.coins})`);
          }

          let left = pay;
          const payMora = Math.min(left, ln.mora_fee); left -= payMora;
          const payInt = Math.min(left, ln.interest_remaining); left -= payInt;
          const payPrin = Math.min(left, ln.principal_remaining); left -= payPrin;
          const incomeTotal = payInt + payMora;

          if (source === 'bank_account') {
            if (incomeTotal > 0 && getEconomyAccount(db, 'bank:pool').balance < incomeTotal) {
              fail('Liquidez insuficiente en bóveda para liquidar intereses desde tu cuenta; podés pagar desde tu inventario');
            }
            db.prepare('UPDATE bank_accounts SET demand_bal = demand_bal - ?, version = version + 1 WHERE char_id = ?').run(pay, c.id);
            if (payPrin > 0) {
              postJournalEntry(db, {
                opId: opId ? `${opId}:prin` : null,
                txType: 'bank_loan_repay_principal_deposit',
                debitAcct: `deposit:${c.id}`,
                creditAcct: `loan_offset:${loanId}`,
                amount: payPrin,
                category: 'loan_principal_repay',
                reason: `Devolución de capital de préstamo desde cuenta (${c.name})`,
                meta: { charId: c.id, loanId, source },
                nowMs,
              });
            }
            if (incomeTotal > 0) {
              const toRev = Math.floor(incomeTotal * BANK_CONFIG.revenueToInterestShare);
              const toRes = incomeTotal - toRev;
              if (toRev > 0) postJournalEntry(db, { opId: opId ? `${opId}:rev` : null, txType: 'bank_loan_repay_interest', debitAcct: 'bank:pool', creditAcct: 'bank:revenue', amount: toRev, category: 'loan_interest_revenue', reason: `Intereses cobrados de préstamo (${c.name})`, meta: { charId: c.id, loanId, source }, nowMs });
              if (toRes > 0) postJournalEntry(db, { opId: opId ? `${opId}:res` : null, txType: 'bank_loan_repay_reserve', debitAcct: 'bank:pool', creditAcct: 'bank:reserve', amount: toRes, category: 'bank_reserve_build', reason: `Reserva bancaria de préstamo (${c.name})`, meta: { charId: c.id, loanId, source }, nowMs });
            }
          } else {
            c.coins -= pay;
            c.version = (c.version ?? 0) + 1;
            if (payPrin > 0) {
              postJournalEntry(db, {
                opId: opId ? `${opId}:prin` : null,
                txType: 'bank_loan_repay_principal',
                debitAcct: `player:${c.id}`,
                creditAcct: 'bank:pool',
                amount: payPrin,
                category: 'loan_principal_repay',
                reason: `Devolución de capital de préstamo (${c.name})`,
                meta: { charId: c.id, loanId },
                nowMs,
              });
            }
            if (incomeTotal > 0) {
              const toRev = Math.floor(incomeTotal * BANK_CONFIG.revenueToInterestShare);
              const toRes = incomeTotal - toRev;
              if (toRev > 0) {
                postJournalEntry(db, {
                  opId: opId ? `${opId}:rev` : null,
                  txType: 'bank_loan_repay_interest',
                  debitAcct: `player:${c.id}`,
                  creditAcct: 'bank:revenue',
                  amount: toRev,
                  category: 'loan_interest_revenue',
                  reason: `Intereses cobrados de préstamo (${c.name})`,
                  meta: { charId: c.id, loanId },
                  nowMs,
                });
              }
              if (toRes > 0) {
                postJournalEntry(db, {
                  opId: opId ? `${opId}:res` : null,
                  txType: 'bank_loan_repay_reserve',
                  debitAcct: `player:${c.id}`,
                  creditAcct: 'bank:reserve',
                  amount: toRes,
                  category: 'bank_reserve_build',
                  reason: `Reserva bancaria de préstamo (${c.name})`,
                  meta: { charId: c.id, loanId },
                  nowMs,
                });
              }
            }
          }

          const newMora = ln.mora_fee - payMora;
          const newInt = ln.interest_remaining - payInt;
          const newPrin = ln.principal_remaining - payPrin;
          const fullyPaid = newMora === 0 && newInt === 0 && newPrin === 0;
          const nextStatus = fullyPaid ? 'paid' : ln.status;

          db.prepare(`UPDATE bank_loans
            SET mora_fee = ?, interest_remaining = ?, principal_remaining = ?, status = ?, installments_paid = installments_paid + 1
            WHERE id = ?`).run(newMora, newInt, newPrin, nextStatus, loanId);

          if (fullyPaid) {
            const bonus = ln.status === 'overdue' ? 5 : 15;
            db.prepare('UPDATE bank_accounts SET credit_score = credit_score + ?, loans_repaid = loans_repaid + 1, version = version + 1 WHERE char_id = ?')
              .run(bonus, ln.char_id);
          }

          const payLabel = fullyPaid ? 'Cancelación total de préstamo bancario' : 'Pago de cuota de préstamo bancario';
          if (source === 'inventory') this.recordGold(c, -pay, payLabel);
          this.store.save('characters', c);
          return { pay, payPrin, payInt, payMora, fullyPaid, isStarter: false, remaining: newMora + newInt + newPrin };
        });
      });
      if (!replayed) {
        this.invChanged(c);
        this.recordNpcInteractionEvent?.('npc_banquero', c, {
          kind: 'bank',
          summary: result.fullyPaid ? `${c.name} saldó completamente su préstamo bancario (${result.pay} oro)` : `${c.name} devolvió ${result.pay} oro de su préstamo`,
          importance: result.fullyPaid ? 4 : 2,
          trustDelta: result.fullyPaid ? 8 : 3,
          favorDelta: result.fullyPaid ? 1 : 0,
        });
        this.note(sess, result.fullyPaid
          ? `Préstamo cancelado por completo (${result.pay} oro). Mejoró tu historial crediticio.`
          : `Pagaste ${result.pay} oro de tu préstamo (saldo pendiente: ${result.isStarter ? fmtGold2(result.debtAfterCents) : result.remaining} oro)`);
      }
      return this.sendBankPanel(sess, 'prestamos');
    }

    fail('Operación bancaria inválida');
  },

  // Configuración administrativa auditada (nunca imprime oro oculto)
  adminSetBankConfig(adminId, key, value, reason) {
    if (!['reserveRatio', 'demandAnnualRate'].includes(key)) fail('Parámetro bancario no configurable');
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0 || num > 0.95) fail('Valor fuera de rango seguro');
    setBankConfigValue(this.store.db, key, num);
    this.recordAdminAudit(adminId, `bank_config:${key}`, 0, reason || `Cambio de ${key} a ${num}`, { key, value: num });
    return { ok: true, key, value: num };
  },
};
