// Suite integral de pruebas del Sistema de NPC con Inteligencia Artificial Real (incl. Gemini API y protección de costos).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, Store } from '../server/db.js';
import { Game } from '../server/game.js';
import { CITY_NPCS } from '../shared/npcs.js';
import { NPC_PERSONAS } from '../shared/npc-personas.js';
import { height } from '../shared/world.js';
import { validateNpcProposedActions } from '../server/ai/actions.js';
import { perceiveNpcWorld } from '../server/ai/perception.js';
import { clearNpcReplyCacheForTests } from '../server/ai/llm-client.js';
import { getQuotaStatus, resetQuotaStateForTests } from '../server/ai/quota-guard.js';

// Forzar modo local para las pruebas deterministas 01-12 antes de activar el mock HTTP de Gemini en 13-16
const prevEnv = {
  NPC_AI_PROVIDER: process.env.NPC_AI_PROVIDER,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  NPC_AI_MODEL: process.env.NPC_AI_MODEL,
  NPC_AI_GEMINI_BASE_URL: process.env.NPC_AI_GEMINI_BASE_URL,
  NPC_AI_GLOBAL_RPD: process.env.NPC_AI_GLOBAL_RPD,
};
process.env.NPC_AI_PROVIDER = 'local';

let passed = 0;
const TOTAL = 16;
const ok = (cond, msg) => { assert.equal(Boolean(cond), true, msg); passed++; console.log(`  ✔ [${String(passed).padStart(2, '0')}/${TOTAL}] ${msg}`); };
const sock = () => ({ readyState: 1, log: [], send(s) { this.log.push(JSON.parse(s)); }, close() { this.readyState = 3; } });
const putAt = (c, x, z) => { c.x = x; c.z = z; c.y = height(x, z); };

const dir = mkdtempSync(join(tmpdir(), 'ps1-npcai-'));
const dbPath = join(dir, 'npc_ai.db');

try {
  const db = openDb(dbPath);
  const store = new Store(db);
  const g = new Game(store, { noAnimals: true, fixedClock: true });

  // 1. Personalidad individual completa para los 8 NPC permanentes (incl. Guía de Colonos)
  const allHavePersona = CITY_NPCS.every(n => {
    const p = NPC_PERSONAS[n.id];
    return p && p.name === n.name && p.age >= 25 && p.traits.length >= 3 && p.knows.length >= 4 && p.backstory.length > 30;
  });
  ok(CITY_NPCS.length === 8 && allHavePersona, 'Los 8 NPC permanentes tienen personalidad, edad, historia, gustos y conocimientos propios');

  const cA = g.createCharacter(1, 'Aldo', '#335577', 'herreria');
  const cB = g.createCharacter(2, 'Berta', '#774433', 'pesca');
  cA.coins = 200; g.ledgerMint(cA, 200, 'Oro de prueba Aldo'); g.store.save('characters', cA);
  const sA = g.join(sock(), 1, cA.id);
  const sB = g.join(sock(), 2, cB.id);

  // 2. Límites de conocimiento por profesión (Mateo no sabe minería; Borin no sabe agricultura)
  const mateoRt = g.npcRuntime.get('npc_pescador');
  putAt(cA, mateoRt.x, mateoRt.z + 1.5);
  const rMateo = await g.npcChat(sA, { id: 'npc_pescador', text: '¿Dónde puedo conseguir hierro y minar vetas?', _bypassRateLimit: true });
  const borinRt = g.npcRuntime.get('npc_herrero');
  putAt(cA, borinRt.x, borinRt.z + 1.5);
  const rBorinFarm = await g.npcChat(sA, { id: 'npc_herrero', text: '¿Cómo siembro semillas de trigo y zanahoria?', _bypassRateLimit: true });
  const rBorinIron = await g.npcChat(sA, { id: 'npc_herrero', text: '¿Dónde puedo conseguir hierro?', _bypassRateLimit: true });
  ok(/Borin/i.test(rMateo.reply) && /Clara/i.test(rBorinFarm.reply) && /montañ|veta|pico/i.test(rBorinIron.reply),
    'Límites realistas de conocimiento: cada NPC domina su oficio y deriva los temas ajenos al habitante correcto');

  // 3. Integración real con inventario/precios del comerciante (sin inventar stock ni oro)
  const stockBefore = g.store.npcs.get('npc_herrero').stock.hacha;
  const rStock1 = await g.npcChat(sA, { id: 'npc_herrero', text: '¿Tenés hacha de piedra? ¿Cuál es el precio?', _bypassRateLimit: true });
  assert(rStock1.reply.includes('16 oro') && rStock1.reply.includes(String(stockBefore)), 'Borin informa precio y stock reales');
  g.npcOp(sA, { id: 'npc_herrero', op: 'buy', item: 'hacha', qty: 1 });
  const stockAfter = g.store.npcs.get('npc_herrero').stock.hacha;
  const rStock2 = await g.npcChat(sA, { id: 'npc_herrero', text: '¿Cuántas hacha de piedra te quedan?', _bypassRateLimit: true });
  ok(stockAfter === stockBefore - 1 && rStock2.reply.includes(String(stockAfter)),
    'La IA lee en tiempo real el stock y precios exactos del servidor sin inventar existencias');

  // 4. Validación estricta de acciones propuestas (nunca modifica oro ni ítems directamente)
  const coinsBeforeAct = cA.coins;
  const percBorin = perceiveNpcWorld(g, 'npc_herrero', cA);
  const validated = validateNpcProposedActions(g, 'npc_herrero', cA, percBorin, [
    { type: 'give_gold', amount: 9999 },
    { type: 'spawn_item', item: 'espada' },
    { type: 'offer_task', taskId: 'velas' }, // inválido: Borin no es sacerdote
    { type: 'suggest_item', item: 'item_inventado' },
    { type: 'suggest_item', item: 'hacha' }, // válido: en stock real
  ]);
  ok(validated.length === 1 && validated[0].type === 'suggest_item' && validated[0].item === 'hacha' && cA.coins === coinsBeforeAct,
    'Validador de acciones bloquea comandos inventados/ilegales y jamás altera oro ni inventarios directamente');

  // 5. Memoria persistente tras reinicio del servidor (compras, promesas y recuerdos)
  await g.npcChat(sA, { id: 'npc_herrero', text: 'Te prometo traerte buen mineral de hierro mañana', _bypassRateLimit: true });
  g.persist();
  const db2 = openDb(dbPath);
  const g2 = new Game(new Store(db2), { noAnimals: true, fixedClock: true });
  const cA2 = g2.store.characters.get(cA.id);
  const cB2 = g2.store.characters.get(cB.id);
  const sA2 = g2.join(sock(), 1, cA2.id);
  const sB2 = g2.join(sock(), 2, cB2.id);
  const borinRt2 = g2.npcRuntime.get('npc_herrero');
  putAt(cA2, borinRt2.x, borinRt2.z + 1.5);
  putAt(cB2, borinRt2.x + 1.0, borinRt2.z + 1.5);
  const aiSummaryA = g2.getNpcAiSummary('npc_herrero', cA2.id);
  const rRememberA = await g2.npcChat(sA2, { id: 'npc_herrero', text: '¿Te acordás de mí?', _bypassRateLimit: true });
  ok(aiSummaryA.tradesCount === 1 && Boolean(aiSummaryA.promise) && aiSummaryA.memories.length >= 2 && /Aldo/i.test(rRememberA.reply),
    'La memoria resumida, compras y promesas persisten en SQLite tras reiniciar el servidor');

  // 6. Aislamiento multijugador: Berta conversa con el mismo Borin sin heredar la memoria ni confianza de Aldo
  const aiSummaryB = g2.getNpcAiSummary('npc_herrero', cB2.id);
  const rRememberB = await g2.npcChat(sB2, { id: 'npc_herrero', text: '¿Me conocés?', _bypassRateLimit: true });
  ok(aiSummaryB.interactions === 0 && aiSummaryB.tradesCount === 0 && /conociendo|Berta/i.test(rRememberB.reply) && !/Aldo/i.test(rRememberB.reply),
    'Aislamiento multijugador: mismo NPC con memoria y relación individual separada para cada jugador');

  // 7. Percepción y reacción autónoma ante clima extremo (tormenta) y peligro (lobo cercano)
  g2.weatherState = { current: 'tormenta', prev: 'tormenta', startedAt: 0, duration: 9999, nextChangeAt: 9999 };
  g2._npcAiTimer = 3;
  g2.tickNpcAi(0.1);
  const moodStorm = g2.store.db.prepare('SELECT mood, activity FROM npc_runtime_state WHERE npc_id=?').get('npc_carpintero');
  g2.store.animals.set('wolf_ai_test', { id: 'wolf_ai_test', type: 'lobo', x: borinRt2.x + 4, z: borinRt2.z + 4, yaw: 0, hp: 60, maxHp: 60, hunger: 50 });
  g2._npcAiTimer = 3;
  g2.tickNpcAi(0.1);
  const moodDanger = g2.store.db.prepare('SELECT mood, activity FROM npc_runtime_state WHERE npc_id=?').get('npc_herrero');
  const dangerBroadcast = sA2.ws.log.some(m => m.t === 'npcSay' && /lobo/i.test(m.text));
  ok(moodStorm.mood === 'preocupado' && moodDanger.mood === 'alerta' && dangerBroadcast,
    'Comportamiento autónomo reacciona al clima (tormenta) y peligro real cercano (lobos con alerta en plaza)');

  // 8. Relaciones entre NPCs y charlas sociales periódicas
  g2._lastNpcSocialMs = 0;
  g2._npcAiTimer = 3;
  g2.tickNpcAi(0.1);
  const socialEvt = g2.store.db.prepare("SELECT * FROM npc_world_events WHERE kind='social' ORDER BY created_ms DESC LIMIT 1").get();
  const rOpinion = await g2.npcChat(sA2, { id: 'npc_herrero', text: '¿Qué opinás de Bruno el carpintero?', _bypassRateLimit: true });
  ok(Boolean(socialEvt) && /Bruno/i.test(rOpinion.reply) && /confianza|respeto|roble|clavos/i.test(rOpinion.reply),
    'Relaciones entre habitantes y eventos sociales periódicos funcionan y se reflejan en sus opiniones');

  // 9. Límite de frecuencia anti-spam por jugador
  sB2._npcChatAt = 0;
  await g2.npcChat(sB2, { id: 'npc_herrero', text: '¿Cómo estás?' });
  let rateBlocked = false;
  try { await g2.npcChat(sB2, { id: 'npc_herrero', text: 'Otro mensaje inmediato' }); } catch (e) { rateBlocked = /Esperá/i.test(e.message); }
  ok(rateBlocked, 'Límite de frecuencia protege conversaciones IA contra spam y sobrecarga');

  // 10. Don Aurelio (Banquero) informa datos reales del Banco Real sin inventar oro
  const bankRt = g2.npcRuntime.get('npc_banquero');
  putAt(cA2, bankRt.x, bankRt.z - 2.0);
  const rBank = await g2.npcChat(sA2, { id: 'npc_banquero', text: '¿Cómo funciona el banco y cuánta liquidez tiene?', _bypassRateLimit: true });
  ok(/respaldo|reserva|30%|bóveda/i.test(rBank.reply) && rBank.actions.some(a => a.type === 'open_bank'),
    'Don Aurelio responde con datos reales de reservas, liquidez y ofrece abrir el Banco Real');

  // 11. Padre Anselmo propone encargos reales disponibles y recuerda ayudas
  const priestRt = g2.npcRuntime.get('npc_sacerdote');
  putAt(cA2, priestRt.x, priestRt.z + 2.0);
  const rPriest = await g2.npcChat(sA2, { id: 'npc_sacerdote', text: '¿Tenés trabajo para mí?', _bypassRateLimit: true });
  ok(rPriest.actions.some(a => a.type === 'offer_task') && /parroquia|velas|voluntario/i.test(rPriest.reply),
    'Padre Anselmo ofrece únicamente encargos parroquiales reales disponibles');

  // 12. Invariante económico global intacto tras todas las operaciones con IA
  const aud = g2.auditEconomy();
  ok(aud.ok && aud.diff === 0 && aud.bankBalanceDiff === 0,
    `Conservación económica global intacta tras pruebas de IA (${aud.actualTotal} = ${aud.expectedTotal}, diff = 0)`);

  // 13-16. Integración real HTTP con Gemini API (vía mock server local): header seguro, fallback de modelo, cuota diaria y circuit breaker 429
  const mockCalls = [];
  let mockMode = 'ok';
  const mockServer = createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const parsed = JSON.parse(body || '{}');
      mockCalls.push({ url: req.url, apiKeyHeader: req.headers['x-goog-api-key'], body: parsed });
      if (mockMode === 'fallback404' && req.url.includes('gemini-modelo-inexistente')) {
        res.writeHead(404, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ error: { code: 404, message: 'Model not found' } }));
      }
      if (mockMode === 'rate429') {
        res.writeHead(429, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ error: { code: 429, message: 'Quota exceeded' } }));
      }
      const sysText = parsed?.systemInstruction?.parts?.[0]?.text || '';
      const isBorin = /Sos Borin, Herrero/i.test(sysText);
      const reply = isBorin
        ? 'Aldo, en mi fragua el hierro manda y todavía guardo tu palabra. Revisá el mostrador si querés comprar.'
        : 'Las aguas del muelle están serenas hoy, viajero.';
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        candidates: [{ content: { parts: [{ text: `**Borin:** "${reply}"` }] } }],
        usageMetadata: { promptTokenCount: 220, candidatesTokenCount: 28 },
      }));
    });
  });
  await new Promise(resolve => mockServer.listen(0, '127.0.0.1', resolve));
  const { port } = mockServer.address();

  try {
    clearNpcReplyCacheForTests();
    resetQuotaStateForTests();
    process.env.NPC_AI_PROVIDER = 'gemini';
    process.env.GEMINI_API_KEY = 'test-secret-key-never-in-url';
    process.env.NPC_AI_MODEL = 'gemini-2.5-flash-lite';
    process.env.NPC_AI_GEMINI_BASE_URL = `http://127.0.0.1:${port}/v1beta`;
    process.env.NPC_AI_GLOBAL_RPD = '2';

    putAt(cA2, borinRt2.x, borinRt2.z + 1.5);
    const coinsPreGemini = cA2.coins;
    const gRes1 = await g2.npcChat(sA2, { id: 'npc_herrero', text: 'Borin, ¿cómo anda el yunque esta tarde?', _bypassRateLimit: true });
    const call1 = mockCalls[mockCalls.length - 1];
    const sys1 = call1.body?.systemInstruction?.parts?.[0]?.text || '';
    const lastTurn = call1.body?.contents?.[call1.body.contents.length - 1];
    ok(
      gRes1.source === 'gemini'
      && gRes1.model === 'gemini-2.5-flash-lite'
      && call1.apiKeyHeader === 'test-secret-key-never-in-url'
      && !call1.url.includes('test-secret-key')
      && /Sos Borin, Herrero/i.test(sys1)
      && /Recuerdos con este jugador/i.test(sys1)
      && lastTurn?.role === 'user'
      && !gRes1.reply.includes('**')
      && cA2.coins === coinsPreGemini,
      'Gemini recibe API key solo por header, prompt con personalidad/memoria/stock real y limpia formato sin alterar oro'
    );

    // 14. Fallback automático si el modelo primario devuelve 404
    clearNpcReplyCacheForTests();
    mockMode = 'fallback404';
    process.env.NPC_AI_MODEL = 'gemini-modelo-inexistente';
    const gRes2 = await g2.npcChat(sA2, { id: 'npc_herrero', text: '¿Qué tal la temperatura de la fragua?', _bypassRateLimit: true });
    const qAfter2 = getQuotaStatus(db2);
    ok(
      gRes2.source === 'gemini'
      && gRes2.model === 'gemini-3.1-flash-lite'
      && qAfter2.requestsToday === 2
      && qAfter2.inputTokensToday === 440,
      'Fallback automático de modelo ante 404 y contabilidad persistente de requests/tokens en SQLite'
    );

    // 15. Protección estricta de cuota diaria global (RPD=2 ya alcanzado -> cae limpio al motor local sin llamar API)
    const callsBeforeCap = mockCalls.length;
    const gRes3 = await g2.npcChat(sA2, { id: 'npc_herrero', text: '¿Seguís trabajando hoy en la herrería?', _bypassRateLimit: true });
    ok(
      mockCalls.length === callsBeforeCap && gRes3.source === 'local' && gRes3.fallbackReason === 'global_rpd',
      'Límite diario global bloquea llamadas extra a Gemini y mantiene respuesta natural con respaldo local'
    );

    // 16. Circuit breaker ante 429 Too Many Requests: evita reintentos en ráfaga y conserva economía intacta
    clearNpcReplyCacheForTests();
    resetQuotaStateForTests();
    process.env.NPC_AI_GLOBAL_RPD = '50';
    process.env.NPC_AI_MODEL = 'gemini-2.5-flash-lite';
    mockMode = 'rate429';
    const gRes4 = await g2.npcChat(sA2, { id: 'npc_herrero', text: '¿Hay novedades en el horno?', _bypassRateLimit: true });
    const callsAfter429 = mockCalls.length;
    const gRes5 = await g2.npcChat(sA2, { id: 'npc_herrero', text: '¿Y del carbón?', _bypassRateLimit: true });
    const audFinal = g2.auditEconomy();
    ok(
      gRes4.source === 'local'
      && gRes5.source === 'local'
      && gRes5.fallbackReason === 'circuit_open'
      && mockCalls.length === callsAfter429
      && audFinal.ok && audFinal.diff === 0 && audFinal.bankBalanceDiff === 0,
      'Circuit breaker ante HTTP 429 frena ráfagas, responde en local y preserva economía global (diff = 0)'
    );
  } finally {
    mockServer.close();
  }

  console.log(`\n✅ ${passed}/${TOTAL} pruebas obligatorias del Sistema de NPC con IA Real + Gemini aprobadas.`);
} finally {
  for (const [k, v] of Object.entries(prevEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try { rmSync(dir, { recursive: true, force: true }); } catch {}
}
