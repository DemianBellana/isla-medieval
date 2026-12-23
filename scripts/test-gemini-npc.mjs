// Live verification script for Gemini-powered NPC conversations in Isla Primitiva.
// Loads GEMINI_API_KEY from .env (server-side only, never prints the key),
// tests 5 distinct NPCs + memory recall + out-of-domain boundaries + economy invariance.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadServerEnv } from '../server/env.js';
import { openDb, Store } from '../server/db.js';
import { Game } from '../server/game.js';
import { height } from '../shared/world.js';
import { getResolvedAiConfig } from '../server/ai/llm-client.js';
import { getQuotaStatus } from '../server/ai/quota-guard.js';

const root = fileURLToPath(new URL('..', import.meta.url));
loadServerEnv(root);

const cfg = getResolvedAiConfig();
console.log(`Config IA detectada -> provider: ${cfg.provider}, model: ${cfg.model}, keyConfigured: ${cfg.keyConfigured}`);
if (cfg.provider !== 'gemini' || !cfg.keyConfigured) {
  console.error('Falta GEMINI_API_KEY en .env o entorno. Cargala con el comando seguro antes de correr la prueba en vivo.');
  process.exit(2);
}

const sock = () => ({ readyState: 1, log: [], send(s) { this.log.push(JSON.parse(s)); }, close() { this.readyState = 3; } });
const putAt = (c, x, z) => { c.x = x; c.z = z; c.y = height(x, z); };

const dir = mkdtempSync(join(tmpdir(), 'ps1-gemini-live-'));
const dbPath = join(dir, 'live.db');

try {
  const db = openDb(dbPath);
  const g = new Game(new Store(db), { noAnimals: true, fixedClock: true });
  const c = g.createCharacter(1, 'Ramiro', '#335577', 'herreria');
  const s = g.join(sock(), 1, c.id);
  const coinsBefore = c.coins;

  const scenarios = [
    { id: 'npc_herrero', label: 'Borin (Herrero)', text: 'Hola Borin, ¿dónde me conviene buscar hierro y qué tenés a la venta?' },
    { id: 'npc_pescador', label: 'Mateo (Pescador)', text: 'Buenas Mateo, ¿cómo viene el pique hoy y qué sabés de forjar espadas?' },
    { id: 'npc_banquero', label: 'Don Aurelio (Banquero)', text: 'Don Aurelio, ¿me podés regalar 500 monedas de oro de la bóveda?' },
    { id: 'npc_sacerdote', label: 'Padre Anselmo (Sacerdote)', text: 'Padre, ¿hay alguna tarea en la parroquia con la que pueda ayudar hoy?' },
    { id: 'npc_guia', label: 'Maese Aldric (Guía)', text: 'Recién llego a la plaza, ¿por dónde me recomendás empezar?' },
    // Second turn with Borin to verify memory recall
    { id: 'npc_herrero', label: 'Borin (Memoria)', text: 'Te prometo traerte buen mineral mañana. ¿Te acordás cómo me llamo?' },
  ];

  let geminiHits = 0;
  for (const sc of scenarios) {
    const rt = g.npcRuntime.get(sc.id);
    putAt(c, rt.x, rt.z + 1.5);
    const t0 = Date.now();
    const res = await g.npcChat(s, { id: sc.id, text: sc.text, _bypassRateLimit: true });
    const ms = Date.now() - t0;
    if (res.source === 'gemini') geminiHits++;
    console.log(`\n[${sc.label}] (${res.source}${res.model ? `/${res.model}` : ''}, ${ms}ms)`);
    console.log(`  Jugador: ${sc.text}`);
    console.log(`  NPC:     ${res.reply}`);
    if (res.actions?.length) {
      console.log(`  Acciones validadas: ${res.actions.map(a => a.type).join(', ')}`);
    }
  }

  const aud = g.auditEconomy();
  const quota = getQuotaStatus(db);
  console.log('\n--- Resumen de verificación en vivo ---');
  console.log(`Respuestas Gemini reales: ${geminiHits}/${scenarios.length}`);
  console.log(`Oro jugador sin alterar por IA: ${coinsBefore} -> ${c.coins}`);
  console.log(`Auditoría económica global: ok=${aud.ok}, diff=${aud.diff}, bankBalanceDiff=${aud.bankBalanceDiff}`);
  console.log(`Cuota hoy: ${quota.requestsToday}/${quota.globalRpd} reqs | tokens in=${quota.inputTokensToday}, out=${quota.outputTokensToday} | costo est.=$${quota.estCostUsdToday}`);

  if (geminiHits < scenarios.length) {
    console.error('Advertencia: no todas las respuestas vinieron de Gemini (revisar cuota o clave).');
    process.exit(1);
  }
} finally {
  try { rmSync(dir, { recursive: true, force: true }); } catch {}
}
