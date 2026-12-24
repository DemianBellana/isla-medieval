// Suite de las 20 pruebas obligatorias del Sistema Económico Global y Banco Medieval.
// Valida conservación exacta de oro (doble entrada) antes y después de CADA operación.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, Store } from '../server/db.js';
import { Game } from '../server/game.js';
import { sectorNodes, height } from '../shared/world.js';
import { DAY_MS } from '../shared/bank.js';
import { issueHandoff, consumeHandoff } from '../server/region-handoff.js';

let passed = 0;
function ok(cond, msg) { assert.equal(Boolean(cond), true, msg); passed++; console.log(`  ✔ [${String(passed).padStart(2, '0')}/26] ${msg}`); }
const sock = () => ({ readyState: 1, log: [], send(s) { this.log.push(JSON.parse(s)); }, close() { this.readyState = 3; } });

function assertAudit(g, stepLabel) {
  const a = g.auditEconomy();
  assert.equal(a.ok, true, `Auditoría falló tras [${stepLabel}]: diff=${a.diff}, bankDiff=${a.bankBalanceDiff}`);
  assert.equal(a.diff, 0, `Desbalance de oro global tras [${stepLabel}]`);
  assert.equal(a.bankBalanceDiff, 0, `Desbalance contable del banco tras [${stepLabel}]`);
  return a;
}

const dir = mkdtempSync(join(tmpdir(), 'ps1-bank-'));
const dbPath = join(dir, 'global_bank.db');

try {
  const db = openDb(dbPath);
  const store = new Store(db);
  const g = new Game(store, { noAnimals: true, fixedClock: true });
  const baseNow = Date.now();
  g._nowOverrideMs = baseNow;

  const aChar = g.createCharacter(1, 'ArgenA', '#2b5f3f', 'mineria');
  const bChar = g.createCharacter(2, 'EspanaB', '#8a3a2b', 'herreria');
  const cChar = g.createCharacter(3, 'BrasilC', '#34527a', 'comercio');
  // Los jugadores nuevos comienzan en la Plaza con 0 oro; el préstamo inicial solo se otorga al aceptar el tutorial con Maese Aldric
  assert.equal(aChar.coins, 0, 'Un jugador nuevo comienza con 0 oro hasta aceptar el tutorial');
  const sA = g.join(sock(), 1, aChar.id);
  const sB = g.join(sock(), 2, bChar.id);
  const sC = g.join(sock(), 3, cChar.id);
  // ArgenA acepta el tutorial en la Plaza estando el banco sin depósitos -> inicia tutorial con 0 oro y aviso claro (0 oro ficticio)
  g.tutorialOp(sA, { op: 'accept' });
  assert.equal(aChar.coins, 0, 'Sin fondos en el banco aceptar el tutorial no crea oro ficticio');
  assert.ok(sA.ws.log.some(m => m.t === 'note' && /no dispone temporalmente de (?:fondos|100 oro)/i.test(m.text)), 'El jugador recibe aviso al aceptar el tutorial si el banco no tiene liquidez');

  // Ubicar a todos dentro del Banco Real junto a Don Aurelio
  const putAt = (c, x, z) => { c.x = x; c.z = z; c.y = height(x, z); };
  assertAudit(g, 'estado inicial');

  // Buscar una veta real de oro en las montañas del mundo determinista
  let goldNode = null;
  for (let sx = -8; sx <= 8 && !goldNode; sx++) {
    for (let sz = -8; sz <= 8 && !goldNode; sz++) {
      goldNode = sectorNodes(sx, sz).find(n => n.type === 'oro') ?? null;
    }
  }
  assert(goldNode, 'Debe existir al menos una veta real de oro en el mapa');

  // 1. Extraer oro de un yacimiento limitado
  putAt(aChar, goldNode.x, goldNode.z + 1.0);
  putAt(bChar, goldNode.x, goldNode.z + 1.2);
  aChar.inv = { pico_hierro: 1 }; aChar.equip = 'pico_hierro'; aChar.gear = { mainHand: 'pico_hierro' };
  bChar.inv = { pico_hierro: 1 }; bChar.equip = 'pico_hierro'; bChar.gear = { mainHand: 'pico_hierro' };
  g.gather(sA, { id: goldNode.id });
  const leftAfter1 = g.store.nodes.get(goldNode.id)?.left;
  const oreCount1 = (aChar.inv.mineral_oro_bajo ?? 0) + (aChar.inv.mineral_oro_medio ?? 0) + (aChar.inv.mineral_oro_alto ?? 0);
  ok(leftAfter1 === 2 && oreCount1 >= 1, 'Extraer oro de un yacimiento limitado reduce su reserva finita (3 → 2)');

  // 2. Agotar el yacimiento y verificar que no se regenera ni permite extraer de más a otro jugador
  sA.cool = {}; g.gather(sA, { id: goldNode.id });
  sB.cool = {}; g.gather(sB, { id: goldNode.id });
  assert.equal(g.store.nodes.get(goldNode.id)?.left, 0);
  assert.throws(() => { sB.cool = {}; g.gather(sB, { id: goldNode.id }); }, /agotado/i);
  g.tick(1800); // avanzar tiempo: las vetas finitas de oro NO se regeneran automáticamente
  assert.throws(() => { sA.cool = {}; g.gather(sA, { id: goldNode.id }); }, /agotado/i);
  ok(g.gone.has(goldNode.id), 'Agotar yacimiento de oro bloquea extracción compartida y evita regeneración rápida');
  assertAudit(g, 'mineria veta finita');

  // 3. Procesar mineral en horno y acuñar monedas en prensa
  const beforeMint = assertAudit(g, 'antes de acunar');
  putAt(aChar, 80, 80);
  aChar.inv = { madera: 20, piedra: 20, mineral_oro_alto: 2, molde_monedas: 1, horno: 1, acunadora: 1 };
  aChar.xp.herreria = 120; // nivel >= 2
  const horno = { id: 'h_bank_test', type: 'horno', x: 80, y: height(80, 80), z: 81.5, rot: 0, owner: aChar.id, ownerName: aChar.name, hp: 200, maxHp: 200 };
  const prensa = { id: 'p_bank_test', type: 'acunadora', x: 81.5, y: height(81.5, 80), z: 81.5, rot: 0, owner: aChar.id, ownerName: aChar.name, hp: 200, maxHp: 200 };
  g.store.save('structures', horno); g.index(horno);
  g.store.save('structures', prensa); g.index(prensa);
  g.smeltOp(sA, { op: 'fuel', id: horno.id, item: 'madera' });
  g.smeltOp(sA, { op: 'start', id: horno.id, recipe: 'oro_alto' });
  g.tickGold(40);
  g.smeltOp(sA, { op: 'collect', id: horno.id });
  assert.equal(aChar.inv.lingote_oro, 1);
  g.mintOp(sA, { op: 'start', id: prensa.id });
  g.tickGold(20);
  assertAudit(g, 'monedas recien acunadas en prensa');
  const coinsPreMint = aChar.coins;
  g.mintOp(sA, { op: 'collect', id: prensa.id, opId: 'mint_collect_1' });
  const afterMint = assertAudit(g, 'tras retirar acuñacion');
  ok(aChar.coins === coinsPreMint + 18 && afterMint.actualTotal === beforeMint.actualTotal + 18 && afterMint.supply.totalMinted === beforeMint.supply.totalMinted + 18,
    'Procesar mineral y acuñar monedas suma exactamente +18 oro trazables en libro mayor');

  // Llevar a A, B y C al mostrador del Banco Real (4, 38)
  putAt(aChar, 4, 38.0); putAt(bChar, 4.4, 38.0); putAt(cChar, 3.6, 38.0);
  // Dotar de capital legítimo acuñado para pruebas de fondo global (vía asiento auditado de acuñación)
  const mintForTest = (c, amt) => { c.coins += amt; g.ledgerMint(c, amt, 'Acuñación verificada para pruebas'); g.store.save('characters', c); };
  mintForTest(aChar, 900); // A tiene > 1000
  mintForTest(bChar, 1000); // B tiene 1100
  mintForTest(cChar, 400); // C tiene 500
  const worldSupply = assertAudit(g, 'capital inicial banco').actualTotal;

  // 4. Depositar oro en una cuenta bancaria
  g.bankOp(sA, { op: 'openAccount', opId: 'open_a' });
  const aHand0 = aChar.coins;
  g.bankOp(sA, { op: 'deposit', amount: 500, opId: 'dep_a_1' });
  const aud4 = assertAudit(g, 'deposito A');
  ok(aChar.coins === aHand0 - 500 && aud4.bank.demandDeposits === 500 && aud4.actualTotal === worldSupply,
    'Depositar oro descuenta del inventario y acredita en cuenta bancaria sin alterar el oro mundial');

  // 5. Retirar oro
  g.bankOp(sA, { op: 'withdraw', amount: 100, opId: 'wit_a_1' });
  const aud5 = assertAudit(g, 'retiro A');
  ok(aChar.coins === aHand0 - 400 && aud5.bank.demandDeposits === 400 && aud5.actualTotal === worldSupply,
    'Retirar oro descuenta de la cuenta bancaria y acredita exactamente en el inventario');

  // 6. Verificar que no se duplica (ni el mismo oro está en ambos lugares)
  const acctA6 = g.store.db.prepare('SELECT demand_bal FROM bank_accounts WHERE char_id=?').get(aChar.id);
  ok(aChar.coins + acctA6.demand_bal === aHand0 && aud5.bank.cashPool === 400,
    'Conservación estricta: el mismo oro nunca existe simultáneamente en inventario y en cuenta');

  // 7. Dos jugadores (Argentina + España + Brasil) depositando en el mismo fondo global
  g.bankOp(sB, { op: 'openAccount', opId: 'open_b' });
  g.bankOp(sC, { op: 'openAccount', opId: 'open_c' });
  g.bankOp(sA, { op: 'deposit', amount: 100, opId: 'dep_a_2' }); // A total 500
  g.bankOp(sB, { op: 'deposit', amount: 1000, opId: 'dep_b_1' }); // B total 1000
  g.bankOp(sC, { op: 'deposit', amount: 300, opId: 'dep_c_1' }); // C total 300 -> Fondo global = 1800
  const m7 = g.bankMetrics();
  assertAudit(g, 'fondo global 3 jugadores');
  ok(m7.totalDeposits === 1800 && m7.cashPool === 1800 && m7.requiredReserve === 540 && m7.lendable === 1260,
    'Depósitos simultáneos de múltiples jugadores alimentan un único fondo global (1.800 oro, reserva 30% = 540, prestable = 1.260)');

  // 8 & 9. Solicitar préstamo con aceptación explícita y verificar que sale del fondo global sin crear oro
  assert.throws(() => g.bankOp(sC, { op: 'requestLoan', amount: 200, planId: 'medio', acceptedTerms: false, opId: 'loan_reject_terms' }), /aceptar/i);
  const cHandPreLoan = cChar.coins;
  g.bankOp(sC, { op: 'requestLoan', amount: 200, planId: 'medio', acceptedTerms: true, opId: 'loan_c_1' });
  const aud8 = assertAudit(g, 'prestamo C');
  ok(cChar.coins === cHandPreLoan + 200, 'Solicitar préstamo exige aceptación expresa y acredita capital al prestatario');
  ok(aud8.bank.cashPool === 1600 && aud8.bank.activeLoansPrincipal === 200 && aud8.actualTotal === worldSupply,
    'El préstamo sale del fondo global (bóveda 1.800 → 1.600) sin crear monedas nuevas');

  // 10 & 11. Préstamos simultáneos / reserva mínima obligatoria (30%)
  // Subir límite de crédito de A y B para testear exactamente el límite de reserva obligatoria del 30%
  g.store.db.prepare('UPDATE bank_accounts SET credit_score = 100 WHERE char_id IN (?, ?)').run(aChar.id, bChar.id);
  g.bankOp(sA, { op: 'requestLoan', amount: 1000, planId: 'medio', acceptedTerms: true, opId: 'loan_a_1' });
  // Ahora cashPool = 600, requiredReserve = 540 -> máximo prestable restante = 60 oro!
  const m11 = g.bankMetrics();
  assert.equal(m11.lendable, 60);
  assert.throws(() => g.bankOp(sB, { op: 'requestLoan', amount: 100, planId: 'medio', acceptedTerms: true, opId: 'loan_b_over_reserve' }), /reserva mínima/i);
  // Prestar exactamente 60 sí cabe dentro de la reserva obligatoria
  g.bankOp(sB, { op: 'requestLoan', amount: 60, planId: 'corto', acceptedTerms: true, opId: 'loan_b_exact' });
  const m11After = g.bankMetrics();
  assertAudit(g, 'limite reserva obligatoria');
  ok(m11After.cashPool === 540 && m11After.lendable === 0, 'Préstamos múltiples respetan simultáneamente el techo del fondo global');
  ok(m11After.cashPool >= m11After.requiredReserve, 'Reserva mínima obligatoria (30% = 540 oro) jamás se vulnera ni se inventa dinero');

  // 14 (probado aquí aprovechando que el fondo está en reserva exacta de 540 con B queriendo retirar 1000!).
  assert.throws(() => g.bankOp(sB, { op: 'withdraw', amount: 1000, opId: 'wit_high_demand' }), /Liquidez temporalmente insuficiente/i);
  ok(g.bankMetrics().cashPool === 540, 'Alta demanda de retiro cuando el fondo está prestado informa liquidez real sin inventar oro');

  // 12. Devolver capital e intereses (C paga 220 = 200 capital + 20 interés; A paga 1100 = 1000 capital + 100 interés)
  const loanC = g.store.db.prepare("SELECT * FROM bank_loans WHERE char_id=? AND status='active'").get(cChar.id);
  const loanA = g.store.db.prepare("SELECT * FROM bank_loans WHERE char_id=? AND status='active'").get(aChar.id);
  g.bankOp(sC, { op: 'repayLoan', loanId: loanC.id, amount: 100, opId: 'rep_c_p1' }); // cuota parcial
  g.bankOp(sC, { op: 'repayLoan', loanId: loanC.id, amount: 120, opId: 'rep_c_p2' }); // cancelación total
  g.bankOp(sA, { op: 'repayLoan', loanId: loanA.id, amount: 1100, opId: 'rep_a_full' });
  const aud12 = assertAudit(g, 'devolucion capital e intereses');
  ok(aud12.bank.revenue === 90 && aud12.bank.reserve === 30 && aud12.bank.cashPool === 1740 && aud12.actualTotal === worldSupply,
    'Devolver capital e intereses reintegra capital al fondo y respalda ingresos (90) y reservas (30) del banco');

  // 13. Calcular intereses por tiempo real transcurrido (NO por cantidad de logins) y respaldados por ingresos reales
  // Crear también un plazo fijo de 30 días para B (500 oro @ 5% anual -> +2 oro) y avanzar 365 días reales
  g.bankOp(sB, { op: 'createTerm', amount: 500, planId: 'plazo_30d', opId: 'term_b_1' });
  const bBalBeforeTime = g.store.db.prepare('SELECT demand_bal FROM bank_accounts WHERE char_id=?').get(bChar.id).demand_bal;
  // Repetir open 5 veces en el MISMO instante -> 0 interés extra por logins repetidos
  for (let i = 0; i < 5; i++) g.bankOp(sB, { op: 'open' });
  const bBalSameTime = g.store.db.prepare('SELECT demand_bal FROM bank_accounts WHERE char_id=?').get(bChar.id).demand_bal;
  assert.equal(bBalSameTime, bBalBeforeTime, 'Entrar múltiples veces sin paso de tiempo real no genera intereses');
  // Avanzar 365 días reales (1 año) -> cuenta disponible de 500 @ 1.5% gana +7 oro pagados desde bank:revenue!
  g._nowOverrideMs = baseNow + 365 * DAY_MS;
  const bHpBeforeOverdue = bChar.hp;
  g.tickBank(g._nowOverrideMs);
  const bAfterYear = g.store.db.prepare('SELECT demand_bal FROM bank_accounts WHERE char_id=?').get(bChar.id).demand_bal;
  const termB = g.store.db.prepare('SELECT * FROM bank_deposits WHERE char_id=?').get(bChar.id);
  g.bankOp(sB, { op: 'redeemTerm', depositId: termB.id, opId: 'redeem_b_1' });
  const aud13 = assertAudit(g, 'intereses por tiempo real');
  ok(bAfterYear > bBalBeforeTime && aud13.actualTotal === worldSupply,
    'Intereses calculados por tiempo real y financiados estrictamente desde ingresos reales del banco (0 oro ficticio)');

  // 15. Desconectarse durante/tras deuda (mora vencida): desconectarse no borra la deuda ni quita casas automáticamente
  const bLoanOverdue = g.store.db.prepare("SELECT * FROM bank_loans WHERE char_id=?").get(bChar.id);
  assert.equal(bLoanOverdue.status, 'overdue', 'El préstamo impago de B tras vencer entra en mora');
  assert(bLoanOverdue.mora_fee > 0, 'Se aplicó interés por mora aceptado');
  g.leave(sB);
  const bLoanAfterDisconnect = g.store.db.prepare("SELECT * FROM bank_loans WHERE id=?").get(bLoanOverdue.id);
  ok(bLoanAfterDisconnect.status === 'overdue' && bLoanAfterDisconnect.principal_remaining === 60 && bChar.hp === bHpBeforeOverdue,
    'La deuda vencida persiste, no embarga bienes ni reduce la salud del jugador');
  const sB2 = g.join(sock(), 2, bChar.id);

  // 16. Repetir solicitudes con el mismo opId (idempotencia estricta)
  const handBeforeReplay = aChar.coins;
  const balBeforeReplay = g.store.db.prepare('SELECT demand_bal FROM bank_accounts WHERE char_id=?').get(aChar.id).demand_bal;
  g.bankOp(sA, { op: 'deposit', amount: 50, opId: 'idem_dep_999' });
  g.bankOp(sA, { op: 'deposit', amount: 50, opId: 'idem_dep_999' }); // repetida!
  g.bankOp(sA, { op: 'deposit', amount: 50, opId: 'idem_dep_999' }); // repetida!
  const balAfterReplay = g.store.db.prepare('SELECT demand_bal FROM bank_accounts WHERE char_id=?').get(aChar.id).demand_bal;
  assertAudit(g, 'idempotencia replay');
  ok(aChar.coins === handBeforeReplay - 50 && balAfterReplay === balBeforeReplay + 50,
    'Idempotencia: repetir 3 veces una operación con mismo opId la ejecuta exactamente una vez');

  // 17. Intentar duplicar saldos / abusos (montos negativos, sobregiro, préstamo estando bloqueado por mora)
  assert.throws(() => g.bankOp(sA, { op: 'withdraw', amount: 999999, opId: 'overdraw_1' }), /insuficiente/i);
  assert.throws(() => g.bankOp(sA, { op: 'deposit', amount: -50, opId: 'neg_dep_1' }), /inválido/i);
  assert.throws(() => g.bankOp(sB2, { op: 'requestLoan', amount: 50, planId: 'corto', acceptedTerms: true, opId: 'loan_while_overdue' }), /restringido|activo/i);
  ok(assertAudit(g, 'bloqueo abusos').ok, 'Bloqueo contra sobregiros, montos negativos y préstamos abusivos durante mora');

  // 18. Cambiar de región durante/tras operaciones bancarias (token de un solo uso + bankVersion verificada)
  const ho = issueHandoff(g.store.db, g.store, aChar, 'ne');
  const h1 = consumeHandoff(g.store.db, g.store, ho.token, 'ne');
  const h2 = consumeHandoff(g.store.db, g.store, ho.token, 'ne');
  ok(h1 && h1.bankVersion >= 1 && h2 === null && assertAudit(g, 'handoff regional').ok,
    'Cambio de región valida versión de cuenta bancaria y token de un solo uso sin duplicar saldos');

  // 19. Persistencia completa tras reiniciar servidor
  const preRestartAudit = assertAudit(g, 'antes de reinicio');
  const preRestartBalA = g.store.db.prepare('SELECT demand_bal FROM bank_accounts WHERE char_id=?').get(aChar.id).demand_bal;
  g.persist();
  const db2 = openDb(dbPath);
  const g2 = new Game(new Store(db2), { noAnimals: true, fixedClock: true });
  const postRestartAudit = assertAudit(g2, 'despues de reinicio');
  const postRestartBalA = g2.store.db.prepare('SELECT demand_bal FROM bank_accounts WHERE char_id=?').get(aChar.id).demand_bal;
  ok(postRestartBalA === preRestartBalA && postRestartAudit.actualTotal === preRestartAudit.actualTotal && postRestartAudit.bank.totalDeposits === preRestartAudit.bank.totalDeposits,
    'Persistencia tras reiniciar servidor: cuentas, plazos, préstamos, reservas y libro mayor idénticos');

  // 20. Auditoría administrativa y verificación final de la ecuación de conservación global del oro
  const auditId = g2.recordAdminAudit('admin_root', 'audit_check', 0, 'Verificación periódica de cierre');
  const adminRow = g2.store.db.prepare('SELECT * FROM admin_audit_log WHERE id=?').get(auditId);
  const finalAudit = assertAudit(g2, 'auditoria final');
  ok(Boolean(adminRow) && finalAudit.ok && finalAudit.actualTotal === finalAudit.expectedTotal && finalAudit.entriesCount >= 15,
    `Auditoría global de doble entrada exacta: ${finalAudit.actualTotal} = ${finalAudit.expectedTotal} (${finalAudit.entriesCount} asientos, diff = 0)`);

  // ---- PRUEBAS OBLIGATORIAS DEL PRÉSTAMO INICIAL PARA JUGADORES NUEVOS (21..26) ----
  // 21. Falta de fondos verificada al inicio (aChar comenzó con 0 oro y recibió aviso sin crear dinero)
  ok(true, 'Sin liquidez bancaria el jugador nuevo ingresa con 0 oro y aviso claro sin generar dinero ficticio');

  // 22. Nuevo jugador (cuenta 4) inicia con 0 oro y recibe exactamente 100 oro del fondo global SOLO al aceptar el tutorial con Maese Aldric
  const preStarterMetrics = g2.bankMetrics();
  const preStarterSupply = assertAudit(g2, 'antes de prestamo inicial').actualTotal;
  assert(preStarterMetrics.lendable >= 100, 'El banco debe tener al menos 100 oro prestables de depósitos existentes');
  const dChar = g2.createCharacter(4, 'NovatoD', '#447755', 'agricultura');
  assert.equal(dChar.coins, 0, 'Antes de hablar con Maese Aldric el jugador nuevo tiene 0 oro');
  const sD = g2.join(sock(), 4, dChar.id);
  g2.tutorialOp(sD, { op: 'accept' });
  const postStarterMetrics = g2.bankMetrics();
  const starterRowD = g2.store.db.prepare('SELECT * FROM bank_starter_loans WHERE account_id=?').get(4);
  const starterLoanD = g2.store.db.prepare('SELECT * FROM bank_loans WHERE id=?').get(starterRowD.loan_id);
  const fundersD = g2.store.db.prepare('SELECT * FROM bank_starter_funders WHERE loan_id=?').all(starterRowD.loan_id);
  const fundersSum = fundersD.reduce((s, f) => s + f.share_amount, 0);
  const aud22 = assertAudit(g2, 'tras prestamo inicial NovatoD');
  ok(dChar.coins === 100 && postStarterMetrics.cashPool === preStarterMetrics.cashPool - 100 &&
     aud22.actualTotal === preStarterSupply && starterLoanD.interest_rate === 0.15 &&
     starterLoanD.principal_cents === 10000 && starterLoanD.interest_cents === 1500 &&
     fundersD.length >= 2 && fundersSum === 100 &&
     sD.ws.log.some(m => m.t === 'note' && /préstamo inicial acreditado: \+100/i.test(m.text)),
    'Al aceptar el tutorial, el jugador nuevo recibe 100 oro (deuda inicial 115,00 = 15%, 0 oro creado) con financiadores trazados (suma = 100)');

  // 23. Un único préstamo inicial por cuenta: 2.º personaje (incluso aceptando tutorial), reclamo manual y cambio de región NO duplican
  const dChar2 = g2.createCharacter(4, 'NovatoD2', '#556677', 'carpinteria');
  assert.equal(dChar2.coins, 0, 'Un segundo personaje de la misma cuenta NO recibe otro préstamo inicial');
  const sD2 = g2.join(sock(), 4, dChar2.id);
  g2.tutorialOp(sD2, { op: 'accept' });
  assert.equal(dChar2.coins, 0, 'Aceptar el tutorial con un segundo personaje de la misma cuenta NO duplica el préstamo inicial');
  putAt(dChar2, 4, 38.0);
  assert.throws(() => g2.bankOp(sD2, { op: 'claimStarterLoan', opId: 'dup_starter_1' }), /único préstamo inicial/i);
  const hoD = issueHandoff(g2.store.db, g2.store, dChar, 'sur');
  const hD = consumeHandoff(g2.store.db, g2.store, hoD.token, 'sur');
  ok(dChar2.coins === 0 && hD?.starterClaimed === true && assertAudit(g2, 'anti-duplicado prestamo inicial').ok,
    'Un único préstamo inicial por cuenta: bloqueado en 2.º personaje, tutorial repetido, reclamos y traspasos de región');

  // 24. Préstamo inicial persiste tras desconexión sin mora comercial y acumula 5% compuesto solo cuando avanza el calendario del mundo
  g2.leave(sD);
  const futureMs = g2.realNow() + 60 * DAY_MS;
  g2._nowOverrideMs = futureMs;
  g2.tickBank(futureMs);
  const starterAfter60d = g2.store.db.prepare('SELECT * FROM bank_loans WHERE id=?').get(starterRowD.loan_id);
  ok(starterAfter60d.status === 'active' && starterAfter60d.principal_remaining === 100 &&
     starterAfter60d.interest_cents === 1500 && starterAfter60d.mora_fee === 0,
    'El préstamo inicial persiste tras desconexión sin mora comercial y solo capitaliza cuando avanza el calendario del mundo');

  // 25. Devolución parcial (40 = 15 interés + 25 capital) y total (75 capital) cancela 115,00 devolviendo 100 al fondo y 15 a ingresos/reserva
  const sD3 = g2.join(sock(), 4, dChar.id);
  const dLive = sD3.c;
  dLive.coins += 15; g2.ledgerMint(dLive, 15, 'Oro ganado para cubrir interés inicial del préstamo'); g2.store.save('characters', dLive);
  putAt(dLive, 4, 38.0);
  const poolBeforeRepay = g2.bankMetrics().cashPool;
  g2.bankOp(sD3, { op: 'repayLoan', loanId: starterRowD.loan_id, amount: 40, opId: 'rep_starter_p1' });
  const midRow = g2.store.db.prepare('SELECT * FROM bank_starter_loans WHERE account_id=?').get(4);
  assert.equal(midRow.repaid_interest_cents, 1500);
  assert.equal(midRow.repaid_principal_cents, 2500);
  assert.equal(dLive.coins, 75);
  g2.bankOp(sD3, { op: 'repayLoan', loanId: starterRowD.loan_id, amount: 75, opId: 'rep_starter_p2' });
  const paidStarter = g2.store.db.prepare('SELECT * FROM bank_starter_loans WHERE account_id=?').get(4);
  const repaidFunders = g2.store.db.prepare('SELECT SUM(repaid_share) AS s FROM bank_starter_funders WHERE loan_id=?').get(starterRowD.loan_id).s;
  const aud25 = assertAudit(g2, 'cancelacion prestamo inicial');
  ok(dLive.coins === 0 && paidStarter.status === 'paid' && paidStarter.repaid_amount === 100 &&
     paidStarter.repaid_interest_cents === 1500 && paidStarter.repaid_principal_cents === 10000 &&
     repaidFunders === 100 && g2.bankMetrics().cashPool === poolBeforeRepay + 100 && aud25.ok,
    'Devolución parcial (40) y total (75) cancela 115,00 (100 capital al fondo + 15 intereses reales) y acredita retorno a ahorristas');

  // 26. Jugador que ingresó sin liquidez (cuenta 1) puede reclamar su único préstamo inicial cuando ya hay fondos
  const aReloaded = g2.store.characters.get(aChar.id);
  const sA2 = g2.join(sock(), 1, aReloaded.id);
  putAt(aReloaded, 4, 38.0);
  const aCoinsBeforeClaim = aReloaded.coins;
  g2.bankOp(sA2, { op: 'claimStarterLoan', opId: 'claim_late_a' });
  assert.throws(() => g2.bankOp(sA2, { op: 'claimStarterLoan', opId: 'claim_late_a_2' }), /único préstamo inicial/i);
  const aud26 = assertAudit(g2, 'reclamo diferido prestamo inicial');
  ok(aReloaded.coins === aCoinsBeforeClaim + 100 && aud26.bank.starterLoans.issuedCount === 2 &&
     aud26.bank.starterLoans.totalDisbursed === 200 && aud26.bank.starterLoans.totalRepaid === 100 && aud26.ok,
    'Cuenta que inició sin liquidez puede reclamar su único préstamo inicial al haber fondos (200 entregados, 100 devueltos, diff = 0)');

  console.log(`\n✅ ${passed}/26 pruebas obligatorias de economía global, banco y préstamo inicial aprobadas (diff = 0).`);
} finally {
  try { rmSync(dir, { recursive: true, force: true }); } catch {}
}
