// Pruebas integrales del Sistema de Inicio del Jugador, Tutorial Opcional (10 Misiones),
// Préstamo Inicial Compuesto (15% + 5% semanal del mundo), Economía y Terrenos.
// Crece progresivamente por bloques (Bloque A → A2 → B → C → D → E).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, Store } from '../server/db.js';
import { Game } from '../server/game.js';
import { CITY_NPCS } from '../shared/npcs.js';
import { GUIDE_DIALOGUE, TUTORIAL_MISSIONS } from '../shared/tutorial.js';
import { WORLD_WEEK_SECONDS, fmtGold2 } from '../shared/bank.js';
import { height, sectorNodes, SPAWN, TOWN_R } from '../shared/world.js';
import { issueHandoff, consumeHandoff } from '../server/region-handoff.js';

let passed = 0;
function ok(cond, label) {
  assert.equal(Boolean(cond), true, label);
  passed++;
  console.log(`  ✔ [${String(passed).padStart(2, '0')}] ${label}`);
}

const sock = () => ({
  readyState: 1,
  log: [],
  send(s) { this.log.push(JSON.parse(s)); },
  close() { this.readyState = 3; },
});
const putAt = (c, x, z) => { c.x = x; c.z = z; c.y = height(x, z); };

function assertAudit(g, stepLabel) {
  const a = g.auditEconomy();
  assert.equal(a.ok, true, `Auditoría falló tras [${stepLabel}]: diff=${a.diff}, bankDiff=${a.bankBalanceDiff}`);
  assert.equal(a.diff, 0, `Desbalance de oro global tras [${stepLabel}]`);
  assert.equal(a.bankBalanceDiff, 0, `Desbalance contable del banco tras [${stepLabel}]`);
  return a;
}

const dir = mkdtempSync(join(tmpdir(), 'ps1-tut-'));
const dbPath = join(dir, 'world_tut.db');
const dbPathA2 = join(dir, 'world_a2.db');

console.log('=== BLOQUE A: Plaza Inicial, Maese Aldric y Préstamo Inicial Vinculado al Tutorial ===');
try {
  const db = openDb(dbPath);
  const store = new Store(db);
  const g = new Game(store, { noAnimals: true, fixedClock: true });

  // A1. Definición de Maese Aldric y las 10 misiones declarativas
  const guideDef = CITY_NPCS.find(n => n.id === 'npc_guia');
  const guideRt = g.npcRuntime.get('npc_guia');
  ok(Boolean(guideDef && guideDef.isGuide && guideRt && TUTORIAL_MISSIONS.length === 10 && GUIDE_DIALOGUE.welcome.includes('préstamo inicial')),
    'Maese Aldric existe en Plaza Central y las 10 misiones opcionales están definidas');

  // A2. Dos jugadores simultáneos nacen en la Plaza Central cerca de Maese Aldric con 0 oro y sin deuda
  const p1 = g.createCharacter(10, 'ColonoUno', '#336699', 'carpinteria');
  const p2 = g.createCharacter(11, 'ColonoDos', '#884433', 'herreria');
  const dist1 = Math.hypot(p1.x - guideRt.x, p1.z - guideRt.z);
  const dist2 = Math.hypot(p2.x - guideRt.x, p2.z - guideRt.z);
  ok(p1.coins === 0 && p2.coins === 0 && dist1 < 7.5 && dist2 < 7.5 && Math.hypot(p1.x, p1.z) < 12,
    `Jugadores nuevos aparecen en zona segura de la Plaza junto a Maese Aldric (dist=${dist1.toFixed(1)}m) con 0 oro`);

  const s1 = g.join(sock(), 10, p1.id);
  const s2 = g.join(sock(), 11, p2.id);

  // A3. Falta de liquidez en el banco: aceptar tutorial con banco vacío NO crea oro ficticio
  const initialSupply = assertAudit(g, 'estado inicial').actualTotal;
  const pEmpty = g.createCharacter(12, 'SinFondos', '#557744', 'agricultura');
  const sEmpty = g.join(sock(), 12, pEmpty.id);
  g.tutorialOp(sEmpty, { op: 'accept' });
  const audEmpty = assertAudit(g, 'banco vacio');
  ok(pEmpty.coins === 0 && pEmpty.tutorial.status === 'active' && pEmpty.tutorial.step === 1 &&
     pEmpty.tutorial.starterLoanStatus === 'no_funds' && audEmpty.actualTotal === initialSupply,
    'Con el banco sin liquidez, aceptar tutorial inicia Misión 1 con 0 oro sin crear dinero artificial (diff = 0)');

  // A4. Fondeo legítimo del Banco Real por un jugador ahorrista veterano (500 oro -> prestable >= 350 oro)
  const vet = g.createCharacter(99, 'AhorristaVet', '#224466', 'mineria');
  vet.coins = 500;
  g.ledgerMint(vet, 500, 'Oro minado y acuñado por ahorrista veterano');
  store.save('characters', vet);
  const sVet = g.join(sock(), 99, vet.id);
  putAt(vet, 4, 38);
  g.bankOp(sVet, { op: 'openAccount', opId: 'vet_open' });
  g.bankOp(sVet, { op: 'deposit', amount: 500, opId: 'vet_dep' });
  const supplyAfterVet = assertAudit(g, 'deposito veterano').actualTotal;
  const poolBefore = g.bankMetrics().cashPool;
  ok(supplyAfterVet === initialSupply + 500 && poolBefore === 500 && g.bankMetrics().lendable === 350,
    'Depósito real del ahorrista alimenta el fondo común del banco (500 oro, prestable 350 respetando reserva 30%)');

  // A5. Dos jugadores simultáneos: P2 rechaza ("Ahora no, quiero explorar") -> 0 oro y 0 deuda, y NO puede saltearse a Aldric en el banco
  g.tutorialOp(s2, { op: 'decline' });
  putAt(p2, 4, 38);
  assert.throws(() => g.bankOp(s2, { op: 'claimStarterLoan' }), /Maese Aldric/i);
  putAt(p2, guideRt.x - 1.5, guideRt.z);
  ok(p2.coins === 0 && p2.tutorial.status === 'declined' && g.bankMetrics().cashPool === poolBefore,
    'Jugador 2 declina el tutorial: 0 oro, 0 deuda, exploración libre y bloqueo de reclamo directo en el banco');

  // A6. Jugador 1 abre el panel con Maese Aldric y acepta -> recibe 100 oro (deuda inicial 115,00)
  s1.ws.log.length = 0;
  g.npcOp(s1, { op: 'open', id: 'npc_guia' });
  const guidePanel = s1.ws.log.find(m => m.t === 'panel' && m.kind === 'guide');
  assert.ok(guidePanel && guidePanel.npc.name === 'Maese Aldric' && guidePanel.tutorial.status === 'unoffered');
  g.tutorialOp(s1, { op: 'accept' });
  const loanRow1 = db.prepare('SELECT * FROM bank_starter_loans WHERE account_id = ?').get(10);
  const bankLoan1 = db.prepare('SELECT * FROM bank_loans WHERE id = ?').get(loanRow1.loan_id);
  const audP1 = assertAudit(g, 'P1 acepta tutorial');
  ok(p1.coins === 100 && g.bankMetrics().cashPool === poolBefore - 100 && audP1.actualTotal === supplyAfterVet &&
     p1.tutorial.status === 'active' && p1.tutorial.step === 1 &&
     bankLoan1.interest_rate === 0.15 && bankLoan1.principal_cents === 10000 && bankLoan1.interest_cents === 1500,
    'Jugador 1 acepta el tutorial y recibe 100 oro del fondo real con deuda inicial 115,00 (diff = 0)');

  // A7. Anti-duplicación estricta: pausar, retomar, re-aceptar, 2.º personaje misma cuenta y traspaso regional NO entregan oro extra
  g.tutorialOp(s1, { op: 'pause' });
  assert.equal(p1.tutorial.status, 'paused');
  g.tutorialOp(s1, { op: 'resume' });
  assert.equal(p1.tutorial.status, 'active');
  g.tutorialOp(s1, { op: 'accept' });
  const p1Alt = g.createCharacter(10, 'ColonoUnoAlt', '#223344', 'caza');
  const s1Alt = g.join(sock(), 10, p1Alt.id);
  g.tutorialOp(s1Alt, { op: 'accept' });
  const ho1 = issueHandoff(db, store, p1, 'ne');
  const h1 = consumeHandoff(db, store, ho1.token, 'ne');
  assertAudit(g, 'anti duplicacion P1');
  ok(p1.coins === 100 && p1Alt.coins === 0 && g.bankMetrics().cashPool === poolBefore - 100 && h1?.starterClaimed === true,
    'Anti-duplicación: pausar/retomar/re-aceptar, 2.º personaje de la misma cuenta y traspaso regional nunca duplican los 100 oro');

  // A8. Jugador 2 vuelve con Maese Aldric y cambia de opinión (acepta) + Jugador SinFondos reclama su préstamo pendiente
  g.tutorialOp(s2, { op: 'accept' });
  g.tutorialOp(sEmpty, { op: 'claimPendingLoan' });
  const audAll = assertAudit(g, 'P2 acepta y SinFondos reclama');
  ok(p2.coins === 100 && pEmpty.coins === 100 && g.bankMetrics().cashPool === poolBefore - 300 && audAll.actualTotal === supplyAfterVet,
    'Jugador 2 puede aceptar luego y quien inició sin liquidez reclama sus 100 oro cuando hay fondos (pool -300, diff = 0)');

  // A9. Desconexión y reinicio completo del servidor: estado del tutorial, monedas y deuda inicial persisten intactos
  g.leave(s1);
  g.leave(s2);
  g.leave(sEmpty);
  g.persist();
  db.close();

  const db2 = openDb(dbPath);
  const store2 = new Store(db2);
  const g2 = new Game(store2, { noAnimals: true, fixedClock: true });
  const p1R = store2.characters.get(p1.id);
  const p2R = store2.characters.get(p2.id);
  const pEmptyR = store2.characters.get(pEmpty.id);
  const audRestart = assertAudit(g2, 'post reinicio bloque A');
  const loansCount = db2.prepare('SELECT COUNT(*) AS n FROM bank_starter_loans').get().n;
  ok(p1R.coins === 100 && p1R.tutorial.status === 'active' && p1R.tutorial.step === 1 &&
     p2R.coins === 100 && p2R.tutorial.status === 'active' &&
     pEmptyR.coins === 100 && pEmptyR.tutorial.starterLoanStatus === 'granted' &&
     loansCount === 3 && audRestart.actualTotal === supplyAfterVet,
    'Persistencia tras desconexión y reinicio: tutorial, 3 préstamos iniciales y saldo global idénticos (diff = 0)');
  db2.close();

  // =========================================================================
  // BLOQUE A2: Las 13 Pruebas Obligatorias del Préstamo Inicial (15% + 5% semanal compuesto)
  // =========================================================================
  console.log('\n=== BLOQUE A2: Préstamo Inicial 15% + 5% Compuesto Semanal del Calendario del Mundo ===');
  const dbA = openDb(dbPathA2);
  const stA = new Store(dbA);
  const ga = new Game(stA, { noAnimals: true, fixedClock: true });

  // Fondear el Banco Real legítimamente con 1000 oro (prestable 700 oro)
  const saver = ga.createCharacter(500, 'FondoReal', '#224466', 'mineria');
  saver.coins = 1000;
  ga.ledgerMint(saver, 1000, 'Oro real minado y depositado por ahorrista fundador');
  stA.save('characters', saver);
  const sSaver = ga.join(sock(), 500, saver.id);
  putAt(saver, 4, 38);
  ga.bankOp(sSaver, { op: 'openAccount', opId: 'a2_sav_open' });
  ga.bankOp(sSaver, { op: 'deposit', amount: 1000, opId: 'a2_sav_dep' });
  const worldSupplyA2 = assertAudit(ga, 'A2 fondo inicial').actualTotal;

  const getLoan = acc => {
    const r = dbA.prepare('SELECT loan_id FROM bank_starter_loans WHERE account_id = ?').get(acc);
    return r ? dbA.prepare('SELECT * FROM bank_loans WHERE id = ?').get(r.loan_id) : null;
  };
  const debtOf = ln => (ln.principal_cents || 0) + (ln.interest_cents || 0);

  // Prueba 1 y 2: Aceptar tutorial -> recibe exactamente 100 monedas y deuda inicial de 115,00
  const j1 = ga.createCharacter(501, 'DeudorUno', '#335577', 'carpinteria');
  const sJ1 = ga.join(sock(), 501, j1.id);
  ga.tutorialOp(sJ1, { op: 'accept' });
  let ln1 = getLoan(501);
  ok(j1.coins === 100 && ga.bankMetrics().cashPool === 900 && assertAudit(ga, 'A2 prueba 1').actualTotal === worldSupplyA2,
    '[A2-01] Aceptar el tutorial acredita exactamente 100 monedas desde bank:pool (0 oro creado)');
  ok(ln1.principal_cents === 10000 && ln1.interest_cents === 1500 && fmtGold2(debtOf(ln1)) === '115,00',
    '[A2-02] Deuda inicial exacta de 115,00 (100,00 capital + 15,00 interés inicial 15%)');

  // Prueba 3 y 4: Simular 1, 2, 3 y 4 semanas completas del calendario del mundo -> 120,75 / 126,79 / 133,13 / 139,79
  ga.time += WORLD_WEEK_SECONDS;
  ga.tickBank();
  ln1 = getLoan(501);
  ok(debtOf(ln1) === 12075 && fmtGold2(debtOf(ln1)) === '120,75' && ln1.weeks_processed === 1 && assertAudit(ga, 'A2 sem 1').actualTotal === worldSupplyA2,
    '[A2-03] Tras 1 semana del calendario del mundo: deuda exacta 120,75 (sin acreditar oro ficticio al banco)');

  ga.time += WORLD_WEEK_SECONDS;
  ga.tickBank();
  ln1 = getLoan(501);
  assert.equal(fmtGold2(debtOf(ln1)), '126,79', 'Semana 2 debe ser exactamente 126,79');

  ga.time += WORLD_WEEK_SECONDS;
  ga.tickBank();
  ln1 = getLoan(501);
  assert.equal(fmtGold2(debtOf(ln1)), '133,13', 'Semana 3 debe ser exactamente 133,13');

  ga.time += WORLD_WEEK_SECONDS;
  ga.tickBank();
  ln1 = getLoan(501);
  ok(debtOf(ln1) === 13979 && fmtGold2(debtOf(ln1)) === '139,79' && ln1.weeks_processed === 4 && assertAudit(ga, 'A2 sem 4').actualTotal === worldSupplyA2,
    '[A2-04] Evolución exacta verificada: 115,00 → 120,75 → 126,79 → 133,13 → 139,79 (4 semanas)');

  // Prueba 5 y 6: Desconectar al jugador, avanzar 1 semana offline (y reiniciar servidor), reconectar sin duplicar intereses
  ga.leave(sJ1);
  ga.time += WORLD_WEEK_SECONDS; // Semana 5 offline: round(13979 * 1.05) = 14678 (146,78)
  ga.persist();
  dbA.close();

  const dbA2 = openDb(dbPathA2);
  const stA2 = new Store(dbA2);
  const ga2 = new Game(stA2, { noAnimals: true, fixedClock: true });
  const getLoan2 = acc => {
    const r = dbA2.prepare('SELECT loan_id FROM bank_starter_loans WHERE account_id = ?').get(acc);
    return r ? dbA2.prepare('SELECT * FROM bank_loans WHERE id = ?').get(r.loan_id) : null;
  };
  let ln1After = getLoan2(501);
  ok(debtOf(ln1After) === 14678 && fmtGold2(debtOf(ln1After)) === '146,78' && ln1After.weeks_processed === 5,
    '[A2-05] Desconectado y tras reinicio del servidor, la deuda evoluciona por calendario del mundo a 146,78');

  const sJ1Re = ga2.join(sock(), 501, j1.id);
  const j1Live = sJ1Re.c;
  putAt(j1Live, 4, 38);
  // Llamar tickBank y open varias veces en la misma semana -> NUNCA cobra dos veces la misma semana
  for (let i = 0; i < 5; i++) { ga2.tickBank(); ga2.bankOp(sJ1Re, { op: 'open', tab: 'prestamos' }); }
  ln1After = getLoan2(501);
  ok(debtOf(ln1After) === 14678 && ln1After.weeks_processed === 5,
    '[A2-06] Al reconectar y consultar repetidas veces en la misma semana no se duplican intereses');

  // Prueba 7 y 8: Devolución parcial (imputa intereses primero y luego capital; rechaza sobrepago; siguiente semana calcula 5% sobre el saldo restante)
  // Deuda actual = 146,78 (capital 100,00 + intereses 46,78).
  // J1 paga 60 oro desde inventario -> 46,78 a intereses (quedan 0,00) + 13,22 a capital (quedan 86,78)!
  assert.throws(() => ga2.bankOp(sJ1Re, { op: 'repayLoan', loanId: ln1After.id, amount: 200, opId: 'overpay_rej' }), /supera la deuda/i);
  ga2.bankOp(sJ1Re, { op: 'repayLoan', loanId: ln1After.id, amount: 60, source: 'inventory', opId: 'part_inv_1' });
  ln1After = getLoan2(501);
  const stRowMid = dbA2.prepare('SELECT * FROM bank_starter_loans WHERE account_id = ?').get(501);
  const audPart = assertAudit(ga2, 'A2 pago parcial inventario');
  ok(ln1After.interest_cents === 0 && ln1After.principal_cents === 8678 && debtOf(ln1After) === 8678 &&
     stRowMid.repaid_interest_cents === 4678 && stRowMid.repaid_principal_cents === 1322 &&
     j1Live.coins === 40 && audPart.actualTotal === worldSupplyA2,
    '[A2-07] Devolución parcial de 60 oro imputa 46,78 a interés y 13,22 a capital (saldo 86,78; sobrepago rechazado; diff = 0)');

  // Avanzar 1 semana tras pago parcial -> 5% se calcula sobre 86,78: round(8678 * 1.05) = 9112 (91,12)
  ga2.time += WORLD_WEEK_SECONDS;
  ga2.tickBank();
  ln1After = getLoan2(501);
  ok(debtOf(ln1After) === 9112 && fmtGold2(debtOf(ln1After)) === '91,12' && ln1After.interest_cents === 434 && ln1After.principal_cents === 8678,
    '[A2-08] Tras pago parcial, el 5% de la semana siguiente se calcula sobre el saldo restante (86,78 → 91,12)');

  // Prueba 9: Cancelar completamente el préstamo (probando también pago desde CUENTA BANCARIA) y verificar que NO genera más intereses
  j1Live.coins += 120;
  ga2.ledgerMint(j1Live, 120, 'Oro trabajado por DeudorUno para saldar préstamo');
  stA2.save('characters', j1Live);
  const supplyAfterWork = assertAudit(ga2, 'A2 trabajo J1').actualTotal;
  // Deposita 120 en cuenta bancaria y cancela la deuda (91,12 -> 92 monedas) directamente desde cuenta bancaria!
  ga2.bankOp(sJ1Re, { op: 'deposit', amount: 120, opId: 'j1_dep_for_payoff' });
  ga2.bankOp(sJ1Re, { op: 'repayLoan', loanId: ln1After.id, payAll: true, source: 'bank_account', opId: 'j1_payoff_bank' });
  ln1After = getLoan2(501);
  const j1AcctAfter = dbA2.prepare('SELECT demand_bal FROM bank_accounts WHERE char_id = ?').get(j1Live.id);
  // Avanzar 3 semanas más -> préstamo cerrado NUNCA vuelve a generar intereses!
  ga2.time += 3 * WORLD_WEEK_SECONDS;
  ga2.tickBank();
  const ln1Later = getLoan2(501);
  const evsJ1 = dbA2.prepare('SELECT * FROM bank_loan_events WHERE loan_id = ?').all(ln1After.id);
  const audPaid = assertAudit(ga2, 'A2 cancelacion desde cuenta');
  ok(ln1After.status === 'paid' && debtOf(ln1Later) === 0 && ln1Later.interest_cents === 0 &&
     j1AcctAfter.demand_bal === 28 && evsJ1.some(e => e.kind === 'payment' && e.source === 'bank_account') &&
     audPaid.actualTotal === supplyAfterWork,
    '[A2-09] Cancelación total desde cuenta bancaria cierra deuda (92 oro, saldo cuenta 28) y detiene todo interés futuro (diff = 0)');

  // Prueba 10 y 11: Intentar solicitar otro préstamo con misma cuenta (2.º personaje) + 2 solicitudes simultáneas
  const j1Second = ga2.createCharacter(501, 'DeudorUnoAlt', '#554433', 'caza');
  const sJ1Second = ga2.join(sock(), 501, j1Second.id);
  ga2.tutorialOp(sJ1Second, { op: 'accept' });
  assert.equal(j1Second.coins, 0, '2.º personaje de la misma cuenta no puede pedir otro préstamo inicial');
  ok(j1Second.coins === 0 && dbA2.prepare('SELECT COUNT(*) AS n FROM bank_starter_loans WHERE account_id = 501').get().n === 1,
    '[A2-10] Imposible solicitar un segundo préstamo inicial con otro personaje de la misma cuenta');

  // Dos solicitudes simultáneas del mismo jugador nuevo (cuenta 502) -> exactamente 1 préstamo otorgado
  const j2 = ga2.createCharacter(502, 'ConcurrenteDos', '#447755', 'herreria');
  const sJ2 = ga2.join(sock(), 502, j2.id);
  const [rSim1, rSim2] = await Promise.all([
    Promise.resolve().then(() => ga2.tryIssueStarterLoan(j2)),
    Promise.resolve().then(() => ga2.tryIssueStarterLoan(j2)),
  ]);
  const grantedCount = [rSim1, rSim2].filter(r => r.ok).length;
  ok(grantedCount === 1 && j2.coins === 100 && dbA2.prepare('SELECT COUNT(*) AS n FROM bank_starter_loans WHERE account_id = 502').get().n === 1,
    '[A2-11] Dos solicitudes simultáneas de la misma cuenta conceden exactamente 1 préstamo (bloqueo atómico)');

  // Prueba 12 y 13: Dos jugadores simultáneos (cuenta 502 y cuenta 503) con deudas independientes + auditoría global exacta
  const j3 = ga2.createCharacter(503, 'JugadorTres', '#774466', 'pesca');
  const sJ3 = ga2.join(sock(), 503, j3.id);
  ga2.tutorialOp(sJ3, { op: 'accept' });
  // Avanzar 1 semana: ambos suben a 120,75; J2 paga 25 desde inventario (queda 95,75) mientras J3 no paga (sigue en 120,75)
  ga2.time += WORLD_WEEK_SECONDS;
  ga2.tickBank();
  putAt(j2, 4, 38);
  const ln2 = getLoan2(502);
  const ln3 = getLoan2(503);
  ga2.bankOp(sJ2, { op: 'repayLoan', loanId: ln2.id, amount: 25, opId: 'j2_part_25' });
  const ln2After = getLoan2(502);
  const ln3After = getLoan2(503);
  const finalAudA2 = assertAudit(ga2, 'A2 auditoria final');
  ok(finalAudA2.ok && finalAudA2.diff === 0 && finalAudA2.bankBalanceDiff === 0 && finalAudA2.actualTotal === supplyAfterWork,
    `[A2-12] Libro contable de doble entrada cuadrado al cero (actual=${finalAudA2.actualTotal} === expected=${finalAudA2.expectedTotal}, diff=0, bankDiff=0)`);
  ok(fmtGold2(debtOf(ln2After)) === '95,75' && fmtGold2(debtOf(ln3After)) === '120,75' && j2.coins === 75 && j3.coins === 100,
    '[A2-13] Dos jugadores simultáneos mantienen deudas, pagos e intereses completamente independientes (95,75 vs 120,75)');

  dbA2.close();

  // =========================================================================
  // BLOQUE B — Motor de Misiones 1–9 en servidor, ganchos reales y persistencia
  // =========================================================================
  {
  console.log('\n=== BLOQUE B: Progresión Automática de Misiones 1–9, Fauna Silvestre, Refugio y Multijugador ===');
  const dbBPath = join(dir, 'bloque_b.db');
  const dbB = openDb(dbBPath);
  const gb = new Game(new Store(dbB), { noAnimals: true, fixedClock: true });

  const savB = gb.createCharacter(600, 'AhorristaB', '#335577', 'mineria');
  savB.coins = 1000; gb.ledgerMint(savB, 1000, 'Oro minero Bloque B'); gb.store.save('characters', savB);
  const sSavB = gb.join(sock(), 600, savB.id);
  const bRtB = gb.npcRuntime.get('npc_banquero');
  putAt(savB, bRtB.x, bRtB.z - 2);
  gb.bankOp(sSavB, { op: 'openAccount' });
  gb.bankOp(sSavB, { op: 'deposit', amount: 1000, opId: 'dep_b_1000' });

  const p1 = gb.createCharacter(601, 'ColonoUno', '#a34832', 'carpinteria');
  const p2 = gb.createCharacter(602, 'ColonoDos', '#3b6a48', 'caza');
  const s1 = gb.join(sock(), 601, p1.id);
  const s2 = gb.join(sock(), 602, p2.id);

  // Aceptar tutorial con Jugador 1; Jugador 2 permanece sin aceptar
  const gRtB = gb.npcRuntime.get('npc_guia');
  putAt(p1, gRtB.x, gRtB.z + 1.5);
  gb.tutorialOp(s1, { op: 'accept' });
  const coinsAfterAccept = p1.coins;
  assert.equal(coinsAfterAccept, 100);

  // [B-01] Misión 1: salir de la plaza, abrir inventario y recolectar madera y piedra reales
  // Buscar nodos reales de árbol y roca fuera de la plaza
  let treeNode = null, rockNode = null;
  for (let sx = -4; sx <= 4 && (!treeNode || !rockNode); sx++) {
    for (let sz = -4; sz <= 4 && (!treeNode || !rockNode); sz++) {
      for (const n of sectorNodes(sx, sz)) {
        if (Math.hypot(n.x - SPAWN.x, n.z - SPAWN.z) <= SPAWN.r + 6) continue;
        if (!treeNode && n.type === 'arbol') treeNode = n;
        if (!rockNode && n.type === 'roca') rockNode = n;
      }
    }
  }
  assert.ok(treeNode && rockNode, 'Existen nodos reales de árbol y roca fuera de la plaza');
  putAt(p1, treeNode.x + 1.2, treeNode.z);
  gb.input(s1, { f: 1, s: 0, yaw: 0, dt: 0.05, seq: 1 });
  gb.tutorialOp(s1, { op: 'event', event: 'open_inv' });
  assert.equal(p1.tutorial.progress.leave_town, 1, 'Detectó salir de la plaza');
  assert.equal(p1.tutorial.progress.open_inv, 1, 'Detectó abrir inventario');
  // Recolectar madera y piedra reales (usando varios nodos si se agotan)
  const gatherType = (type, needed) => {
    let tries = 0;
    for (let sx = -5; sx <= 5 && tries < needed; sx++) {
      for (let sz = -5; sz <= 5 && tries < needed; sz++) {
        for (const n of sectorNodes(sx, sz)) {
          if (tries >= needed) break;
          if (n.type !== type || gb.gone.has(n.id)) continue;
          if (Math.hypot(n.x - SPAWN.x, n.z - SPAWN.z) <= SPAWN.r + 6) continue;
          putAt(p1, n.x + 1.0, n.z);
          while (!gb.gone.has(n.id) && tries < needed) {
            p1.energy = 100; s1.cool.gather = 0;
            gb.gather(s1, { id: n.id });
            tries++;
          }
        }
      }
    }
  };
  // Con herramientas obligatorias en servidor, el jugador fabrica sus herramientas iniciales con sus materiales de partida
  s1.cool.craft = 0; gb.craft(s1, { recipe: 'hacha' });
  s1.cool.craft = 0; gb.craft(s1, { recipe: 'pico' });
  gb.equipOp(s1, { op: 'equip', item: 'hacha', slot: 'mainHand' });
  gatherType('arbol', 4);
  gb.equipOp(s1, { op: 'equip', item: 'pico', slot: 'mainHand' });
  gatherType('roca', 4);
  ok(p1.tutorial.step >= 2 && p1.tutorial.completed.includes(1) && (p1.inv.cuerda ?? 0) >= 2 && p1.coins === coinsAfterAccept,
    '[B-01] Misión 1 completada automáticamente al salir de la plaza, abrir inventario y recolectar madera/piedra con herramientas (sin inflación de oro)');

  // [B-02] Misión 2: fabricar Hacha de piedra y Pico de piedra reales (ya acreditados al fabricarlos en el servidor)
  if (p1.tutorial.step === 2) {
    p1.inv.madera = (p1.inv.madera ?? 0) + 10;
    p1.inv.piedra = (p1.inv.piedra ?? 0) + 10;
    s1.cool.craft = 0; gb.craft(s1, { recipe: 'hacha' });
    s1.cool.craft = 0; gb.craft(s1, { recipe: 'pico' });
  }
  ok(p1.tutorial.step === 3 && p1.tutorial.completed.includes(2) && (p1.inv.hacha ?? 0) >= 1 && (p1.inv.pico ?? 0) >= 1 && p1.coins === coinsAfterAccept,
    '[B-02] Misión 2 completada automáticamente al fabricar Hacha y Pico de piedra');

  // [B-03] Misión 3: conseguir alimento y consumirlo
  p1.hunger = 50;
  s1.cool.eat = 0;
  gb.use(s1, { item: 'fruta' });
  ok(p1.tutorial.step === 4 && p1.tutorial.completed.includes(3) && p1.hunger > 50,
    '[B-03] Misión 3 completada automáticamente al tener alimento y consumirlo');

  // [B-04] Misión 4: reunir madera, fibras y pieles/cuero
  p1.inv.madera = (p1.inv.madera ?? 0) + 10;
  p1.inv.fibra = (p1.inv.fibra ?? 0) + 10;
  p1.inv.piel = (p1.inv.piel ?? 0) + 4;
  gb.onTutorialItemGain(p1, { madera: 10, fibra: 10, piel: 4 });
  ok(p1.tutorial.step === 5 && p1.tutorial.completed.includes(4),
    '[B-04] Misión 4 completada automáticamente al reunir madera, fibras y pieles/cuero');

  // [B-05] Misión 5: fabricar Coraza de cuero y Pantalones de cuero (junto a taller) y equipar ambos
  const shopX = 44, shopZ = 18;
  const tallerB = { id: 'test_taller_b', type: 'taller', x: shopX, y: height(shopX, shopZ), z: shopZ, rot: 0, owner: p1.id, ownerName: p1.name, hp: 200, maxHp: 200 };
  gb.store.save('structures', tallerB); gb.index(tallerB);
  putAt(p1, shopX + 1.2, shopZ);
  p1.inv.cuero = (p1.inv.cuero ?? 0) + 24;
  p1.inv.fibra = (p1.inv.fibra ?? 0) + 24;
  p1.inv.cuerda = (p1.inv.cuerda ?? 0) + 12;
  s1.cool.craft = 0; gb.craft(s1, { recipe: 'armadura_cuero' });
  s1.cool.craft = 0; gb.craft(s1, { recipe: 'pantalon_cuero' });
  gb.equipOp(s1, { op: 'equip', item: 'armadura_cuero', slot: 'chest' });
  gb.equipOp(s1, { op: 'equip', item: 'pantalon_cuero', slot: 'legs' });
  ok(p1.tutorial.step === 6 && p1.tutorial.completed.includes(5) && p1.gear.chest === 'armadura_cuero' && p1.gear.legs === 'pantalon_cuero',
    '[B-05] Misión 5 completada automáticamente al fabricar y equipar torso y pantalones');

  // [B-06] Misión 6: fabricar y equipar Botas de cuero y Gorro de cuero
  s1.cool.craft = 0; gb.craft(s1, { recipe: 'botas_cuero' });
  s1.cool.craft = 0; gb.craft(s1, { recipe: 'casco_cuero' });
  gb.equipOp(s1, { op: 'equip', item: 'botas_cuero', slot: 'feet' });
  gb.equipOp(s1, { op: 'equip', item: 'casco_cuero', slot: 'head' });
  ok(p1.tutorial.step === 7 && p1.tutorial.completed.includes(6) && p1.gear.feet === 'botas_cuero' && p1.gear.head === 'casco_cuero',
    '[B-06] Misión 6 completada automáticamente al fabricar y equipar botas y casco');

  // [B-07] Misión 7: Escudo de madera redondo + arma básica + equipar + cubrirse con clic derecho
  p1.inv.madera = 6;
  p1.inv.piedra = 4;
  p1.inv.tabla = 6;
  p1.inv.clavos = 4;
  p1.inv.cuero = 4;
  p1.inv.fibra = 4;
  s1.cool.craft = 0; gb.craft(s1, { recipe: 'escudo_madera' });
  s1.cool.craft = 0; gb.craft(s1, { recipe: 'lanza' });
  gb.equipOp(s1, { op: 'equip', item: 'escudo_madera', slot: 'offHand' });
  gb.equipOp(s1, { op: 'equip', item: 'lanza', slot: 'mainHand' });
  assert.equal(p1.tutorial.step, 7, 'Aún falta bloquear con clic derecho para cerrar Misión 7');
  p1.energy = 100;
  gb.input(s1, { f: 0, s: 0, yaw: 0, dt: 0.05, block: true, seq: 2 });
  ok(p1.tutorial.step === 8 && p1.tutorial.completed.includes(7),
    '[B-07] Misión 7 completada automáticamente al equipar escudo + arma y bloquear con clic derecho');

  // [B-08] Misión 8: cazar fauna silvestre (NUNCA cuenta un animal domesticado)
  const huntX = 48, huntZ = 0;
  putAt(p1, huntX, huntZ);
  p1.yaw = 0; // mira hacia -Z
  const tameDeer = gb.spawnAnimal('ciervo', huntX, huntZ - 1.5, { hp: 5, owner: p1.id });
  p1.energy = 100; s1.cool.attack = 0;
  gb.attack(s1, {});
  assert.equal(p1.tutorial.step, 8, 'Matar un animal domesticado NO completa la Misión 8');
  const wildDeer = gb.spawnAnimal('ciervo', huntX, huntZ - 1.5, { hp: 5, owner: null });
  p1.energy = 100; s1.cool.attack = 0;
  gb.attack(s1, {});
  ok(p1.tutorial.step === 9 && p1.tutorial.completed.includes(8) && !gb.store.animals.has(wildDeer.id),
    '[B-08] Misión 8 rechaza animales domesticados y se completa al cazar un animal silvestre real');

  // [B-09] Misión 9: construir 3 piezas de refugio fuera de la plaza
  let bx = 56, bz = 14;
  while (height(bx, bz) < 2) { bx += 4; }
  putAt(p1, bx, bz + 3.5);
  p1.inv.madera = 25;
  p1.inv.piedra = 10;
  s1.cool.build = 0; gb.build(s1, { piece: 'piso', x: bx, z: bz, rot: 0 });
  s1.cool.build = 0; gb.build(s1, { piece: 'pared', x: bx, z: bz - 1, rot: 0 });
  s1.cool.build = 0; gb.build(s1, { piece: 'fogata', x: bx + 2, z: bz, rot: 0 });
  ok(p1.tutorial.step === 10 && p1.tutorial.completed.includes(9) && p1.tutorial.completed.length === 9,
    '[B-09] Misión 9 completada automáticamente al construir 3 piezas reales de refugio (avanza a Misión 10)');

  // [B-10] Aislamiento multijugador y persistencia tras reinicio del servidor
  const sumP2Before = gb.tutorialSummary(p2);
  assert.equal(sumP2Before.status, 'unoffered', 'Jugador 2 no hereda progreso de Jugador 1');
  gb.tutorialOp(s1, { op: 'pause' });
  gb.persist();
  dbB.close();

  const dbB2 = openDb(dbBPath);
  const gb2 = new Game(new Store(dbB2), { noAnimals: true, fixedClock: true });
  const p1R = gb2.store.characters.get(p1.id);
  const p2R = gb2.store.characters.get(p2.id);
  const s1R = gb2.join(sock(), 601, p1R.id);
  const sumR1 = gb2.tutorialSummary(p1R);
  const sumR2 = gb2.tutorialSummary(p2R);
  ok(sumR1.status === 'paused' && sumR1.step === 10 && sumR1.completed.length === 9 && sumR1.missions.length === 10 && sumR2.status === 'unoffered',
    '[B-10] Persistencia tras reinicio y aislamiento multijugador: Jugador 1 conserva 9/10 misiones en pausa, Jugador 2 sigue independiente');

  // [B-11] Cero creación artificial de oro y libro contable global intacto tras las 9 misiones
  gb2.tutorialOp(s1R, { op: 'resume' });
  const audB = assertAudit(gb2, 'Bloque B auditoria final');
  ok(p1R.coins === coinsAfterAccept && audB.ok && audB.diff === 0 && audB.bankBalanceDiff === 0,
    `[B-11] Las 9 misiones entregaron XP/materiales moderados sin crear 1 sola moneda artificial (oro=${p1R.coins}, diff=0, bankDiff=0)`);

  dbB2.close();
  }
} finally {
  try { rmSync(dir, { recursive: true, force: true }); } catch {}
}

console.log(`\n✔ Bloques A + A2 + B verificados: ${passed} pruebas aprobadas`);
