import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { loadServerEnv } from './env.js';
import { openDb, Store } from './db.js';
import { createAuth } from './auth.js';
import { Game } from './game.js';
import { shouldHandoff, parseRegionUrls } from '../shared/regions.js';
import { initHandoffTable, issueHandoff, consumeHandoff } from './region-handoff.js';

const root = fileURLToPath(new URL('..', import.meta.url));
loadServerEnv(root);
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST;
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS ?? 60);
const NAME = process.env.SERVER_NAME ?? 'Isla Primitiva';
const REGION_ID = process.env.REGION_ID || null;
const REGION_URLS = parseRegionUrls(process.env.REGION_URLS || '');
const db = openDb(process.env.DB_PATH ?? join(root, 'data/world.db'));
initHandoffTable(db);
const game = new Game(new Store(db), { animals: Number(process.env.ANIMALS ?? 420) });
const auth = createAuth(db);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.webm': 'audio/webm',
};
const MOUNTS = [['/shared/', 'shared'], ['/three/', 'node_modules/three/build'], ['/', 'public']];

const http = createServer(async (req, res) => {
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (path === '/api/status') {
    res.writeHead(200, { 'content-type': MIME['.json'], 'access-control-allow-origin': '*' });
    return res.end(JSON.stringify({ name: NAME, online: game.online.size, max: MAX_PLAYERS }));
  }
  if (path === '/api/admin/economy') {
    const adminToken = process.env.ADMIN_TOKEN;
    const provided = req.headers['x-admin-token'];
    if (!adminToken || provided !== adminToken) {
      res.writeHead(403, { 'content-type': MIME['.json'] });
      return res.end(JSON.stringify({ error: 'Acceso administrativo denegado' }));
    }
    const audit = { ...game.auditEconomy(), provenance: game.auditProvenance() };
    game.recordAdminAudit(String(req.headers['x-admin-id'] || 'admin'), 'economy_audit_read', 0, 'Consulta de auditoría económica global');
    res.writeHead(200, { 'content-type': MIME['.json'] });
    return res.end(JSON.stringify(audit));
  }
  if (path === '/') path = '/index.html';
  const [prefix, dir] = MOUNTS.find(([p]) => path.startsWith(p));
  const base = join(root, dir);
  const file = normalize(join(base, path.slice(prefix.length)));
  if (!file.startsWith(base + sep)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': MIME[extname(file)] ?? 'application/octet-stream',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store, no-cache, must-revalidate, max-age=0',
      'pragma': 'no-cache',
      'expires': '0',
    });
    res.end(body);
  } catch { res.writeHead(404).end('No encontrado'); }
});

const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 4096, perMessageDeflate: { threshold: 1024 } });
const attempts = new Map();          // límite de intentos de login por IP
setInterval(() => attempts.clear(), 60_000).unref();
const GAME_ACTIONS = new Set(['gather', 'drink', 'use', 'equipOp', 'craft', 'build', 'demolish', 'interact', 'chest', 'plot', 'animal', 'attack', 'loot', 'bagOp', 'perm', 'market', 'trade', 'chat', 'boat', 'cart', 'mount', 'fish', 'structOp', 'look', 'fireToggle', 'smeltOp', 'mintOp', 'goldOp', 'theftOp', 'parcelOp', 'npcOp', 'bankOp', 'tutorialOp', 'provenanceOp']);

wss.on('connection', (ws, req) => {
  // TRUST_PROXY=1 solo detrás de un proxy propio que agregue X-Forwarded-For
  const ip = (process.env.TRUST_PROXY && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress;
  let account = null, sess = null, count = 0, window = Date.now(), busy = false;
  const reply = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
  const lobby = token => reply({ t: 'lobby', token, characters: game.charactersOf(account).map(c => ({ id: c.id, name: c.name, color: c.color, profession: c.profession })) });
  ws.alive = true;
  ws.on('pong', () => (ws.alive = true));
  ws.on('error', () => {});
  ws.on('message', async data => {
    if (Date.now() - window > 1000) { window = Date.now(); count = 0; }
    if (++count > 80) return ws.close(4008, 'demasiados mensajes');
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    try {
      if (m.t === 'register' || m.t === 'login') {
        if (busy || sess) return;
        const n = (attempts.get(ip) ?? 0) + 1; attempts.set(ip, n);
        if (n > 30) throw new Error('Demasiados intentos, esperá un minuto');
        busy = true;
        try {
          const token = await auth[m.t](String(m.name), m.pass);
          account = auth.verify(token); lobby(token);
        } finally { busy = false; }
      } else if (m.t === 'resume') {
        account = auth.verify(m.token);
        if (!account) return reply({ t: 'expired' });
        lobby(m.token);
      } else if (m.t === 'handoff') {
        if (sess) return;
        const h = consumeHandoff(db, game.store, String(m.token ?? ''), REGION_ID);
        if (!h) return reply({ t: 'expired' });
        account = h.account;
        sess = game.join(ws, account, h.charId);
      } else if (!account) return;
      else if (m.t === 'createChar') { game.createCharacter(account, String(m.name), String(m.color), m.profession, m.sex === 1 ? 1 : 0); lobby(); }
      else if (m.t === 'join') {
        if (sess) return;
        if (game.online.size >= MAX_PLAYERS) throw new Error('Servidor lleno');
        sess = game.join(ws, account, m.id);
      } else if (sess && game.online.get(sess.c.id) === sess) {
        if (m.t === 'input') game.input(sess, m);
        else if (m.t === 'respawn') { game.respawn(sess); game.persist(); }
        else if (m.t === 'npcChat' && !sess.c.dead) {
          Promise.resolve(game.npcChat(sess, m))
            .then(() => { if (game.store.dirty.size) game.persist(); })
            .catch(e => reply({ t: 'error', text: e?.message || 'No se pudo conversar ahora' }));
        }
        else if (GAME_ACTIONS.has(m.t) && !sess.c.dead) {
          game[m.t](sess, m);
          if (game.store.dirty.size) game.persist();
        }
      }
    } catch (e) {
      if (e.constructor !== Error) console.error(e);
      reply({ t: 'error', text: e.constructor === Error ? e.message : 'Error interno' });
    }
  });
  ws.on('close', () => sess && game.leave(sess));
});

let last = Date.now();
const loop = setInterval(() => {
  const now = Date.now();
  try { game.tick(Math.min(0.5, (now - last) / 1000)); } catch (e) { console.error(e); }
  last = now;
}, 100);
const saver = setInterval(() => {
  try {
    game.persist();
    if (REGION_ID && Object.keys(REGION_URLS).length) {
      for (const s of [...game.online.values()]) {
        const nextReg = shouldHandoff(REGION_ID, s.c.x, s.c.z);
        const nextUrl = nextReg && REGION_URLS[nextReg];
        if (!nextUrl) continue;
        const { token: hTok } = issueHandoff(db, game.store, s.c, nextReg);
        game.send(s, { t: 'handoff', region: nextReg, url: nextUrl, token: hTok });
        game.leave(s, true);
      }
    }
  } catch (e) { console.error(e); }
}, 2000);
const checkpointer = setInterval(() => { try { game.persist(); game.store.checkpoint(); } catch (e) { console.error(e); } }, 60_000);
checkpointer.unref();
const beat = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 15_000);

let closing = false;
function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  clearInterval(loop); clearInterval(saver); clearInterval(checkpointer); clearInterval(beat);
  try {
    for (const s of [...game.online.values()]) game.leave(s, true);
    game.persist();
    game.store.close();
  } catch (e) { console.error(e); }
  process.exit(code);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
process.on('SIGHUP', () => shutdown(0));
process.on('uncaughtException', e => { console.error(e); shutdown(1); });
if (process.env.TEST_SHUTDOWN === '1' && process.send) {
  process.on('message', message => { if (message === 'shutdown') shutdown(0); });
}
const onListen = () => console.log(`${NAME} en http://localhost:${PORT}  (animales: ${game.store.animals.size})`);
if (HOST) http.listen(PORT, HOST, onListen);
else http.listen(PORT, onListen);
