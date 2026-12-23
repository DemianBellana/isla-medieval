// Redes de pesca y bancos de peces. El cliente solo pide largar o recoger:
// capturas, tiempos, desgaste y límites se deciden acá.
import { waterDepth } from '../../shared/world.js';
import { ITEMS, BOATS, FISH_TABLE, levelOf } from '../../shared/data.js';
import { NETS, FISH_HOLD, NET_RULES as R, shoalAt, regrow } from '../../shared/fishing.js';

const fail = msg => { throw new Error(msg); };
const FISH_IDS = new Set(FISH_TABLE.map(f => f.id));
export const isFish = k => FISH_IDS.has(k);
export const fishCount = inv => Object.entries(inv ?? {}).reduce((a, [k, q]) => a + (isFish(k) ? q : 0), 0);

export const netsSystem = {
  // ---------- bancos de peces ----------
  shoal(x, z) {
    const info = shoalAt(x, z);
    const saved = this.store.shoals.get(info.id);
    const stock = saved ? regrow(saved.stock, info.cap, Math.max(0, this.time - saved.at)) : info.cap;
    if (saved && stock >= info.cap) this.store.remove('shoals', info.id);
    return { ...info, stock };
  },
  // n > 0 saca peces del banco; n < 0 los devuelve
  drawShoal(x, z, n) {
    const s = this.shoal(x, z);
    const stock = Math.max(0, Math.min(s.cap, s.stock - n));
    this.store.save('shoals', { id: s.id, stock, at: this.time });
  },

  // ---------- cupo por cuenta ----------
  netQuota(c) {
    let used = 0;
    for (const ch of this.charactersOf(c.account)) {
      ch.netLog = (ch.netLog ?? []).filter(([at]) => this.time - at < 3600);
      for (const [, n] of ch.netLog) used += n;
    }
    return Math.max(0, R.hourlyQuota - used);
  },
  spendQuota(c) {
    const log = (c.netLog ??= []), last = log[log.length - 1];
    if (last && this.time - last[0] < 60) last[1]++; else log.push([this.time, 1]);
    this.store.save('characters', c);
  },

  // Impide vender o guardar una red gastada: el desgaste se guarda en el personaje y se perdería
  assertNotWorn(c, items) {
    for (const [k, q] of Object.entries(items)) {
      if (!Object.hasOwn(NETS, k) || c.dur?.[k] == null || c.dur[k] >= ITEMS[k].maxDur) continue;
      if ((c.inv[k] ?? 0) - q < 1) fail(`Primero repará tu ${ITEMS[k].n}: una red gastada no se puede traspasar`);
    }
  },
  assertHold(b, item, qty) {
    const max = FISH_HOLD[b.type];
    if (max && isFish(item) && fishCount(b.inv) + qty > max) fail(`La bodega de pescado está completa (${max} peces)`);
  },

  // ---------- acciones ----------
  netAction(sess) {
    const c = sess.c, b = sess.boatId && this.store.boats.get(sess.boatId);
    if (!b) fail('La red se larga y se recoge desde un barco');
    if (!this.cooldown(sess, 'net', 1)) return;
    return b.net ? this.haulNet(sess, b) : this.castNet(sess, b);
  },
  castNet(sess, b) {
    const c = sess.c;
    if (!this.canAccessBoat(c, b)) fail('No tenés permiso para usar este barco');
    let key = Object.hasOwn(NETS, c.equip) && c.inv[c.equip] ? c.equip : null;
    if (!key) fail('Equipá una red (barra rápida o inventario) para largarla');
    const net = NETS[key];
    if (!net.boats.includes(b.type)) fail(`${ITEMS[key].n} necesita ${net.boats.map(t => BOATS[t].n).join(' o ')}`);
    if (levelOf(c.xp.pesca) < net.tier) fail(`Necesitás nivel ${net.tier} de pesca para manejar esta red`);
    if ([...this.store.boats.values()].some(o => o.net?.owner === c.id)) fail('Ya tenés una red en el agua');
    if (Math.abs(b.speed ?? 0) > R.maxDeploySpeed) fail('Frená el barco antes de largar la red');
    if (waterDepth(b.x, b.z) < R.minDepth) fail(`Muy playo para la red (mínimo ${R.minDepth} m)`);
    if (b.hp < b.maxHp * 0.5) fail('El barco está demasiado dañado para pescar: reparalo');
    if ((b.gear ?? 100) < R.gearPerHaul) fail('Los aparejos están gastados: hacé mantenimiento desde la bodega [R]');
    if (c.energy < R.energyCast) fail('Sin energía suficiente para largar la red');
    if (this.netQuota(c) < 1) fail(`Llegaste al cupo de ${R.hourlyQuota} peces con red por hora. Descansá un rato.`);

    const dur = c.dur?.[key] ?? ITEMS[key].maxDur;
    this.take(c, { [key]: 1 }, false);
    this.provTransfer('player', c.id, 'world', `${b.id}:net`, { [key]: 1 }, { eventType: 'deploy', note: 'Red largada al mar' });
    if (c.dur) delete c.dur[key];
    c.energy -= R.energyCast;
    b.net = { key, owner: c.id, dur, phase: 'cast', at: this.time, until: this.time + R.castSecs, acc: 0, n: 0, catch: {} };
    this.store.save('boats', b);
    this.invChanged(c);
    this.status(sess);
    this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'gather' });
    this.note(sess, `Largaste la ${ITEMS[key].n}. Esperá y recogela con [Espacio] o clic.`);
  },
  haulNet(sess, b) {
    const c = sess.c, net = b.net;
    if (!this.canAccessBoat(c, b)) fail('No tenés permiso para usar esta red');
    if (net.phase === 'haul') return;
    if (net.phase === 'cast') fail('La red todavía está cayendo al agua');
    if (Math.abs(b.speed ?? 0) > R.maxHaulSpeed) fail('Frená el barco para recoger la red');
    if (c.energy < R.energyHaul) fail('Sin energía suficiente para recoger la red');
    c.energy -= R.energyHaul;
    Object.assign(net, { phase: 'haul', at: this.time, until: this.time + R.haulSecs, hauler: c.id });
    this.store.save('boats', b);
    this.store.save('characters', c);
    this.status(sess);
    this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'gather' });
  },
  finishHaul(b, sess) {
    const net = b.net, c = sess.c, spec = BOATS[b.type];
    const owner = this.store.characters.get(net.owner);
    let held = fishCount(b.inv), kg = this.weight(b.inv), released = 0;
    const toBoat = {}, toBag = {};
    const bagCap = this.maxVitals(c).maxWeight;
    let bagKg = this.weight(c.inv);
    for (const [k, q] of Object.entries(net.catch)) {
      for (let i = 0; i < q; i++) {
        const w = ITEMS[k].w;
        if (held < (FISH_HOLD[b.type] ?? 0) && kg + w <= spec.cargo) { toBoat[k] = (toBoat[k] ?? 0) + 1; held++; kg += w; }
        else if (bagKg + w <= bagCap) { toBag[k] = (toBag[k] ?? 0) + 1; bagKg += w; }
        else released++;
      }
    }
    for (const [k, q] of Object.entries(toBoat)) b.inv[k] = (b.inv[k] ?? 0) + q;
    if (Object.keys(toBoat).length) this.provMintBatch('boat', b.id, toBoat, { originKind: 'fish', actorKind: 'player', actorId: owner?.id ?? c.id, actorName: owner?.name ?? c.name, note: 'Pescado con red (a bodega)' });
    if (Object.keys(toBag).length) this.give(c, toBag, { originKind: 'fish', actorKind: 'player', actorId: owner?.id ?? c.id, actorName: owner?.name ?? c.name, note: 'Pescado con red' });
    if (released) this.drawShoal(b.x, b.z, -released);

    // desgaste de red y aparejos
    const dur = net.dur - 1;
    b.gear = Math.max(0, (b.gear ?? 100) - R.gearPerHaul);
    delete b.net;
    this.store.save('boats', b);
    if (owner) {
      const s = this.online.get(owner.id);
      if (dur > 0) {
        owner.dur ??= {};
        owner.dur[net.key] = Math.min(dur, owner.dur[net.key] ?? dur);
        this.provTransfer('world', `${b.id}:net`, 'player', owner.id, { [net.key]: 1 }, { eventType: 'pack', note: 'Red recogida del agua' });
        this.give(owner, { [net.key]: 1 }, false);
        if (s && !owner.equip) { owner.equip = net.key; this.invChanged(owner); }
      } else {
        this.provBreakOrDestroy('world', `${b.id}:net`, net.key, 1, 'broken', 'Red rota en lance');
        if (s) this.note(s, `Tu ${ITEMS[net.key].n} se rompió en este lance`);
      }
      if (net.n > 0) {
        this.addXp(owner, 'pesca', 3 + Math.floor(net.n / 3));
        this.grantXp(owner, 8 + net.n * 3, 'pesca con red', 'fish');
      }
    }
    const got = { ...toBoat };
    for (const [k, q] of Object.entries(toBag)) got[k] = (got[k] ?? 0) + q;
    const summary = Object.entries(got).map(([k, q]) => `${q} ${ITEMS[k].n}`).join(', ');
    this.note(sess, summary ? `Red recogida: ${summary}${Object.keys(toBag).length ? ' (parte a tu mochila)' : ''}` : 'La red salió vacía');
    if (released) this.note(sess, `Sin lugar: devolviste ${released} peces al agua`);
  },
  repairNet(sess, key) {
    const c = sess.c;
    if (typeof key !== 'string' || !Object.hasOwn(NETS, key) || !c.inv[key]) fail('No tenés esa red');
    const max = ITEMS[key].maxDur, cur = c.dur?.[key] ?? max;
    if (cur >= max) fail('La red está en perfecto estado');
    const cost = Object.fromEntries(Object.entries(NETS[key].repair).map(([k, q]) => [k, Math.ceil(q * (max - cur) / max)]));
    this.take(c, cost);
    c.dur[key] = max;
    this.invChanged(c);
    this.note(sess, `Remendaste la ${ITEMS[key].n}`);
  },
  maintainGear(sess, b) {
    if ((b.gear ?? 100) >= 100) fail('Los aparejos están en buen estado');
    this.take(sess.c, R.gearCost);
    b.gear = 100;
    this.store.save('boats', b);
    this.note(sess, 'Aparejos del barco como nuevos');
  },

  // ---------- bucle ----------
  tickNets(dt) {
    for (const b of this.store.boats.values()) {
      const net = b.net;
      if (!net) continue;
      if (net.phase === 'cast') {
        if (this.time >= net.until) { net.phase = 'soak'; this.store.save('boats', b); }
      } else if (net.phase === 'haul') {
        const s = this.online.get(net.hauler);
        if (!s || s.c.dead || s.boatId !== b.id || Math.abs(b.speed ?? 0) > R.maxHaulSpeed) {
          net.phase = 'soak'; this.store.save('boats', b);
          if (s) this.note(s, 'Se interrumpió la recogida: la red sigue en el agua');
        } else if (this.time >= net.until) this.finishHaul(b, s);
      } else this.fillNet(b, dt);
    }
    this.netAcc = (this.netAcc ?? 0) + dt;
    if (this.netAcc >= 0.5) { this.netAcc = 0; for (const s of this.online.values()) this.sendNetState(s); }
  },
  fillNet(b, dt) {
    const net = b.net, def = NETS[net.key], owner = this.store.characters.get(net.owner);
    const depth = waterDepth(b.x, b.z);
    if (!owner || net.n >= def.cap || depth < R.minDepth) return;
    const s = this.shoal(b.x, b.z);
    if (s.stock < 1) return;
    const drag = Math.abs(b.speed ?? 0) >= R.dragMin ? R.dragBonus : 1;
    net.acc += dt * (def.cap / def.soak) * s.rate * (0.3 + 0.7 * s.stock / s.cap) * drag;
    if (net.acc >= 1) {
      net.acc -= 1;
      if (this.netQuota(owner) < 1) return;
      const pool = FISH_TABLE.filter(f => depth >= f.minDepth && f.minRod <= def.maxFish);
      let r = Math.random() * pool.reduce((a, f) => a + f.weight, 0);
      const fish = pool.find(f => (r -= f.weight) <= 0) ?? pool[0];
      net.catch[fish.id] = (net.catch[fish.id] ?? 0) + 1;
      net.n++;
      this.drawShoal(b.x, b.z, 1);
      this.spendQuota(owner);
      if (net.n === def.cap) { const o = this.online.get(owner.id); if (o) this.note(o, '¡La red está llena! Recogela.'); }
    }
    this.store.save('boats', b);
  },
  sendNetState(sess) {
    const b = sess.boatId && this.store.boats.get(sess.boatId);
    if (!b || !FISH_HOLD[b.type]) return;
    const s = this.shoal(b.x, b.z), net = b.net;
    this.send(sess, {
      t: 'netState', boatId: b.id, zone: s.n, stock: Math.round(s.stock / s.cap * 100),
      deep: waterDepth(b.x, b.z) >= R.minDepth,
      gear: b.gear ?? 100, hold: fishCount(b.inv), holdMax: FISH_HOLD[b.type], quota: this.netQuota(sess.c),
      net: net ? { key: net.key, phase: net.phase, n: net.n, cap: NETS[net.key].cap, secs: Math.floor(this.time - net.at) } : null,
    });
  },
};
