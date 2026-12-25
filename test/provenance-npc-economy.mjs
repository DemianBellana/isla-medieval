// Suite integral de pruebas de Economía de Objetos con Procedencia Real, Inventarios Físicos y Parcelas Globales.
// Etapas: P1 (Procedencia) → P2 (Economía Física NPC) → P3 (Gemini/Historia/Vender/M10) → P4 (Catálogo Global 4 Categorías + Límites 3D).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, Store } from '../server/db.js';
import { Game } from '../server/game.js';
import { height, sectorNodes, SPAWN } from '../shared/world.js';
import {
  PARCEL_SIZE, PARCEL_CATEGORIES, PARCEL_CATEGORY_META,
  parcelBuyable, parcelPrice, parcelCategory,
} from '../shared/parcels.js';
import { NPC_MERCHANT_IDS, NPC_ECONOMY, npcLedgerAcct } from '../shared/npc-economy.js';
import { perceiveNpcWorld } from '../server/ai/perception.js';
import { clearNpcReplyCacheForTests } from '../server/ai/llm-client.js';
import { resetQuotaStateForTests } from '../server/ai/quota-guard.js';

let passed = 0;
function ok(cond, msg) {
  assert.equal(Boolean(cond), true, msg);
  passed++;
  console.log(`  ✔ [${String(passed).padStart(2, '0')}] ${msg}`);
}

const sock = () => ({ readyState: 1, log: [], send(s) { this.log.push(JSON.parse(s)); }, close() { this.readyState = 3; } });
const putAt = (c, x, z) => { c.x = x; c.z = z; c.y = height(x, z); };

const dir = mkdtempSync(join(tmpdir(), 'ps1-prov-'));
const dbPath = join(dir, 'provenance.db');

try {
  console.log('=== ETAPA P1: Motor de Procedencia Real, Linaje, Splits, Transferencias y Auditoría Física ===');
  const db = openDb(dbPath);
  const store = new Store(db);
  const g = new Game(store, { noAnimals: true, fixedClock: true });

  // 1. Inventarios iniciales y stock NPC quedan respaldados automáticamente sin discrepancias
  const a1 = g.createCharacter(701, 'MineroAldo', '#335577', 'mineria');
  const a2 = g.createCharacter(702, 'HerreraBerta', '#774433', 'herreria');
  const a3 = g.createCharacter(703, 'ViajeroCiro', '#446644', 'comercio');
  a2.coins = 200; g.ledgerMint(a2, 200, 'Oro inicial prueba Berta'); g.store.save('characters', a2);
  a3.coins = 200; g.ledgerMint(a3, 200, 'Oro inicial prueba Ciro'); g.store.save('characters', a3);
  const s1 = g.join(sock(), 701, a1.id);
  const s2 = g.join(sock(), 702, a2.id);
  const s3 = g.join(sock(), 703, a3.id);

  const aud0 = g.auditProvenance();
  ok(aud0.ok && aud0.totalTrackedUnits > 0 && aud0.mismatches.length === 0,
    `[P1-01] Arranque e inventario inicial respaldados al 100% en item_assets (${aud0.totalTrackedUnits} unidades, 0 desvíos)`);

  // 2. Recolección real (árbol con hacha y roca con pico) registra recolector, bioma y origen 'gather'
  let treeNode = null, rockNode = null, pebbleNode = null;
  for (let sx = -4; sx <= 4 && (!treeNode || !rockNode || !pebbleNode); sx++) {
    for (let sz = -4; sz <= 4 && (!treeNode || !rockNode || !pebbleNode); sz++) {
      for (const n of sectorNodes(sx, sz)) {
        if (Math.hypot(n.x - SPAWN.x, n.z - SPAWN.z) <= SPAWN.r + 6) continue;
        if (!treeNode && n.type === 'arbol') treeNode = n;
        if (!rockNode && n.type === 'roca') rockNode = n;
        if (!pebbleNode && n.type === 'piedrita') pebbleNode = n;
      }
    }
  }
  s1.cool.craft = 0; g.craft(s1, { recipe: 'hacha' });
  s1.cool.craft = 0; g.craft(s1, { recipe: 'pico' });
  g.equipOp(s1, { op: 'equip', item: 'hacha', slot: 'mainHand' });
  putAt(a1, treeNode.x + 1.0, treeNode.z);
  a1.energy = 100; s1.cool.gather = 0; g.gather(s1, { id: treeNode.id });
  g.equipOp(s1, { op: 'equip', item: 'pico', slot: 'mainHand' });
  putAt(a1, rockNode.x + 1.0, rockNode.z);
  a1.energy = 100; s1.cool.gather = 0; g.gather(s1, { id: rockNode.id });
  const woodAssets = g.provInspectItem('player', a1.id, 'madera');
  const gatheredWood = woodAssets.find(x => x.originKind === 'gather');
  ok(Boolean(gatheredWood) && gatheredWood.originActorName === 'MineroAldo' && Boolean(gatheredWood.originBiome),
    `[P1-02] Recolección registra lote con recolector (${gatheredWood.originActorName}) y bioma (${gatheredWood.originBiome})`);

  // 3. Split atómico al transferir parte de un lote a un cofre y luego retirarlo
  const cx = 52, cz = 10;
  const chestObj = { id: 'chest_p1', type: 'cofre', x: cx, y: height(cx, cz), z: cz, rot: 0, owner: a1.id, ownerName: a1.name, hp: 200, maxHp: 200, inv: {} };
  g.store.save('structures', chestObj); g.index(chestObj);
  putAt(a1, cx + 1, cz);
  g.chest(s1, { id: chestObj.id, item: 'madera', qty: 3, put: true });
  const chestWood = g.provInspectItem('chest', chestObj.id, 'madera');
  g.chest(s1, { id: chestObj.id, item: 'madera', qty: 2, put: false });
  const audChest = g.auditProvenance();
  ok(chestWood.length >= 1 && chestWood[0].qtyRemaining === 3 && audChest.ok,
    '[P1-03] División atómica (split) de lotes al depositar/retirar de cofre mantiene procedencia y conservación exacta');

  // 4. Cadena completa multi-etapa: MineroAldo extrae hierro -> funde lingote en horno -> vende lingote en mercado -> HerreraBerta forja espada
  // Simular extracción real de mineral de hierro por MineroAldo (vía provMint gather + inv)
  g.give(a1, { hierro: 4, madera: 6 }, { originKind: 'gather', actorKind: 'player', actorId: a1.id, actorName: a1.name, biome: 'montana', note: 'Minado en veta de hierro' });
  const furnace = { id: 'horno_p1', type: 'horno', x: cx + 2, y: height(cx + 2, cz), z: cz, rot: 0, owner: a1.id, ownerName: a1.name, hp: 250, maxHp: 250 };
  g.store.save('structures', furnace); g.index(furnace);
  putAt(a1, cx + 2, cz + 1);
  g.smeltOp(s1, { id: furnace.id, op: 'fuel', item: 'madera' });
  g.smeltOp(s1, { id: furnace.id, op: 'fuel', item: 'madera' });
  g.smeltOp(s1, { id: furnace.id, op: 'start', recipe: 'hierro' });
  g.tickGold(60); // completa fundición
  g.smeltOp(s1, { id: furnace.id, op: 'collect' });
  const ingotList = g.provInspectItem('player', a1.id, 'lingote');
  ok(ingotList.length === 1 && ingotList[0].originKind === 'smelt' && ingotList[0].materials.some(m => m.itemKey === 'hierro' && m.originActor === 'MineroAldo'),
    '[P1-04] Horno de fundición preserva linaje exacto: lingote fundido ligado al lote de hierro minado por MineroAldo');

  // 5. Venta en mercado P2P (Aldo -> Berta) conserva exactamente el mismo asset_id y evento de compra
  putAt(a1, SPAWN.x, SPAWN.z + 2);
  putAt(a2, SPAWN.x + 1, SPAWN.z + 2);
  const ingotId = ingotList[0].id;
  g.market(s1, { op: 'sell', item: 'lingote', qty: 1, price: 30, stall: null });
  const listing = [...g.store.listings.values()].find(l => l.seller === a1.id && l.item === 'lingote');
  g.market(s2, { op: 'buy', id: listing.id, stall: null });
  const bertaIngot = g.provGetAssetHistory(ingotId);
  ok(bertaIngot.holderKind === 'player' && bertaIngot.holderId === a2.id && bertaIngot.events.some(e => e.event_type === 'market_buy' && e.gold_amount === 30),
    '[P1-05] Venta en Mercado P2P transfiere el mismo asset_id con historial de precio y traspaso intacto');

  // 6. HerreraBerta forja una Espada de hierro con ese lingote (linaje multinivel: MineroAldo -> lingote -> HerreraBerta -> espada)
  const forja = { id: 'forja_p1', type: 'forja', x: 42, y: height(42, 16), z: 16, rot: 0, owner: a2.id, ownerName: a2.name, hp: 250, maxHp: 250 };
  g.store.save('structures', forja); g.index(forja);
  putAt(a2, 43, 16);
  // Dar los 4 lingotes restantes y cuero reales para la receta de espada (5 lingote + 2 cuero)
  g.give(a2, { lingote: 4, cuero: 2 }, { originKind: 'gather', actorKind: 'player', actorId: a2.id, actorName: a2.name, biome: 'pradera' });
  a2.xp.herreria = 200; // nivel suficiente para forjar espada
  s2.cool.craft = 0;
  g.craft(s2, { recipe: 'espada' });
  const swordDossier = g.provInspectItem('player', a2.id, 'espada')[0];
  const hasAldoIron = swordDossier.materials.some(m => m.itemKey === 'lingote' && (m.parents ?? []).some(p => p.itemKey === 'hierro' && p.originActor === 'MineroAldo'));
  ok(Boolean(swordDossier) && swordDossier.kind === 'artifact' && swordDossier.crafterName === 'HerreraBerta' && hasAldoIron,
    '[P1-06] Espada es artefacto único con linaje multinivel real (Forjada por HerreraBerta ← lingote ← hierro de MineroAldo)');

  // 7. Intercambio P2P (Berta -> Ciro) transfiere el artefacto espada y registra evento p2p_trade
  putAt(a2, SPAWN.x + 12, SPAWN.z + 3);
  putAt(a3, SPAWN.x + 13, SPAWN.z + 3);
  g.trade(s2, { op: 'request' });
  g.trade(s3, { op: 'request' });
  g.trade(s2, { op: 'offer', items: { espada: 1 }, coins: 0 });
  g.trade(s3, { op: 'offer', items: {}, coins: 50 });
  g.trade(s2, { op: 'confirm', seen: { items: {}, coins: 50 } });
  g.trade(s3, { op: 'confirm', seen: { items: { espada: 1 }, coins: 0 } });
  const swordAfterTrade = g.provGetAssetHistory(swordDossier.id);
  ok(swordAfterTrade.holderId === a3.id && swordAfterTrade.events.some(e => e.event_type === 'p2p_trade'),
    '[P1-07] Intercambio P2P conserva exactamente el mismo asset_id de la espada y registra la venta a ViajeroCiro');

  // 8. Compra a NPC (Borin) registra el paso por el comerciante en merchantsPassed
  const borinRt = g.npcRuntime.get('npc_herrero');
  putAt(a3, borinRt.x, borinRt.z + 1.5);
  g.npcOp(s3, { id: 'npc_herrero', op: 'buy', item: 'hacha', qty: 1 });
  const npcAxe = g.provInspectItem('player', a3.id, 'hacha')[0];
  ok(Boolean(npcAxe) && npcAxe.merchantsPassed.includes('Borin') && npcAxe.events.some(e => e.event_type === 'bought_from_npc' && e.gold_amount === 16),
    '[P1-08] Compra a NPC transfiere activo físico real y registra a Borin en merchantsPassed');

  // 9. Rotura por desgaste y consumo registran estado final ('broken' / 'consumed') sin borrar historia
  a3.dur.hacha = 1;
  g.consumeToolDurability(a3, 'hacha');
  const brokenAxe = g.provGetAssetHistory(npcAxe.id);
  ok(brokenAxe.status === 'broken' && brokenAxe.qtyRemaining === 0 && brokenAxe.events.some(e => e.event_type === 'broken'),
    '[P1-09] Herramienta rota queda registrada como status=broken conservando toda su historia comercial');

  // 10. Muerte -> bolsa -> saqueo conserva la espada y sus eventos drop_bag + loot_bag
  putAt(a3, 60, 12);
  g.die(a3, 'prueba de bolsa');
  const deathBag = [...g.store.bags.values()][0];
  putAt(a2, deathBag.x + 0.5, deathBag.z);
  g.loot(s2, { id: deathBag.id });
  const swordLooted = g.provGetAssetHistory(swordDossier.id);
  ok(swordLooted.holderId === a2.id
    && swordLooted.events.some(e => e.event_type === 'drop_bag')
    && swordLooted.events.some(e => e.event_type === 'loot_bag'),
    '[P1-10] Caída en bolsa al morir y saqueo mantienen trazabilidad intacta del artefacto');

  // 11. Consulta cliente provenanceOp devuelve dossier completo y seguro
  const resInspect = g.provenanceOp(s2, { op: 'inspect', item: 'espada' });
  ok(resInspect.assets.length === 1 && resInspect.assets[0].id === swordDossier.id,
    '[P1-11] provenanceOp devuelve ficha de historia real del objeto para inspección en cliente');

  // 12. Persistencia tras reinicio + doble invariante (oro diff=0 Y activos físicos mismatches=0)
  g.persist();
  db.close();
  const db2 = openDb(dbPath);
  const g2 = new Game(new Store(db2), { noAnimals: true, fixedClock: true });
  const swordPersisted = g2.provGetAssetHistory(swordDossier.id);
  const audProv = g2.auditProvenance();
  const audGold = g2.auditEconomy();
  ok(swordPersisted.id === swordDossier.id
    && swordPersisted.events.length === swordLooted.events.length
    && audProv.ok && audProv.mismatches.length === 0
    && audGold.ok && audGold.diff === 0 && audGold.bankBalanceDiff === 0,
    `[P1-12] Persistencia tras reinicio verificada: conservación física (${audProv.totalTrackedUnits} u., 0 desvíos) + oro global (diff=0)`);

  db2.close();
  console.log(`\n✅ Etapa P1 verificada: ${passed}/12 pruebas aprobadas.`);

  // =========================================================================
  // ETAPA P2 — Economía Física Real de los 7 NPC (cuentas individuales, sin reposición mágica,
  // npcOp: 'sell', producción por insumos, comercio inter-NPC, concurrencia y persistencia)
  // =========================================================================
  console.log('\n=== ETAPA P2: Economía Física Real de los 7 NPC, Producción por Insumos y Comercio Inter-NPC ===');
  const dbP2Path = join(dir, 'etapa_p2.db');
  const dbP2 = openDb(dbP2Path);
  const gp = new Game(new Store(dbP2), { noAnimals: true, fixedClock: true });

  // [P2-01] Cuentas económicas individuales por NPC con capital fundacional finito (diff = 0)
  const audStart = gp.auditEconomy();
  const provStart = gp.auditProvenance();
  const allNpcFunded = NPC_MERCHANT_IDS.every(id => gp.getNpcGold(id) === NPC_ECONOMY[id].initialCapital && gp.getNpcGold(id) > 0);
  ok(allNpcFunded && audStart.ok && audStart.diff === 0 && provStart.ok,
    `[P2-01] Cuentas individuales npc:<id> dotadas una sola vez (${audStart.holdings.npcGoldTotal} oro en 5 talleres, diff=0, 0 desvíos físicos)`);

  // [P2-02] Eliminación total de reposición mágica: taller sin insumos produce 0 aunque pasen horas
  const borinSaved = gp.store.npcs.get('npc_herrero');
  // Consumir todo el stock físico real de Borin para dejar su taller completamente vacío
  gp.provConsume('npc', 'npc_herrero', { ...borinSaved.stock }, { note: 'Vaciado de prueba P2' });
  borinSaved.stock = {};
  gp.store.save('npcs', borinSaved);
  gp.time += 36000; // +10 horas de juego
  gp._lastInterNpcTrade = gp.time; // aislar de comercio inter-NPC (que se prueba en P2-08)
  gp._npcProdAcc = 20;
  gp.tickNpcs(1);
  const craftEmpty = gp.npcRunCraftCycle('npc_herrero');
  ok(Object.keys(borinSaved.stock).length === 0 && !craftEmpty.produced && craftEmpty.reason === 'no_materials' && craftEmpty.shortages.length > 0,
    '[P2-02] Sin reposición mágica: taller vacío tras +10 h produce 0 ítems y reporta faltantes reales de materias primas');

  // [P2-03] Jugador vende materias primas reales (npcOp: 'sell') y compra producto; precios dinámicos y anti-arbitraje
  const pMinero = gp.createCharacter(801, 'MineroReal', '#335577', 'mineria');
  const pComprador = gp.createCharacter(802, 'CompradorDos', '#774433', 'comercio');
  pComprador.coins = 300; gp.ledgerMint(pComprador, 300, 'Oro prueba CompradorDos'); gp.store.save('characters', pComprador);
  const sp1 = gp.join(sock(), 801, pMinero.id);
  const sp2 = gp.join(sock(), 802, pComprador.id);
  const borinRtP2 = gp.npcRuntime.get('npc_herrero');
  putAt(pMinero, borinRtP2.x, borinRtP2.z + 1.5);
  putAt(pComprador, borinRtP2.x + 1.0, borinRtP2.z + 1.5);

  gp.give(pMinero, { hierro: 9, madera: 6, cuero: 2, piedra: 4 }, {
    originKind: 'gather', actorKind: 'player', actorId: pMinero.id, actorName: pMinero.name, biome: 'montana', note: 'Minado en cordillera',
  });
  const borinGold0 = gp.getNpcGold('npc_herrero');
  const ironPriceLowStock = gp.getNpcBuyPrice('npc_herrero', 'hierro'); // stock 0 -> +25% urgencia
  const failedSellBefore = {
    playerCoins: pMinero.coins,
    playerIron: pMinero.inv.hierro,
    npcGold: gp.getNpcGold('npc_herrero'),
    npcIron: gp.store.npcs.get('npc_herrero').stock.hierro ?? 0,
    ledgerEntries: gp.store.db.prepare('SELECT COUNT(*) AS n FROM ledger_entries').get().n,
  };
  const originalFlush = gp.store.flush.bind(gp.store);
  gp.store.flush = () => { throw new Error('injected NPC sale persistence failure'); };
  try {
    assert.throws(() => gp.npcOp(sp1, { id: 'npc_herrero', op: 'sell', item: 'hierro', qty: 1 }), /injected NPC sale persistence failure/);
  } finally {
    gp.store.flush = originalFlush;
  }
  ok(pMinero.coins === failedSellBefore.playerCoins
    && pMinero.inv.hierro === failedSellBefore.playerIron
    && gp.getNpcGold('npc_herrero') === failedSellBefore.npcGold
    && (gp.store.npcs.get('npc_herrero').stock.hierro ?? 0) === failedSellBefore.npcIron
    && gp.store.db.prepare('SELECT COUNT(*) AS n FROM ledger_entries').get().n === failedSellBefore.ledgerEntries
    && gp.auditEconomy().ok && gp.auditProvenance().ok,
    '[P2-03a] Un fallo al persistir una venta NPC sin opId revierte caja, inventario, stock y procedencia juntos');
  const sellRes1 = gp.npcOp(sp1, { id: 'npc_herrero', op: 'sell', item: 'hierro', qty: 9, opId: 'sell_iron_9' });
  const ironPriceAfter = gp.getNpcBuyPrice('npc_herrero', 'hierro');
  gp.npcOp(sp1, { id: 'npc_herrero', op: 'sell', item: 'madera', qty: 6, opId: 'sell_wood_6' });
  gp.npcOp(sp1, { id: 'npc_herrero', op: 'sell', item: 'cuero', qty: 2, opId: 'sell_leather_2' });
  const worldGoldBeforeStone = gp.auditEconomy().actualTotal;
  const playerGoldBeforeStone = pMinero.coins;
  const npcGoldBeforeStone = gp.getNpcGold('npc_herrero');
  gp.npcOp(sp1, { id: 'npc_herrero', op: 'sell', item: 'piedra', qty: 4, opId: 'sell_stone_4' });
  const borinGoldAfterBuys = gp.getNpcGold('npc_herrero');
  const stoneSaleAudit = gp.auditEconomy();
  // Verificar anti-arbitraje en Bruno (vende y compra madera)
  const brunoSellWood = gp.getNpcSellPrice('npc_carpintero', 'madera');
  const brunoBuyWood = gp.getNpcBuyPrice('npc_carpintero', 'madera');
  ok(sellRes1.ok && ironPriceLowStock > ironPriceAfter && pMinero.coins > 0
    && borinGoldAfterBuys === borinGold0 - pMinero.coins
    && brunoBuyWood < brunoSellWood
    && stoneSaleAudit.ok && stoneSaleAudit.actualTotal === worldGoldBeforeStone
    && pMinero.coins - playerGoldBeforeStone === npcGoldBeforeStone - gp.getNpcGold('npc_herrero'),
    `[P2-03] La piedra se paga desde la caja finita del herrero sin crear oro (global=${worldGoldBeforeStone}); precio dinámico ${ironPriceLowStock}→${ironPriceAfter}, anti-arbitraje ${brunoBuyWood}<${brunoSellWood}`);

  // [P2-04] Producción física real de Borin: funde 3× hierro->lingote y forja espada con linaje P1 del MineroReal
  const c1 = gp.npcRunCraftCycle('npc_herrero', { recipeOut: 'lingote' });
  const c2 = gp.npcRunCraftCycle('npc_herrero', { recipeOut: 'lingote' });
  const c3 = gp.npcRunCraftCycle('npc_herrero', { recipeOut: 'lingote' });
  const cSword = gp.npcRunCraftCycle('npc_herrero', { recipeOut: 'espada' });
  const swordAtBorin = gp.provInspectItem('npc', 'npc_herrero', 'espada')[0];
  const tracedToMiner = swordAtBorin?.materials?.some(m => m.itemKey === 'lingote' && (m.parents ?? []).some(p => p.itemKey === 'hierro' && p.originActor === 'MineroReal'));
  const scarceSwordPrice = gp.getNpcSellPrice('npc_herrero', 'espada'); // 1/2 en stock -> precio mayor que base 84
  ok(c1.produced && c2.produced && c3.produced && cSword.produced
    && swordAtBorin?.crafterName === 'Borin' && tracedToMiner && scarceSwordPrice > 84,
    `[P2-04] Borin fundió lingotes y forjó Espada real (linaje ← hierro de MineroReal, precio por escasez 1/2 = ${scarceSwordPrice} oro > 84 base)`);

  const failedBuyBefore = {
    playerCoins: pComprador.coins,
    playerSword: pComprador.inv.espada ?? 0,
    npcGold: gp.getNpcGold('npc_herrero'),
    npcSword: gp.store.npcs.get('npc_herrero').stock.espada ?? 0,
    ledgerEntries: gp.store.db.prepare('SELECT COUNT(*) AS n FROM ledger_entries').get().n,
  };
  const flushBeforeFailedBuy = gp.store.flush.bind(gp.store);
  gp.store.flush = () => { throw new Error('injected NPC purchase persistence failure'); };
  try {
    assert.throws(() => gp.npcOp(sp2, { id: 'npc_herrero', op: 'buy', item: 'espada', qty: 1 }), /injected NPC purchase persistence failure/);
  } finally {
    gp.store.flush = flushBeforeFailedBuy;
  }
  ok(pComprador.coins === failedBuyBefore.playerCoins
    && (pComprador.inv.espada ?? 0) === failedBuyBefore.playerSword
    && gp.getNpcGold('npc_herrero') === failedBuyBefore.npcGold
    && (gp.store.npcs.get('npc_herrero').stock.espada ?? 0) === failedBuyBefore.npcSword
    && gp.store.db.prepare('SELECT COUNT(*) AS n FROM ledger_entries').get().n === failedBuyBefore.ledgerEntries
    && gp.auditEconomy().ok && gp.auditProvenance().ok,
    '[P2-05a] Un fallo al persistir una compra NPC sin opId revierte caja, inventario, stock y procedencia juntos');

  // [P2-05] Borin intenta forjar otra espada SIN materiales restantes -> bloqueado sin inventar insumos
  const cSwordNoMat = gp.npcRunCraftCycle('npc_herrero', { recipeOut: 'espada' });
  ok(!cSwordNoMat.produced && cSwordNoMat.reason === 'no_materials' && (borinSaved.stock.espada ?? 0) === 1,
    '[P2-05] NPC sin materias primas suficientes no puede fabricar (rechazado con no_materials, 0 ítems ficticios)');

  // [P2-06] Dos jugadores compitiendo por la última espada + idempotencia (atomicidad estricta)
  pMinero.coins += 200; gp.ledgerMint(pMinero, 200, 'Oro prueba competencia'); gp.store.save('characters', pMinero);
  const buyP2First = gp.npcOp(sp2, { id: 'npc_herrero', op: 'buy', item: 'espada', qty: 1, opId: 'buy_last_sword_p2' });
  const coinsAfterFirst = pComprador.coins;
  // Replay idempotente con mismo opId no duplica compra ni cobra doble
  gp.npcOp(sp2, { id: 'npc_herrero', op: 'buy', item: 'espada', qty: 1, opId: 'buy_last_sword_p2' });
  let secondPlayerBlocked = false;
  try { gp.npcOp(sp1, { id: 'npc_herrero', op: 'buy', item: 'espada', qty: 1, opId: 'buy_last_sword_p1' }); } catch (e) { secondPlayerBlocked = /Sin existencias/i.test(e.message); }
  const boughtSword = gp.provGetAssetHistory(swordAtBorin.id);
  ok(buyP2First.ok && pComprador.coins === coinsAfterFirst && secondPlayerBlocked
    && boughtSword.holderId === pComprador.id && boughtSword.merchantsPassed.includes('Borin'),
    '[P2-06] Dos jugadores simultáneos + replay opId: solo 1 compra la última espada, sin duplicar ítems ni oro y conservando historia');

  // [P2-07] NPC sin fondos suficientes rechaza comprar a jugador sin crear oro artificial
  const mateoRtP2 = gp.npcRuntime.get('npc_pescador');
  putAt(pMinero, mateoRtP2.x, mateoRtP2.z + 1.5);
  const mateoBal0 = gp.getNpcGold('npc_pescador');
  const mateoSaved = gp.store.npcs.get('npc_pescador');
  // Vaciar depósito de salmón/lubina de Mateo y venderle salmones reales hasta agotar sus fondos
  for (const fishKey of ['salmon', 'lubina', 'trucha']) {
    if (mateoSaved.stock[fishKey]) {
      gp.provConsume('npc', 'npc_pescador', { [fishKey]: mateoSaved.stock[fishKey] }, { note: 'Espacio de prueba fondos' });
      delete mateoSaved.stock[fishKey];
    }
  }
  gp.give(pMinero, { salmon: 5, lubina: 6, trucha: 8 }, { originKind: 'fish', actorKind: 'player', actorId: pMinero.id, actorName: pMinero.name });
  let blockedNoFunds = false;
  for (const [k, q] of [['salmon', 5], ['lubina', 6], ['trucha', 8]]) {
    for (let i = 0; i < q && !blockedNoFunds; i++) {
      try {
        gp.npcOp(sp1, { id: 'npc_pescador', op: 'sell', item: k, qty: 1 });
      } catch (e) {
        if (/fondos suficientes/i.test(e.message)) blockedNoFunds = true;
      }
    }
  }
  ok(blockedNoFunds && gp.getNpcGold('npc_pescador') >= 0 && gp.getNpcGold('npc_pescador') < mateoBal0,
    `[P2-07] NPC sin fondos suficientes (saldo=${gp.getNpcGold('npc_pescador')} oro) rechaza la compra sin imprimir oro artificial`);

  // [P2-08] Comercio real entre dos NPC (Bruno -> Borin: madera) con oro real y transferencia P1
  const brunoGoldBefore = gp.getNpcGold('npc_carpintero');
  const borinGoldBefore = gp.getNpcGold('npc_herrero');
  const brunoWoodBefore = gp.store.npcs.get('npc_carpintero').stock.madera ?? 0;
  const borinWoodBefore = gp.store.npcs.get('npc_herrero').stock.madera ?? 0;
  const route = { seller: 'npc_carpintero', buyer: 'npc_herrero', item: 'madera', qty: 2, minSellerStock: 4 };
  const interBefore = {
    ledgerEntries: gp.store.db.prepare('SELECT COUNT(*) AS n FROM ledger_entries').get().n,
    itemEvents: gp.store.db.prepare('SELECT COUNT(*) AS n FROM item_events').get().n,
  };
  const flushBeforeInterTrade = gp.store.flush.bind(gp.store);
  gp.store.flush = () => {
    flushBeforeInterTrade();
    throw new Error('injected inter-NPC persistence failure');
  };
  try {
    assert.throws(() => gp.npcRunInterNpcTrade(route), /injected inter-NPC persistence failure/);
  } finally {
    gp.store.flush = flushBeforeInterTrade;
  }
  ok(gp.getNpcGold('npc_carpintero') === brunoGoldBefore
    && gp.getNpcGold('npc_herrero') === borinGoldBefore
    && (gp.store.npcs.get('npc_carpintero').stock.madera ?? 0) === brunoWoodBefore
    && (gp.store.npcs.get('npc_herrero').stock.madera ?? 0) === borinWoodBefore
    && gp.store.db.prepare('SELECT COUNT(*) AS n FROM ledger_entries').get().n === interBefore.ledgerEntries
    && gp.store.db.prepare('SELECT COUNT(*) AS n FROM item_events').get().n === interBefore.itemEvents
    && gp.auditEconomy().ok && gp.auditProvenance().ok,
    '[P2-08a] Un fallo tras guardar el comercio entre NPC revierte caja, stock y activos P1 en una transacción');
  const inter = gp.npcRunInterNpcTrade(route);
  const movedWoodHistory = inter.moved?.[0] ? gp.provGetAssetHistory(inter.moved[0].assetId) : null;
  ok(inter.traded
    && gp.getNpcGold('npc_carpintero') === brunoGoldBefore + inter.total
    && gp.getNpcGold('npc_herrero') === borinGoldBefore - inter.total
    && (gp.store.npcs.get('npc_carpintero').stock.madera ?? 0) === brunoWoodBefore - 2
    && (gp.store.npcs.get('npc_herrero').stock.madera ?? 0) === borinWoodBefore + 2
    && movedWoodHistory?.events?.some(e => e.event_type === 'npc_trade'),
    `[P2-08] Comercio entre dos NPC (Bruno → Borin: 2 madera por ${inter.total} oro) mueve oro y activos físicos P1 atómicamente`);

  // [P2-09] Cosecha/pesca natural ligada a recursos reales del mundo (shoal agotable y clima)
  const mateoSaved2 = gp.store.npcs.get('npc_pescador');
  for (const fk of ['sardina', 'carpa', 'trucha']) {
    if (mateoSaved2.stock[fk]) {
      gp.provConsume('npc', 'npc_pescador', { [fk]: mateoSaved2.stock[fk] }, { note: 'Espacio prueba pesca' });
      delete mateoSaved2.stock[fk];
    }
  }
  const shEast = gp.shoal(118, -1);
  gp.store.save('shoals', { id: shEast.id, stock: 1, at: gp.time }); // banco casi agotado (< 2)
  const mateoEmptyShoal = gp.npcRunHarvestCycle('npc_pescador');
  gp.store.save('shoals', { id: shEast.id, stock: 10, at: gp.time });
  const mateoFullShoal = gp.npcRunHarvestCycle('npc_pescador');
  const shEastAfter = gp.shoal(118, -1);
  const claraSaved = gp.store.npcs.get('npc_agricultor');
  for (const ck of ['trigo', 'zanahoria', 'hierba', 'fruta']) {
    if (claraSaved.stock[ck]) {
      gp.provConsume('npc', 'npc_agricultor', { [ck]: claraSaved.stock[ck] }, { note: 'Espacio prueba huerta' });
      delete claraSaved.stock[ck];
    }
  }
  gp.weatherState = { current: 'tormenta', prev: 'tormenta', startedAt: 0, duration: 9999, nextChangeAt: 9999 };
  const claraStorm = gp.npcRunHarvestCycle('npc_agricultor');
  ok(!mateoEmptyShoal.harvested && mateoEmptyShoal.reason === 'shoal_depleted'
    && mateoFullShoal.harvested && shEastAfter.stock === 9
    && !claraStorm.harvested && claraStorm.reason === 'bad_weather',
    '[P2-09] Pesca de Mateo agota banco real (shoals) y huerta de Clara se frena en tormenta (cero recursos mágicos)');

  // [P2-10] Persistencia tras reinicio + auditoría completa de procedencia y economía global (diff=0, 0 desvíos)
  const snapBorinGold = gp.getNpcGold('npc_herrero');
  const snapBrunoGold = gp.getNpcGold('npc_carpintero');
  const snapBorinWood = gp.store.npcs.get('npc_herrero').stock.madera ?? 0;
  gp.persist();
  dbP2.close();

  const dbP2R = openDb(dbP2Path);
  const gp2 = new Game(new Store(dbP2R), { noAnimals: true, fixedClock: true });
  const audP2Gold = gp2.auditEconomy();
  const audP2Prov = gp2.auditProvenance();
  const swordPersistedP2 = gp2.provGetAssetHistory(swordAtBorin.id);
  ok(gp2.getNpcGold('npc_herrero') === snapBorinGold
    && gp2.getNpcGold('npc_carpintero') === snapBrunoGold
    && (gp2.store.npcs.get('npc_herrero').stock.madera ?? 0) === snapBorinWood
    && swordPersistedP2?.holderId === pComprador.id
    && audP2Gold.ok && audP2Gold.diff === 0 && audP2Gold.bankBalanceDiff === 0
    && audP2Prov.ok && audP2Prov.mismatches.length === 0,
    `[P2-10] Persistencia tras reinicio + doble auditoría exacta (oro diff=0, bankDiff=0, activos=${audP2Prov.totalTrackedUnits} u., 0 desvíos)`);

  dbP2R.close();
  console.log(`\n✅ Etapas P1 + P2 verificadas: ${passed}/25 pruebas aprobadas.`);

  // =========================================================================
  // ETAPA P3 — Gemini con contexto real P1/P2, Historia del Objeto, Pestaña Vender y Misión 10
  // =========================================================================
  console.log('\n=== ETAPA P3: Gemini con Procedencia/Faltantes, Historia del Objeto, Ventas Simultáneas y Misión 10 ===');
  const dbP3Path = join(dir, 'etapa_p3.db');
  const dbP3 = openDb(dbP3Path);
  const g3 = new Game(new Store(dbP3), { noAnimals: true, fixedClock: true });

  const v1 = g3.createCharacter(901, 'VendedorUno', '#335577', 'mineria');
  const v2 = g3.createCharacter(902, 'VendedorDos', '#774433', 'pesca');
  v1.coins = 50; g3.ledgerMint(v1, 50, 'Oro inicial P3 v1'); g3.store.save('characters', v1);
  v2.coins = 50; g3.ledgerMint(v2, 50, 'Oro inicial P3 v2'); g3.store.save('characters', v2);
  const sv1 = g3.join(sock(), 901, v1.id);
  const sv2 = g3.join(sock(), 902, v2.id);

  // [P3-01] Venta real de materiales a Borin y rechazo limpio de producto que NO compra (sardina)
  const borinP3 = g3.npcRuntime.get('npc_herrero');
  putAt(v1, borinP3.x, borinP3.z + 1.5);
  putAt(v2, borinP3.x + 1.0, borinP3.z + 1.5);
  g3.give(v1, { hierro: 6, sardina: 2 }, { originKind: 'gather', actorKind: 'player', actorId: v1.id, actorName: v1.name, biome: 'montana' });
  let wrongItemBlocked = false;
  try { g3.npcOp(sv1, { id: 'npc_herrero', op: 'sell', item: 'sardina', qty: 1 }); } catch (e) { wrongItemBlocked = /no compra/i.test(e.message); }
  // Vaciar hierro/espada de Borin para comprobar faltantes reales y producción con el hierro de VendedorUno
  const borinSt3 = g3.store.npcs.get('npc_herrero');
  for (const k of ['hierro', 'lingote', 'espada']) {
    if (borinSt3.stock[k]) { g3.provConsume('npc', 'npc_herrero', { [k]: borinSt3.stock[k] }, { note: 'Reset prueba P3' }); delete borinSt3.stock[k]; }
  }
  const sellIron = g3.npcOp(sv1, { id: 'npc_herrero', op: 'sell', item: 'hierro', qty: 6, opId: 'p3_sell_iron_6' });
  ok(wrongItemBlocked && sellIron.ok && v1.coins === 50 + sellIron.total,
    `[P3-01] Borin rechaza sardina (no es su rubro) y compra 6× hierro a VendedorUno por +${sellIron.total} oro`);

  // [P3-02] Rechazo por falta de fondos en Clara sin imprimir oro (drenando su caja real)
  const claraRt3 = g3.npcRuntime.get('npc_agricultor');
  putAt(v2, claraRt3.x, claraRt3.z + 1.5);
  const claraSt3 = g3.store.npcs.get('npc_agricultor');
  for (const ck of ['zanahoria', 'trigo', 'fruta', 'baya']) {
    if (claraSt3.stock[ck]) { g3.provConsume('npc', 'npc_agricultor', { [ck]: claraSt3.stock[ck] }, { note: 'Espacio prueba P3' }); delete claraSt3.stock[ck]; }
  }
  // Dejar la caja de Clara casi vacía (asiento real al sumidero) para forzar el rechazo sin depender de los precios
  g3.postGoldEntry({ txType: 'destroy', debitAcct: 'npc:npc_agricultor', creditAcct: 'sink:destroyed', amount: g3.getNpcGold('npc_agricultor') - 20, category: 'test', reason: 'Preparación de prueba P3' });
  g3.give(v2, { zanahoria: 16, trigo: 20, fruta: 14, baya: 12 }, { originKind: 'harvest', actorKind: 'player', actorId: v2.id, actorName: v2.name, biome: 'pradera' });
  let claraNoFunds = false;
  for (const [k, q] of [['zanahoria', 16], ['trigo', 20], ['fruta', 14], ['baya', 12]]) {
    for (let i = 0; i < q && !claraNoFunds; i++) {
      try { g3.npcOp(sv2, { id: 'npc_agricultor', op: 'sell', item: k, qty: 1 }); } catch (e) {
        if (/fondos suficientes/i.test(e.message)) claraNoFunds = true;
      }
    }
  }
  ok(claraNoFunds && g3.getNpcGold('npc_agricultor') >= 0,
    `[P3-02] Clara rechaza ventas al quedar sin fondos reales (saldo=${g3.getNpcGold('npc_agricultor')} oro, 0 oro artificial)`);

  // [P3-03] Historia completa de un objeto fabricado por Borin (hierro de VendedorUno -> lingote -> hacha_hierro -> comprado por VendedorDos)
  g3.npcRunCraftCycle('npc_herrero', { recipeOut: 'lingote' });
  g3.npcRunCraftCycle('npc_herrero', { recipeOut: 'lingote' });
  if (borinSt3.stock.hacha_hierro) {
    g3.provConsume('npc', 'npc_herrero', { hacha_hierro: borinSt3.stock.hacha_hierro }, { note: 'Espacio forja P3' });
    delete borinSt3.stock.hacha_hierro;
  }
  const forgedAxe = g3.npcRunCraftCycle('npc_herrero', { recipeOut: 'hacha_hierro' });
  putAt(v2, borinP3.x + 1.0, borinP3.z + 1.5);
  v2.coins += 100; g3.ledgerMint(v2, 100, 'Oro prueba compra hacha'); g3.store.save('characters', v2);
  g3.npcOp(sv2, { id: 'npc_herrero', op: 'buy', item: 'hacha_hierro', qty: 1, opId: 'p3_buy_forged_axe' });
  const histRes = g3.provenanceOp(sv2, { op: 'inspect', item: 'hacha_hierro' });
  const dossier = histRes.assets[0];
  const deepMiner = dossier?.materials?.some(m => m.itemKey === 'lingote' && (m.parents ?? []).some(p => p.itemKey === 'hierro' && p.originActor === 'VendedorUno'));
  ok(forgedAxe.produced && dossier?.crafterName === 'Borin' && deepMiner && dossier.merchantsPassed.includes('Borin')
    && dossier.events.some(e => e.event_type === 'bought_from_npc'),
    '[P3-03] Historia completa del Hacha de hierro: forjada por Borin ← lingotes ← hierro de VendedorUno → comprada por VendedorDos');

  // [P3-04] Gemini recibe contexto real P1 (procedencia) y P2 (oro real en caja, buyOffers y shortages) vía HTTP sin alterar economía
  const prevP3Env = {
    NPC_AI_PROVIDER: process.env.NPC_AI_PROVIDER,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    NPC_AI_MODEL: process.env.NPC_AI_MODEL,
    NPC_AI_GEMINI_BASE_URL: process.env.NPC_AI_GEMINI_BASE_URL,
  };
  let capturedPrompt = '';
  const mockP3 = createServer((req, res) => {
    let body = '';
    req.on('data', ch => { body += ch; });
    req.on('end', () => {
      const parsed = JSON.parse(body || '{}');
      capturedPrompt = parsed?.systemInstruction?.parts?.[0]?.text || '';
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'Me falta mineral de hierro y lingote para forjar más espadas. Si traés hierro, tengo oro en caja para comprarte.' }] } }],
        usageMetadata: { promptTokenCount: 310, candidatesTokenCount: 32 },
      }));
    });
  });
  await new Promise(r => mockP3.listen(0, '127.0.0.1', r));
  try {
    clearNpcReplyCacheForTests();
    resetQuotaStateForTests();
    process.env.NPC_AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'p3-test-key';
    process.env.NPC_AI_MODEL = 'gemini-3.1-flash-lite';
    process.env.NPC_AI_GEMINI_BASE_URL = `http://127.0.0.1:${mockP3.address().port}/v1beta`;
    const perc = perceiveNpcWorld(g3, 'npc_herrero', v1);
    const coinsPreAi = v1.coins;
    const aiReply = await g3.npcChat(sv1, { id: 'npc_herrero', text: '¿Qué faltantes tenés y qué comprás hoy en tu taller?', _bypassRateLimit: true });
    ok(perc.shortages.length > 0 && perc.buyOffers.length > 0 && perc.provenanceHighlights.length > 0
      && /Faltantes reales en tu taller/i.test(capturedPrompt)
      && /Procedencia real de piezas/i.test(capturedPrompt)
      && /caja real del taller/i.test(capturedPrompt)
      && aiReply.source === 'gemini'
      && aiReply.actions.some(a => a.type === 'open_sell')
      && v1.coins === coinsPreAi,
      '[P3-04] Gemini recibe procedencia P1, faltantes reales P2 y caja real del taller, propone open_sell y no altera economía');
  } finally {
    mockP3.close();
    for (const [k, v] of Object.entries(prevP3Env)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }

  // [P3-05] Dos jugadores vendiendo simultáneamente materias primas hasta llenar el depósito de Borin (atomicidad)
  const roomBeforeDual = 28 - (borinSt3.stock.hierro ?? 0);
  g3.give(v1, { hierro: roomBeforeDual + 6 }, { originKind: 'gather', actorKind: 'player', actorId: v1.id, actorName: v1.name });
  g3.give(v2, { hierro: 5 }, { originKind: 'gather', actorKind: 'player', actorId: v2.id, actorName: v2.name });
  const half1 = Math.floor(roomBeforeDual / 2);
  const canPay1 = Math.min(half1, Math.floor(g3.getNpcGold('npc_herrero') / g3.getNpcBuyPrice('npc_herrero', 'hierro')));
  const rDual1 = g3.npcOp(sv1, { id: 'npc_herrero', op: 'sell', item: 'hierro', qty: canPay1, opId: 'p3_dual_1' });
  const canPay2 = Math.min(5, Math.floor(g3.getNpcGold('npc_herrero') / g3.getNpcBuyPrice('npc_herrero', 'hierro')));
  const rDual2 = canPay2 > 0 ? g3.npcOp(sv2, { id: 'npc_herrero', op: 'sell', item: 'hierro', qty: canPay2, opId: 'p3_dual_2' }) : { ok: true };
  // Intentar vender más de lo que cabe en el depósito real de Borin
  const remRoomNow = Math.max(0, 28 - (borinSt3.stock.hierro ?? 0));
  let excessRejected = false;
  try { g3.npcOp(sv1, { id: 'npc_herrero', op: 'sell', item: 'hierro', qty: remRoomNow + 2, opId: 'p3_dual_excess' }); } catch (e) {
    excessRejected = /fondos suficientes|depósito lleno|solo puede recibir/i.test(e.message);
  }
  ok(rDual1.ok && rDual2.ok && excessRejected,
    '[P3-05] Dos jugadores vendiendo simultáneamente al mismo NPC: transacciones atómicas y rechazo limpio al exceder tope/fondos');

  // [P3-06] Misión 10 completa conectada con venta real a NPC, compra real a NPC, consulta al Banco Real y Terrenos -> libertad total
  const guideRt3 = g3.npcRuntime.get('npc_guia');
  putAt(v1, guideRt3.x, guideRt3.z + 1.5);
  g3.tutorialOp(sv1, { op: 'accept' });
  // Avanzar directamente a Misión 10 (M1–M9 ya verificadas en Bloque B) para probar los 4 ganchos económicos reales de Misión 10
  v1.tutorial.step = 10;
  v1.tutorial.completed = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const brunoRt3 = g3.npcRuntime.get('npc_carpintero');
  putAt(v1, brunoRt3.x, brunoRt3.z + 1.5);
  g3.give(v1, { madera: 2 }, { originKind: 'gather', actorKind: 'player', actorId: v1.id, actorName: v1.name });
  g3.npcOp(sv1, { id: 'npc_carpintero', op: 'sell', item: 'madera', qty: 1, opId: 'm10_sell' });
  g3.npcOp(sv1, { id: 'npc_carpintero', op: 'buy', item: 'flecha', qty: 1, opId: 'm10_buy' });
  const bankRt3 = g3.npcRuntime.get('npc_banquero');
  putAt(v1, bankRt3.x, bankRt3.z - 2.0);
  g3.bankOp(sv1, { op: 'open' });
  g3.parcelOp(sv1, { op: 'inspect' });
  ok(v1.tutorial.status === 'completed' && v1.tutorial.completed.length === 10 && v1.tutorial.completed.includes(10),
    '[P3-06] Misión 10 completada con operaciones reales (npcOp sell + buy + Banco Real + Terrenos) -> jugador libre (status=completed)');

  // [P3-07] Persistencia tras reiniciar servidor + doble auditoría exacta (oro diff=0 y procedencia 0 desvíos)
  g3.persist();
  dbP3.close();
  const dbP3R = openDb(dbP3Path);
  const g3R = new Game(new Store(dbP3R), { noAnimals: true, fixedClock: true });
  const audP3Gold = g3R.auditEconomy();
  const audP3Prov = g3R.auditProvenance();
  const axePersisted = g3R.provGetAssetHistory(dossier.id);
  const v1Reloaded = g3R.store.characters.get(v1.id);
  ok(axePersisted?.crafterName === 'Borin'
    && v1Reloaded?.tutorial?.status === 'completed'
    && audP3Gold.ok && audP3Gold.diff === 0 && audP3Gold.bankBalanceDiff === 0
    && audP3Prov.ok && audP3Prov.mismatches.length === 0,
    `[P3-07] Persistencia P3 tras reinicio + doble auditoría exacta (oro diff=0, bankDiff=0, activos=${audP3Prov.totalTrackedUnits} u., 0 desvíos)`);

  dbP3R.close();

  console.log('\n=== ETAPA P4: Catálogo Global de Parcelas (4 Categorías) y Coordenadas Reales para Límites 3D ===');
  const dbP4Path = join(dir, 'etapa_p4.db');
  const dbP4 = openDb(dbP4Path);
  const stP4 = new Store(dbP4);
  const g4 = new Game(stP4, { noAnimals: true, fixedClock: true });

  const colonoA = g4.createCharacter(1001, 'ColonoP4A', '#3b5c42', 'agricultura');
  const colonoB = g4.createCharacter(1002, 'ColonoP4B', '#5c423b', 'construccion');
  colonoA.coins = 500; g4.ledgerMint(colonoA, 500, 'Fondo prueba P4 ColonoA'); g4.store.save('characters', colonoA);
  colonoB.coins = 500; g4.ledgerMint(colonoB, 500, 'Fondo prueba P4 ColonoB'); g4.store.save('characters', colonoB);
  const spA = g4.join(sock(), 1001, colonoA.id);
  const spB = g4.join(sock(), 1002, colonoB.id);

  // [P4-01] Clasificación determinista global: las 4 categorías existen sobre parcelas reales comprables sin duplicar IDs
  const foundByCat = { granja: [], residencial: [], comercial: [], especial: [] };
  const scannedIds = new Set();
  let dupFound = false;
  for (let px = -14; px <= 14; px++) {
    for (let pz = -14; pz <= 14; pz++) {
      const check = parcelBuyable(px, pz);
      if (!check.ok) continue;
      const id = `${px},${pz}`;
      if (scannedIds.has(id)) dupFound = true;
      scannedIds.add(id);
      const cat = parcelCategory(px, pz);
      assert.ok(PARCEL_CATEGORIES.includes(cat), `Categoría válida para ${id}`);
      foundByCat[cat].push({ px, pz, id, cx: check.info.cx, cz: check.info.cz });
    }
  }
  ok(!dupFound && PARCEL_CATEGORIES.every(c => foundByCat[c].length > 0),
    `[P4-01] Clasificación determinista real en las 4 categorías sin duplicados (granja=${foundByCat.granja.length}, residencial=${foundByCat.residencial.length}, comercial=${foundByCat.comercial.length}, especial=${foundByCat.especial.length})`);

  // [P4-02] Servidor valida filtros en parcelOp:'catalog' y solo entrega parcelas reales del catálogo global
  const catAll = g4.parcelOp(spA, { op: 'catalog', category: 'all', status: 'all' });
  const catCom = g4.parcelOp(spA, { op: 'catalog', category: 'comercial', status: 'available' });
  let badCatRejected = false, badStatusRejected = false;
  try { g4.parcelOp(spA, { op: 'catalog', category: 'castillo_magico' }); } catch (e) { badCatRejected = /Categoría.*inválida/i.test(e.message); }
  try { g4.parcelOp(spA, { op: 'catalog', status: 'invalida' }); } catch (e) { badStatusRejected = /estado.*inválido/i.test(e.message); }
  const allUniqIds = new Set(catAll.items.map(i => i.id));
  const everyComValid = catCom.items.length > 0 && catCom.items.every(i =>
    i.category === 'comercial'
    && i.status === 'available'
    && i.size === PARCEL_SIZE
    && i.maxX - i.minX === PARCEL_SIZE
    && i.maxZ - i.minZ === PARCEL_SIZE
    && parcelBuyable(i.px, i.pz).ok
  );
  ok(badCatRejected && badStatusRejected && allUniqIds.size === catAll.items.length && everyComValid && catAll.categories.length === 4,
    `[P4-02] Validación estricta del servidor en parcelOp:'catalog' (${catAll.counts.all} reales, ${catCom.totalMatched} comerciales libres, 0 ficticias/duplicadas)`);

  // [P4-03] Compatibilidad con propiedades existentes pre-P4 (sin campo category): hereda categoría sin tocar dueño, precio ni escritura
  const legacySample = foundByCat.granja[0];
  const expectedLegacyCat = parcelCategory(legacySample.px, legacySample.pz);
  const legacyParcel = {
    id: legacySample.id, px: legacySample.px, pz: legacySample.pz,
    cx: legacySample.cx, cz: legacySample.cz, biome: 'pradera',
    owner: colonoB.id, ownerName: colonoB.name, forSale: null,
    visitorAccess: true, members: {}, boughtAt: 100,
    // Sin campo `category` intencionalmente (simula propiedad persistida antes de P4)
  };
  g4.store.save('parcels', legacyParcel);
  const pubLegacy = g4.publicParcel(legacyParcel);
  const catLegacyCheck = g4.buildParcelCatalog(colonoA, { category: 'granja', status: 'owned' });
  const legacyEntry = catLegacyCheck.items.find(i => i.id === legacySample.id);
  ok(pubLegacy.category === expectedLegacyCat
    && pubLegacy.owner === colonoB.id
    && legacyEntry?.status === 'owned'
    && legacyEntry?.ownerName === colonoB.name
    && legacyEntry?.basePrice === parcelPrice(legacySample.px, legacySample.pz),
    `[P4-03] Compatibilidad pre-P4: propiedad existente (${legacySample.id}) resuelve categoría '${expectedLegacyCat}' sin alterar dueño ni precio`);

  // [P4-04] Compra real preserva precio oficial y categoría, diferencia libre/propia/ocupada/en venta entre dos jugadores
  const targetBuy = foundByCat.comercial[0];
  const officialPrice = parcelPrice(targetBuy.px, targetBuy.pz);
  const coinsBeforeBuy = colonoA.coins;
  putAt(colonoA, targetBuy.cx, targetBuy.cz);
  g4.parcelOp(spA, { op: 'buy', id: targetBuy.id, opId: 'p4_buy_1' });
  const boughtP = g4.store.parcels.get(targetBuy.id);
  const viewA = g4.buildParcelCatalog(colonoA, { category: 'comercial', status: 'mine' });
  const viewB = g4.buildParcelCatalog(colonoB, { category: 'comercial', status: 'owned' });
  const entryA = viewA.items.find(i => i.id === targetBuy.id);
  const entryB = viewB.items.find(i => i.id === targetBuy.id);
  // Poner en venta y comprobar estado 'forSale' para otro jugador
  g4.parcelOp(spA, { op: 'listSale', id: targetBuy.id, price: officialPrice + 25 });
  const viewBSale = g4.buildParcelCatalog(colonoB, { category: 'comercial', status: 'forSale' });
  const entryBSale = viewBSale.items.find(i => i.id === targetBuy.id);
  ok(boughtP?.category === 'comercial'
    && coinsBeforeBuy - colonoA.coins === officialPrice
    && entryA?.status === 'mine'
    && entryB?.status === 'owned'
    && entryBSale?.status === 'forSale' && entryBSale?.price === officialPrice + 25,
    `[P4-04] Compra real (${targetBuy.id}) conserva precio oficial (${officialPrice} oro) y estados diferenciados (mine/owned/forSale)`);

  // [P4-05] Catálogo sin duplicación cuando el jugador camina y la parcela propia está en ambos radios (jugador + plaza)
  const catOverlap = g4.buildParcelCatalog(colonoA, { category: 'all', status: 'all' });
  const catOwned = g4.buildParcelCatalog(colonoA, { category: 'all', status: 'owned' });
  const idsOverlap = catOverlap.items.map(i => i.id);
  const idsOwned = catOwned.items.map(i => i.id);
  const boughtAppearances = idsOverlap.filter(id => id === targetBuy.id).length;
  const ownedTargetCount = idsOwned.filter(id => id === targetBuy.id).length;
  const ownedLegacyCount = idsOwned.filter(id => id === legacySample.id).length;
  ok(new Set(idsOverlap).size === idsOverlap.length
    && new Set(idsOwned).size === idsOwned.length
    && catOverlap.counts.owned === 2
    && boughtAppearances === 1
    && ownedTargetCount === 1
    && ownedLegacyCount === 1,
    `[P4-05] Catálogo global sin duplicados al solapar jugador + plaza (owned=${catOverlap.counts.owned}, ${targetBuy.id}: 1 vez, ${legacySample.id}: 1 vez)`);

  // [P4-06] Persistencia tras reiniciar servidor: categoría, propietario, estado en venta, escritura e historial intactos
  g4.persist();
  dbP4.close();
  const dbP4R = openDb(dbP4Path);
  const g4R = new Game(new Store(dbP4R), { noAnimals: true, fixedClock: true });
  const reloadedBought = g4R.store.parcels.get(targetBuy.id);
  const reloadedLegacy = g4R.store.parcels.get(legacySample.id);
  const spAR = g4R.join(sock(), 1001, colonoA.id);
  const panelReload = g4R.parcelOp(spAR, { op: 'catalog', id: targetBuy.id, category: 'comercial', status: 'mine' });
  const txForBought = [...g4R.store.parcel_tx.values()].filter(t => t.parcelId === targetBuy.id);
  ok(reloadedBought?.category === 'comercial'
    && reloadedBought?.owner === colonoA.id
    && reloadedBought?.forSale === officialPrice + 25
    && g4R.publicParcel(reloadedLegacy)?.category === expectedLegacyCat
    && panelReload.items.some(i => i.id === targetBuy.id)
    && txForBought.length === 1 && txForBought[0].price === officialPrice,
    `[P4-06] Persistencia P4 tras reinicio verificada (categoría, dueño, venta=${reloadedBought?.forSale}, escritura=${txForBought.length})`);

  // [P4-07] Doble auditoría económica y física de procedencia intactas tras operaciones de Etapa P4
  const audP4Gold = g4R.auditEconomy();
  const audP4Prov = g4R.auditProvenance();
  ok(audP4Gold.ok && audP4Gold.diff === 0 && audP4Gold.bankBalanceDiff === 0
    && audP4Prov.ok && audP4Prov.mismatches.length === 0,
    `[P4-07] Doble auditoría Etapa P4 exacta (oro diff=0, bankDiff=0, procedencia=${audP4Prov.totalTrackedUnits} u., 0 desvíos)`);

  // === HERRAMIENTAS OBLIGATORIAS, DURABILIDAD Y RECHAZO DE HERRAMIENTAS ROTAS ===
  console.log('\n=== HERRAMIENTAS OBLIGATORIAS EN SERVIDOR (Pico, Hacha, Durabilidad, Piedritas) ===');
  const dbTPath = join(dir, 'tools_mandatory.db');
  const dbT = openDb(dbTPath);
  const gT = new Game(new Store(dbT), { noAnimals: true, fixedClock: true });
  const lena = gT.createCharacter(1101, 'LenadorReal', '#3b5240', 'carpinteria');
  const sT = gT.join(sock(), 1101, lena.id);
  let tTree = null, tRock = null, tPebble = null;
  for (let sx = -5; sx <= 5 && (!tTree || !tRock || !tPebble); sx++) {
    for (let sz = -5; sz <= 5 && (!tTree || !tRock || !tPebble); sz++) {
      for (const n of sectorNodes(sx, sz)) {
        if (Math.hypot(n.x - SPAWN.x, n.z - SPAWN.z) <= SPAWN.r + 6) continue;
        if (!tTree && n.type === 'arbol') tTree = n;
        if (!tRock && n.type === 'roca') tRock = n;
        if (!tPebble && n.type === 'piedrita') tPebble = n;
      }
    }
  }
  assert.ok(tTree && tRock && tPebble, 'Existen árbol, roca y piedrita reales fuera de la plaza');

  // [T-01] Manos vacías y herramienta incorrecta rechazadas por el servidor (sin entregar recursos)
  const woodBefore = lena.inv.madera ?? 0;
  const stoneBefore = lena.inv.piedra ?? 0;
  putAt(lena, tTree.x + 1.0, tTree.z);
  let bareTreeErr = false, bareRockErr = false, wrongToolTree = false, wrongToolRock = false;
  try { lena.energy = 100; sT.cool.gather = 0; gT.gather(sT, { id: tTree.id }); } catch (e) { bareTreeErr = /hacha/i.test(e.message); }
  putAt(lena, tRock.x + 1.0, tRock.z);
  try { lena.energy = 100; sT.cool.gather = 0; gT.gather(sT, { id: tRock.id }); } catch (e) { bareRockErr = /pico/i.test(e.message); }
  sT.cool.craft = 0; gT.craft(sT, { recipe: 'hacha' });
  sT.cool.craft = 0; gT.craft(sT, { recipe: 'pico' });
  // Con pico equipado no puede talar árbol; con hacha equipada no puede picar roca
  gT.equipOp(sT, { op: 'equip', item: 'pico', slot: 'mainHand' });
  putAt(lena, tTree.x + 1.0, tTree.z);
  try { lena.energy = 100; sT.cool.gather = 0; gT.gather(sT, { id: tTree.id }); } catch (e) { wrongToolTree = /hacha/i.test(e.message); }
  gT.equipOp(sT, { op: 'equip', item: 'hacha', slot: 'mainHand' });
  putAt(lena, tRock.x + 1.0, tRock.z);
  try { lena.energy = 100; sT.cool.gather = 0; gT.gather(sT, { id: tRock.id }); } catch (e) { wrongToolRock = /pico/i.test(e.message); }
  ok(bareTreeErr && bareRockErr && wrongToolTree && wrongToolRock
    && (lena.inv.madera ?? 0) === woodBefore - 6 && (lena.inv.piedra ?? 0) === stoneBefore - 5,
    '[T-01] Servidor bloquea talar árboles y picar rocas a mano o con herramienta incorrecta (0 recursos duplicados)');

  // [T-02] Piedritas sueltas sí se recolectan a mano limpia y registran procedencia real
  gT.equipOp(sT, { op: 'unequip', slot: 'mainHand' });
  putAt(lena, tPebble.x + 0.8, tPebble.z);
  lena.energy = 100; sT.cool.gather = 0; gT.gather(sT, { id: tPebble.id });
  ok((lena.inv.piedra ?? 0) === 1 && gT.gone.has(tPebble.id),
    '[T-02] Piedritas sueltas recolectables a mano (sin duplicación y con agotamiento de nodo)');

  // [T-03] Recolectar con hacha y pico consume durabilidad real en cada golpe
  gT.equipOp(sT, { op: 'equip', item: 'hacha', slot: 'mainHand' });
  putAt(lena, tTree.x + 1.0, tTree.z);
  lena.energy = 100; sT.cool.gather = 0; gT.gather(sT, { id: tTree.id });
  const durAfterAxe = lena.dur.hacha;
  gT.equipOp(sT, { op: 'equip', item: 'pico', slot: 'mainHand' });
  putAt(lena, tRock.x + 1.0, tRock.z);
  lena.energy = 100; sT.cool.gather = 0; gT.gather(sT, { id: tRock.id });
  const durAfterPick = lena.dur.pico;
  ok(durAfterAxe > 0 && durAfterPick > 0 && (lena.inv.madera ?? 0) >= 4 && (lena.inv.piedra ?? 0) >= 5,
    `[T-03] Hacha y pico válidos extraen recursos y descuentan durabilidad real (hacha=${durAfterAxe}, pico=${durAfterPick})`);

  // [T-04] Al llegar durabilidad a 0 la herramienta se rompe, se desequipa y ya no permite recolectar
  lena.dur.pico = 1;
  const stonePreBreak = lena.inv.piedra ?? 0;
  lena.energy = 100; sT.cool.gather = 0; gT.gather(sT, { id: tRock.id }); // último golpe rompe el pico
  const brokeClean = !lena.inv.pico && lena.equip === null && (lena.gear?.mainHand ?? null) === null;
  const stonePostBreak = lena.inv.piedra ?? 0;
  let blockedAfterBreak = false;
  try { lena.energy = 100; sT.cool.gather = 0; gT.gather(sT, { id: tRock.id }); } catch (e) { blockedAfterBreak = /pico/i.test(e.message); }
  // Defensa adicional: una herramienta con durabilidad 0 forzada tampoco permite recolectar
  gT.equipOp(sT, { op: 'equip', item: 'hacha', slot: 'mainHand' });
  lena.dur.hacha = 0;
  putAt(lena, tTree.x + 1.0, tTree.z);
  let blockedZeroDur = false;
  try { lena.energy = 100; sT.cool.gather = 0; gT.gather(sT, { id: tTree.id }); } catch (e) { blockedZeroDur = /hacha/i.test(e.message); }
  const audTGold = gT.auditEconomy();
  const audTProv = gT.auditProvenance();
  ok(brokeClean && blockedAfterBreak && blockedZeroDur && (lena.inv.piedra ?? 0) === stonePostBreak && stonePostBreak > stonePreBreak
    && audTGold.ok && audTGold.diff === 0 && audTProv.ok && audTProv.mismatches.length === 0,
    '[T-04] Herramienta rota se destruye, queda registrada en P1 y bloquea toda recolección posterior (diff=0, 0 desvíos)');

  dbT.close();
  dbP4R.close();
  console.log(`\n✅ Etapas P1 + P2 + P3 + P4 + Herramientas Obligatorias verificadas: ${passed}/43 pruebas aprobadas.`);
} finally {
  try { rmSync(dir, { recursive: true, force: true }); } catch {}
}
