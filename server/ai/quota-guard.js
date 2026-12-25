// Multi-layer quota, rate-limit, circuit-breaker, and daily cost guard for NPC AI API calls.
// Persists daily global counters in SQLite (npc_ai_usage) so restarts never bypass cost ceilings.

const MINUTE_MS = 60_000;

// Approximate paid pricing (USD per 1M tokens) used for conservative daily budget estimation
// even on Free Tier so switching to Paid Tier can never produce unexpected charges.
const MODEL_PRICING_PER_1M = {
  'gemini-2.5-flash-lite': { input: 0.10, output: 0.40 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.50 },
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'gemini-2.5-flash': { input: 0.30, output: 2.50 },
  'gemini-2.0-flash': { input: 0.10, output: 0.40 },
  default: { input: 0.30, output: 2.50 },
};

const playerMinuteHits = new Map();
const playerDayHits = new Map();
const globalMinuteHits = [];
let circuitOpenUntil = 0;
let consecutiveErrors = 0;

function todayKey(nowMs = Date.now()) {
  const d = new Date(nowMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function readNumEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function getQuotaLimits() {
  return {
    playerCooldownMs: readNumEnv('NPC_AI_PLAYER_COOLDOWN_MS', 2500),
    playerRpm: readNumEnv('NPC_AI_PLAYER_RPM', 8),
    playerRpd: readNumEnv('NPC_AI_PLAYER_RPD', 60),
    globalRpm: readNumEnv('NPC_AI_GLOBAL_RPM', 12),
    globalRpd: readNumEnv('NPC_AI_GLOBAL_RPD', 400),
    maxDailyUsd: readNumEnv('NPC_AI_MAX_DAILY_USD', 0.25),
    maxOutputTokens: Math.min(240, Math.max(40, readNumEnv('NPC_AI_MAX_OUTPUT_TOKENS', 150))),
  };
}

function pruneOld(arr, cutoff) {
  while (arr.length && arr[0] < cutoff) arr.shift();
}

function getDbDayUsage(db, dayKey) {
  if (!db) return { requests: 0, input_tokens: 0, output_tokens: 0, est_cost_usd_micros: 0 };
  try {
    const row = db.prepare('SELECT requests, input_tokens, output_tokens, est_cost_usd_micros FROM npc_ai_usage WHERE day_key=?').get(dayKey);
    return row ?? { requests: 0, input_tokens: 0, output_tokens: 0, est_cost_usd_micros: 0 };
  } catch {
    return { requests: 0, input_tokens: 0, output_tokens: 0, est_cost_usd_micros: 0 };
  }
}

export function estimateCostMicros(model, inputTokens, outputTokens) {
  const p = MODEL_PRICING_PER_1M[model] ?? MODEL_PRICING_PER_1M.default;
  const usd = (Math.max(0, inputTokens) * p.input + Math.max(0, outputTokens) * p.output) / 1_000_000;
  return Math.ceil(usd * 1_000_000);
}

export function canCallExternalAi(db, playerKey = 'anon', nowMs = Date.now()) {
  const lim = getQuotaLimits();

  if (nowMs < circuitOpenUntil) {
    return { ok: false, reason: 'circuit_open', retryInMs: circuitOpenUntil - nowMs };
  }

  const cutoff = nowMs - MINUTE_MS;
  pruneOld(globalMinuteHits, cutoff);
  if (globalMinuteHits.length >= lim.globalRpm) {
    return { ok: false, reason: 'global_rpm' };
  }

  let pHits = playerMinuteHits.get(playerKey);
  if (!pHits) {
    if (playerMinuteHits.size > 500) {
      for (const [k, arr] of playerMinuteHits) { pruneOld(arr, cutoff); if (!arr.length) playerMinuteHits.delete(k); }
    }
    pHits = []; playerMinuteHits.set(playerKey, pHits);
  }
  pruneOld(pHits, cutoff);
  if (pHits.length >= lim.playerRpm) {
    return { ok: false, reason: 'player_rpm' };
  }

  const day = todayKey(nowMs);
  const pDayKey = `${day}:${playerKey}`;
  const pDayCount = playerDayHits.get(pDayKey) ?? 0;
  if (pDayCount >= lim.playerRpd) {
    return { ok: false, reason: 'player_rpd' };
  }

  const dbUsage = getDbDayUsage(db, day);
  if (dbUsage.requests >= lim.globalRpd) {
    return { ok: false, reason: 'global_rpd' };
  }
  const maxMicros = Math.round(lim.maxDailyUsd * 1_000_000);
  if (dbUsage.est_cost_usd_micros >= maxMicros) {
    return { ok: false, reason: 'daily_budget' };
  }

  return { ok: true, limits: lim, dayUsage: dbUsage };
}

export function recordExternalAiCall(db, { playerKey = 'anon', model = 'default', inputTokens = 0, outputTokens = 0, nowMs = Date.now() } = {}) {
  consecutiveErrors = 0;
  globalMinuteHits.push(nowMs);

  let pHits = playerMinuteHits.get(playerKey);
  if (!pHits) {
    if (playerMinuteHits.size > 500) {
      for (const [k, arr] of playerMinuteHits) { pruneOld(arr, cutoff); if (!arr.length) playerMinuteHits.delete(k); }
    }
    pHits = []; playerMinuteHits.set(playerKey, pHits);
  }
  pHits.push(nowMs);

  const day = todayKey(nowMs);
  const pDayKey = `${day}:${playerKey}`;
  playerDayHits.set(pDayKey, (playerDayHits.get(pDayKey) ?? 0) + 1);
  if (playerDayHits.size > 500) {
    for (const k of playerDayHits.keys()) {
      if (!k.startsWith(day)) playerDayHits.delete(k);
    }
  }

  const costMicros = estimateCostMicros(model, inputTokens, outputTokens);
  if (db) {
    try {
      db.prepare(`
        INSERT INTO npc_ai_usage(day_key, requests, input_tokens, output_tokens, est_cost_usd_micros, updated_ms)
        VALUES(?, 1, ?, ?, ?, ?)
        ON CONFLICT(day_key) DO UPDATE SET
          requests = requests + 1,
          input_tokens = input_tokens + excluded.input_tokens,
          output_tokens = output_tokens + excluded.output_tokens,
          est_cost_usd_micros = est_cost_usd_micros + excluded.est_cost_usd_micros,
          updated_ms = excluded.updated_ms
      `).run(day, Math.max(0, Math.round(inputTokens)), Math.max(0, Math.round(outputTokens)), costMicros, nowMs);
    } catch {}
  }
  return { costMicros };
}

export function recordExternalAiError(statusCode, nowMs = Date.now()) {
  if (statusCode === 429) {
    circuitOpenUntil = nowMs + 60_000;
    consecutiveErrors = 0;
    return;
  }
  if (statusCode === 401 || statusCode === 403) {
    circuitOpenUntil = nowMs + 120_000;
    consecutiveErrors = 0;
    return;
  }
  consecutiveErrors++;
  if (consecutiveErrors >= 3) {
    circuitOpenUntil = nowMs + 30_000;
    consecutiveErrors = 0;
  }
}

export function getQuotaStatus(db, nowMs = Date.now()) {
  const day = todayKey(nowMs);
  const lim = getQuotaLimits();
  const usage = getDbDayUsage(db, day);
  return {
    day,
    requestsToday: usage.requests,
    globalRpd: lim.globalRpd,
    inputTokensToday: usage.input_tokens,
    outputTokensToday: usage.output_tokens,
    estCostUsdToday: Number((usage.est_cost_usd_micros / 1_000_000).toFixed(6)),
    maxDailyUsd: lim.maxDailyUsd,
    circuitOpen: nowMs < circuitOpenUntil,
  };
}

export function resetQuotaStateForTests() {
  playerMinuteHits.clear();
  playerDayHits.clear();
  globalMinuteHits.length = 0;
  circuitOpenUntil = 0;
  consecutiveErrors = 0;
}
