// Non-invasive Audio Bridge for Isla Primitiva.
// Observes existing game state (S) & hooks into actions cleanly — every method is isolated inside
// try/catch so an audio failure can NEVER interrupt gameplay, physics, UI, or networking.
import { SPAWN, TOWN_R, WATER, height, biome, inChurch, CHURCH_BELL_POS } from '/shared/world.js';
import { ITEMS, PIECES, RECIPES, FIRE } from '/shared/data.js';
import { seasonState } from '/shared/season.js';
import { AudioManager, AUDIO_DEFAULTS } from './manager.js';
import { MedievalMusic } from './music.js';
import { AmbientEngine } from './ambient.js';
import { SoundEffects } from './sfx.js';

export { AUDIO_DEFAULTS };

const EQUIP_SLOTS_WATCH = ['head', 'chest', 'legs', 'feet', 'hands', 'mainHand', 'offHand', 'back', 'accessory'];

export function createAudioBridge(S) {
  const manager = new AudioManager(S?.cfg ?? {});
  const music = new MedievalMusic(manager);
  const ambient = new AmbientEngine(manager);
  const sfx = new SoundEffects(manager);

  let prevGear = null;
  let prevEquip = null;
  let prevGround = true;
  let prevPos = null;
  let stepDist = 0;
  let breathTimer = 2.5;
  let animalTimer = 2.0;
  let animalMoveTimer = 0.8;
  let combatTimer = 0;
  let waterCache = 0;
  let envTick = 0;
  let started = false;

  const safe = fn => { try { return fn(); } catch { return undefined; } };

  // Detect real ground surface under player for terrain-accurate footsteps
  function detectSurface(pos) {
    if (S.boat) return 'madera';
    if (height(pos.x, pos.z) < WATER - 0.15) return 'agua';
    // Check if standing on wooden floor, bridge, dock or stone foundation
    for (const s of S.structures.values()) {
      const p = PIECES[s.type];
      if (!p?.floor) continue;
      if (Math.abs(pos.x - s.x) <= (p.hx ?? 1.2) + 0.1 && Math.abs(pos.z - s.z) <= (p.hz ?? 1.2) + 0.1 && Math.abs(pos.y - (s.y + (p.h ?? 0.25))) < 0.45) {
        return p.mat === 'piedra' ? 'piedra' : 'madera';
      }
    }
    const b = biome(pos.x, pos.z);
    if (b === 'nieve' || S.weather?.current === 'nevada') return 'nieve';
    if (b === 'montana' || b === 'cueva') return 'piedra';
    if (b === 'playa' || b === 'pantano' || Math.hypot(pos.x - SPAWN.x, pos.z - SPAWN.z) < TOWN_R * 0.75) return 'tierra';
    return 'pasto';
  }

  // Estimate shoreline / river water proximity (0..1) without heavy per-frame cost
  function sampleWaterProximity(pos) {
    let minH = height(pos.x, pos.z);
    for (const [dx, dz] of [[8, 0], [-8, 0], [0, 8], [0, -8], [16, 16], [-16, -16]]) {
      const h = height(pos.x + dx, pos.z + dz);
      if (h < minH) minH = h;
    }
    if (minH <= WATER) return 1;
    return Math.max(0, Math.min(1, 1 - (minH - WATER) / 3.8));
  }

  function findNearestFire(pos) {
    let best = null, bestD = 16;
    for (const s of S.structures.values()) {
      const isLitFire = s.type === 'fogata' && s.fire?.lit && (s.fire.left ?? 0) > 0;
      const isActiveSmelt = s.type === 'horno' && s.smeltActive;
      const isTorch = s.type === 'antorcha' || s.type === 'muelle_farol';
      if (!isLitFire && !isActiveSmelt && !isTorch) continue;
      const d = Math.hypot(s.x - pos.x, s.z - pos.z);
      if (d < bestD) { bestD = d; best = { x: s.x, y: (s.y ?? pos.y) + 0.5, z: s.z }; }
    }
    return best;
  }

  return {
    manager,
    music,
    sfx,
    unlock() {
      safe(() => {
        manager.unlock();
        if (!started) {
          started = true;
          music.setMood({ inVillage: false, isNight: false, inForest: false, inMountain: false, inCombat: false, inDanger: false });
          music.start();
        }
      });
    },
    applyConfig(cfg) {
      safe(() => manager.applyConfig(cfg));
    },
    playBell(tolls = 2, pos = CHURCH_BELL_POS) {
      safe(() => {
        if (!manager.ready) return;
        const n = Math.max(1, Math.min(4, tolls || 2));
        for (let i = 0; i < n; i++) {
          setTimeout(() => {
            safe(() => {
              manager.duckMusic(0.5, 4.0);
              manager.playAsset('church_bell', { bus: 'ambient', pos: pos ?? CHURCH_BELL_POS, gain: 0.95, pitchJitter: 0.015, refDistance: 24, maxDistance: 180 });
            });
          }, i * 2400);
        }
      });
    },
    getStats() {
      return {
        state: manager.ctx?.state ?? 'uninitialized',
        rms: manager.getAudioLevel(),
        musicMode: music.mode,
        musicTrack: music.currentUrl,
        musicMood: music.mood,
        loadedBuffers: manager.buffers.size,
        played: manager.playedLog.slice(-15),
        muted: !!manager.cfg.muted,
        cfg: { ...manager.cfg },
      };
    },

    // Triggered when outgoing client WebSocket messages are sent
    onSend(msg, target) {
      safe(() => {
        if (!msg || !manager.ready) return;
        const t = msg.t;
        if (t === 'build') {
          const mat = PIECES[msg.piece]?.mat ?? 'madera';
          sfx.buildPlace(mat, { x: msg.x ?? S.pos.x, y: S.pos.y, z: msg.z ?? S.pos.z });
        } else if (t === 'craft') {
          const rec = RECIPES[msg.recipe];
          const kind = rec?.station === 'forja' ? 'forge' : 'wood';
          sfx.craftSound(kind);
        } else if (t === 'smeltOp' && (msg.op === 'start' || msg.op === 'fuel')) {
          sfx.craftSound('smelt');
        } else if (t === 'mintOp' && msg.op === 'start') {
          sfx.craftSound('anvil');
        } else if (t === 'plot') {
          sfx.farmSound(msg.op);
        } else if (t === 'drink') {
          sfx.drink();
        } else if (t === 'use') {
          const d = ITEMS[msg.item];
          if (d?.food || d?.heal) sfx.eat();
          else if (d?.water) sfx.drink();
        } else if (t === 'gather' && target?.kind === 'node') {
          const pos = { x: target.x ?? S.pos.x, y: S.pos.y, z: target.z ?? S.pos.z };
          if (target.type === 'arbol' || target.type === 'frutal') sfx.chopTree(pos);
          else if (['roca', 'hierro', 'cobre', 'plata', 'oro'].includes(target.type)) sfx.mineHit(target.type, pos);
          else sfx.farmSound('harvest', pos);
        } else if (t === 'attack') {
          const w = S.me?.equip ?? 'unarmed';
          if (w === 'arco') {
            sfx.bowRelease(null);
          } else {
            sfx.weaponSwing(w);
          }
        } else if (t === 'interact' && target?.kind === 'struct') {
          const p = PIECES[target.s?.type];
          const pos = { x: target.s.x, y: target.s.y ?? S.pos.y, z: target.s.z };
          if (p?.store) sfx.chestOpen(pos);
          else if (p?.door) sfx.doorOpen(pos);
        } else if (t === 'structOp' && msg.op === 'toggle') {
          sfx.doorOpen();
        } else if (t === 'animal' && target?.kind === 'animal') {
          sfx.animalVoice(target.type, { x: target.tx, y: S.pos.y, z: target.tz }, msg.op === 'feed' ? 'idle' : 'alert');
        } else if (t === 'structOp' && msg.op === 'repair') {
          sfx.buildPlace('madera');
        }
      });
    },

    // Triggered when incoming server messages arrive
    onMessage(type, m) {
      safe(() => {
        if (type === 'welcome') {
          prevGear = { ...(m.gear ?? {}) };
          prevEquip = m.gear?.mainHand ?? null;
          prevPos = { x: m.x, y: m.y, z: m.z };
          if (manager.ready && !started) { started = true; music.start(); }
          return;
        }
        if (!manager.ready) return;

        if (type === 'self') {
          const g = m.gear ?? {};
          if (prevGear) {
            for (const slot of EQUIP_SLOTS_WATCH) {
              const before = prevGear[slot] ?? null;
              const after = g[slot] ?? null;
              if (before !== after) {
                sfx.equipSound(slot, after || before, !after);
              }
            }
          } else if (prevEquip !== m.equip) {
            sfx.equipSound('mainHand', m.equip || prevEquip, !m.equip);
          }
          prevGear = { ...g };
          prevEquip = m.equip ?? null;
        } else if (type === 'hit') {
          // Real server-confirmed combat impact synchronized with hit location & material!
          const pos = m.x != null ? { x: m.x, y: m.y ?? S.pos.y + 1, z: m.z } : null;
          if (m.attacker === S.id || m.targetId === S.id) combatTimer = 14;
          sfx.combatImpact(m.mat || 'flesh', pos);
          if (m.targetKind === 'animal' && m.animalType) {
            if (m.killed) sfx.animalDeath(m.animalType, pos);
            else sfx.animalVoice(m.animalType, pos, 'hurt');
          }
        } else if (type === 'panel' && m.kind === 'cofre') {
          sfx.chestOpen();
        } else if (type === 'hurt') {
          combatTimer = 14;
          if (m.blocked || S.blocking) sfx.shieldBlock(S.me?.gear?.offHand);
          else sfx.hurt();
        } else if (type === 'dead') {
          combatTimer = 0;
          sfx.death();
        } else if (type === 'gold') {
          sfx.goldChime((m.delta ?? 0) >= 0);
        } else if (type === 'levelup') {
          sfx.levelUpFanfare();
        } else if (type === 'fishState') {
          if (['wait', 'bite', 'reel', 'caught'].includes(m.phase)) {
            const ph = m.phase === 'wait' ? 'cast' : m.phase === 'caught' ? 'catch' : m.phase;
            sfx.fishingSound(ph, m.x != null ? { x: m.x, y: WATER, z: m.z } : null);
          }
        } else if (type === 'swing' && m.id !== S.id) {
          // 3D spatial combat/tool sound from nearby remote players!
          const other = S.players.get(m.id);
          if (!other) return;
          const pos = { x: other.tx, y: other.ty ?? S.pos.y, z: other.tz };
          const kind = m.kind || 'attack';
          if (kind === 'chop') sfx.chopTree(pos);
          else if (kind === 'mine') sfx.mineHit('roca', pos);
          else if (kind === 'build') sfx.buildPlace('madera', pos);
          else if (kind === 'hurt') sfx.hurt(pos);
          else if (kind === 'bow_release') { /* ya suena en el evento arrow 3D */ }
          else sfx.weaponSwing(other.mesh?.userData?.item ?? 'espada', pos);
        }
      });
    },

    onBlockStart() {
      // No sound when raising guard; shield impact sound plays only on actual blocked hits (hit/hurt).
    },

    onBowDraw(pos = null) {
      safe(() => { if (manager.ready) sfx.bowDraw(pos); });
    },

    onBowRelease(pos = null) {
      safe(() => { if (manager.ready) sfx.bowRelease(pos); });
    },

    update(dt, camera, dayInfo) {
      safe(() => {
        if (manager.ready && !started) { started = true; music.start(); }
        if (!manager.ready) return;
        if (!S.playing) {
          music.setMood({ inVillage: false, isNight: false, inForest: false, inMountain: false, inCombat: false, inDanger: false });
          music.update(dt);
          return;
        }

        manager.updateListener(camera);

        const pos = S.pos;
        const b = biome(pos.x, pos.z);
        const insideChurch = inChurch(pos.x, pos.z);
        const inVillage = Math.hypot(pos.x - SPAWN.x, pos.z - SPAWN.z) < TOWN_R + 14;
        const hr = dayInfo?.hour ?? 12;
        const isNight = hr >= 21 || hr < 5;
        const dayPhase = isNight ? 'noche' : (hr >= 5 && hr < 7) ? 'madrugada' : (hr >= 18 && hr < 21) ? 'atardecer' : 'dia';
        const season = seasonState(S.time)?.season?.id ?? 'primavera';

        if (combatTimer > 0) combatTimer = Math.max(0, combatTimer - dt);

        // Throttle heavier environmental queries to ~4 Hz
        envTick += dt;
        if (envTick >= 0.25) {
          envTick = 0;
          waterCache = sampleWaterProximity(pos);
          let hostileNear = false;
          for (const a of S.animals.values()) {
            if ((a.state === 1 || a.state === 2) && Math.hypot(a.tx - pos.x, a.tz - pos.z) < 16) { hostileNear = true; break; }
          }
          if (hostileNear) combatTimer = Math.max(combatTimer, 4);
          music.setMood({ inVillage, isNight, inForest: b === 'bosque' || b === 'pantano', inMountain: b === 'montana' || b === 'nieve', inCombat: combatTimer > 0, inDanger: (S.status?.hp ?? 100) < 30, inChurch: insideChurch });
        }

        music.update(dt);
        ambient.update(dt, {
          biome: b,
          weather: S.weather?.current ?? 'soleado',
          season,
          dayPhase,
          isNight,
          inVillage,
          waterProximity: waterCache,
          firePos: findNearestFire(pos),
          inWater: S.anim === 4,
          inChurch: insideChurch,
        });

        // Terrain-aware footsteps, jump & landing tied to real displacement
        if (prevPos && !S.dead && !S.boat) {
          const dx = pos.x - prevPos.x, dz = pos.z - prevPos.z;
          const d = Math.hypot(dx, dz);
          const surface = detectSurface(pos);
          if (prevGround && !pos.ground && (pos.vy ?? 0) > 2.0) {
            sfx.jump();
          } else if (!prevGround && pos.ground) {
            sfx.land(surface, (pos.vy ?? 0) < -7);
            stepDist = 0;
          }
          if (pos.ground && d > 0.002 && d < 3.5) {
            stepDist += d;
            const stride = S.mount ? (S.anim === 2 ? 1.55 : 1.15) : S.anim === 2 ? 1.65 : (S.anim === 8 ? 0.95 : 1.25);
            if (stepDist >= stride) {
              stepDist = 0;
              if (S.mount) sfx.hoofStep(null, S.anim === 2);
              else sfx.footstep(surface, S.anim === 2);
            }
          }
        }
        prevGround = !!pos.ground;
        prevPos = { x: pos.x, y: pos.y, z: pos.z };

        // Subtle breathing when exhausted or sprinting
        breathTimer -= dt;
        if (breathTimer <= 0 && !S.dead) {
          const exhausted = !!(S.status?.exhausted || (S.status?.energy ?? 100) < 18);
          breathTimer = exhausted ? 1.7 : 4.2;
          if (exhausted || S.anim === 2) sfx.breath(exhausted);
        }

        // Spatial 3D voices, steps & breathing from nearby living animals
        animalMoveTimer -= dt;
        if (animalMoveTimer <= 0) {
          animalMoveTimer = 0.65 + Math.random() * 0.5;
          for (const a of S.animals.values()) {
            const d = Math.hypot(a.tx - pos.x, a.tz - pos.z);
            if (d > 16) continue;
            const apos = { x: a.tx, y: height(a.tx, a.tz) + 0.4, z: a.tz };
            if (a.moving) { sfx.animalStep(a.type, apos); break; }
            else if (d < 8) { sfx.animalBreath(a.type, apos); break; }
          }
        }
        animalTimer -= dt;
        if (animalTimer <= 0) {
          animalTimer = 2.6 + Math.random() * 3.4;
          const nearby = [];
          for (const a of S.animals.values()) {
            const d = Math.hypot(a.tx - pos.x, a.tz - pos.z);
            if (d < 26) nearby.push(a);
          }
          if (nearby.length) {
            const pick = nearby[Math.floor(Math.random() * nearby.length)];
            const react = pick.state === 1 || pick.state === 2 ? 'alert' : 'idle';
            sfx.animalVoice(pick.type, { x: pick.tx, y: height(pick.tx, pick.tz) + 0.8, z: pick.tz }, react);
          }
        }
      });
    },
  };
}
