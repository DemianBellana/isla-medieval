// Ramas en multijugador: servidor de loopback, dos clientes, pedidos simultáneos y reinicio.
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { openDb, Store } from '../server/db.js';
import { sectorNodes } from '../shared/world.js';

const dir = mkdtempSync(join(tmpdir(), 'ps1-branch-net-'));
const DB = join(dir, 'net.db');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let PORT;
let passed = 0;
const ok = (cond, label) => { assert.ok(cond, label); passed++; console.log('  ✔', label); };
const branch = [-2, -1, 0, 1, 2].flatMap(x => [-2, -1, 0, 1, 2].flatMap(z => sectorNodes(x, z))).find(n => n.type === 'rama_seca');
assert.ok(branch, 'Debe existir una rama de prueba cerca de la zona inicial');

async function freePort() {
  const probe = createNetServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  return port;
}

function startServer() {
  const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT, DB_PATH: DB, ANIMALS: '0', TEST_SHUTDOWN: '1' },
    stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('el servidor de prueba no inició')), 10000);
    let started = false;
    p.once('error', error => { clearTimeout(timer); reject(error); });
    p.once('exit', code => {
      if (!started) { clearTimeout(timer); reject(new Error(`servidor de prueba terminó antes de iniciar (${code})`)); }
    });
    p.stdout.once('data', () => { started = true; clearTimeout(timer); resolve(p); });
  });
}

const stopServer = p => {
  if (p.exitCode !== null || p.signalCode !== null) {
    return p.exitCode === 0 ? Promise.resolve() : Promise.reject(new Error(`servidor terminó (${p.exitCode ?? p.signalCode})`));
  }
  return new Promise((resolve, reject) => {
    p.once('exit', code => code === 0 ? resolve() : reject(new Error(`servidor terminó (${code})`)));
    p.once('error', reject);
    p.send('shutdown');
  });
};

async function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const c = { ws, log: [] };
  ws.on('message', d => c.log.push(JSON.parse(d)));
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  c.send = m => ws.send(JSON.stringify(m));
  c.until = async (t, pred = () => true) => {
    for (const end = Date.now() + 4000; Date.now() < end; await sleep(20)) {
      const m = c.log.find(m => m.t === t && pred(m));
      if (m) return m;
    }
    throw new Error('sin respuesta: ' + t);
  };
  return c;
}

let server;
try {
  PORT = await freePort();
  server = await startServer();
  const accounts = [];
  for (const name of ['RamaAna', 'RamaBeto']) {
    const c = await client();
    c.send({ t: 'register', name, pass: 'clave-segura' }); await c.until('lobby'); c.log.length = 0;
    c.send({ t: 'createChar', name, color: '#336699', profession: 'carpinteria' });
    accounts.push({ name, id: (await c.until('lobby')).characters[0].id });
    c.ws.close();
  }
  await stopServer(server);
  server = null;
  const db = openDb(DB), store = new Store(db);
  for (const { id } of accounts) {
    const ch = store.characters.get(id);
    Object.assign(ch, { x: branch.x + .8, z: branch.z, y: 20 });
    store.save('characters', ch);
  }
  store.flush(); db.close();

  const join_ = async ({ name, id }) => {
    const c = await client();
    c.send({ t: 'login', name, pass: 'clave-segura' }); await c.until('lobby');
    c.send({ t: 'join', id }); await c.until('self');
    return c;
  };
  server = await startServer();
  const a = await join_(accounts[0]), b = await join_(accounts[1]);
  await sleep(500); a.log.length = 0; b.log.length = 0;
  a.send({ t: 'gather', id: branch.id }); b.send({ t: 'gather', id: branch.id });
  a.send({ t: 'gather', id: branch.id });
  await sleep(1200);
  const got = [a, b].map(c => c.log.filter(m => m.t === 'self').at(-1)?.inv?.rama ?? 0);
  ok(got[0] + got[1] === 1, `Pedidos simultáneos: se entrega una sola rama (${got.join(' / ')})`);
  ok([a, b].every(c => c.log.some(m => m.t === 'node' && m.id === branch.id && m.gone)), 'La rama desaparece para los dos jugadores');
  a.ws.close(); b.ws.close();
  await stopServer(server);
  server = null;

  server = await startServer();
  const later = await join_(accounts[got[0] ? 1 : 0]);
  const sector = await later.until('sector', m => m.gone?.includes(branch.id)).catch(() => null);
  ok(sector, 'Tras reiniciar, un jugador que entra sigue viendo la rama recogida');
  later.ws.close();
  console.log(`\n✅ Ramas en multijugador: ${passed}/${passed} pruebas aprobadas.`);
} finally {
  if (server) await stopServer(server).catch(() => {});
  rmSync(dir, { recursive: true, force: true });
}
