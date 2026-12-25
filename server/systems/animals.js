// Ecosistema persistente: IA, alimentación, caza, huida, ataque, domesticación y reproducción.
import { randomUUID } from 'node:crypto';
import { WORLD_HALF, SPAWN, TOWN_R, WATER, height, biome, sectorKey } from '../../shared/world.js';
import { ANIMALS, HABITAT, PIECES } from '../../shared/data.js';
import { seasonState } from '../../shared/season.js';

const SECTOR_LIMIT = 8;
const GROW = 600, BREED_COOLDOWN = 900;
const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export const animalsSystem = {
  spawnAnimal(type, x, z, extra = {}) {
    const a = { id: randomUUID(), type, x, z, yaw: Math.random() * 6.28, hp: ANIMALS[type].hp, hunger: 70, owner: null, trust: 0,
      young: false, born: this.time, bredAt: this.time, productAt: this.time, ...extra };
    this.store.save('animals', a);
    return a;
  },
  populate(target) {
    let tries = 0;
    let n = this.store.animals.size;
    while (n < target && tries++ < target * 20) {
      const x = (Math.random() - .5) * (WORLD_HALF - 90) * 2, z = (Math.random() - .5) * (WORLD_HALF - 90) * 2;
      const list = HABITAT[biome(x, z)];
      if (!list || Math.hypot(x - SPAWN.x, z - SPAWN.z) < 60) continue;
      const type = list[Math.floor(Math.random() * list.length)];
      for (let i = 0; i < 2 && n < target; i++, n++) this.spawnAnimal(type, x + i * 2, z + i);
    }
  },
  moveAnimal(a, tx, tz, speed, dt) {
    const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
    if (d < 0.3) return false;
    const s = Math.min(d, speed * dt);
    const x = a.x + dx / d * s, z = a.z + dz / d * s;
    a.yaw = Math.atan2(-dx, -dz);
    if (height(x, z) < WATER - 0.6 || Math.abs(x) > WORLD_HALF - 40 || Math.abs(z) > WORLD_HALF - 40) return false;
    if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < TOWN_R && !a.owner) return false;
    const blocked = this.structuresNear(x, z).some(b => {
      const p = PIECES[b.type], swap = b.rot % 2;
      return p.solid && !b.open && Math.abs(x - b.x) < (swap ? p.hz : p.hx) + 0.45 && Math.abs(z - b.z) < (swap ? p.hx : p.hz) + 0.45;
    });
    if (blocked) return false;
    a.x = x; a.z = z;
    return true;
  },
  tickAnimals(dt) {
    this.aiAcc = (this.aiAcc ?? 0) + dt;
    this.tickN = (this.tickN ?? 0) + 1;
    const players = [...this.online.values()].filter(s => !s.c.dead).map(s => s.c);
    let i = 0;
    for (const a of [...this.store.animals.values()]) {
      if (!this.store.animals.has(a.id)) continue;
      i++;
      // LOD de simulación: lejos de los jugadores se actualiza 1 de cada 10 ticks
      const active = players.some(p => Math.abs(p.x - a.x) < 100 && Math.abs(p.z - a.z) < 100);
      if (!active && (i + this.tickN) % 10) continue;
      const px = a.x, pz = a.z, php = a.hp, pow = a.owner, ptgt = a.targetId;
      this.think(a, active ? dt : dt * 10, players);
      if (this.store.animals.has(a.id)) {
        const moved = Math.abs(a.x - px) + Math.abs(a.z - pz) >= 0.45;
        const changed = a.hp !== php || a.owner !== pow || a.targetId !== ptgt;
        const due = this.time - (a._savedAt ?? -99) >= 15;
        if (moved || changed || due) {
          a._savedAt = this.time;
          this.store.save('animals', a);
        }
      }
    }
    if (this.aiAcc >= 30) { this.aiAcc = 0; this.ecosystem(); }
  },
  mount(sess) {
    const c = sess.c;
    if (sess.mount) { sess.mount = null; return this.note(sess, 'Bajaste del caballo'); }
    if (c.dead || sess.boatId || sess.swimming) return;
    const horse = [...this.store.animals.values()].find(a => a.type === 'caballo' && a.owner === c.id && !a.young && Math.hypot(a.x - c.x, a.z - c.z) <= 3);
    if (!horse) return this.note(sess, 'Necesitás un caballo adulto domesticado a tu lado (se doma con zanahoria)');
    sess.mount = horse.id;
    this.note(sess, 'Montaste tu caballo · Shift galopar · [N] bajar · [E] enganchar carreta');
  },
  think(a, dt, players) {
    if (a.owner && this.online.get(a.owner)?.mount === a.id) return; // lo mueve el jinete
    const def = ANIMALS[a.type];
    a.hunger = Math.max(0, a.hunger - dt * 0.12);
    a.cool = Math.max(0, (a.cool ?? 0) - dt);
    if (a.young && this.time - a.born > GROW) a.young = false;
    let moved = false;
    a.act = '';

    // Si está a bordo de un barco de transporte, su posición la actualiza tickBoats
    if (a.boatId && this.store.boats.has(a.boatId)) {
      a.moving = false;
      a.act = 'rest';
      this.checkAnimalVitals(a, def, dt);
      return;
    } else if (a.boatId) a.boatId = null;

    if (a.hunger < 40) {                                   // alimentación en comedero o pastando
      const trough = this.structuresNear(a.x, a.z).find(s => s.type === 'comedero' && s.inv?.[def.food] > 0 && d2(s, a) < 12);
      if (trough) {
        if (d2(trough, a) > 1.6) moved = this.moveAnimal(a, trough.x, trough.z, def.spd * 0.5, dt);
        else { if (!--trough.inv[def.food]) delete trough.inv[def.food]; a.hunger = 100; a.act = 'graze'; this.store.save('structures', trough); }
      } else if (!a.owner && (def.food === 'hierba' || !def.hunts)) { a.hunger = Math.min(100, a.hunger + dt * 2); a.act = 'graze'; }
    }

    if (this.checkAnimalVitals(a, def, dt)) return;

    const threat = a.fleeFrom && this.time < a.fleeUntil ? a.fleeFrom
      : def.shy && !a.owner ? players.find(p => d2(p, a) < 10) : null;
    let target = a.targetId && (this.online.get(a.targetId)?.c ?? this.store.animals.get(a.targetId));
    if (target && (target.dead || d2(target, a) > 30)) target = null;
    if (!target && def.hostile && !a.owner) target = players.find(p => d2(p, a) < def.hostile && Math.hypot(p.x - SPAWN.x, p.z - SPAWN.z) > SPAWN.r);
    if (!target && def.hunts && a.hunger < 50 && !a.owner) {
      for (const o of this.store.animals.values()) if (!o.owner && def.hunts.includes(o.type) && d2(o, a) < 30) { target = o; break; }
    }

    if (target) {                                          // ataque y caza
      a.targetId = target.id;
      if (d2(target, a) > 1.8) { moved = this.moveAnimal(a, target.x, target.z, def.spd * 0.85, dt); a.act = 'chase'; }
      else if (!a.cool) {
        a.cool = 1.6;
        a.act = 'attack';
        if (target.name) { target.lastHit = this.time; this.damage(target, def.dmg, `un ataque de ${def.n.toLowerCase()}`); }
        else if ((target.hp -= def.dmg * 2) <= 0) { this.store.remove('animals', target.id); a.hunger = 100; a.targetId = null; }
        else { target.fleeFrom = { x: a.x, z: a.z }; target.fleeUntil = this.time + 6; }
      } else if (a.cool > 1.05) {
        a.act = 'attack';
      } else {
        a.act = 'alert';
      }
    } else if (threat) {                                   // huida
      a.targetId = null;
      moved = this.moveAnimal(a, a.x * 2 - threat.x, a.z * 2 - threat.z, def.spd, dt);
      a.act = 'flee';
    } else if (a.owner) {
      a.targetId = null;
      const owner = a.follow && this.online.get(a.owner)?.c;
      if (owner && d2(owner, a) > 3) {
        moved = this.moveAnimal(a, owner.x, owner.z, Math.max(def.spd, 4.5), dt);
        a.act = d2(owner, a) > 7 ? 'run' : 'walk';
      } else if (owner && d2(owner, a) < 6) {
        a.act = 'alert';
      }
    } else {                                               // deambular (mayor actividad en verano, menor en invierno)
      a.targetId = null;
      if (this.thinkFauna(a, dt, players)) { a.moving = a.moved; return; }
      const act = seasonState(this.time).activity;
      if (!a.goal || Math.random() < (dt / 8) * act) a.goal = Math.random() < Math.max(0.25, 0.65 - act * 0.2) ? null : { x: a.x + Math.random() * 16 - 8, z: a.z + Math.random() * 16 - 8 };
      if (a.goal) {
        moved = this.moveAnimal(a, a.goal.x, a.goal.z, def.spd * (0.24 + 0.08 * act), dt);
        if (moved) a.act = 'walk';
      }
      if (!moved && !a.act) {
        const nearP = players.find(p => d2(p, a) < 6.5);
        if (nearP) a.act = 'alert';
        else if ((def.food === 'hierba' || a.type === 'cerdo' || a.type === 'jabali') && Math.sin(this.time * 0.35 + (a.x + a.z)) > 0.2) a.act = 'graze';
        else a.act = 'rest';
      }
    }
    a.moving = moved;
  },
  checkAnimalVitals(a, def, dt) {
    // Regeneración si está bien alimentado
    if (a.hunger > 70 && a.hp < def.hp) a.hp = Math.min(def.hp, a.hp + dt * 0.4);
    // Avisar al dueño si tiene hambre y quitarle vida hasta morir si llega a 0
    if (a.owner) {
      const ownerSess = this.online.get(a.owner);
      if (a.hunger < 30 && a.hunger > 0 && ownerSess && this.time - (a.warnAt ?? -99) > 25) {
        a.warnAt = this.time;
        this.note(ownerSess, `⚠ Tu ${def.n} tiene hambre (${Math.round(a.hunger)}%). Alimentalo con ${def.food} o morirá.`);
      }
      if (a.hunger <= 0) {
        a.hp -= dt * 1.8;
        if (ownerSess && this.time - (a.starveWarn ?? -99) > 15) {
          a.starveWarn = this.time;
          this.note(ownerSess, `⚠ ¡Tu ${def.n} se está muriendo de hambre! (${Math.max(1, Math.ceil(a.hp))}/${def.hp} HP)`);
        }
        if (a.hp <= 0) {
          this.store.remove('animals', a.id);
          if (ownerSess) {
            this.note(ownerSess, `☠ Tu ${def.n} murió de hambre.`);
            this.send(ownerSess, { t: 'chat', from: '', text: `Tu ${def.n} murió de hambre.` });
          }
          return true;
        }
      }
    }
    return false;
  },
  ecosystem() {
    const count = new Map();
    const all = [...this.store.animals.values()];
    for (const a of all) count.set(sectorKey(a.x, a.z), (count.get(sectorKey(a.x, a.z)) ?? 0) + 1);
    const ready = all.filter(a => !a.young && a.hunger > 50 && this.time - a.bredAt > BREED_COOLDOWN);
    for (const a of ready) {
      if (this.time - a.bredAt <= BREED_COOLDOWN) continue;
      const k = sectorKey(a.x, a.z);
      if (count.get(k) >= SECTOR_LIMIT || this.store.animals.size >= 600) continue;
      const b = ready.find(o => o !== a && o.type === a.type && o.owner === a.owner && this.time - o.bredAt > BREED_COOLDOWN && d2(o, a) < 6);
      if (!b) continue;
      a.bredAt = b.bredAt = this.time;
      this.spawnAnimal(a.type, a.x, a.z, { young: true, owner: a.owner, hp: ANIMALS[a.type].hp / 2 });
      count.set(k, count.get(k) + 1);
    }
    if (this.store.animals.size < 300) this.populate(this.store.animals.size + 6); // la fauna salvaje se recupera
  },
};
