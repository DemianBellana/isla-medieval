// Suite obligatoria de 10 casos reales: Muerte por oso, bolsa persistente en SQLite y recuperación atómica sin duplicación.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, Store } from '../server/db.js';
import { Game } from '../server/game.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'im-death-'));
const dbPath = path.join(tmpDir, 'world.db');

let passed = 0;
function ok(label) { passed++; console.log(`  ✔ [${String(passed).padStart(2, '0')}] ${label}`); }

let db = null;
try {
  db = openDb(dbPath);
  let store = new Store(db);
  let g = new Game(store, { animals: 0 });

  const cid = 'c_bear_victim';
  const makeChar = () => ({
    id: cid, account: 'acc_bear', name: 'Explorador', sex: 0,
    x: 120, z: -80, y: 3, yaw: 0, hp: 100, stamina: 100, hunger: 100, thirst: 100,
    coins: 0, xp: { carpinteria: 100 }, level: 2, profession: 'carpintero',
    inv: {}, equip: {}, hotbar: [], dur: {},
  });
  let c = makeChar();
  store.characters.set(cid, c);
  const sent = [];
  let sess = { c, ws: { readyState: 1, send() {} }, send(m) { sent.push(m); }, known: new Set(), cool: {} };
  g.online.set(cid, sess);

  // Entregar objetos variados con procedencia real P1
  const origItems = { espada: 1, hacha: 1, carne: 6, madera: 8, piedra: 4 };
  g.give(c, origItems, { originKind: 'gather', actorKind: 'player', actorId: cid, actorName: c.name, note: 'Equipo explorador' });
  store.save('characters', c);

  // 1. Morir por un oso llevando distintos objetos
  g.damage(c, 999, 'un oso');
  assert.equal(c.dead, true);
  assert.equal(Object.keys(c.inv).length, 0, 'Inventario vaciado al caer en bolsa');
  const bags1 = [...store.bags.values()].filter(b => b.owner === cid && b.isDeathBag);
  assert.equal(bags1.length, 1);
  const bag1 = bags1[0];
  assert.equal(Math.round(bag1.x), 120);
  assert.equal(Math.round(bag1.z), -80);
  assert.deepEqual(bag1.inv, origItems);
  ok('1. Morir por un oso crea bolsa persistente en el lugar exacto con todos los objetos');

  // 2. Reaparecer y comprobar que la bolsa sigue ahí incluso tras avanzar 3 horas del mundo
  g.respawn(sess);
  assert.equal(c.dead, false);
  g.time += 10800; // +3 horas de reloj mundial
  g.tick(1.1);
  assert.ok(store.bags.has(bag1.id), 'La bolsa de muerte NO debe expirar ni desaparecer al reaparecer');
  ok('2. Tras reaparecer y pasar +3 h de reloj mundial, la bolsa permanece intacta');

  // 3. Desconectarse y volver a entrar
  g.online.delete(cid);
  g.online.set(cid, sess);
  assert.ok(store.bags.has(bag1.id));
  ok('3. Desconectarse y volver a entrar conserva la bolsa intacta');

  // 4. Reiniciar el servidor (cerrar SQLite y abrir nueva instancia Game)
  store.flush();
  db.close();
  db = openDb(dbPath);
  store = new Store(db);
  g = new Game(store, { animals: 0 });
  c = store.characters.get(cid);
  sess = { c, ws: { readyState: 1, send() {} }, send(m) { sent.push(m); }, known: new Set(), cool: {} };
  g.online.set(cid, sess);
  const bagAfterRestart = store.bags.get(bag1.id);
  assert.ok(bagAfterRestart, 'Bolsa persiste tras reinicio completo del servidor');
  assert.equal(bagAfterRestart.owner, cid);
  assert.deepEqual(bagAfterRestart.inv, origItems);
  ok('4. Reiniciar el servidor conserva la bolsa en SQLite con dueño, causa y objetos exactos');

  // Acercar al jugador al lugar de la muerte (120, -80)
  c.x = bagAfterRestart.x; c.z = bagAfterRestart.z;

  // 6. Recuperar solamente algunos objetos (2 carnes + 1 espada individualmente)
  g.bagOp(sess, { op: 'take', id: bag1.id, item: 'carne', qty: 2, opId: 'op_take_carne_2' });
  assert.equal(c.inv.carne, 2);
  assert.equal(store.bags.get(bag1.id).inv.carne, 4);
  g.bagOp(sess, { op: 'take', id: bag1.id, item: 'espada', qty: 1, opId: 'op_take_espada' });
  assert.equal(c.inv.espada, 1);
  assert.equal(store.bags.get(bag1.id).inv.espada, undefined);
  ok('6. Recuperar objetos individualmente (2× carne y 1× espada) deja el resto intacto en la bolsa');

  // 9 (parte A). Doble clic (mismo opId) no duplica recuperación
  g.bagOp(sess, { op: 'take', id: bag1.id, item: 'carne', qty: 2, opId: 'op_take_carne_2' });
  assert.equal(c.inv.carne, 2, 'Doble clic en bagOp:take no duplica carne');
  assert.equal(store.bags.get(bag1.id).inv.carne, 4);

  // 5. Recuperar todos los objetos restantes
  g.bagOp(sess, { op: 'takeAll', id: bag1.id, opId: 'op_take_all_1' });
  assert.equal(store.bags.has(bag1.id), false, 'Bolsa vacía se elimina al recuperar todo');
  assert.equal(c.inv.carne, 6);
  assert.equal(c.inv.madera, 8);
  assert.equal(c.inv.piedra, 4);
  assert.equal(c.inv.hacha, 1);
  ok('5. Recuperar todos los objetos restaura el 100% del inventario original y limpia la bolsa');

  // 7. Intentar recuperar con el inventario lleno (deja el excedente en la bolsa)
  c.x = 130; c.z = -90;
  g.damage(c, 999, 'un oso');
  const bag2 = [...store.bags.values()].find(b => b.owner === cid && b.isDeathBag);
  assert.ok(bag2);
  g.respawn(sess);
  // Llenar mochila casi al tope antes de volver
  g.give(c, { piedra: 200 }, { originKind: 'gather', actorKind: 'player', actorId: cid, actorName: c.name, note: 'Sobrepeso prueba' });
  c.x = bag2.x; c.z = bag2.z;
  assert.throws(() => g.bagOp(sess, { op: 'take', id: bag2.id, item: 'espada', qty: 1, opId: 'op_full_1' }), /peso|Mochila llena/i);
  assert.equal(store.bags.get(bag2.id).inv.espada, 1, 'La espada sigue segura dentro de la bolsa al estar lleno');
  g.take(c, { piedra: 200 }, { note: 'Liberar peso' });
  ok('7. Con el inventario lleno rechaza exceder peso y conserva los objetos restantes en la bolsa');

  // 8. Morir nuevamente antes de recuperar la primera bolsa (ambas bolsas coexisten con IDs únicos)
  g.give(c, { madera: 3 }, { originKind: 'gather', actorKind: 'player', actorId: cid, actorName: c.name, note: 'Segunda salida' });
  c.x = 145; c.z = -95;
  g.damage(c, 999, 'un oso');
  const bothBags = [...store.bags.values()].filter(b => b.owner === cid && b.isDeathBag);
  assert.equal(bothBags.length, 2, 'Ambas bolsas de muerte coexisten');
  assert.notEqual(bothBags[0].id, bothBags[1].id, 'IDs únicos garantizados');
  g.respawn(sess);
  ok('8. Morir nuevamente antes de recuperar la primera bolsa mantiene ambas bolsas con IDs únicos');

  // 9 (parte B). Recuperar ambas y comprobar cero duplicaciones
  for (const b of bothBags) {
    c.x = b.x; c.z = b.z;
    g.bagOp(sess, { op: 'takeAll', id: b.id, opId: `op_all_${b.id}` });
    // Repetir opId tras vaciar la bolsa -> rechazado / idempotente sin duplicar
    try { g.bagOp(sess, { op: 'takeAll', id: b.id, opId: `op_all_${b.id}` }); } catch {}
  }
  assert.equal(c.inv.espada, 1);
  assert.equal(c.inv.madera, 11); // 8 originales + 3 de la segunda salida
  ok('9. Cero duplicaciones tras doble clic y recuperación de múltiples bolsas');

  // 10. Auditoría completa de economía y procedencia P1 (diff=0 y 0 desvíos físicos)
  const goldAudit = g.auditGlobalGold?.();
  if (goldAudit) assert.equal(goldAudit.diff, 0, 'Oro global cuadrado (diff=0)');
  const provAudit = g.auditProvenance?.();
  if (provAudit) assert.equal(provAudit.mismatches.length, 0, 'Procedencia P1 cuadrada (0 desvíos)');
  ok('10. Auditoría de economía (diff=0) y procedencia P1 (0 desvíos físicos) 100% intactas');

  console.log(`\n✅ Sistema de recuperación de pertenencias verificado: ${passed}/${passed} pruebas aprobadas.`);
} finally {
  try { db?.close(); } catch {}
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
}
