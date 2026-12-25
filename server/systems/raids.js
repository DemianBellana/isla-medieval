// Authoritative PvP raiding, structure HP/destruction, locks, individual keys, repair & defensive traps.
import { randomUUID } from 'node:crypto';
import { SPAWN, sectorOf } from '../../shared/world.js';
import { ITEMS, PIECES, LOCKS, REPAIR_MAT } from '../../shared/data.js';

const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const fail = msg => { throw new Error(msg); };

export const raidsSystem = {
  ensureStructHp(s) {
    const p = PIECES[s.type];
    if (!p) return s;
    if (s.maxHp == null) s.maxHp = p.hp ?? 200;
    if (s.hp == null) s.hp = s.maxHp;
    return s;
  },

  // Unlocked doors & chests can be opened/looted by ANY player.
  // Locked ones require owner, explicit ally, or a matching key bound to s.lock.id.
  canOpenStruct(c, s) {
    if (!s.lock) return true;
    if (s.owner === c.id) return true;
    if ((c.keys ?? []).some(k => k.id === s.lock.id)) return true;
    if (this.store.characters.get(s.owner)?.allowed?.includes(c.id)) return true;
    return false;
  },

  consumeToolDurability(c, itemKey) {
    if (!itemKey) return;
    const def = ITEMS[itemKey];
    if (!def?.maxDur) return;
    c.dur ??= {};
    if (c.dur[itemKey] == null) c.dur[itemKey] = def.maxDur;
    c.dur[itemKey] -= 1;
    if (c.dur[itemKey] <= 0) {
      c.inv[itemKey] = (c.inv[itemKey] ?? 1) - 1;
      if (c.inv[itemKey] <= 0) {
        delete c.inv[itemKey];
        delete c.dur[itemKey];
        if (c.equip === itemKey) c.equip = null;
        if (c.gear) {
          for (const slot of Object.keys(c.gear)) {
            if (c.gear[slot] === itemKey) c.gear[slot] = null;
          }
        }
      } else {
        c.dur[itemKey] = def.maxDur;
      }
      const s = this.online.get(c.id);
      this.provBreakOrDestroy?.('player', c.id, itemKey, 1, 'broken', `${def.n} roto por desgaste`);
      if (s) this.note(s, `Se rompió tu ${def.n}`);
    }
    this.invChanged(c);
  },

  // Optional configurable offline raid reduction window (never indestructible!)
  offlineRaidMult(ownerId) {
    const startH = process.env.RAID_OFFLINE_START != null ? Number(process.env.RAID_OFFLINE_START) : null;
    const endH = process.env.RAID_OFFLINE_END != null ? Number(process.env.RAID_OFFLINE_END) : null;
    if (startH == null || endH == null || this.online.has(ownerId)) return 1;
    const h = new Date().getHours();
    const inWin = startH <= endH ? (h >= startH && h < endH) : (h >= startH || h < endH);
    return inWin ? 0.5 : 1;
  },

  damageStructure(sess, s, baseDmg, toolKey) {
    const c = sess.c;
    const p = PIECES[s.type];
    if (!p) return;
    if (d2(s, SPAWN) < SPAWN.r) fail('La plaza es zona segura');
    this.ensureStructHp(s);

    // Material resistance multipliers (hammers excel at raiding; stone & iron resist light tools)
    const tool = ITEMS[toolKey];
    const isHammer = tool?.tool === 'demoler'; // incluye los 5 niveles
    const isPick = tool?.tool === 'roca';
    let mult = 1;
    if (p.mat === 'piedra') mult = (isHammer || isPick) ? 1.0 : 0.5;
    else if (p.mat === 'hierro') mult = isHammer ? 1.0 : isPick && tool.tier >= 3 ? 0.72 : 0.35;
    mult *= this.offlineRaidMult(s.owner);

    let dmg = Math.max(1, Math.round(baseDmg * mult));
    const ownerSess = s.owner !== c.id ? this.online.get(s.owner) : null;

    // Locked structures absorb damage on the lock first!
    if (s.lock && s.lock.hp > 0) {
      const lockAbsorb = Math.min(s.lock.hp, dmg);
      s.lock.hp -= lockAbsorb;
      dmg -= lockAbsorb;
      if (s.lock.hp <= 0) {
        s.lock = null;
        this.note(sess, `¡Rompiste la cerradura de ${p.n}!`);
        if (ownerSess) this.note(ownerSess, `⚠ ¡${c.name} rompió la cerradura de tu ${p.n}!`);
      }
    }

    if (dmg > 0) s.hp = Math.max(0, s.hp - dmg);

    if (s.hp <= 0) {
      this.destroyStructure(s, c.name);
      if (s.owner !== c.id) this.grantXp(c, 28, 'incursión PvP', 'raid');
      this.note(sess, `Destruiste ${p.n} de ${s.ownerName}`);
      return;
    }

    this.structChanged(s);
    if (ownerSess && this.time - (s.raidWarnAt ?? -99) > 8) {
      s.raidWarnAt = this.time;
      this.note(ownerSess, `⚠ ¡${c.name} está atacando tu ${p.n} (${Math.ceil(s.hp)}/${s.maxHp} HP)!`);
    }
    const lockTxt = s.lock ? ` · Cerradura ${Math.ceil(s.lock.hp)}/${s.lock.maxHp}` : '';
    this.note(sess, `${p.n}: ${Math.ceil(s.hp)}/${s.maxHp} HP${lockTxt}`);
  },

  destroyStructure(s, destroyerName = '') {
    const p = PIECES[s.type];
    this.bySector.get(`${sectorOf(s.x)},${sectorOf(s.z)}`)?.delete(s.id);
    this.store.remove('structures', s.id);
    this.near(s.x, s.z, { t: 'unstruct', id: s.id });

    // Spill any stored items or market stall goods into a lootable bag on the ground
    const loot = {};
    for (const [k, q] of Object.entries(s.inv ?? {})) if (q > 0) loot[k] = (loot[k] ?? 0) + q;
    const stock = [...this.store.listings.values()].filter(l => l.stall === s.id);
    for (const l of stock) {
      loot[l.item] = (loot[l.item] ?? 0) + l.qty;
      this.store.remove('listings', l.id);
    }
    const gold = (s.gold ?? 0) + (s.mint?.coins ?? 0); // incluye monedas sin retirar de la prensa
    if (Object.keys(loot).length || gold > 0) {
      const bag = { id: randomUUID(), x: s.x, y: s.y, z: s.z, inv: loot, gold, born: this.time, fromPlayer: Boolean(s.owner) };
      this.store.save('bags', bag);
      if (s.inv && Object.keys(s.inv).length) this.provTransfer?.('chest', s.id, 'bag', bag.id, s.inv, { eventType: 'drop_bag', note: `Estructura destruida por ${destroyerName || 'ataque'}` });
      for (const l of stock) this.provTransfer?.('market', l.id, 'bag', bag.id, { [l.item]: l.qty }, { eventType: 'drop_bag', note: 'Puesto destruido' });
    }
    if (s.smelt?.out && Object.keys(s.smelt.out).length) {
      this.provConsume?.('furnace', s.id, s.smelt.out, { finalStatus: 'destroyed', eventType: 'destroyed', note: 'Horno destruido' });
    }

    // Clear bed reference if bed was destroyed
    if (s.type === 'cama') {
      const owner = this.store.characters.get(s.owner);
      if (owner && owner.bed === s.id) { owner.bed = null; this.store.save('characters', owner); }
    }

    const ownerSess = this.online.get(s.owner);
    if (ownerSess && destroyerName && ownerSess.c.name !== destroyerName) {
      this.note(ownerSess, `☠ ${destroyerName} destruyó tu ${p?.n ?? s.type}`);
      this.send(ownerSess, { t: 'chat', from: '', text: `${destroyerName} destruyó tu ${p?.n ?? s.type}` });
    }
    this.store.flush();
  },

  structOp(sess, m) {
    const c = sess.c;
    const s = this.struct(c, m.id, 5.0);
    this.ensureStructHp(s);
    const p = PIECES[s.type];

    const sendPanel = () => this.send(sess, {
      t: 'panel', kind: 'estructura',
      s: this.publicStruct(s),
      canOpen: this.canOpenStruct(c, s),
      isOwner: s.owner === c.id,
      isAlly: this.canUse(c, s),
    });

    if (m.op === 'inspect') return sendPanel();

    if (m.op === 'toggle') {
      if (!p.door) fail('Esta estructura no se abre');
      if (!this.canOpenStruct(c, s)) fail('Cerrada con llave. Necesitás la llave o romperla con un martillo.');
      s.open = !s.open;
      this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'interact' });
      this.structChanged(s);
      return sendPanel();
    }

    if (m.op === 'repair') {
      if (!this.canUse(c, s)) fail('Solo el propietario o aliados pueden reparar esta estructura');
      const lockNeeds = s.lock && s.lock.hp < s.lock.maxHp;
      if (s.hp >= s.maxHp && !lockNeeds) fail('La estructura ya está al 100%');
      const matItem = REPAIR_MAT[p.mat] ?? 'madera';
      this.take(c, { [matItem]: 2 });
      const hmBonus = (c.equip && ITEMS[c.equip]?.repairBonus) || 0;
      const healAmt = 120 + hmBonus;
      s.hp = Math.min(s.maxHp, s.hp + healAmt);
      if (lockNeeds) s.lock.hp = Math.min(s.lock.maxHp, s.lock.hp + healAmt);
      this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'build' });
      this.structChanged(s);
      this.note(sess, `Reparaste ${p.n} (${Math.ceil(s.hp)}/${s.maxHp} HP)`);
      return sendPanel();
    }

    if (m.op === 'installLock' || m.op === 'changeLock') {
      if (s.owner !== c.id) fail('Solo el propietario puede instalar o cambiar cerraduras');
      if (!p.lockable) fail('No se puede instalar cerradura en esta estructura');
      const tier = m.tier;
      const def = Object.hasOwn(LOCKS, tier) ? LOCKS[tier] : fail('Tipo de cerradura inválido');
      this.take(c, { [def.item]: 1 });
      const lockId = randomUUID();
      s.lock = { id: lockId, tier, hp: def.hp, maxHp: def.hp };
      // Replace owner's key for this structure (all old keys for previous lockId become useless!)
      c.keys = (c.keys ?? []).filter(k => k.structId !== s.id);
      c.keys.push({ id: lockId, structId: s.id, label: `${p.n} (${def.n})`, ownerName: c.name });
      this.structChanged(s);
      this.invChanged(c);
      this.store.flush();
      this.note(sess, m.op === 'changeLock' ? `Cambiaste la cerradura (${def.n}). Las llaves anteriores ya no funcionan.` : `Instalaste cerradura de ${def.n}`);
      return sendPanel();
    }

    if (m.op === 'removeLock') {
      if (s.owner !== c.id) fail('Solo el propietario puede quitar la cerradura');
      if (!s.lock) fail('No tiene cerradura');
      s.lock = null;
      c.keys = (c.keys ?? []).filter(k => k.structId !== s.id);
      this.structChanged(s);
      this.invChanged(c);
      this.store.flush();
      this.note(sess, 'Quitaste la cerradura (acceso libre)');
      return sendPanel();
    }

    if (m.op === 'giveKey') {
      if (s.owner !== c.id) fail('Solo el propietario puede entregar copias de llave');
      if (!s.lock) fail('Instalá una cerradura primero');
      const targetName = String(m.name ?? '').trim();
      const target = [...this.store.characters.values()].find(o => o.name.toLowerCase() === targetName.toLowerCase());
      if (!target || target.id === c.id) fail('No existe ese jugador');
      target.keys = (target.keys ?? []).filter(k => k.structId !== s.id);
      target.keys.push({ id: s.lock.id, structId: s.id, label: `${p.n} de ${c.name}`, ownerName: c.name });
      this.store.save('characters', target);
      this.store.flush();
      const ts = this.online.get(target.id);
      if (ts) {
        this.send(ts, this.self(target));
        this.note(ts, `${c.name} te entregó una llave para ${p.n}`);
      }
      this.note(sess, `Entregaste una copia de la llave a ${target.name}`);
      return sendPanel();
    }

    if (m.op === 'revokeKeys') {
      if (s.owner !== c.id) fail('Solo el propietario puede revocar llaves');
      if (!s.lock) fail('No tiene cerradura');
      const newId = randomUUID();
      s.lock.id = newId;
      c.keys = (c.keys ?? []).filter(k => k.structId !== s.id);
      c.keys.push({ id: newId, structId: s.id, label: `${p.n} (${LOCKS[s.lock.tier]?.n ?? s.lock.tier})`, ownerName: c.name });
      this.structChanged(s);
      this.invChanged(c);
      this.store.flush();
      this.note(sess, 'Llaves anteriores revocadas: solo funciona tu llave nueva');
      return sendPanel();
    }
  },

  tickTraps() {
    for (const sess of this.online.values()) {
      const c = sess.c;
      if (c.dead || sess.boatId) continue;
      for (const s of this.structuresNear(c.x, c.z)) {
        if (!s || s.type !== 'trampa') continue;
        if (this.canUse(c, s)) continue;
        if (d2(c, s) > 0.78 || Math.abs(c.y - s.y) > 1.2) continue;
        if (!this.cooldown(sess, 'trap_' + s.id, 1.5)) continue;
        this.ensureStructHp(s);
        this.damage(c, 22, `una trampa de ${s.ownerName}`);
        s.hp = Math.max(0, s.hp - 35);
        if (s.hp <= 0) this.destroyStructure(s);
        else this.structChanged(s);
      }
    }
  },
};
