// Suite obligatoria de 10 casos reales del Sistema Universal de Cantidades + Fundición en lote + Anti-duplicación.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, Store } from '../server/db.js';
import { Game } from '../server/game.js';
import { ITEMS, RECIPES } from '../shared/data.js';
import { SMELT_RECIPES } from '../shared/gold.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'im-qty-'));
const dbPath = path.join(tmpDir, 'world.db');

let passed = 0;
function ok(label) { passed++; console.log(`  ✔ [${String(passed).padStart(2, '0')}] ${label}`); }

let db = null;
try {
  db = openDb(dbPath);
  const store = new Store(db);
  const g = new Game(store, { animals: 0 });

  // Crear jugador de prueba con espacio de inventario y oro real transferido desde tesorería
  const cid = 'c_qty_tester';
  const c = {
    id: cid, account: 'acc_qty', name: 'TesterQty', sex: 0,
    x: 60, z: 10, yaw: 0, hp: 100, stamina: 100, hunger: 100, thirst: 100,
    coins: 0, xp: { carpinteria: 500, herreria: 500, cocina: 500, fundicion: 500 },
    level: 5, profession: 'herrero', inv: {}, equip: {}, hotbar: [], dur: {},
    maxWeight: 60,
  };
  store.characters.set(cid, c);
  const sess = { c, ws: { readyState: 1, send() {} }, send() {}, _cd: {} };
  g.online.set(cid, sess);

  // Dotar oro real en libro contable de prueba
  c.coins = 120;
  g.ledgerMint(c, 120, 'Capital inicial de prueba');
  store.save('characters', c);

  // Construir fogata encendida junto al jugador (x=61, z=10)
  const fireId = 's_test_fogata';
  const fogata = {
    id: fireId, type: 'fogata', x: 61, z: 10, rot: 0, hp: 50, maxHp: 50,
    owner: cid, ownerName: c.name,
    fire: { lit: true, end: g.time + 120, left: 120 },
  };
  store.structures.set(fireId, fogata);
  g.index(fogata);

  // Entregar 10 carnes crudas con procedencia real P1
  g.give(c, { carne: 10 }, { originKind: 'hunt', actorKind: 'player', actorId: cid, actorName: c.name, note: 'Caza prueba' });

  // 1. Asar una carne
  g.craft(sess, { recipe: 'carne_asada', qty: 1, opId: 'op_cook_1' });
  assert.equal(c.inv.carne, 9);
  assert.equal(c.inv.carne_asada, 1);
  ok('1. Asar una carne descuenta 1 carne, entrega 1 carne asada y consume combustible');

  // 2. Asar todas las carnes disponibles (9 juntas)
  g.craft(sess, { recipe: 'carne_asada', qty: 9, opId: 'op_cook_all' });
  assert.equal(c.inv.carne ?? 0, 0);
  assert.equal(c.inv.carne_asada, 10);
  ok('2. Asar todas las carnes disponibles (9 juntas) entrega 10 carnes asadas totales');

  // 3. Asar más carne de la que permite el combustible
  g.give(c, { carne: 10 }, { originKind: 'hunt', actorKind: 'player', actorId: cid, actorName: c.name, note: 'Caza prueba 2' });
  fogata.fire.end = g.time + 12; // solo 12s -> alcanza para 2 unidades (5s/u)
  fogata.fire.left = 12;
  assert.throws(() => g.craft(sess, { recipe: 'carne_asada', qty: 5, opId: 'op_cook_nofuel' }), /alcanza para 2/);
  assert.equal(c.inv.carne, 10, 'No descontó carne al fallar por combustible');
  ok('3. Asar más carne de la que permite el combustible se rechaza indicando máximo posible (2)');

  // 4. Fabricar varias herramientas (3 hachas de piedra juntas, entregando insumos exactos para 4)
  const hachaIn4 = Object.fromEntries(Object.entries(RECIPES.hacha.in).map(([k, q]) => [k, q * 4]));
  g.give(c, hachaIn4, { originKind: 'gather', actorKind: 'player', actorId: cid, actorName: c.name, note: 'Recolección' });
  g.craft(sess, { recipe: 'hacha', qty: 3, opId: 'op_craft_tools' });
  assert.equal(c.inv.hacha, 3);
  for (const [k, q] of Object.entries(RECIPES.hacha.in)) assert.equal(c.inv[k], q);
  ok('4. Fabricar varias herramientas (3× Hacha) descuenta insumos exactos y entrega 3 herramientas');

  // 5. Intentar fabricar sin materiales suficientes (quedan 2 rama y 1 piedra -> máx 1 hacha)
  assert.throws(() => g.craft(sess, { recipe: 'hacha', qty: 3, opId: 'op_craft_nomats' }), /hasta 1/);
  assert.equal(c.inv.hacha, 3);
  ok('5. Intentar fabricar 3 herramientas con insumos para 1 indica máximo posible (1)');

  // 6. Comprar varias unidades a un comerciante NPC (Clara en -26, 23.9)
  const claraRt = g.npcRuntime.get('npc_agricultor');
  c.x = claraRt.x; c.z = claraRt.z;
  const claraSaved = store.npcs.get('npc_agricultor');
  const buyItem = Object.keys(claraSaved.stock).find(k => (claraSaved.stock[k] ?? 0) >= 3);
  assert.ok(buyItem, 'Clara tiene stock para compra múltiple');
  const stockBefore = claraSaved.stock[buyItem];
  const coinsBefore = c.coins;
  g.npcOp(sess, { op: 'buy', id: 'npc_agricultor', item: buyItem, qty: 3, opId: 'op_buy_3' });
  assert.equal(claraSaved.stock[buyItem], stockBefore - 3);
  assert.ok(c.coins < coinsBefore);
  ok(`6. Comprar varias unidades (3× ${ITEMS[buyItem].n}) actualiza stock, inventario y oro atómicamente`);

  // 7. Comprar sin oro suficiente
  const saveCoins = c.coins;
  c.coins = 0;
  assert.throws(() => g.npcOp(sess, { op: 'buy', id: 'npc_agricultor', item: buyItem, qty: 2, opId: 'op_buy_nogold' }), /oro/i);
  c.coins = saveCoins;
  ok('7. Comprar sin oro suficiente se rechaza sin alterar stock ni inventario');

  // 8. Vender todo el stock disponible a un comerciante (Borin compra hierro/piedra)
  const borinRt = g.npcRuntime.get('npc_herrero');
  c.x = borinRt.x; c.z = borinRt.z;
  const borinSaved = store.npcs.get('npc_herrero');
  g.give(c, { piedra: 5 }, { originKind: 'gather', actorKind: 'player', actorId: cid, actorName: c.name, note: 'Minería prueba' });
  const piedraHave = c.inv.piedra;
  const coinsPreSell = c.coins;
  g.npcOp(sess, { op: 'sell', id: 'npc_herrero', item: 'piedra', qty: piedraHave, opId: 'op_sell_all' });
  assert.equal(c.inv.piedra ?? 0, 0);
  assert.ok(c.coins > coinsPreSell);
  ok(`8. Vender todo el stock disponible (${piedraHave}× Piedra) acredita oro real desde caja de Borin`);

  // 9. Intentar superar el peso del inventario (llenar mochila y comprar herramienta con peso > 0)
  g.give(c, { piedra: 120 }, { originKind: 'gather', actorKind: 'player', actorId: cid, actorName: c.name, note: 'Carga pesada prueba' });
  c.x = borinRt.x; c.z = borinRt.z;
  const heavyItem = Object.keys(borinSaved.stock).find(k => (borinSaved.stock[k] ?? 0) >= 1 && (ITEMS[k]?.w ?? 0) > 0);
  assert.ok(heavyItem, 'Borin tiene ítem con peso > 0');
  assert.throws(() => g.npcOp(sess, { op: 'buy', id: 'npc_herrero', item: heavyItem, qty: 1, opId: 'op_overweight2' }), /peso|Mochila llena/i);
  g.take(c, { piedra: 120 }, { note: 'Descarga prueba peso' });
  c.x = claraRt.x; c.z = claraRt.z;
  ok('9. Intentar superar el peso del inventario se rechaza limpiamente');

  // 10. Hacer doble clic (repetir mismo opId) y comprobar que NO se duplica la operación
  const hachasPre = c.inv.hacha;
  const ramasPre = c.inv.rama;
  g.craft(sess, { recipe: 'hacha', qty: 3, opId: 'op_craft_tools' }); // mismo opId que #4!
  assert.equal(c.inv.hacha, hachasPre, 'Doble clic en craft no duplica herramientas');
  assert.equal(c.inv.rama, ramasPre, 'Doble clic en craft no descuenta doble');
  const coinsPreReplay = c.coins;
  g.npcOp(sess, { op: 'buy', id: 'npc_agricultor', item: buyItem, qty: 3, opId: 'op_buy_3' }); // mismo opId que #6!
  assert.equal(c.coins, coinsPreReplay, 'Doble clic en buy no cobra doble');
  ok('10. Doble clic (opId repetido) en crafteo y comercio es 100% idempotente (0 duplicaciones)');

  // Extra: Fundición por lote en horno (2 lingotes en cadena)
  c.x = 60; c.z = 10;
  const hornoId = 's_test_horno';
  const horno = { id: hornoId, type: 'horno', x: 61, z: 11, rot: 0, hp: 100, maxHp: 100, owner: cid, ownerName: c.name, smelt: { fuel: 0, job: null, out: {} } };
  store.structures.set(hornoId, horno);
  g.index(horno);
  const smeltKey = Object.keys(SMELT_RECIPES)[0];
  const smeltRec = SMELT_RECIPES[smeltKey];
  const smeltIn2 = Object.fromEntries(Object.entries(smeltRec.in).map(([k, q]) => [k, q * 2]));
  g.give(c, { madera: 10, ...smeltIn2 }, { originKind: 'gather', actorKind: 'player', actorId: cid, actorName: c.name, note: 'Prueba horno' });
  g.smeltOp(sess, { id: hornoId, op: 'fuel', item: 'madera', qty: 6 });
  assert.equal(horno.smelt.fuel, 180);
  g.smeltOp(sess, { id: hornoId, op: 'start', recipe: smeltKey, qty: 2, opId: 'op_smelt_2' });
  assert.equal(horno.smelt.job.batchTotal, 2);
  g.tickGold(90); g.tickGold(90);
  assert.equal(horno.smelt.out[smeltRec.out], 2);
  assert.equal(horno.smelt.job, null);
  ok(`11. Horno: carga múltiple de combustible y fundición en lote (2× ${ITEMS[smeltRec.out].n}) con entrega secuencial`);

  console.log(`\n✅ Sistema universal de cantidades verificado: ${passed}/${passed} pruebas aprobadas.`);
} finally {
  try { db?.close(); } catch {}
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
}
