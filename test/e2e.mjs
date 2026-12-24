// Prueba real: levanta el servidor, conecta clientes por WebSocket, reinicia y verifica persistencia.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { openDb, Store } from '../server/db.js';
import { Game } from '../server/game.js';
import { issueHandoff, consumeHandoff } from '../server/region-handoff.js';
import { parcelCoord, parcelPrice } from '../shared/parcels.js';
import { fishCount } from '../server/systems/nets.js';
import { shoalAt } from '../shared/fishing.js';
import { waterDepth } from '../shared/world.js';

const dir = mkdtempSync(join(tmpdir(), 'ps1-'));
const PORT = 3999;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let passed = 0;
const ok = (cond, label) => { assert.ok(cond, label); passed++; console.log('  ✔', label); };

function startServer() {
  const p = spawn('node', ['server/index.js'], { env: { ...process.env, PORT, DB_PATH: join(dir, 'net.db'), ANIMALS: '50' }, stdio: ['ignore', 'pipe', 'inherit'] });
  return new Promise(res => p.stdout.once('data', () => res(p)));
}
const stopServer = p => new Promise(res => { p.once('exit', res); p.kill('SIGTERM'); });

async function client() {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const c = { ws, log: [], last: {}, seq: 0 };
  ws.on('message', d => { const m = JSON.parse(d); c.log.push(m); c.last[m.t] = m; });
  await new Promise(r => ws.once('open', r));
  c.send = m => ws.send(JSON.stringify(m));
  c.until = async (t, pred = () => true, ms = 4000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { const m = c.log.find(m => m.t === t && pred(m)); if (m) return m; await sleep(20); }
    throw new Error('sin respuesta: ' + t + ' ' + JSON.stringify(c.last.error ?? ''));
  };
  c.ask = async (msg, t, pred) => { c.log.length = 0; c.send(msg); return c.until(t, pred); };
  c.walk = async (secs, yaw) => { for (let i = 0; i < secs * 10; i++) { c.send({ t: 'input', seq: ++c.seq, dt: 0.1, f: 1, s: 0, yaw, run: true }); await sleep(100); } };
  return c;
}
async function player(name, profession, register = true) {
  const c = await client();
  let lobby = await c.ask({ t: register ? 'register' : 'login', name, pass: 'clave-segura' }, 'lobby');
  c.token = lobby.token;
  if (register) lobby = await c.ask({ t: 'createChar', name, color: '#336699', profession }, 'lobby');
  c.charId = lobby.characters[0].id;
  c.welcome = await c.ask({ t: 'join', id: c.charId }, 'welcome');
  await c.until('self');
  return c;
}

console.log('Red, multijugador y persistencia');
// Dotar el fondo del Banco Real con un depósito legítimo de un ahorrista fundador (1000 oro)
// para que Ana y Beto reciban su préstamo inicial de 100 oro sin inventar dinero ficticio.
{
  const seedStore = new Store(openDb(join(dir, 'net.db')));
  const seedGame = new Game(seedStore, { noAnimals: true });
  const founder = seedGame.createCharacter(999, 'Fundador', '#335577', 'mineria');
  founder.coins = 1000;
  seedGame.ledgerMint(founder, 1000, 'Acuñación legítima de ahorrista fundador');
  seedStore.save('characters', founder);
  const sF = seedGame.join({ readyState: 1, send() {}, close() {} }, 999, founder.id);
  founder.x = 4; founder.z = 38;
  seedGame.bankOp(sF, { op: 'openAccount', opId: 'seed_open' });
  seedGame.bankOp(sF, { op: 'deposit', amount: 1000, opId: 'seed_dep' });
  seedGame.leave(sF, true);
  seedStore.db.close();
}
let server = await startServer();
try {
  const a = await player('Ana', 'carpinteria'), b = await player('Beto', 'herreria');
  ok((await b.until('snap', m => m.players.some(p => p[1] === 'Ana'))), 'los jugadores se ven en tiempo real');
  // Ambos aceptan el tutorial con Maese Aldric en la Plaza para recibir el préstamo inicial de 100 oro (0% interés)
  await a.ask({ t: 'tutorialOp', op: 'accept' }, 'self', m => m.coins === 100);
  await b.ask({ t: 'tutorialOp', op: 'accept' }, 'self', m => m.coins === 100);

  ok((await a.ask({ t: 'chat', text: 'hola a todos' }, 'chat')) && await b.until('chat', m => m.text === 'hola a todos'), 'chat global');
  await sleep(600);
  a.send({ t: 'chat', text: '/w Beto secreto' });
  ok((await b.until('chat', m => m.to === 'Beto')).text === 'secreto', 'chat privado');

  const bad = await client();
  ok((await bad.ask({ t: 'login', name: 'Ana', pass: 'incorrecta1' }, 'error')).text.includes('incorrectos'), 'login con clave mala rechazado');
  bad.ws.close();

  ok((await a.ask({ t: 'craft', recipe: 'lingote' }, 'error')).text.includes('herreria'), 'recetas exclusivas por oficio');
  ok((await a.ask({ t: 'craft', recipe: 'hacha' }, 'self', m => m.inv.hacha === 1)), 'fabricación consume materiales y entrega objeto');
  ok((await a.ask({ t: 'use', item: '__proto__' }, 'error')), 'ids maliciosos rechazados');

  await a.ask({ t: 'look', look: { hair: 1, helmet: 2, armor: 999, skin: 'x' } }, 'self', m => m.look.helmet === 2);
  ok(a.last.self.look.armor === 0 && a.last.self.look.skin === 1, 'la apariencia se valida en el servidor');
  b.log.length = 0;
  ok(await b.until('snap', m => m.players.some(p => p[1] === 'Ana' && p[13][2] === 1 && p[13][12] === 2)), 'los demás ven la apariencia elegida');

  // mercado de la plaza
  const mk = await a.ask({ t: 'market', op: 'sell', stall: null, item: 'fruta', qty: 2, price: 30 }, 'market');
  const offer = mk.list[0];
  a.log.length = 0;
  b.send({ t: 'market', op: 'buy', stall: null, id: offer.id });
  b.send({ t: 'market', op: 'buy', stall: null, id: offer.id });
  const bs = await b.until('self', m => m.coins === 70);
  const as = await a.until('self', m => m.coins === 129); // 30 - 6% tasa de plaza (1 oro) = 29
  await b.until('error');
  ok(bs.inv.fruta === 5 && as.inv.fruta === 1 && as.ledger?.[0]?.delta === 29, 'compra en mercado: doble clic no duplica y aplica tasa de mercado con historial');

  // intercambio seguro
  a.send({ t: 'trade', op: 'request' }); await b.until('note', m => m.text.includes('comerciar'));
  await b.ask({ t: 'trade', op: 'request' }, 'trade');
  await b.ask({ t: 'trade', op: 'offer', items: {}, coins: 20 }, 'trade', m => m.mine.coins === 20);
  await a.ask({ t: 'trade', op: 'offer', items: { piedra: 1 }, coins: 0 }, 'trade', m => m.mine.items.piedra === 1);
  ok((await a.ask({ t: 'trade', op: 'confirm', seen: { items: {}, coins: 999 } }, 'error')), 'no se puede confirmar una oferta distinta a la vista');
  a.send({ t: 'trade', op: 'confirm', seen: { items: {}, coins: 20 } });
  b.log.length = 0;
  b.send({ t: 'trade', op: 'confirm', seen: { items: { piedra: 1 }, coins: 0 } });
  ok((await b.until('tradeEnd')).reason.includes('completado'), 'intercambio atómico entre jugadores');

  const before = (await a.until('snap')).you;
  for (let i = 0; i < 40; i++) a.send({ t: 'input', seq: ++a.seq, dt: 0.1, f: 1, s: 0, yaw: 0, run: true });
  await sleep(300);
  a.log.length = 0;
  const after = (await a.until('snap')).you;
  ok(Math.hypot(after[0] - before[0], after[2] - before[2]) < 6.5, 'anti speed-hack: 4 s de entradas en ráfaga no se aplican');

  // construir fuera de la plaza
  await a.walk(8, 1.5708);
  a.log.length = 0;
  const pos = (await a.until('snap')).you;
  const built = await a.ask({ t: 'build', piece: 'cerca', x: pos[0], z: pos[2] - 3, rot: 0 }, 'struct');
  ok(built.s.ownerName === 'Ana', 'construcción con propietario');

  const stateA = (await a.ask({ t: 'use', item: 'hacha' }, 'self', m => m.equip === 'hacha'));
  const posA = built.s;
  // segunda sesión de la misma cuenta expulsa a la primera
  const a2 = await player('Ana', null, false);
  ok(await a.until('kick'), 'una sola sesión por cuenta (evita duplicar)');
  a2.ws.close(); b.ws.close();
  await sleep(200);
  await stopServer(server);

  server = await startServer();
  const r = await player('Ana', null, false);
  const self = await r.until('self');
  ok(self.equip === 'hacha' && self.coins === stateA.coins && self.inv.madera === stateA.inv.madera, 'inventario, equipo y monedas persisten tras reiniciar');
  ok(Math.hypot(r.welcome.x - pos[0], r.welcome.z - pos[2]) < 1, 'posición del personaje persiste');
  ok(await r.until('sector', m => m.structures.some(s => s.id === posA.id)), 'la construcción persiste');
  r.ws.close();
} finally { await stopServer(server); }

console.log('Sistemas del mundo (reloj controlado)');
const store = new Store(openDb(join(dir, 'unit.db')));
const g = new Game(store, { noAnimals: true });
const sock = () => ({ readyState: 1, log: [], send(m) { this.log.push(JSON.parse(m)); }, close() {} });
const mk = (acc, name, prof) => g.join(sock(), acc, g.createCharacter(acc, name, '#ffffff', prof).id);
const s1 = mk(1, 'Uno', 'agricultura'), s2 = mk(2, 'Dos', 'caza'), c = s1.c, d = s2.c;
const place = (p, x, z) => Object.assign(p, { x, z, y: 3 });
const again = s => (s.cool = {});

place(c, 80, 0); place(d, 80, -2);
c.yaw = 0; g.attack(s1);
ok(d.hp < 100, 'PvP fuera de la zona segura');
place(c, 0, 0); place(d, 0, -2); again(s1);
assert.throws(() => g.attack(s1), /segura/); passed++; console.log('  ✔ la plaza bloquea el PvP');
place(c, 80, 0); place(d, 80, -2); d.hp = 1; again(s1); c.energy = 100; g.attack(s1);
ok(d.dead && store.bags.size === 1 && !Object.keys(d.inv).length, 'muerte: el inventario cae en una bolsa');
g.respawn(s2);
ok(!d.dead && d.hp === 100, 'reaparición');
assert.equal(g.online.get(d.id), s2, 'la reaparición conserva una sola sesión del personaje');
const respawnPacket = s2.ws.log.filter(m => m.t === 'teleport').at(-1);
assert.equal(respawnPacket.yaw, d.yaw, 'la reaparición sincroniza la orientación del servidor');
assert.equal(respawnPacket.pitch, 0, 'la cámara vuelve a una inclinación estable');
d.hp = 1;
g.damage(d, 1, 'prueba de muerte repetida', true);
ok(d.dead, 'una segunda muerte vuelve a activar el estado muerto');
g.respawn(s2);
ok(!d.dead && d.hp === 100 && g.online.get(d.id) === s2, 'muerte repetida permite reaparecer sin duplicar el personaje');
g.input(s2, { seq: 1, dt: 1 / 30, f: 1, s: 0, yaw: d.yaw, pitch: 0 });
ok(Math.hypot(d.x - respawnPacket.x, d.z - respawnPacket.z) > 0, 'el personaje vuelve a aceptar movimiento tras reaparecer');

c.hunger = 0; c.hp = 50; g.survival(s1, 5);
ok(c.hp < 50, 'el hambre quita vida'); c.hunger = 100;

Object.assign(c, { x: 90, z: 0, y: 3 }); c.inv = { madera: 50, hierba: 20, semilla_trigo: 1, agua: 1, zanahoria: 10, hierba_: undefined }; delete c.inv.hierba_;
g.build(s1, { piece: 'cultivo', x: 92, z: 0, rot: 0 });
const plot = [...store.structures.values()].find(s => s.type === 'cultivo');
g.plot(s1, { id: plot.id, op: 'plant', seed: 'semilla_trigo' });
g.tickCrops(10);
ok(plot.crop.p === 0, 'sin riego el cultivo no crece');
g.plot(s1, { id: plot.id, op: 'water' });
for (let i = 0; i < 20; i++) { if (i === 12) { c.inv.agua = 1; g.plot(s1, { id: plot.id, op: 'water' }); } g.tickCrops(15); }
g.plot(s1, { id: plot.id, op: 'harvest' });
ok(c.inv.trigo >= 4, 'sembrar, regar y cosechar');

place(d, 90, 0);
assert.throws(() => g.build(s2, { piece: 'piso', x: 92, z: 2, rot: 0 }), /propiedad/); passed++; console.log('  ✔ no se construye sobre propiedad ajena');
assert.throws(() => g.demolish(s2, { id: plot.id }), /dueño/); passed++; console.log('  ✔ solo el dueño demuele');

const cow = g.spawnAnimal('vaca', 90, -2);
c.inv.hierba = 10;
for (let i = 0; i < 5; i++) { again(s1); g.animal(s1, { id: cow.id, op: 'feed' }); }
ok(cow.owner === c.id, 'domesticación alimentando');
g.time += 400; cow.hunger = 90; again(s1); g.animal(s1, { id: cow.id, op: 'product' });
ok(c.inv.leche === 1, 'ordeñe de una vaca propia');
const bull = g.spawnAnimal('vaca', 91, -2, { owner: c.id });
g.time += 1000; cow.hunger = bull.hunger = 90; g.ecosystem();
ok([...store.animals.values()].some(a => a.young && a.owner === c.id), 'reproducción y cría');

const sheep = g.spawnAnimal('oveja', 300, 300), wolf = g.spawnAnimal('lobo', 300, 301.5, { hunger: 10 });
for (let i = 0; i < 200 && store.animals.has(sheep.id); i++) { wolf.cool = 0; g.think(wolf, 0.1, []); }
ok(!store.animals.has(sheep.id), 'los lobos cazan');

Object.assign(c, { x: 90, z: 40, y: 3 }); c.inv = { madera: 12, fibra: 6, fruta: 5 };
g.build(s1, { piece: 'puesto', x: 92, z: 40, rot: 0 });
const stall = [...store.structures.values()].find(s => s.type === 'puesto');
g.market(s1, { op: 'sell', stall: stall.id, item: 'fruta', qty: 5, price: 10 });
g.demolish(s1, { id: stall.id });
ok(c.inv.fruta === 5 && store.listings.size === 0, 'demoler un puesto devuelve la mercadería');

g.persist();
const reload = new Store(openDb(join(dir, 'unit.db')));
ok(reload.animals.get(cow.id)?.owner === c.id && reload.structures.has(plot.id), 'animales domesticados y parcelas persisten');

console.log('Pesca con redes');
{
  const sea = new Game(new Store(openDb(join(dir, 'fish.db'))), { noAnimals: true });
  const join_ = (acc, name) => sea.join(sock(), acc, sea.createCharacter(acc, name, '#ffffff', 'pesca').id);
  const p = join_(1, 'Pescador'), o = join_(2, 'Otro'), pc = p.c;
  const run = secs => { for (let i = 0; i < secs * 2; i++) { sea.time += .5; sea.tickNets(.5); } };
  const cool = () => { p.cool = {}; o.cool = {}; pc.energy = o.c.energy = 100; };
  const rejects = (fn, re, label) => { cool(); assert.throws(fn, re, label); passed++; console.log('  ✔', label); };
  // banco abundante en mar profundo, para medir con números conocidos
  let spot;
  for (let x = 700; x < 750 && !spot; x += 8) for (let z = -700; z < 700 && !spot; z += 96)
    if (waterDepth(x, z) > 3 && shoalAt(x, z).zone === 'abundante') spot = { x, z };
  const boat = { id: 'b1', type: 'pesquero', owner: pc.id, ownerName: pc.name, ...spot, yaw: 0, speed: 0, hp: 220, maxHp: 220, inv: {}, crew: [] };
  sea.store.save('boats', boat);

  pc.inv = { red: 1 }; pc.equip = 'red';
  rejects(() => sea.fish(p), /desde un barco/, 'la red no se usa desde la orilla');
  p.boatId = 'b1'; boat.speed = 3;
  rejects(() => sea.fish(p), /Frená/, 'hay que frenar para largar la red');
  boat.speed = 0; cool(); sea.fish(p);
  ok(!pc.inv.red && boat.net && !Object.keys(boat.net.catch).length, 'largar saca la red del inventario y no captura al instante');
  rejects(() => sea.fish(p), /cayendo/, 'no se recoge mientras cae al agua');
  run(60);
  ok(boat.net.n > 0 && boat.net.n < 6, `captura progresiva: ${boat.net.n}/6 a los 60 s`);
  ok(sea.shoal(boat.x, boat.z).stock < 60, 'el banco pierde los peces capturados');
  run(600);
  ok(boat.net.n === 6, 'la red no supera su capacidad aunque quede 10 minutos');
  cool(); sea.fish(p);
  ok(!fishCount(boat.inv), 'recoger lleva tiempo');
  run(6);
  ok(!boat.net && fishCount(boat.inv) === 6 && pc.inv.red === 1 && pc.dur.red === 11 && boat.gear === 92, 'peces a la bodega, red desgastada y aparejos gastados');
  ok(!boat.inv.pez_dorado && !boat.inv.atun, 'la red básica no saca especies de alto valor');

  rejects(() => sea.market(p, { op: 'sell', stall: null, item: 'red', qty: 1, price: 5 }), /repará/, 'no se vende una red gastada (evita resetear el desgaste)');
  pc.inv.cuerda = 1; sea.fish(p, { op: 'repair', item: 'red' });
  ok(pc.dur.red === 12 && !pc.inv.cuerda, 'remendar la red cuesta materiales');
  pc.inv.red_5 = 1; pc.equip = 'red_5';
  rejects(() => sea.fish(p), /nivel 5 de pesca/, 'las redes altas piden habilidad');
  pc.xp.pesca = 2000; cool(); sea.fish(p);
  o.boatId = 'b1'; o.c.inv = { red: 1 }; o.c.equip = 'red'; o.c.allowed = [];
  rejects(() => sea.fish(o), /permiso/, 'un tercero sin permiso no toca la red');
  run(400); cool(); sea.fish(p); run(6);
  ok(!boat.net && fishCount(boat.inv) === 30, 'la red de nivel 5 saca 24');
  boat.inv = { sardina: 60 }; cool(); pc.inv = { red_5: 1 }; pc.equip = 'red_5'; const before = sea.shoal(boat.x, boat.z).stock;
  sea.fish(p); run(400); cool(); sea.fish(p); run(6);
  ok(boat.inv.sardina === 60 && fishCount(boat.inv) === 60, 'la bodega se corta en 60 peces');
  ok(fishCount(pc.inv) <= 24 && sea.shoal(boat.x, boat.z).stock <= before + 8, 'lo que sobra va a la mochila o vuelve al agua');

  pc.inv = { sardina: 60 }; place(pc, 0, 0);
  sea.market(p, { op: 'sell', stall: null, item: 'sardina', qty: 40, price: 100 });
  rejects(() => sea.market(p, { op: 'sell', stall: null, item: 'sardina', qty: 1, price: 1 }), /Máximo 40 peces/, 'un vendedor no puede acaparar el mercado');

  // banco agotado, recuperación y cupo por hora
  sea.drawShoal(spot.x, spot.z, 1000);
  ok(sea.shoal(spot.x, spot.z).stock === 0, 'un banco se puede agotar');
  sea.time += 20 * 60; const half = sea.shoal(spot.x, spot.z).stock;
  sea.time += 40 * 60;
  ok(half > 5 && half < 40 && sea.shoal(spot.x, spot.z).stock === 60, `el banco se recupera con el tiempo (${half.toFixed(0)} de 60 a los 20 min)`);
  pc.netLog = [[sea.time, 200]];
  ok(sea.netQuota(pc) === 0, 'cupo de 200 peces por hora');
  sea.time += 3601;
  ok(sea.netQuota(pc) === 200, 'el cupo se libera pasada la hora');

  boat.type = 'bote'; boat.net = { key: 'red', owner: pc.id, phase: 'soak', n: 0, catch: {}, dur: 5 };
  rejects(() => sea.boat(p, { op: 'pack', id: 'b1' }), /Recogé la red/, 'no se guarda un barco con la red en el agua');
  delete boat.net; boat.type = 'pesquero';

  // la red sobrevive a un reinicio y no se duplica
  pc.netLog = []; boat.inv = {}; boat.gear = 100; pc.inv = { red_3: 1 }; pc.equip = 'red_3'; cool(); sea.fish(p); run(60);
  sea.persist();
  const again_ = new Store(openDb(join(dir, 'fish.db')));
  ok(again_.boats.get('b1').net.key === 'red_3' && !again_.characters.get(pc.id).inv.red_3, 'la red en el agua persiste sin duplicarse');
  o.boatId = null;
  ok(sea.snapshot() === undefined && p.ws.log.at(-1).boats[0][15][1] === 3, 'los demás jugadores reciben el estado de la red');
}

console.log('Equipamiento 9 ranuras e inventario Diablo');
{
  const eqg = new Game(new Store(openDb(join(dir, 'gear.db'))), { noAnimals: true });
  const join_ = (acc, name) => eqg.join(sock(), acc, eqg.createCharacter(acc, name, '#884422', 'herreria').id);
  const a = join_(1, 'Caballero'), b = join_(2, 'Testigo'), ac = a.c;
  ac.inv = {
    casco_cuero: 1, casco_hierro: 1, armadura_hierro: 1, grebas_hierro: 1, botas_hierro: 1,
    brazales_hierro: 1, espada: 1, escudo_hierro: 1, mochila_armazon: 1, anillo_vital: 1, fruta: 5,
  };
  assert.throws(() => eqg.equipOp(a, { op: 'equip', item: 'casco_hierro', slot: 'feet' }), /no encaja/, 'rechaza casillero incompatible');
  assert.throws(() => eqg.equipOp(a, { op: 'equip', item: 'fruta', slot: 'head' }), /no se puede equipar/, 'rechaza consumible en ranura');
  passed += 2; console.log('  ✔ rechaza casillero incompatible y consumibles');

  eqg.equipOp(a, { op: 'equip', item: 'casco_cuero', slot: 'head' });
  eqg.equipOp(a, { op: 'equip', item: 'armadura_hierro', slot: 'chest' });
  eqg.equipOp(a, { op: 'equip', item: 'grebas_hierro', slot: 'legs' });
  eqg.equipOp(a, { op: 'equip', item: 'botas_hierro', slot: 'feet' });
  eqg.equipOp(a, { op: 'equip', item: 'brazales_hierro', slot: 'hands' });
  eqg.equipOp(a, { op: 'equip', item: 'espada', slot: 'mainHand' });
  eqg.equipOp(a, { op: 'equip', item: 'escudo_hierro', slot: 'offHand' });
  eqg.equipOp(a, { op: 'equip', item: 'mochila_armazon', slot: 'back' });
  eqg.equipOp(a, { op: 'equip', item: 'anillo_vital', slot: 'accessory' });
  ok(ac.gear.head === 'casco_cuero' && ac.gear.offHand === 'escudo_hierro' && ac.equip === 'espada' && ac.armor === 'armadura_hierro', 'equipa las 9 ranuras y sincroniza equip/armor');

  // Intercambio de casco sin duplicar ni perder ítems
  eqg.equipOp(a, { op: 'equip', item: 'casco_hierro', slot: 'head', fromIdx: 4 });
  ok(ac.gear.head === 'casco_hierro' && ac.inv.casco_cuero === 1 && ac.inv.casco_hierro === 1 && ac.invSlots.casco_cuero === 4, 'intercambia equipo sin duplicar ni perder');

  // Bonos reales de equipo (anillo +25 HP, botas +14 energía, mochila +80 kg)
  const v = eqg.maxVitals(ac);
  ok(v.maxHp >= 125 && v.maxEnergy >= 114 && v.maxWeight >= 200 && v.gs.armor >= 0.65, 'bonos reales de vida, energía, peso y defensa');

  // Mover en cuadrícula y desequipar a casillero específico
  eqg.equipOp(a, { op: 'move', item: 'fruta', toIdx: 11 });
  eqg.equipOp(a, { op: 'unequip', slot: 'offHand', toIdx: 15 });
  ok(ac.invSlots.fruta === 11 && ac.gear.offHand === null && ac.invSlots.escudo_hierro === 15 && ac.inv.escudo_hierro === 1, 'mover en grilla y desequipar funcionan y guardan posición');

  // Persistencia y sincronización multijugador
  eqg.equipOp(a, { op: 'equip', item: 'escudo_hierro', slot: 'offHand' });
  eqg.equipOp(a, { op: 'hotbarSet', slot: 8, item: 'fruta' });
  eqg.equipOp(a, { op: 'hotbarSet', slot: 0, item: 'espada' });
  eqg.equipOp(a, { op: 'hotbarSwap', from: 0, to: 8 });
  ok(ac.hotbar[8] === 'espada' && ac.hotbar[0] === 'fruta', 'barra rápida 1-9 permite asignar e intercambiar por arrastre');
  eqg.persist();
  const rel = new Store(openDb(join(dir, 'gear.db')));
  ok(rel.characters.get(ac.id).gear.head === 'casco_hierro' && rel.characters.get(ac.id).invSlots.fruta === 11 && rel.characters.get(ac.id).hotbar[8] === 'espada', 'equipamiento, orden de grilla y barra rápida 1-9 persisten');
  eqg.snapshot();
  const seen = b.ws.log.at(-1).players.find(p => p[0] === ac.id);
  ok(seen?.[14]?.head === 'casco_hierro' && seen?.[14]?.offHand === 'escudo_hierro', 'los demás jugadores reciben el equipo completo en tiempo real');

  // Fogatas con combustible, encendido/apagado y enfermedades
  place(ac, 60, 0);
  ac.inv = { madera: 10, piedra: 6, carne: 2, venda: 1 };
  eqg.build(a, { piece: 'fogata', x: 61, z: 0, rot: 0 });
  const fire = [...eqg.store.structures.values()].find(s => s.type === 'fogata');
  ok(eqg.isLit(fire) && eqg.fireLeft(fire) > 170, 'la fogata nace encendida con combustible');
  eqg.interact(a, { id: fire.id });
  ok(eqg.fireLeft(fire) > 200, 'agregar combustible extiende la duración');
  eqg.fireToggle(a, { id: fire.id });
  ok(!eqg.isLit(fire), 'se puede apagar la fogata conservando el combustible');
  assert.throws(() => eqg.craft(a, { recipe: 'carne_asada' }), /fogata encendida/, 'no cocina con fogata apagada');
  passed++; console.log('  ✔ no cocina con fogata apagada');
  eqg.fireToggle(a, { id: fire.id });
  eqg.craft(a, { recipe: 'carne_asada' });
  ok(ac.inv.carne_asada === 1, 'vuelve a cocinar al reencender la fogata');
  eqg.use(a, { item: 'carne' });
  ok(ac.sick?.type === 'indigestion', 'comer crudo provoca indigestión');
  a.cool = {};
  eqg.use(a, { item: 'venda' });
  ok(!ac.sick, 'curarse elimina la enfermedad');

  // Personaje mujer: creación con sex=1, sin barba y género fijo al editar vestuario
  const femC = eqg.createCharacter(3, 'Valeria', '#7c2d6e', 'caza', 1);
  const femS = eqg.join(sock(), 3, femC.id);
  ok(femC.look.sex === 1 && femC.look.beard === 0, 'personaje mujer se crea con sex=1 y sin barba');
  eqg.look(femS, { look: { ...femC.look, sex: 0, beard: 2, hair: 1 } });
  ok(femC.look.sex === 1 && femC.look.beard === 0 && femC.look.hair === 1, 'el género queda fijo en servidor y la mujer nunca tiene barba');

  // Equipo griego (nivel mínimo, armas a dos manos y desgaste de escudo) + sentarse [X]
  femC.inv = { casco_corintio: 1, lanza_larga: 1, aspis: 1, espada_bronce: 1 };
  assert.throws(() => eqg.equipOp(femS, { op: 'equip', item: 'casco_corintio', slot: 'head' }), /Necesitás nivel 6/, 'equipo griego valida nivel mínimo');
  femC.totalXp = 5000;
  eqg.equipOp(femS, { op: 'equip', item: 'casco_corintio', slot: 'head' });
  eqg.equipOp(femS, { op: 'equip', item: 'lanza_larga', slot: 'mainHand' });
  assert.throws(() => eqg.equipOp(femS, { op: 'equip', item: 'aspis', slot: 'offHand' }), /dos manos/, 'arma a dos manos impide escudo');
  passed += 2; console.log('  ✔ equipo griego valida nivel mínimo y dos manos');
  eqg.equipOp(femS, { op: 'equip', item: 'espada_bronce', slot: 'mainHand' });
  eqg.equipOp(femS, { op: 'equip', item: 'aspis', slot: 'offHand' });
  femS.blocking = true; eqg.damage(femC, 20, 'prueba'); femS.blocking = false;
  ok(femC.gear.head === 'casco_corintio' && femC.gear.offHand === 'aspis' && femC.dur.aspis === 119, 'casco corintio y aspis se equipan y el escudo se desgasta al bloquear');

  // Sentarse con X (anim 11) + recuperación rápida
  femS.last = Date.now() - 1000;
  eqg.input(femS, { f: 0, s: 0, yaw: 0, dt: 0.05, seq: 1, sit: true });
  ok(femS.anim === 11, 'sentarse actualiza anim=11 en servidor para todos los jugadores');

  // Economía del oro: fundición en horno, acuñación con molde y cupo, oro en cofre, gastos, robo y guardia
  const bc = b.c;
  place(ac, 75, 0); place(bc, 76.2, 0);
  ac.coins = 200; bc.coins = 100;
  ac.inv = { piedra: 24, lingote: 12, madera: 22, tabla: 10, clavos: 6, mineral_oro_medio: 4, molde_monedas: 1 };
  ac.dur.molde_monedas = 30;
  ac.xp.herreria = 0;
  a.cool = {}; eqg.build(a, { piece: 'horno', x: 76, z: 1.5, rot: 0 });
  a.cool = {}; eqg.build(a, { piece: 'acunadora', x: 74, z: 1.5, rot: 0 });
  a.cool = {}; eqg.build(a, { piece: 'cofre', x: 75, z: -1.5, rot: 0 });
  const furnace = [...eqg.store.structures.values()].find(s => s.type === 'horno');
  const mint = [...eqg.store.structures.values()].find(s => s.type === 'acunadora');
  const goldChest = [...eqg.store.structures.values()].find(s => s.type === 'cofre' && s.owner === ac.id);
  assert.throws(() => eqg.smeltOp(a, { id: furnace.id, op: 'start', recipe: 'oro_medio' }), /combustible/, 'horno exige combustible');
  eqg.smeltOp(a, { id: furnace.id, op: 'fuel', item: 'madera' });
  eqg.smeltOp(a, { id: furnace.id, op: 'fuel', item: 'madera' });
  eqg.smeltOp(a, { id: furnace.id, op: 'start', recipe: 'oro_medio' });
  ok(furnace.smelt.job && furnace.smelt.job.out === 'lingote_oro', 'horno inicia fundición de mineral aurífero');
  eqg.tickGold(65);
  ok(furnace.smelt.out.lingote_oro === 1 && !furnace.smelt.job, 'horno completa el lingote de oro tras el tiempo de fundición');
  eqg.smeltOp(a, { id: furnace.id, op: 'collect' });
  ok(ac.inv.lingote_oro === 1 && ac.xp.fundicion > 0, 'retirar lingote suma experiencia de fundición');

  // Acuñación: exige Herrería niv. 2, consume molde y entrega 18 monedas netas (2 tasa)
  assert.throws(() => eqg.mintOp(a, { id: mint.id, op: 'start' }), /Herrería nivel 2/, 'acuñación exige Herrería nivel 2');
  ac.xp.herreria = 25;
  const coinsBeforeMint = ac.coins;
  eqg.mintOp(a, { id: mint.id, op: 'start' });
  ok(ac.dur.molde_monedas === 29 && mint.mint.job?.coins === 18, 'acuñación consume molde y descuenta tasa de acuñación');
  eqg.tickGold(30);
  eqg.mintOp(a, { id: mint.id, op: 'collect' });
  ok(ac.coins === coinsBeforeMint + 18 && eqg.mintCapLeft(ac) === 162, 'acuñación entrega 18 monedas netas y registra cupo horario');

  // Depósito/retiro de oro en cofre + gasto en escritura de terreno
  eqg.goldOp(a, { op: 'chestDeposit', id: goldChest.id, amount: 50 });
  ok(goldChest.gold === 50 && eqg.storedGoldOf(ac.id) === 50, 'depósito de oro en cofre se guarda y contabiliza');
  eqg.goldOp(a, { op: 'chestWithdraw', id: goldChest.id, amount: 20 });
  ok(goldChest.gold === 30 && ac.ledger[0].reason.includes('Retiro'), 'retiro de oro actualiza cofre e historial');
  const coinsBeforeDeed = ac.coins;
  eqg.goldOp(a, { op: 'service', kind: 'terreno' });
  ok(ac.deeds === 1 && ac.coins === coinsBeforeDeed - 60, 'compra de escritura descuenta 60 oro y amplía el terreno');

  // Robo con testigos, tope 15%, recompensa criminal y confiscación por la Guardia de la Plaza
  place(femC, 76, 4); // testigo a 4 m
  b.cool = {}; b._testRoll = 0.05;
  const aBeforeRob = ac.coins, bBeforeRob = bc.coins;
  eqg.theftOp(b, { op: 'pickpocket', targetId: ac.id });
  const stolen = bc.coins - bBeforeRob;
  ok(stolen > 0 && stolen <= Math.floor(aBeforeRob * 0.15) && bc.bounty > 0, 'robo respeta tope 15% y los testigos generan recompensa criminal');
  delete b._testRoll;
  // Al entrar en la Plaza Central con recompensa, la Guardia confisca el oro
  const bountyBeforeGuard = bc.bounty, bCoinsBeforeGuard = bc.coins;
  place(bc, 0, 2);
  eqg.checkGuards(b);
  ok(bc.bounty === 0 && bc.coins === bCoinsBeforeGuard - bountyBeforeGuard, 'la Guardia de la Plaza intercepta y confisca la multa al criminal');
  bc.coins = 0; bc.bounty = 25; bc.hp = 60; delete b.guardAt;
  const hpBeforeUnpaidFine = bc.hp;
  eqg.checkGuards(b);
  ok(bc.hp === hpBeforeUnpaidFine && bc.bounty === 25, 'la Guardia busca al ladrón con multa impaga sin quitarle vida');

  // Carreta: alineación al enganchar, distancia exacta adelante y en reversa, sincronización de puller
  place(ac, 35, 35);
  ac.inv = { carreta: 1, madera: 5 };
  eqg.use(a, { item: 'carreta' });
  const myCart = [...eqg.store.carts.values()].find(ct => ct.owner === ac.id);
  ok(!!myCart, 'la carreta se despliega en el mundo');
  eqg.cart(a, { op: 'hitch', id: myCart.id });
  const hitchDist = Math.hypot(ac.x - myCart.x, ac.z - myCart.z);
  ok(myCart.puller === ac.id && Math.abs(hitchDist - 1.62) < 0.08, 'al enganchar la carreta se alinea exactamente a 1.62 m del personaje');
  ac.z -= 3.0;
  eqg.tickCarts(0.1);
  ok(Math.abs(Math.hypot(ac.x - myCart.x, ac.z - myCart.z) - 1.62) < 0.08, 'la carreta sigue al personaje al avanzar manteniendo distancia exacta');
  ac.z += 1.2; // retroceder empujando suavemente la carreta sin atravesarla
  eqg.tickCarts(0.1);
  ok(Math.abs(Math.hypot(ac.x - myCart.x, ac.z - myCart.z) - 1.62) < 0.08, 'al retroceder la carreta acompaña hacia atrás sin que el personaje la atraviese');
  eqg.cart(a, { op: 'hitch', id: myCart.id }); // soltar
  place(bc, myCart.x, myCart.z - 1.4);
  b.last = Date.now() - 1000;
  for (let i = 0; i < 6; i++) { b.last = Date.now() - 200; eqg.input(b, { f: 1, s: 0, yaw: Math.PI, dt: 0.1, seq: i + 10 }); }
  ok(Math.hypot(bc.x - myCart.x, bc.z - myCart.z) > 0.9, 'un jugador no puede atravesar una carreta estacionada');

  // Cantimplora en barra rápida: usar mismo número para llenar junto al agua y beber conservando su casillero
  place(ac, 0, 2); // junto a la fuente de la plaza
  ac.inv = { cantimplora: 1 }; ac.thirst = 40;
  eqg.equipOp(a, { op: 'hotbarSet', slot: 1, item: 'cantimplora' });
  eqg.use(a, { item: 'cantimplora' });
  ok(ac.inv.agua === 1 && !ac.inv.cantimplora && ac.hotbar[1] === 'agua', 'usar cantimplora vacía en barra rápida la llena y mantiene el mismo número');
  a.cool = {};
  eqg.use(a, { item: 'agua' });
  ok(ac.inv.cantimplora === 1 && !ac.inv.agua && ac.thirst === 80 && ac.hotbar[1] === 'cantimplora', 'beber desde la barra rápida restaura sed y deja la cantimplora vacía en el mismo número');

  // Combate: el servidor emite evento hit con material y ubicación real al conectar un golpe
  place(ac, 50, 50); ac.yaw = 0; ac.inv = { espada: 1 }; ac.equip = 'espada'; ac.energy = 100; a.cool = {};
  const tgtAni = { id: 'ani_hit_test', type: 'vaca', x: 50, z: 48.4, yaw: 0, hp: 90, maxHp: 90, hunger: 100 };
  eqg.store.save('animals', tgtAni);
  a.ws.log.length = 0;
  eqg.attack(a);
  const hitEvt = a.ws.log.find(m => m.t === 'hit');
  ok(hitEvt && hitEvt.targetKind === 'animal' && hitEvt.mat === 'flesh' && tgtAni.hp < 90, 'combate emite evento hit sincronizado con material y posición al conectar');

  // Etapa 5, 6 y 7: Sistema mundial de parcelas (dueño único, bloqueo mundial, reventa/transferencia, persistencia) + traspaso regional atómico
  place(ac, 88, 88); place(bc, 89, 88);
  const pc = parcelCoord(88, 88);
  const pCost = parcelPrice(pc.px, pc.pz);
  ac.coins = 500; bc.coins = 500;
  ac.inv = { madera: 20 }; bc.inv = { madera: 20 };
  eqg.parcelOp(a, { op: 'buy', id: pc.id });
  ok(eqg.store.parcels.get(pc.id)?.owner === ac.id && ac.coins === 500 - pCost, 'parcela comprada queda registrada mundialmente a nombre de su dueño');
  assert.throws(() => eqg.parcelOp(b, { op: 'buy', id: pc.id }), /pertenece/, 'otro jugador no puede comprar una parcela ya ocupada');
  assert.throws(() => eqg.build(b, { piece: 'pared', x: pc.cx, z: pc.cz, rot: 0 }), /parcela pertenece/, 'no se puede construir sobre la parcela de otro jugador');
  passed += 2; console.log('  ✔ parcela bloquea recompra y construcción ajena');
  a.cool = {}; eqg.build(a, { piece: 'pared', x: pc.cx, z: pc.cz, rot: 0 });
  // Poner en venta y vender a B: titularidad y construcción vinculada pasan atómicamente a B
  eqg.parcelOp(a, { op: 'listSale', id: pc.id, price: 150 });
  eqg.parcelOp(b, { op: 'buy', id: pc.id });
  const soldWall = [...eqg.store.structures.values()].find(s => s.x === pc.cx && s.z === pc.cz);
  ok(eqg.store.parcels.get(pc.id)?.owner === bc.id && soldWall?.owner === bc.id && bc.coins === 350, 'venta de parcela transfiere titularidad y construcciones vinculadas atómicamente');
  // Persistencia de parcela tras reiniciar servidor y traspaso regional de un solo uso (anti-duplicación)
  eqg.persist();
  const rel2 = new Store(openDb(join(dir, 'gear.db')));
  ok(rel2.parcels.get(pc.id)?.owner === bc.id, 'la propiedad de la parcela persiste tras desconexión y reinicio');
  const h = issueHandoff(eqg.store.db, eqg.store, bc, 'ne');
  const c1 = consumeHandoff(rel2.db, rel2, h.token, 'ne');
  const c2 = consumeHandoff(rel2.db, rel2, h.token, 'ne');
  ok(c1 && c1.charId === bc.id && c2 === null, 'traspaso entre regiones conserva personaje y parcela con token de un solo uso (anti-duplicación)');

  // 5 NPC comerciantes + Sacerdote + Banquero + Guía de Colonos e Iglesia/Banco transitables
  const packedNpcs = eqg.packNpcs();
  ok(packedNpcs.length === 8, 'existen 8 NPC permanentes en la ciudad (5 comerciantes + Sacerdote + Banquero + Guía de Colonos)');
  const herrero = eqg.npcRuntime.get('npc_herrero');
  place(ac, herrero.x, herrero.z + 2.0);
  ac.coins = 200; ac.inv = {};
  const stockBefore = eqg.store.npcs.get('npc_herrero').stock.hacha;
  eqg.npcOp(a, { op: 'open', id: 'npc_herrero' });
  eqg.npcOp(a, { op: 'buy', id: 'npc_herrero', item: 'hacha', qty: 2 });
  ok(ac.coins === 200 - 32 && ac.inv.hacha === 2 && eqg.store.npcs.get('npc_herrero').stock.hacha === stockBefore - 2, 'compra a NPC descuenta oro, entrega ítems al inventario y reduce stock limitado');
  assert.throws(() => eqg.npcOp(a, { op: 'buy', id: 'npc_herrero', item: 'hacha', qty: 10 }), /quedan|Cantidad|Sin existencias/, 'NPC respeta límite de existencias y no genera stock infinito');
  passed++; console.log('  ✔ NPC respeta límite de existencias y no genera stock infinito');

  // Iglesia transitable, banco para sentarse, tareas del Sacerdote y campana
  place(ac, -4, -32.0);
  for (let i = 0; i < 14; i++) { a.budget = 0.6; eqg.input(a, { f: 1, s: 0, yaw: 0, run: false, jump: false, crouch: false, dt: 0.1 }); }
  ok(ac.z < -36 && ac.z > -46, 'el jugador entra libremente por la puerta principal de la iglesia');
  place(ac, -6.5, -36.2);
  eqg.npcOp(a, { op: 'sitBench', benchId: 'bench_w1' });
  ok(a.anim === 11 && Math.abs(ac.x - (-7.4)) < 0.05, 'el jugador puede sentarse en los bancos de la iglesia');
  const priest = eqg.npcRuntime.get('npc_sacerdote');
  place(ac, priest.x, priest.z + 1.8);
  ac.coins = 100; ac.inv = { fibra: 4, madera: 2, fruta: 3, pan: 2 };
  eqg.npcOp(a, { op: 'acceptTask', id: 'npc_sacerdote', taskId: 'velas' });
  eqg.npcOp(a, { op: 'completeTask', id: 'npc_sacerdote', taskId: 'velas' });
  ok(ac.coins === 118 && ac.inv.pan === 4 && ac.churchRep >= 1, 'tarea del sacerdote consume materiales reales, entrega oro/recompensa y suma reconocimiento');
  // Tarea de entrega a Clara (Ayudar a los necesitados) + repique de campana
  eqg.npcOp(a, { op: 'acceptTask', id: 'npc_sacerdote', taskId: 'necesitados' });
  const clara = eqg.npcRuntime.get('npc_agricultor');
  place(ac, clara.x, clara.z - 1.6);
  eqg.npcOp(a, { op: 'deliverAid', id: 'npc_agricultor', taskId: 'necesitados' });
  place(ac, priest.x, priest.z + 1.8);
  eqg.npcOp(a, { op: 'completeTask', id: 'npc_sacerdote', taskId: 'necesitados' });
  ok(ac.coins === 152 && ac.churchRep >= 3, 'encargo de ayuda a los necesitados completa entrega a Clara y recompensa en la iglesia');
  a.ws.log.length = 0;
  eqg.npcOp(a, { op: 'ringBell', id: 'npc_sacerdote' });
  ok(a.ws.log.some(m => m.t === 'bell'), 'la campana de la iglesia emite evento bell a los jugadores');
}

const t0 = performance.now();
const big = new Game(new Store(openDb(join(dir, 'load.db'))), { animals: 420 });
for (let i = 0; i < 40; i++) { const s = big.join(sock(), 100 + i, big.createCharacter(100 + i, 'bot' + i, '#000000', 'caza').id); place(s.c, (i % 8) * 60 - 200, Math.floor(i / 8) * 60 - 150); }
const t1 = performance.now();
for (let i = 0; i < 100; i++) big.tick(0.1);
const ms = (performance.now() - t1) / 100;
ok(ms < 60, `carga: 40 jugadores + ${big.store.animals.size} animales = ${ms.toFixed(1)} ms por tick (presupuesto 100)`);
try { rmSync(dir, { recursive: true, force: true }); } catch {}
console.log(`\n${passed} comprobaciones correctas`);
process.exit(0);
