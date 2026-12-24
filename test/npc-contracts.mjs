import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, Store } from '../server/db.js';
import { Game } from '../server/game.js';
import { sumActiveHolderItem } from '../server/storage/provenance-db.js';
import { height } from '../shared/world.js';

process.env.NPC_AI_PROVIDER = 'local';

const dir = mkdtempSync(join(tmpdir(), 'ps1-npc-contracts-'));
const dbPath = join(dir, 'npc_contracts.db');
const sock = () => ({ readyState: 1, log: [], send(raw) { this.log.push(JSON.parse(raw)); } });
const setNearNpc = (game, char, npcId) => {
  const npc = game.npcRuntime.get(npcId);
  char.x = npc.x;
  char.z = npc.z + 1.5;
  char.y = height(char.x, char.z);
};
let game;

try {
  game = new Game(new Store(openDb(dbPath)), { noAnimals: true, fixedClock: true });
  const cA = game.createCharacter(101, 'Aldo', '#335577', 'herreria');
  const cB = game.createCharacter(102, 'Berta', '#774433', 'pesca');
  const sA = game.join(sock(), 101, cA.id);
  const sB = game.join(sock(), 102, cB.id);
  setNearNpc(game, cA, 'npc_carpintero');
  setNearNpc(game, cB, 'npc_carpintero');

  const initialCoins = cA.coins;
  const initialGoldAudit = game.auditEconomy();
  const assetCountBeforeOffer = game.store.db.prepare('SELECT COUNT(*) AS n FROM item_assets').get().n;
  const offer = game.getNpcContracts('npc_carpintero', cA.id).contract;
  assert.ok(offer, 'El carpintero genera un encargo a partir de sus necesidades y existencias reales');
  assert.ok(offer.request.qty > 0 && offer.reward.qty > 0);
  assert.equal(offer.status, 'available');
  assert.ok(sumActiveHolderItem(game.store.db, 'npc', 'npc_carpintero', offer.reward.item) >= offer.reward.qty);
  assert.equal(game.store.db.prepare('SELECT COUNT(*) AS n FROM item_assets').get().n, assetCountBeforeOffer,
    'Generar una oferta no crea recursos ni activos nuevos');
  assert.equal(game.getNpcReservedContractStock('npc_carpintero', offer.reward.item), offer.reward.qty,
    'La recompensa física queda reservada mientras el encargo está disponible');

  const chat = await game.npcChat(sA, { id: 'npc_carpintero', text: '¿Tenés trabajo para mí?', _bypassRateLimit: true });
  assert.ok(chat.reply.includes(`${offer.request.qty} ${offer.request.name}`));
  assert.ok(chat.reply.includes(`${offer.reward.qty} ${offer.reward.name}`));
  assert.ok(chat.actions.some(action => action.type === 'offer_contract' && action.contractId === offer.id));
  assert.ok(!/te pago \d+ oro|recompensa de \d+ oro/i.test(chat.reply),
    'La conversación anuncia solo el trueque que el servidor autorizó; no inventa oro');

  game.npcOp(sB, { id: 'npc_carpintero', op: 'rejectContract', contractId: offer.id });
  assert.equal(game.getNpcContracts('npc_carpintero', cB.id).contract.status, 'rejected');
  assert.equal(game.getNpcContracts('npc_carpintero', cA.id).contract.status, 'available',
    'El rechazo de un jugador no elimina la oferta para los demás');
  assert.throws(() => game.npcOp(sB, { id: 'npc_carpintero', op: 'acceptContract', contractId: offer.id }), /rechazaste/i);

  game.npcOp(sA, { id: 'npc_carpintero', op: 'acceptContract', contractId: offer.id });
  game.persist();
  game.store.close();

  game = new Game(new Store(openDb(dbPath)), { noAnimals: true, fixedClock: true });
  const cA2 = game.store.characters.get(cA.id);
  const cB2 = game.store.characters.get(cB.id);
  const sA2 = game.join(sock(), 101, cA2.id);
  const sB2 = game.join(sock(), 102, cB2.id);
  setNearNpc(game, cA2, 'npc_carpintero');
  setNearNpc(game, cB2, 'npc_carpintero');
  let active = game.getNpcContracts('npc_carpintero', cA2.id).contract;
  assert.equal(active.status, 'active', 'El estado aceptado persiste al reiniciar');
  assert.equal(game.getNpcContracts('npc_carpintero', cB2.id).contract.status, 'claimed');
  assert.ok(active.counterOffer, 'La negociación ofrece una alternativa limitada por necesidad y valor');

  const negotiateReply = await game.npcChat(sA2, { id: 'npc_carpintero', text: '¿Podemos negociar una cantidad menor?', _bypassRateLimit: true });
  const counter = negotiateReply.actions.find(action => action.type === 'counter_contract');
  assert.ok(counter && counter.requestQty === active.counterOffer.request.qty);
  const counterRewardQty = active.counterOffer.reward.qty;
  game.npcOp(sA2, { id: 'npc_carpintero', op: 'negotiateContract', contractId: active.id, requestQty: counter.requestQty });
  active = game.getNpcContracts('npc_carpintero', cA2.id).contract;
  assert.equal(active.request.qty, counter.requestQty);
  assert.equal(active.reward.qty, counterRewardQty);
  assert.throws(() => game.npcOp(sA2, { id: 'npc_carpintero', op: 'negotiateContract', contractId: active.id, requestQty: 999 }), /negociación|límites|cantidad/i);

  const requestQty = active.request.qty;
  const rewardQty = active.reward.qty;
  const npcSaved = game.store.npcs.get('npc_carpintero');
  const npcRequestBefore = npcSaved.stock[active.request.item] ?? 0;
  const npcRewardBefore = npcSaved.stock[active.reward.item] ?? 0;
  const playerRequestBefore = cA2.inv[active.request.item] ?? 0;
  const playerRewardBefore = cA2.inv[active.reward.item] ?? 0;
  game.give(cA2, { [active.request.item]: requestQty }, {
    originKind: 'npc_contract_test',
    actorKind: 'player',
    actorId: cA2.id,
    actorName: cA2.name,
    note: 'Material de prueba para un encargo NPC',
  });
  const opId = 'npc-contract-complete-001';
  game.npcOp(sA2, { id: 'npc_carpintero', op: 'completeContract', contractId: active.id, opId });
  const requestAfter = cA2.inv[active.request.item] ?? 0;
  const rewardAfter = cA2.inv[active.reward.item] ?? 0;
  const npcAfter = game.store.npcs.get('npc_carpintero');
  assert.equal(requestAfter, playerRequestBefore);
  assert.equal(rewardAfter, playerRewardBefore + rewardQty);
  assert.equal(npcAfter.stock[active.request.item], npcRequestBefore + requestQty);
  assert.equal(npcAfter.stock[active.reward.item], npcRewardBefore - rewardQty);
  assert.equal(cA2.coins, initialCoins, 'El trueque no emite oro');
  assert.equal(sumActiveHolderItem(game.store.db, 'player', cA2.id, active.request.item), requestAfter);
  assert.equal(sumActiveHolderItem(game.store.db, 'player', cA2.id, active.reward.item), rewardAfter);
  const contractEvents = game.store.db.prepare("SELECT event_type FROM item_events WHERE note LIKE ?").all(`%${active.id}%`);
  assert.ok(contractEvents.some(row => row.event_type === 'npc_contract_delivery'));
  assert.ok(contractEvents.some(row => row.event_type === 'npc_contract_reward'));

  game.npcOp(sA2, { id: 'npc_carpintero', op: 'completeContract', contractId: active.id, opId });
  assert.equal(cA2.inv[active.reward.item], rewardAfter, 'Repetir la misma operación no duplica la recompensa');
  const goldAudit = game.auditEconomy();
  assert.ok(goldAudit.ok && goldAudit.diff === 0 && initialGoldAudit.ok,
    'La auditoría P2 conserva el oro y el libro P1 registra ambas transferencias');
  assert.equal(game.getNpcContracts('npc_carpintero', cA2.id).history[0].status, 'completed');

  setNearNpc(game, cB2, 'npc_herrero');
  const expiring = game.getNpcContracts('npc_herrero', cB2.id).contract;
  assert.ok(expiring, 'Otro oficio puede generar su propio encargo dinámico');
  game.npcOp(sB2, { id: 'npc_herrero', op: 'acceptContract', contractId: expiring.id });
  game.time = expiring.expiresAt;
  game.refreshNpcContract('npc_herrero');
  assert.equal(game.store.npcs.get('npc_herrero').contracts.history[0].status, 'expired');
  assert.throws(() => game.completeNpcContract(sB2, 'npc_herrero', expiring.id), /activo/i);

  const noStockPath = join(dir, 'no_stock.db');
  const noStockGame = new Game(new Store(openDb(noStockPath)), { noAnimals: true, fixedClock: true });
  const cNoStock = noStockGame.createCharacter(103, 'SinStock', '#557733', 'agricultura');
  const farm = noStockGame.store.npcs.get('npc_agricultor');
  farm.stock = {};
  noStockGame.store.save('npcs', farm);
  noStockGame.store.flush();
  const goldEntriesBefore = noStockGame.store.db.prepare('SELECT COUNT(*) AS n FROM ledger_entries').get().n;
  const assetCountBefore = noStockGame.store.db.prepare('SELECT COUNT(*) AS n FROM item_assets').get().n;
  const noOffer = noStockGame.getNpcContracts('npc_agricultor', cNoStock.id);
  assert.equal(noOffer.contract, null, 'Sin recompensa física disponible no se crea ni se promete un encargo');
  assert.equal(noStockGame.store.db.prepare('SELECT COUNT(*) AS n FROM ledger_entries').get().n, goldEntriesBefore,
    'Los encargos sin stock tampoco crean oro ni asientos de oro');
  assert.equal(noStockGame.store.db.prepare('SELECT COUNT(*) AS n FROM item_assets').get().n, assetCountBefore,
    'Crear o consultar encargos no genera objetos P1');
  noStockGame.store.close();

  console.log('  ✔ [1/1] Encargos NPC dinámicos: necesidades/stock reales, rechazo, persistencia, negociación, entrega P1 atómica, vencimiento, sin oro ni duplicación');
} finally {
  try { game?.store.close(); } catch {}
  rmSync(dir, { recursive: true, force: true });
}
