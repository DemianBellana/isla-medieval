// Regresiones de la auditoría: capacidad, ramas, comercio, persistencia y economía. Usa solo bases temporales.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, Store } from '../server/db.js';
import { Game } from '../server/game.js';
import { height, sectorNodes } from '../shared/world.js';
import { ITEMS, PIECES, RECIPES } from '../shared/data.js';
import { CITY_NPCS } from '../shared/npcs.js';
import { NPC_ECONOMY, NPC_MERCHANT_IDS, dynamicSellPrice, dynamicBuyPrice } from '../shared/npc-economy.js';

process.env.NPC_AI_PROVIDER = 'local';
const dir = mkdtempSync(join(tmpdir(), 'ps1-audit-'));
const path = join(dir, 'a.db');
let passed = 0;
const ok = (c, label) => { assert.ok(c, label); passed++; console.log('  ✔', label); };
const sock = () => ({ readyState: 1, log: [], send(m) { this.log.push(JSON.parse(m)); }, close() {} });
const open = () => new Game(new Store(openDb(path)), { noAnimals: true, fixedClock: true });
let g = open();
try {
  let a = g.createCharacter(1, 'Audit_A', '#335577', 'comercio');
  let b = g.createCharacter(2, 'Audit_B', '#775533', 'caza');
  let sa = g.join(sock(), 1, a.id), sb = g.join(sock(), 2, b.id);
  const cool = () => { sa.cool = {}; sb.cool = {}; a.energy = b.energy = 100; };
  const at = (c, p, dz = 1.5) => Object.assign(c, { x: p.x, z: p.z + dz, y: height(p.x, p.z + dz) });
  const give = (c, items) => g.give(c, items, { originKind: 'test', note: 'prueba' });
  const nodes = type => { const out = []; for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) out.push(...sectorNodes(i, j).filter(n => n.type === type && !g.gone.has(n.id))); return out; };
  const gather = n => { cool(); at(a, n, .8); g.gather(sa, { id: n.id }); };
  const fillTo = (c, kg) => give(c, { piedra: Math.floor(kg - g.weight(c.inv)) });
  const branches = nodes('rama_seca');

  const start = { ...a.inv };
  g.take(a, start);
  gather(branches[0]);
  ok(a.inv.rama === 1 && g.gone.has(branches[0].id), '1. Rama con inventario vacío: entra 1 y desaparece del suelo');
  assert.throws(() => gather(branches[0]), /agotado/);
  ok(a.inv.rama === 1, '1b. No se puede recoger dos veces');
  give(a, { madera: 30, carne: 20 });
  gather(branches[1]);
  ok(a.inv.rama === 2, '2. Rama con inventario parcialmente ocupado');
  fillTo(a, g.maxVitals(a).maxWeight);
  const free = g.maxVitals(a).maxWeight - g.weight(a.inv);
  if (free >= .3) give(a, { cebo: Math.floor((free - .15) / .1) });
  assert.throws(() => gather(branches[2]), /Mochila llena por peso/);
  ok(a.inv.rama === 2 && !g.gone.has(branches[2].id), '3. Con la mochila llena avisa el peso real y la rama queda en el suelo');
  g.take(a, { ...a.inv });
  cool(); at(a, branches[2], 3.4);
  assert.throws(() => g.gather(sa, { id: branches[2].id }), /lejos/);
  ok(!a.inv.rama, '3b. Fuera de 3,2 m no se recoge');
  gather(nodes('piedrita')[0]); gather(nodes('hierba')[0]);
  ok(a.inv.piedra === 1 && a.inv.hierba >= 2, '4. Piedritas y hierbas se recogen a mano');

  // peso neto
  g.take(a, { ...a.inv }); give(a, { piedra: Math.floor(g.maxVitals(a).maxWeight) - 4, fibra: 6 });
  cool(); g.craft(sa, { recipe: 'cuerda' });
  ok(a.inv.cuerda === 2, '4b. Fabricar algo más liviano que sus insumos no da "lleno"');
  give(b, { piedra: Math.floor(g.maxVitals(b).maxWeight - g.weight(b.inv)) });
  give(a, { madera: 0 });
  g.take(a, { ...a.inv }); give(a, { piedra: Math.floor(g.maxVitals(a).maxWeight) });
  at(a, { x: 0, z: 0 }, 3); at(b, { x: 1, z: 0 }, 3);
  g.trade(sa, { op: 'request' }); g.trade(sb, { op: 'request' });
  g.trade(sa, { op: 'offer', items: { piedra: 5 }, coins: 0 }); g.trade(sb, { op: 'offer', items: { piedra: 5 }, coins: 0 });
  const t = g.trades.get(a.id), ia = t.ids.indexOf(a.id);
  g.trade(sa, { op: 'confirm', seen: t.offer[1 - ia] }); g.trade(sb, { op: 'confirm', seen: t.offer[ia] });
  ok(sa.ws.log.some(m => m.t === 'tradeEnd' && /completado/.test(m.reason)), '4c. Intercambio 1 a 1 con mochilas llenas se completa');

  // caza con mochila llena + bolsa parcial
  g.take(b, { ...b.inv }); give(b, { piedra: Math.floor(g.maxVitals(b).maxWeight) - 1 });
  const boar = g.spawnAnimal('jabali', 200, 200, { hp: 1 });
  Object.assign(b, { x: 200, z: 201.5, y: height(200, 201.5), yaw: 0 }); cool(); g.attack(sb, {});
  const bag = [...g.store.bags.values()].at(-1);
  ok(!g.store.animals.has(boar.id) && g.weight(b.inv) <= g.maxVitals(b).maxWeight && bag?.inv.carne > 0, '4d. Cazar ya no sobrepasa la carga: el resto queda en una bolsa');
  g.take(b, { piedra: 2 }); const before = g.weight(b.inv); g.loot(sb, { id: bag.id });
  ok(g.weight(b.inv) > before && g.weight(b.inv) <= g.maxVitals(b).maxWeight && g.store.bags.has(bag.id), '4e. Se puede saquear parte de una bolsa y el resto queda');
  // Bolsa de botín animal (no humano) desaparece al minuto (60 s); bolsa de jugador humano real permanece
  const pBag = { id: 'player-bag-keep', x: 205, y: height(205, 205), z: 205, inv: { madera: 1 }, born: g.time, fromPlayer: true };
  g.store.save('bags', pBag);
  g.provMintBatch('bag', pBag.id, { madera: 1 }, { originKind: 'gather', actorKind: 'player', actorId: a.id, actorName: a.name });
  g.time += 61; g.tick(1.1);
  ok(!g.store.bags.has(bag.id) && g.store.bags.has(pBag.id), '4e2. Bolsas de animales/mundo expiran a los 60 s; solo las de jugadores humanos permanecen');
  g.provConsume('bag', pBag.id, { madera: 1 }, { finalStatus: 'destroyed', eventType: 'destroyed', note: 'Limpieza prueba' });
  g.store.remove('bags', pBag.id);
  ok(g.auditProvenance().ok, '4f. Procedencia cuadrada (sin objetos duplicados ni perdidos)');

  // comerciantes
  g.take(a, { ...a.inv });
  a.coins = 400; g.ledgerMint(a, 400, 'prueba');
  for (const id of NPC_MERCHANT_IDS) {
    const rt = g.npcRuntime.get(id); at(a, rt);
    sa.ws.log.length = 0; g.npcOp(sa, { op: 'open', id });
    const panel = sa.ws.log.find(m => m.t === 'panel');
    const offer = panel.offers.find(o => o.stock > 0 && o.price <= a.coins);
    const gold = a.coins, till = g.getNpcGold(id), had = a.inv[offer.item] ?? 0;
    cool(); g.npcOp(sa, { op: 'buy', id, item: offer.item, qty: 1, opId: `buy-${id}` });
    g.npcOp(sa, { op: 'buy', id, item: offer.item, qty: 1, opId: `buy-${id}` });
    assert.equal(a.coins, gold - offer.price); assert.equal(g.getNpcGold(id), till + offer.price); assert.equal(a.inv[offer.item], had + 1);
    const wants = panel.buyOffers.find(o => o.roomLeft > 0 && o.canAffordQty > 0);
    give(a, { [wants.item]: 1 });
    const g2 = a.coins, t2 = g.getNpcGold(id), n2 = a.inv[wants.item];
    const res = g.npcOp(sa, { op: 'sell', id, item: wants.item, qty: 1, opId: `sell-${id}` });
    g.npcOp(sa, { op: 'sell', id, item: wants.item, qty: 1, opId: `sell-${id}` });
    assert.equal(a.coins, g2 + res.total); assert.equal(g.getNpcGold(id), t2 - res.total); assert.equal(a.inv[wants.item] ?? 0, n2 - 1);
  }
  ok(g.auditEconomy().ok, '5/8/14. Los 5 comerciantes abren, compran y venden; repetir la operación no duplica');
  for (const id of ['npc_sacerdote', 'npc_banquero', 'npc_guia']) { at(a, g.npcRuntime.get(id)); sa.ws.log.length = 0; g.npcOp(sa, { op: 'open', id }); assert.ok(sa.ws.log.some(m => m.t === 'panel'), id); }
  ok(true, '8b. Sacerdote, banquero y guía abren su panel');
  at(a, g.npcRuntime.get('npc_carpintero'));
  const saved = a.coins; a.coins = 0;
  assert.throws(() => g.npcOp(sa, { op: 'buy', id: 'npc_carpintero', item: 'madera', qty: 1 }), /Necesitás/);
  a.coins = saved;
  ok(true, '6. Comprar sin oro se rechaza');
  delete a.inv.tabla;
  assert.throws(() => g.npcOp(sa, { op: 'sell', id: 'npc_carpintero', item: 'tabla', qty: 1 }), /No tenés/);
  ok(a.coins === saved, '7. Vender sin tener el objeto se rechaza');

  // parroquia: mochila llena no consume materiales
  g.take(a, { ...a.inv }); give(a, { lingote: 2, cuerda: 4, piedra: 200 });
  at(a, g.npcRuntime.get('npc_sacerdote'));
  a.churchTasks = { campana: { status: 'active', at: g.time } };
  give(a, { piedra: 0 });
  const lingotes = a.inv.lingote;
  // recompensa (0,8 kg) más liviana que lo entregado: se completa aun excedido
  g.npcOp(sa, { op: 'completeTask', id: 'npc_sacerdote', taskId: 'campana' });
  ok(lingotes === 2 && !a.inv.lingote && a.inv.guiso === 1, '8c. Encargo parroquial con peso excedido no traba ni pierde materiales');

  // demoler devuelve el oro guardado; bolsa con oro expirada mantiene la contabilidad
  Object.assign(a, { x: 300, z: 300 }); g.take(a, { ...a.inv });
  const chest = { id: 'cofre-t', type: 'cofre', x: 300, y: height(300, 300), z: 300, rot: 0, owner: a.id, ownerName: a.name, inv: {}, gold: 0, hp: 100, maxHp: 220 };
  g.store.save('structures', chest); g.index(chest);
  g.goldOp(sa, { op: 'chestDeposit', id: chest.id, amount: 30 });
  const pre = a.coins; g.demolish(sa, { id: chest.id });
  ok(a.coins === pre + 30 && g.auditEconomy().ok, '8d. Demoler un cofre devuelve su oro');
  const c2 = { ...chest, id: 'cofre-r', gold: 0 }; g.store.save('structures', c2); g.index(c2);
  g.goldOp(sa, { op: 'chestDeposit', id: c2.id, amount: 20 });
  g.destroyStructure(c2, 'prueba');
  ok(g.auditEconomy().ok, '8e. Oro dentro de una bolsa en el suelo sigue contabilizado');
  g.time += 2000; g.tick(1.1);
  ok(g.auditEconomy().ok, '8f. Si la bolsa expira, el oro queda asentado como destruido');

  // martillo de nivel alto contra hierro
  const hit = tool => { const s = { id: 'h' + tool, type: 'puerta_reforzada', x: 300, y: 0, z: 300, rot: 0, owner: 'otro', ownerName: 'x', hp: 680, maxHp: 680 }; g.store.save('structures', s); g.damageStructure(sa, s, 100, tool); g.store.remove('structures', s.id); return 680 - s.hp; };
  ok(hit('martillo_5') === 100 && hit('martillo_2') === 100 && hit('pico_5') === 72, '8g. Martillos y picos de todos los niveles aplican su multiplicador');

  // economía: ninguna ruta de compra→venta o compra→fabricar→vender deja ganancia en materiales básicos
  const sells = {}, buys = {};
  for (const d of CITY_NPCS) for (const s of d.stock) sells[s.item] = Math.min(sells[s.item] ?? 1e9, dynamicSellPrice(s.price, s.max, s.max));
  for (const e of Object.values(NPC_ECONOMY)) for (const r of e.buys) buys[r.item] = Math.max(buys[r.item] ?? 0, dynamicBuyPrice(r.basePrice, 0, r.target));
  const arbitrage = Object.keys(buys).filter(k => sells[k] != null && buys[k] > sells[k]);
  for (const [k, r] of Object.entries(RECIPES)) {
    if (!buys[k] || !Object.keys(r.in).every(i => sells[i] != null)) continue;
    if (buys[k] * (r.out ?? 1) > Object.entries(r.in).reduce((s, [i, q]) => s + sells[i] * q, 0)) arbitrage.push(k);
  }
  ok(arbitrage.length === 0, `15. Sin arbitraje comprando a NPC (${arbitrage.join(',') || 'ninguno'})`);

  // persistencia y reconexión
  give(a, { rama: 3 });
  const snap = { inv: { ...a.inv }, coins: a.coins };
  g.leave(sa, true); g.leave(sb, true); g.persist(); g.store.close();
  g = open(); a = g.store.characters.get(a.id); g.join(sock(), 1, a.id);
  assert.deepEqual(a.inv, snap.inv);
  ok(a.coins === snap.coins, '11/12/13. Tras desconectar y reiniciar, inventario y oro persisten');
  for (let i = 0; i < 3000; i++) g.tick(2);
  ok(g.auditEconomy().ok && g.auditProvenance().ok, '15b. 100 min simulados de NPC: ni oro ni objetos de la nada');
  console.log(`\n✅ Auditoría: ${passed} comprobaciones aprobadas.`);
} finally {
  try { g.store.close(); } catch {}
  rmSync(dir, { recursive: true, force: true });
}
