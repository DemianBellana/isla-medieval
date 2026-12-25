// Motor de comportamiento autónomo, necesidades, reacciones al entorno y charlas periódicas entre NPCs.
// Corre a baja frecuencia (~2.5s por ciclo de decisión), jamás llama APIs por frame.
import { CITY_NPCS, CITY_NPC_BY_ID } from '../../shared/npcs.js';
import { NPC_PERSONAS } from '../../shared/npc-personas.js';
import { perceiveNpcWorld } from './perception.js';
import { updateNpcRelation, recordWorldEvent } from './memory.js';

const SOCIAL_LINES = {
  'npc_herrero:npc_carpintero': [
    ['Borin', 'Bruno, ¿te aguantaron los clavos del último lote?'],
    ['Bruno', 'Firmes como roca, Borin. Te debo dos mangos de roble seco.'],
  ],
  'npc_agricultor:npc_sacerdote': [
    ['Clara', 'Padre Anselmo, separé pan fresco para los vecinos que lleguen tarde.'],
    ['Padre Anselmo', 'Gracias, Clara. Tu generosidad sostiene a toda la plaza.'],
  ],
  'npc_carnicero:npc_agricultor': [
    ['Tomás', 'Clara, ¿salió buena la cosecha de zanahoria esta mañana?'],
    ['Clara', 'Mejor de lo esperado, Tomás. Guardame un corte para el guiso.'],
  ],
  'npc_pescador:npc_carpintero': [
    ['Mateo', 'Bruno, el salitre ya me pide cambiar una tabla del muelle.'],
    ['Bruno', 'Apenas corte roble nuevo me acerco a reforzar los pilotes, Mateo.'],
  ],
  'npc_banquero:npc_sacerdote': [
    ['Don Aurelio', 'Padre, los libros del Tesoro Parroquial y el fondo común están en regla.'],
    ['Padre Anselmo', 'El orden en el oro evita discordias entre hermanos, Don Aurelio.'],
  ],
};

export function stepNpcAiBehavior(game, dt) {
  if (!game.npcRuntime) return;
  game._npcAiTimer = (game._npcAiTimer ?? 0) + dt;
  if (game._npcAiTimer < 2.5) return;
  const elapsed = game._npcAiTimer;
  game._npcAiTimer = 0;

  const db = game.store.db;
  const nowMs = Date.now();
  const selState = db.prepare('SELECT hunger, energy, mood, activity FROM npc_runtime_state WHERE npc_id = ?');
  const updState = db.prepare(`UPDATE npc_runtime_state
    SET hunger = ?, energy = ?, mood = ?, activity = ?, last_thought = ?, updated_ms = ?
    WHERE npc_id = ?`);

  db.exec('BEGIN');
  try {
  for (const def of CITY_NPCS) {
    const rt = game.npcRuntime.get(def.id);
    const persona = NPC_PERSONAS[def.id];
    if (!rt || !persona) continue;

    const p = perceiveNpcWorld(game, def.id, null, { lite: true });
    if (!p) continue;
    const cur = selState.get(def.id) ?? { hunger: 88, energy: 92, mood: 'sereno', activity: 'trabajando' };

    // Evolución suave de necesidades (hambre y energía)
    let hunger = cur.hunger;
    let energy = cur.energy;
    const isLunch = p.time.hour === 13;
    const isNight = p.time.hour < def.schedule.workStart || p.time.hour >= def.schedule.workEnd;

    if (isLunch) {
      hunger = Math.min(100, hunger + elapsed * 1.4);
    } else {
      hunger = Math.max(25, hunger - elapsed * 0.04);
    }
    if (isNight || rt.state === 'rest') {
      energy = Math.min(100, energy + elapsed * 0.6);
    } else {
      energy = Math.max(20, energy - elapsed * 0.03);
    }

    // Decisión de ánimo, actividad y reacción a peligros o tormentas
    let mood = 'sereno';
    let activity = rt.state === 'rest' ? 'descansando' : rt.state === 'greet' ? 'atendiendo' : 'trabajando';
    let thought = persona.goals[0];

    if (p.dangers.length > 0) {
      mood = 'alerta';
      activity = 'vigilando peligro';
      thought = `Hay ${p.dangers[0].type} merodeando cerca del puesto`;
      if (!rt._lastDangerSay || nowMs - rt._lastDangerSay > 45_000) {
        rt._lastDangerSay = nowMs;
        game.near(rt.x, rt.z, { t: 'npcSay', npcId: def.id, name: def.name, text: `¡Cuidado! Hay un ${p.dangers[0].type} merodeando cerca.` });
        recordWorldEvent(db, { kind: 'danger', actorName: def.name, npcId: def.id, summary: `${def.name} advirtió la presencia de un ${p.dangers[0].type} cerca de su puesto`, importance: 3, nowMs });
      }
    } else if (p.weather.storm) {
      mood = 'preocupado';
      activity = 'resguardándose de la tormenta';
      thought = 'Esta tormenta puede dañar el taller y retrasar la jornada';
      if (!def.isBanker && !def.isPriest && rt.state !== 'greet') {
        rt.state = 'rest';
      }
    } else if (isLunch && rt.state !== 'greet') {
      mood = 'contento';
      activity = 'comiendo al mediodía';
      thought = 'Un breve descanso para comer antes de seguir';
    } else if (isNight) {
      mood = 'cansado';
      activity = def.isPriest ? 'en vigilia y oración' : def.isBanker ? 'cerrando libros contables' : 'descansando por la noche';
      thought = 'Hora de reponer fuerzas para el alba';
    } else if (energy < 40) {
      mood = 'fatigado';
      thought = 'Llevo muchas horas en pie';
    } else if (p.weather.rain) {
      mood = 'cauteloso';
      thought = 'La lluvia humedece el camino';
    }

    rt.mood = mood;
    rt.activity = activity;
    updState.run(hunger, energy, mood, activity, thought, nowMs, def.id);
  }
  db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }

  // Conversaciones breves y periódicas entre NPCs (cada 65s reales, solo si hay jugadores en la plaza)
  if (game.online.size > 0 && (!game._lastNpcSocialMs || nowMs - game._lastNpcSocialMs > 65_000)) {
    game._lastNpcSocialMs = nowMs;
    const keys = Object.keys(SOCIAL_LINES);
    const pick = keys[Math.floor((game.time / 17) % keys.length)];
    const [idA, idB] = pick.split(':');
    const rtA = game.npcRuntime.get(idA);
    const rtB = game.npcRuntime.get(idB);
    const lines = SOCIAL_LINES[pick];
    if (rtA && rtB && lines) {
      game.near(rtA.x, rtA.z, { t: 'npcSay', npcId: idA, name: lines[0][0], text: lines[0][1] });
      game.near(rtB.x, rtB.z, { t: 'npcSay', npcId: idB, name: lines[1][0], text: lines[1][1] });
      updateNpcRelation(db, idA, idB, 1, null, nowMs);
      updateNpcRelation(db, idB, idA, 1, null, nowMs);
      recordWorldEvent(db, {
        kind: 'social',
        actorName: lines[0][0],
        npcId: idA,
        summary: `${lines[0][0]} y ${lines[1][0]} conversaron sobre sus oficios en la ciudad`,
        importance: 1,
        nowMs,
      });
    }
  }
}
