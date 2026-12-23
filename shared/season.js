// Configuración centralizada del ciclo de día/noche, estaciones y clima.
// El servidor controla el reloj y el estado climático; todos los clientes reciben exactamente lo mismo.

export const TIME_CONFIG = {
  DAY_SECONDS: 7200,               // 1 día completo en el juego = 2 horas reales (7200 s)
  WEEK_DAYS: 7,                    // 1 semana del calendario del mundo = 7 días de juego
  WEEK_SECONDS: 7 * 7200,          // 50,400 s reales (14 horas reales = 7 días completos del juego)
  SEASON_REAL_DAYS: 14,            // Cada estación dura 14 días reales
  SEASON_SECONDS: 14 * 86400,      // 1,209,600 s reales por estación (168 días de juego)
  SEASON_BLEND_FRACTION: 0.16,     // Último 16% de cada estación transiciona gradualmente a la siguiente
  WEATHER_TRANSITION_SECONDS: 90,  // Transición visual suave de 90 s entre estados climáticos
};

export const DAY_SECONDS = TIME_CONFIG.DAY_SECONDS;
export const WEEK_SECONDS = TIME_CONFIG.WEEK_SECONDS;
export const SEASON_DAYS = TIME_CONFIG.SEASON_REAL_DAYS;

export const SEASONS = [
  {
    id: 'primavera', name: 'Primavera', icon: '🌱',
    temp: 1, activity: 1.05,
    foliageTint: '#6ca340', fruitTint: '#84b84a', grassTint: '#72a842', groundTint: '#f8fff2',
    groundHemi: '#647348', sunBoost: 1.02, bare: 0, leafFall: 0, frost: 0, blossoms: 1,
    weatherWeights: { soleado: 42, nublado: 24, lluvia: 24, niebla: 8, tormenta: 2, nevada: 0 },
  },
  {
    id: 'verano', name: 'Verano', icon: '☀️',
    temp: 8, activity: 1.35,
    foliageTint: '#4f852d', fruitTint: '#629934', grassTint: '#629234', groundTint: '#fffcf0',
    groundHemi: '#6e5e42', sunBoost: 1.15, bare: 0, leafFall: 0, frost: 0, blossoms: 0,
    weatherWeights: { soleado: 58, nublado: 18, tormenta: 14, lluvia: 10, niebla: 0, nevada: 0 },
  },
  {
    id: 'otono', name: 'Otoño', icon: '🍂',
    temp: -4, activity: 0.90,
    foliageTint: '#c97b2c', fruitTint: '#d49a30', grassTint: '#b0863a', groundTint: '#f5e4cb',
    groundHemi: '#8a5d36', sunBoost: 0.94, bare: 0.18, leafFall: 1, frost: 0, blossoms: 0,
    weatherWeights: { nublado: 30, lluvia: 28, niebla: 22, soleado: 14, tormenta: 6, nevada: 0 },
  },
  {
    id: 'invierno', name: 'Invierno', icon: '❄️',
    temp: -13, activity: 0.65,
    foliageTint: '#8c949c', fruitTint: '#949ca4', grassTint: '#b9c6d4', groundTint: '#dce6f2',
    groundHemi: '#b8c8d8', sunBoost: 0.88, bare: 0.82, leafFall: 0, frost: 1, blossoms: 0,
    weatherWeights: { nevada: 42, nublado: 28, niebla: 14, soleado: 12, tormenta: 4, lluvia: 0 },
  },
];

// Duraciones reales en segundos para cada estado climático
export const WEATHER_TYPES = {
  soleado:  { id: 'soleado',  name: 'Soleado',  icon: '☀️',  minSec: 30 * 60, maxSec: 60 * 60, temp: 2,  sunMult: 1.0,  fogMult: 1.0,  tint: null,      tintK: 0,    rain: 0,   snow: 0,   storm: 0, fogBoost: 0 },
  nublado:  { id: 'nublado',  name: 'Nublado',  icon: '⛅',  minSec: 20 * 60, maxSec: 45 * 60, temp: -2, sunMult: 0.66, fogMult: 0.82, tint: '#95a0ac', tintK: 0.36, rain: 0,   snow: 0,   storm: 0, fogBoost: 0.12 },
  lluvia:   { id: 'lluvia',   name: 'Lluvia',   icon: '🌧️', minSec: 15 * 60, maxSec: 30 * 60, temp: -5, sunMult: 0.42, fogMult: 0.62, tint: '#768494', tintK: 0.56, rain: 0.7, snow: 0,   storm: 0, fogBoost: 0.25 },
  tormenta: { id: 'tormenta', name: 'Tormenta', icon: '⛈️', minSec: 10 * 60, maxSec: 20 * 60, temp: -7, sunMult: 0.26, fogMult: 0.48, tint: '#4c5766', tintK: 0.74, rain: 1.0, snow: 0,   storm: 1, fogBoost: 0.38 },
  niebla:   { id: 'niebla',   name: 'Niebla',   icon: '🌫️', minSec: 15 * 60, maxSec: 30 * 60, temp: -3, sunMult: 0.55, fogMult: 0.26, tint: '#bcc6ce', tintK: 0.68, rain: 0,   snow: 0,   storm: 0, fogBoost: 0.90 },
  nevada:   { id: 'nevada',   name: 'Nevada',   icon: '🌨️', minSec: 20 * 60, maxSec: 40 * 60, temp: -6, sunMult: 0.46, fogMult: 0.52, tint: '#cfdbe6', tintK: 0.60, rain: 0,   snow: 1.0, storm: 0, fogBoost: 0.34 },
};

const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoothstep = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// Estado progresivo de estación según el tiempo acumulado del servidor (en segundos reales)
export function seasonState(time) {
  const safeT = Math.max(0, Number(time) || 0);
  const seasonLen = TIME_CONFIG.SEASON_SECONDS;
  const yearLen = seasonLen * SEASONS.length;
  const inYear = safeT % yearLen;
  const index = Math.floor(inYear / seasonLen) % SEASONS.length;
  const nextIndex = (index + 1) % SEASONS.length;
  const inSeason = inYear - index * seasonLen;
  const progress = clamp01(inSeason / seasonLen);
  const blendStart = 1 - TIME_CONFIG.SEASON_BLEND_FRACTION;
  const blend = smoothstep(blendStart, 1, progress);

  const cur = SEASONS[index];
  const next = SEASONS[nextIndex];
  const dayOfSeason = Math.min(TIME_CONFIG.SEASON_REAL_DAYS, Math.floor(inSeason / 86400) + 1);

  return {
    index,
    nextIndex,
    season: cur,
    nextSeason: next,
    progress,
    blend,
    dayOfSeason,
    daysTotal: TIME_CONFIG.SEASON_REAL_DAYS,
    temp: lerp(cur.temp, next.temp, blend),
    activity: lerp(cur.activity, next.activity, blend),
    sunBoost: lerp(cur.sunBoost, next.sunBoost, blend),
    bare: lerp(cur.bare, next.bare, blend),
    leafFall: lerp(cur.leafFall, next.leafFall, blend),
    frost: lerp(cur.frost, next.frost, blend),
    blossoms: lerp(cur.blossoms, next.blossoms, blend),
  };
}

// Fase horaria del día (0..24 h). 0 rad = mediodía (12:00), π rad = medianoche (00:00).
export function dayPhaseInfo(time, day = TIME_CONFIG.DAY_SECONDS) {
  const d = Math.max(1, day || TIME_CONFIG.DAY_SECONDS);
  const frac = (((time % d) + d) % d) / d;
  const phase = frac * Math.PI * 2;
  const hourFloat = (frac * 24 + 12) % 24;
  const hour = Math.floor(hourFloat);
  const minute = Math.floor((hourFloat - hour) * 60);
  const sunAlt = Math.cos(phase); // +1 mediodía, 0 amanecer/atardecer, -1 medianoche

  let label = 'noche';
  if (hourFloat >= 5.2 && hourFloat < 7.2) label = 'amanecer';
  else if (hourFloat >= 7.2 && hourFloat < 11.2) label = 'mañana';
  else if (hourFloat >= 11.2 && hourFloat < 14.2) label = 'mediodía';
  else if (hourFloat >= 14.2 && hourFloat < 17.5) label = 'tarde';
  else if (hourFloat >= 17.5 && hourFloat < 19.6) label = 'atardecer';

  return { frac, phase, hourFloat, hour, minute, sunAlt, label };
}

// Elección ponderada de clima según la estación actual (evitando repetir innecesariamente si hay alternativas)
export function pickNextWeather(season, prevId = null, rng = Math.random) {
  const weights = season?.weatherWeights ?? SEASONS[0].weatherWeights;
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  const adjusted = entries.map(([id, w]) => [id, id === prevId && entries.length > 1 ? w * 0.55 : w]);
  const total = adjusted.reduce((a, [, w]) => a + w, 0);
  let r = rng() * total;
  let chosen = adjusted[0][0];
  for (const [id, w] of adjusted) { r -= w; if (r <= 0) { chosen = id; break; } }
  const def = WEATHER_TYPES[chosen] ?? WEATHER_TYPES.soleado;
  const duration = Math.round(def.minSec + rng() * (def.maxSec - def.minSec));
  return { id: def.id, duration };
}

export function createWeatherState(time, rng = Math.random) {
  const s = seasonState(time);
  const { id, duration } = pickNextWeather(s.season, null, rng);
  return {
    current: id,
    prev: id,
    startedAt: time,
    duration,
    nextChangeAt: time + duration,
  };
}

// Avanza la máquina de estados climática del servidor (incluyendo saltos offline largos)
export function stepWeatherState(ws, time, rng = Math.random) {
  if (!ws || !WEATHER_TYPES[ws.current] || !Number.isFinite(ws.nextChangeAt)) {
    return createWeatherState(time, rng);
  }
  let changed = false;
  let guard = 0;
  // Si el servidor estuvo apagado mucho tiempo, saltar bloques intermedios sin iterar millones de veces
  if (time - ws.nextChangeAt > 3600 * 6) {
    const s = seasonState(time);
    const prev = ws.current;
    const { id, duration } = pickNextWeather(s.season, prev, rng);
    const offset = Math.round(rng() * Math.min(duration * 0.6, 1200));
    ws.prev = prev;
    ws.current = id;
    ws.startedAt = Math.max(0, time - offset);
    ws.duration = duration;
    ws.nextChangeAt = ws.startedAt + duration;
    return ws;
  }
  while (time >= ws.nextChangeAt && guard++ < 48) {
    const changeTime = ws.nextChangeAt;
    const s = seasonState(changeTime);
    const { id, duration } = pickNextWeather(s.season, ws.current, rng);
    ws.prev = ws.current;
    ws.current = id;
    ws.startedAt = changeTime;
    ws.duration = duration;
    ws.nextChangeAt = changeTime + duration;
    changed = true;
  }
  return changed ? ws : ws;
}

export const packWeather = ws => ws ? [ws.current, ws.prev, Math.round(ws.startedAt * 10) / 10, Math.round(ws.nextChangeAt * 10) / 10] : null;
export const unpackWeather = arr => Array.isArray(arr) && WEATHER_TYPES[arr[0]]
  ? { current: arr[0], prev: WEATHER_TYPES[arr[1]] ? arr[1] : arr[0], startedAt: Number(arr[2]) || 0, nextChangeAt: Number(arr[3]) || 0 }
  : null;

// Evalúa clima actual + transición gradual (0..1) desde el estado previo
export function evaluateWeather(ws, time) {
  const curId = ws && WEATHER_TYPES[ws.current] ? ws.current : 'soleado';
  const prevId = ws && WEATHER_TYPES[ws.prev] ? ws.prev : curId;
  const cur = WEATHER_TYPES[curId];
  const prev = WEATHER_TYPES[prevId];
  const startedAt = ws?.startedAt ?? time;
  const rawT = curId === prevId ? 1 : clamp01((time - startedAt) / TIME_CONFIG.WEATHER_TRANSITION_SECONDS);
  const t = rawT * rawT * (3 - 2 * rawT); // cubic smoothstep
  return {
    id: cur.id,
    name: cur.name,
    icon: cur.icon,
    cur,
    prev,
    transition: t,
    temp: lerp(prev.temp, cur.temp, t),
    sunMult: lerp(prev.sunMult, cur.sunMult, t),
    fogMult: lerp(prev.fogMult, cur.fogMult, t),
    rain: lerp(prev.rain, cur.rain, t),
    snow: lerp(prev.snow, cur.snow, t),
    storm: lerp(prev.storm, cur.storm, t),
    fogBoost: lerp(prev.fogBoost, cur.fogBoost, t),
    remainingSec: Math.max(0, Math.round((ws?.nextChangeAt ?? time) - time)),
  };
}

// Función unificada usada por servidor y clientes
export function climate(time, day = TIME_CONFIG.DAY_SECONDS, weatherState = null) {
  const s = seasonState(time);
  const w = evaluateWeather(weatherState, time);
  return {
    season: s.season,
    seasonInfo: s,
    weather: w,
    sky: w.id,
    temp: s.temp + w.temp,
  };
}
