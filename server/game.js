// Núcleo autoritativo: el cliente solo envía intenciones; todo se decide acá.
import { randomUUID } from 'node:crypto';
import { SECTOR, SPAWN, WATER, height, biome, sectorOf, sectorNodes, inCave } from '../shared/world.js';
import { ITEMS, NODES, PIECES, PROFESSIONS, BOATS, ANIMALS, levelOf, playerLevelInfo, EQUIP_SLOT_IDS, itemEquipSlot, calcGearStats, FIRE } from '../shared/data.js';
import { step, floorAt } from '../shared/movement.js';
import { DEFAULT_LOOK, sanitizeLook, packLook } from '../shared/look.js';
import { TIME_CONFIG, climate, createWeatherState, stepWeatherState, packWeather } from '../shared/season.js';
import { animalsSystem } from './systems/animals.js';
import { faunaSystem } from './systems/fauna.js';
import { actions } from './systems/actions.js';
import { economy } from './systems/economy.js';
import { boatsSystem } from './systems/boats.js';
import { raidsSystem } from './systems/raids.js';
import { netsSystem } from './systems/nets.js';
import { goldSystem } from './systems/gold.js';
import { parcelsSystem } from './systems/parcels.js';
import { npcsSystem } from './systems/npcs.js';
import { ledgerSystem } from './systems/ledger.js';
import { bankSystem } from './systems/bank.js';
import { tutorialSystem } from './systems/tutorial.js';
import { provenanceSystem } from './systems/provenance.js';
import { npcProductionSystem } from './systems/npc-production.js';
import { npcContractsSystem } from './systems/npc-contracts.js';
import { npcAiSystem } from './ai/dialogue.js';
import { bootstrapExistingEconomy } from './storage/ledger-db.js';
import { NETS } from '../shared/fishing.js';

export const VIEW = 2;               // sectores visibles alrededor de cada jugador
export const DAY = TIME_CONFIG.DAY_SECONDS; // 1 día completo = 2 horas reales (7200 s)
const MAX_WEIGHT = 120;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const fail = msg => { throw new Error(msg); };

export class Game {
  constructor(store, opts = {}) {
    this.store = store;
    this.online = new Map();          // charId -> sesión
    this.trades = new Map();
    const savedTime = store.db.prepare("SELECT v FROM meta WHERE k='time'").get()?.v;
    const savedReal = Number(store.db.prepare("SELECT v FROM meta WHERE k='lastRealMs'").get()?.v ?? 0);
    const savedWeatherRaw = store.db.prepare("SELECT v FROM meta WHERE k='weather'").get()?.v;
    // Inicio en mañana templada de Primavera (~08:40) para nuevos mundos
    this.time = savedTime != null ? Number(savedTime) : DAY * 0.86;
    if (savedTime != null && savedReal > 0 && !opts.fixedClock) {
      const offlineSec = Math.max(0, (Date.now() - savedReal) / 1000);
      if (offlineSec > 0.5) this.time += offlineSec;
    }
    let parsedWeather = null;
    try { if (savedWeatherRaw) parsedWeather = JSON.parse(savedWeatherRaw); } catch {}
    this.weatherState = parsedWeather ? stepWeatherState(parsedWeather, this.time) : createWeatherState(this.time);
    this.bySector = new Map();        // estructuras indexadas por sector
    for (const s of store.structures.values()) this.index(s);
    this.gone = new Set([...store.nodes.values()].filter(n => n.left <= 0).map(n => n.id));
    this.opts = opts;
    Object.assign(this, animalsSystem, faunaSystem, actions, economy, boatsSystem, raidsSystem, netsSystem, goldSystem, parcelsSystem, npcsSystem, ledgerSystem, bankSystem, tutorialSystem, provenanceSystem, npcProductionSystem, npcContractsSystem, npcAiSystem);
    bootstrapExistingEconomy(this.store.db, this.store);
    this.tickBank();
    for (const s of store.structures.values()) this.ensureStructHp(s);
    this.initNpcs();
    if (!opts.noAnimals) { this.populate(opts.animals ?? 420); this.seedFauna(); this.ensurePirates(); }
    this.initProvenance();
    this.persist();
  }

  // ---------- índices y difusión ----------
  index(s) { const k = `${sectorOf(s.x)},${sectorOf(s.z)}`; if (!this.bySector.has(k)) this.bySector.set(k, new Set()); this.bySector.get(k).add(s.id); }
  structuresNear(x, z, r = 1) {
    const out = [];
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++)
      for (const id of this.bySector.get(`${sectorOf(x) + i},${sectorOf(z) + j}`) ?? []) out.push(this.store.structures.get(id));
    return out;
  }
  send(sess, msg) { if (sess.ws.readyState === 1) sess.ws.send(JSON.stringify(msg)); }
  broadcast(msg) {
    if (!this.online.size) return;
    const raw = JSON.stringify(msg);
    for (const s of this.online.values()) if (s.ws.readyState === 1) s.ws.send(raw);
  }
  near(x, z, msg) {
    if (!this.online.size) return;
    const sx = sectorOf(x), sz = sectorOf(z);
    let raw = null;
    for (const s of this.online.values()) {
      if (s.ws.readyState === 1 && Math.abs(sectorOf(s.c.x) - sx) <= VIEW && Math.abs(sectorOf(s.c.z) - sz) <= VIEW) {
        raw ??= JSON.stringify(msg);
        s.ws.send(raw);
      }
    }
  }
  note(sess, text) { this.send(sess, { t: 'note', text }); }
  ensureFire(s) {
    if (s.type !== 'fogata') return null;
    s.fire ??= { lit: true, end: this.time + FIRE.start, left: 0 };
    return s.fire;
  }
  fireLeft(s) { const f = this.ensureFire(s); return f ? Math.max(0, f.lit ? f.end - this.time : f.left) : 0; }
  isLit(s) { return !!this.ensureFire(s)?.lit && this.fireLeft(s) > 0; }
  tickFires() {
    for (const s of this.store.structures.values()) {
      if (s.type !== 'fogata') continue;
      if (!s.fire) { this.ensureFire(s); this.structChanged(s); }
      else if (s.fire.lit && this.time >= s.fire.end) { Object.assign(s.fire, { lit: false, left: 0 }); this.structChanged(s); }
    }
  }
  publicStruct(s) {
    this.ensureStructHp(s);
    const p = PIECES[s.type];
    return {
      id: s.id, type: s.type, x: s.x, y: s.y, z: s.z, rot: s.rot, open: !!s.open,
      owner: s.owner, ownerName: s.ownerName,
      fire: s.type === 'fogata' ? { lit: this.isLit(s), left: this.fireLeft(s) } : null,
      gold: s.gold ?? 0,
      reinforce: s.reinforce ?? 0,
      smeltActive: !!(s.smelt?.job),
      mintActive: !!(s.mint?.job),
      hp: Math.ceil(s.hp), maxHp: s.maxHp, mat: p?.mat ?? 'madera',
      lock: s.lock ? { tier: s.lock.tier, hp: Math.ceil(s.lock.hp), maxHp: s.lock.maxHp } : null,
      crop: s.crop ? { seed: s.crop.seed, p: s.crop.p, water: s.crop.water > 0 } : null,
    };
  }
  structChanged(s) { this.store.save('structures', s); this.near(s.x, s.z, { t: 'struct', s: this.publicStruct(s) }); }

  ensureProgression(c) {
    if (c.totalXp == null) {
      const profSum = Object.values(c.xp ?? {}).reduce((a, b) => a + (b || 0), 0);
      c.totalXp = profSum * 8;
    }
    if (!Array.isArray(c.buffs)) c.buffs = [];
    if (!Array.isArray(c.visited)) c.visited = [];
    return playerLevelInfo(c.totalXp);
  }
  activeBuffs(c) {
    if (!Array.isArray(c.buffs)) c.buffs = [];
    const now = this.time;
    const before = c.buffs.length;
    c.buffs = c.buffs.filter(b => b && b.end > now);
    if (c.buffs.length !== before) this.store.save('characters', c);
    return c.buffs;
  }
  ensureGear(c) {
    const g = (c.gear && typeof c.gear === 'object') ? c.gear : (c.gear = {});
    if (c.equip && !g.mainHand) g.mainHand = c.equip;
    if (c.armor && !g.chest) g.chest = c.armor;
    for (const s of EQUIP_SLOT_IDS) {
      const id = g[s];
      if (!id || !c.inv?.[id] || itemEquipSlot(id) !== s) g[s] = null;
    }
    if (ITEMS[g.mainHand]?.twoHand) g.offHand = null;
    c.equip = g.mainHand || null;
    c.armor = g.chest || null;
    if (!c.invSlots || typeof c.invSlots !== 'object' || Array.isArray(c.invSlots)) c.invSlots = {};
    for (const k of Object.keys(c.invSlots)) {
      const idx = c.invSlots[k];
      if (!c.inv?.[k] || !Number.isInteger(idx) || idx < 0 || idx > 71) delete c.invSlots[k];
    }
    if (Array.isArray(c.hotbar)) {
      c.hotbar = Array.from({ length: 9 }, (_, i) => {
        const k = c.hotbar[i];
        return (typeof k === 'string' && c.inv?.[k] && ITEMS[k]) ? k : null;
      });
    }
    return g;
  }
  gearStats(c) { return calcGearStats(this.ensureGear(c)); }
  maxVitals(c) {
    const lvl = this.ensureProgression(c);
    const gs = this.gearStats(c);
    const buffs = this.activeBuffs(c);
    let hpB = 0, enB = 0, hpRegen = 0, enRegen = 0;
    for (const b of buffs) {
      hpB += b.hp || 0;
      enB += b.energy || 0;
      hpRegen += b.hpRegen || 0;
      enRegen += b.enRegen || 0;
    }
    return {
      maxHp: 100 + lvl.hpBonus + gs.hpBonus + hpB,
      maxEnergy: 100 + lvl.energyBonus + gs.energyBonus + enB,
      maxWeight: MAX_WEIGHT + lvl.weightBonus + gs.weightBonus,
      hpRegen,
      enRegen,
      gs,
      lvl,
      buffs,
    };
  }
  applyFoodBuff(c, itemKey) {
    const def = ITEMS[itemKey];
    if (!def?.buff) return;
    const b = def.buff;
    const list = this.activeBuffs(c);
    const entry = {
      item: itemKey,
      hp: b.hp || 0,
      energy: b.energy || 0,
      hpRegen: b.hpRegen || 0,
      enRegen: b.enRegen || 0,
      dur: b.dur || 120,
      end: this.time + (b.dur || 120),
    };
    const idx = list.findIndex(x => x.item === itemKey);
    if (idx >= 0) list[idx] = entry;
    else if (list.length < 3) list.push(entry);
    else {
      // Reemplaza el efecto con menor tiempo restante (estilo Valheim 3 ranuras)
      let minI = 0;
      for (let i = 1; i < list.length; i++) if (list[i].end < list[minI].end) minI = i;
      list[minI] = entry;
    }
    c.buffs = list;
    this.store.save('characters', c);
  }
  grantXp(c, amount, source = 'actividad', bucketKey = null) {
    const amt = Math.max(0, Math.round(amount || 0));
    if (!amt) return;
    const prev = this.ensureProgression(c);
    // Balance anti-farmeo: tope por ventana de 4s para la misma actividad repetida
    const sess = this.online.get(c.id);
    if (sess && bucketKey) {
      sess.xpBuckets ??= {};
      const now = Date.now();
      const bk = sess.xpBuckets[bucketKey] ?? { t: now, sum: 0 };
      if (now - bk.t > 4000) { bk.t = now; bk.sum = 0; }
      if (bk.sum >= 60) return;
      bk.sum += amt;
      sess.xpBuckets[bucketKey] = bk;
    }
    c.totalXp += amt;
    const next = playerLevelInfo(c.totalXp);
    this.store.save('characters', c);
    if (sess) {
      this.send(sess, { t: 'xp', amount: amt, source, level: next.level, curXp: next.curXp, nextXp: next.nextXp, totalXp: next.totalXp });
      if (next.level > prev.level) {
        const v = this.maxVitals(c);
        c.hp = Math.min(v.maxHp, c.hp + 25);
        c.energy = Math.min(v.maxEnergy, c.energy + 35);
        this.store.save('characters', c);
        this.send(sess, { t: 'levelup', level: next.level, hpBonus: next.hpBonus, energyBonus: next.energyBonus, weightBonus: next.weightBonus });
        this.send(sess, this.self(c));
        this.status(sess);
        this.broadcast({ t: 'chat', from: '', text: `★ ${c.name} alcanzó el Nivel ${next.level}!` });
      }
    }
  }

  // ---------- inventario ----------
  weight(inv) { return Object.entries(inv).reduce((a, [k, q]) => a + (ITEMS[k]?.w ?? 0) * q, 0); }
  has(c, items) { return Object.entries(items).every(([k, q]) => (c.inv[k] ?? 0) >= q); }
  take(c, items, prov = {}) {
    if (!this.has(c, items)) fail('Te faltan materiales: ' + Object.entries(items).map(([k, q]) => `${q} ${ITEMS[k].n}`).join(', '));
    for (const [k, q] of Object.entries(items)) { c.inv[k] -= q; if (!c.inv[k]) delete c.inv[k]; }
    const consumed = prov === false ? [] : this.provConsume('player', c.id, items, { holderName: c.name, ...prov });
    this.ensureGear(c);
    this.invChanged(c);
    return consumed;
  }
  give(c, items, prov = {}) {
    for (const [k, q] of Object.entries(items)) if (q > 0) c.inv[k] = (c.inv[k] ?? 0) + q;
    if (prov !== false) this.provMintBatch('player', c.id, items, { holderName: c.name, ...prov });
    this.invChanged(c);
  }
  // `out`: lo que sale del inventario en la misma operación (insumos, objetos entregados).
  room(c, items, out = {}) {
    const added = this.weight(items) - this.weight(out);
    if (added <= 0) return; // no suma carga: se permite aunque ya esté excedido
    const cap = this.maxVitals(c).maxWeight, cur = this.weight(c.inv);
    const kg = v => (Math.round(v * 10) / 10).toLocaleString('es-AR');
    if (cur + added > cap + 1e-9) fail(`Mochila llena por peso: llevás ${kg(cur)} de ${cap} kg y esto suma ${kg(added)} kg`);
  }
  // Reparte una entrega entre lo que entra en la mochila y lo que sobra (para dejarlo en el suelo).
  splitByCapacity(c, items) {
    let free = this.maxVitals(c).maxWeight - this.weight(c.inv);
    const fits = {}, rest = {};
    for (const [k, q] of Object.entries(items)) {
      const w = ITEMS[k]?.w ?? 0;
      const n = w > 0 ? Math.max(0, Math.min(q, Math.floor((free + 1e-9) / w))) : q;
      if (n) fits[k] = n;
      if (q > n) rest[k] = q - n;
      free -= n * w;
    }
    return { fits, rest };
  }
  checkEquip(c, item) {
    const d = ITEMS[item], g = this.ensureGear(c);
    if (d.lvlUse && this.ensureProgression(c).level < d.lvlUse) fail(`Necesitás nivel ${d.lvlUse} para usar ${d.n}`);
    if (itemEquipSlot(item) === 'offHand' && ITEMS[g.mainHand]?.twoHand) fail('Tu arma necesita las dos manos');
  }
  invChanged(c) {
    this.ensureGear(c);
    this.store.save('characters', c);
    const s = this.online.get(c.id);
    if (s) this.send(s, this.self(c));
  }
  self(c) {
    const gear = this.ensureGear(c);
    const v = this.maxVitals(c);
    return {
      t: 'self', look: sanitizeLook(c.look), inv: c.inv, invSlots: c.invSlots ?? {}, hotbar: Array.isArray(c.hotbar) ? c.hotbar : null,
      coins: c.coins, storedGold: this.storedGoldOf(c.id), ledger: (c.ledger ?? []).slice(0, 25),
      bounty: c.bounty ?? 0, deeds: c.deeds ?? 0, hasPatent: !!c.hasPatent,
      equip: c.equip, armor: c.armor, gear: { ...gear }, gearStats: v.gs,
      dur: c.dur ?? {}, keys: c.keys ?? [], xp: c.xp, profession: c.profession, allowed: c.allowed,
      weight: Math.round(this.weight(c.inv) * 10) / 10, maxWeight: v.maxWeight,
      level: v.lvl.level, curXp: v.lvl.curXp, nextXp: v.lvl.nextXp, totalXp: v.lvl.totalXp,
      tutorial: this.tutorialSummary ? this.tutorialSummary(c) : null,
    };
  }
  addXp(c, prof, n = 1) {
    const before = levelOf(c.xp[prof]);
    c.xp[prof] = (c.xp[prof] ?? 0) + n * (c.profession === prof ? 2 : 1);
    this.store.save('characters', c);
    if (levelOf(c.xp[prof]) > before) { const s = this.online.get(c.id); if (s) this.note(s, `¡Subiste a nivel ${levelOf(c.xp[prof])} en ${prof}!`); }
  }

  // ---------- personajes ----------
  charactersOf(account) { return [...this.store.characters.values()].filter(c => c.account === account); }
  createCharacter(account, name, color, profession, sex = 0) {
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) fail('Nombre: 3 a 16 letras, números o _');
    if (!PROFESSIONS.includes(profession)) fail('Elegí una profesión');
    if (this.charactersOf(account).length >= 3) fail('Máximo 3 personajes por cuenta');
    if ([...this.store.characters.values()].some(c => c.name.toLowerCase() === name.toLowerCase())) fail('Ese nombre ya está usado');
    const c = { id: randomUUID(), account, name, profession, color: /^#[0-9a-f]{6}$/i.test(color) ? color : '#b5533c', look: sanitizeLook({ ...DEFAULT_LOOK, sex }),
      x: (Math.random() - .5) * 2.2, y: 3, z: 4.4 + (Math.random() - .5) * 1.4, vy: 0, ground: true, yaw: -0.35,
      hp: 100, hunger: 100, thirst: 100, energy: 100, temp: 20, dead: false,
      inv: { cantimplora: 1, fruta: 3, madera: 6, piedra: 5, fibra: 6 }, invSlots: {}, coins: 0, equip: null, armor: null, gear: {}, dur: {}, keys: [], xp: {}, totalXp: 0, buffs: [], visited: [], allowed: [], bed: null };
    this.ensureTutorial(c);
    this.provMintBatch('player', c.id, c.inv, {
      holderName: c.name,
      originKind: 'genesis',
      actorKind: 'world',
      actorId: 'plaza',
      actorName: 'Equipaje inicial',
      note: 'Equipo inicial del colono',
    });
    this.store.save('characters', c);
    this.store.flush();
    return c;
  }
  join(ws, account, charId) {
    const c = this.store.characters.get(String(charId));
    if (!c || c.account !== account) fail('Personaje inválido');
    for (const s of this.online.values()) if (s.account === account) { // una sola sesión por cuenta
      this.send(s, { t: 'kick', reason: 'Se inició sesión en otro lugar' }); this.leave(s); s.ws.close(4001);
    }
    const sess = { ws, account, c, known: new Set(), budget: 0.5, last: Date.now(), seq: 0, anim: 0, cool: {}, boatId: null, driving: false, deckX: 0, deckZ: 0, boatInp: null, cartId: null };
    this.online.set(c.id, sess);
    const gear = this.ensureGear(c);
    this.send(sess, { t: 'welcome', id: c.id, name: c.name, color: c.color, look: sanitizeLook(c.look), armor: c.armor ?? null, gear: { ...gear }, x: c.x, y: c.y, z: c.z, yaw: c.yaw, time: this.time, day: DAY, weather: packWeather(this.weatherState), parcels: [...this.store.parcels.values()].map(p => this.publicParcel(p)), npcs: this.packNpcs() });
    this.send(sess, this.self(c));
    this.subscribe(sess);
    this.status(sess);
    if (c.dead) this.send(sess, { t: 'dead' });
    const tut = this.ensureTutorial(c);
    if (tut.status === 'unoffered' && !tut.welcomed) {
      tut.welcomed = true;
      this.store.save('characters', c);
      this.note(sess, '🧭 Bienvenido a la ciudad de Isla Primitiva. Hablá con Maese Aldric [E] junto a la fuente si querés iniciar el entrenamiento opcional (incluye préstamo inicial de 100 oro del banco).');
    }
    this.broadcast({ t: 'chat', from: '', text: `${c.name} se conectó` });
    return sess;
  }
  leave(sess, shutdown = false) {
    if (this.online.get(sess.c.id) !== sess) return;
    this.leaveBoat(sess);
    this.releaseCart(sess);
    this.cancelTrade(sess.c.id, 'El otro jugador se desconectó');
    // desconectarse en pleno combate deja daño: evita escapar cerrando el navegador
    if (!shutdown && !sess.c.dead && this.time - (sess.c.lastHit ?? -99) < 10) this.die(sess.c, 'huyó del combate');
    this.online.delete(sess.c.id);
    if (this._npcChatHist) {
      const suffix = `:${sess.c.id}`;
      for (const k of this._npcChatHist.keys()) if (k.endsWith(suffix)) this._npcChatHist.delete(k);
    }
    this.store.save('characters', sess.c);
    this.persist();
    this.broadcast({ t: 'chat', from: '', text: `${sess.c.name} se desconectó` });
  }

  // Sectores: al moverse, el cliente recibe solo lo nuevo de su zona.
  subscribe(sess) {
    const sx = sectorOf(sess.c.x), sz = sectorOf(sess.c.z);
    const curSec = `${sx},${sz}`;
    if (sess._secKey === curSec && sess.known.size > 0) return;
    sess._secKey = curSec;
    this.ensureProgression(sess.c);
    if (!sess.c.visited.includes(curSec)) {
      sess.c.visited.push(curSec);
      if (sess.c.visited.length > 400) sess.c.visited.shift();
      if (sess.c.visited.length > 1) this.grantXp(sess.c, 12, 'exploración', 'explore');
    }
    const want = new Set();
    for (let i = -VIEW; i <= VIEW; i++) for (let j = -VIEW; j <= VIEW; j++) want.add(`${sx + i},${sz + j}`);
    for (const key of want) {
      if (sess.known.has(key)) continue;
      const [a, b] = key.split(',').map(Number);
      const structures = [...this.bySector.get(key) ?? []].map(id => this.publicStruct(this.store.structures.get(id)));
      const gone = sectorNodes(a, b).filter(n => this.gone.has(n.id)).map(n => n.id);
      this.send(sess, { t: 'sector', key, structures, gone });
    }
    sess.known = want;
  }

  input(sess, m) {
    const c = sess.c;
    if (c.dead) return;
    for (const k of ['f', 's', 'yaw', 'dt']) if (!Number.isFinite(m[k])) return;
    const now = Date.now();
    sess.budget = Math.min(0.6, sess.budget + (now - sess.last) / 1000);  // anti speed-hack
    sess.last = now;
    const dt = Math.max(0, Math.min(m.dt, 0.1, sess.budget));
    sess.budget -= dt;
    sess.seq = m.seq | 0;
    if (!dt) return;
    const f = Math.max(-1, Math.min(1, m.f)), s = Math.max(-1, Math.min(1, m.s));
    c.yaw = m.yaw;
    sess.pitch = Number.isFinite(m.pitch) ? Math.max(-1.3, Math.min(1.2, m.pitch)) : (sess.pitch ?? 0);
    const canBow = c.equip === 'arco' && !c.dead && !sess.swimming && !sess.boatId && !sess.cartId;
    sess.bowDraw = canBow && Number.isFinite(m.bow) ? Math.max(0, Math.min(1, m.bow)) : 0;
    // A bordo de un barco: el capitán navega y los pasajeros caminan libremente por cubierta
    if (sess.boatId) {
      const b = this.store.boats.get(sess.boatId);
      if (b) {
        const spec = BOATS[b.type] ?? BOATS.balsa;
        if (sess.driving && b.captain === c.id) {
          if (b.anchored && (Math.abs(f) > 0.1 || Math.abs(s) > 0.1)) {
            b.anchored = false;
            this.note(sess, 'Ancla levada automáticamente');
          }
          sess.boatInp = { f, s };
          sess.anim = Math.abs(f) > 0.1 || Math.abs(s) > 0.1 ? 1 : 0;
          return;
        }
        // Caminar sobre la cubierta del barco en coordenadas locales
        const spd = m.crouch ? 1.8 : 3.2;
        const relYaw = m.yaw - b.yaw;
        const lx = -Math.sin(relYaw) * f + Math.cos(relYaw) * s;
        const lz = -Math.cos(relYaw) * f - Math.sin(relYaw) * s;
        const len = Math.hypot(lx, lz);
        if (len > 0.01) {
          sess.deckX = Math.max(-spec.wid * 0.36, Math.min(spec.wid * 0.36, (sess.deckX ?? 0) + (lx / len) * spd * dt));
          sess.deckZ = Math.max(-spec.len * 0.38, Math.min(spec.len * 0.38, (sess.deckZ ?? 0) + (lz / len) * spd * dt));
        }
        sess.anim = m.crouch ? (len > 0.01 ? 8 : 3) : len > 0.01 ? (f < -0.1 ? 9 : 1) : 0;
        this.store.save('characters', c);
        return;
      }
      sess.boatId = null; sess.driving = false;
    }
    const prevX = c.x, prevY = c.y, prevZ = c.z;
    const horse = sess.mount ? this.store.animals.get(sess.mount) : null;
    if (!horse || sess.swimming) sess.mount = null;
    const exhausted = c.energy < 6;
    const blocking = !!m.block && !exhausted;
    const otherCarts = [...this.store.carts.values()].filter(ct => ct.id !== sess.cartId && Math.abs(ct.x - c.x) < 5 && Math.abs(ct.z - c.z) < 5);
    const r = step(c, { dt, f, s, yaw: m.yaw, run: !!m.run && !sess.cartId && sess.bowDraw <= 0.05, jump: !!m.jump, crouch: !!m.crouch },
      { structures: this.structuresNear(c.x, c.z), carts: otherCarts, gone: this.gone, tired: exhausted, mounted: !!sess.mount, hauling: !!sess.cartId });
    if (sess.mount) Object.assign(horse, { x: c.x, z: c.z, yaw: c.yaw, moving: r.moving });
    if (r.running && !sess.mount) c.energy = Math.max(0, c.energy - 9 * dt);
    if (r.jumped) c.energy = Math.max(0, c.energy - 8);
    if (r.swimming) c.energy = Math.max(0, c.energy - 4 * dt);
    if (blocking) c.energy = Math.max(0, c.energy - 7 * dt);
    sess.blocking = blocking;
    if (r.moving || r.jumped || blocking || c.x !== prevX || c.y !== prevY || c.z !== prevZ) this.store.save('characters', c);
    sess.swimming = r.swimming;
    sess.anim = r.swimming ? 4
      : !c.ground ? (c.vy > 0.5 ? 5 : 6)
      : blocking ? 10
      : m.crouch ? (r.moving ? 8 : 3)
      : r.running ? 2
      : r.moving ? (m.f < -0.1 ? 9 : 1)
      : m.sit ? 11 : 0;
    if (r.fall > 0) this.damage(c, r.fall, 'una caída');
    if (c.tutorial?.status === 'active') {
      if (c.tutorial.step === 1 && !c.tutorial.progress?.leave_town && Math.hypot(c.x - SPAWN.x, c.z - SPAWN.z) > SPAWN.r + 2) {
        this.onTutorialEvent?.(c, 'leave_town');
      } else if (c.tutorial.step === 7 && blocking && c.gear?.offHand && !c.tutorial.progress?.use_block) {
        this.onTutorialEvent?.(c, 'use_block');
      }
    }
  }

  // ---------- supervivencia ----------
  temperature(c) {
    const night = Math.max(0, -Math.cos((this.time % DAY) / DAY * Math.PI * 2));
    let t = 24 - night * 14 - Math.max(0, height(c.x, c.z) - 8) * 0.8;
    if (height(c.x, c.z) < WATER - 1 && c.y < WATER) t -= 8;
    if (inCave(c.x, c.z)) t = Math.max(t - 4, 8);
    else t += climate(this.time, DAY, this.weatherState).temp;
    const near = this.structuresNear(c.x, c.z);
    if (near.some(s => s.type === 'fogata' && this.isLit(s) && dist(s, c) < 5)) t += 15;
    if (near.some(s => PIECES[s.type].roof && Math.abs(s.x - c.x) < 1.2 && Math.abs(s.z - c.z) < 1.2)) t += 6;
    t += this.gearStats(c).warm;
    return t;
  }
  survival(sess, dt) {
    const c = sess.c;
    if (c.dead) return;
    const v = this.maxVitals(c);
    c.hunger = Math.max(0, c.hunger - dt * 100 / 2400);
    c.thirst = Math.max(0, c.thirst - dt * 100 / 1600);
    if (c.hunger > 5 && c.thirst > 5 && !sess.blocking && sess.anim !== 2 && !sess.swimming) {
      const baseRec = sess.anim === 11 ? 14 : (sess.anim === 0 || sess.anim === 3) ? 10 : 3.5;
      c.energy = Math.min(v.maxEnergy, c.energy + dt * (baseRec + v.enRegen) * (c.sick ? 0.5 : 1));
    }
    c.energy = Math.min(v.maxEnergy, c.energy);
    c.temp = this.temperature(c);
    // enfermedades: el frío sostenido resfría; descansar abrigado y alimentado cura más rápido
    c.chill = c.temp < 8 ? (c.chill ?? 0) + dt : Math.max(0, (c.chill ?? 0) - dt);
    if (!c.sick && c.chill > 60) c.sick = { type: 'resfrio', left: 240 };
    if (c.sick) {
      const rest = (sess.anim === 0 || sess.anim === 3 || sess.anim === 11) && c.hunger > 40 && c.thirst > 40 && c.temp >= 10;
      c.sick.left -= dt * (rest ? (sess.anim === 11 ? 4 : 3) : c.temp < 8 ? 0 : 1);
      if (c.sick.left <= 0) { c.sick = null; c.chill = 0; this.note(sess, 'Te recuperaste'); }
    }
    if (c.hunger <= 0) this.damage(c, dt * 0.8, 'hambre', true);
    if (c.thirst <= 0) this.damage(c, dt * 1.2, 'sed', true);
    if (c.temp < 5) this.damage(c, dt * 0.6, 'frío', true);
    if (biome(c.x, c.z) === 'pantano') this.damage(c, dt * 0.25, 'el pantano tóxico', true);
    if (sess.swimming && c.energy <= 0) this.damage(c, dt * 8, 'ahogamiento', true);
    if (c.hp > 0 && c.hp < v.maxHp && c.hunger > 40 && c.thirst > 40 && c.temp >= 5) {
      c.hp = Math.min(v.maxHp, c.hp + dt * ((sess.anim === 11 ? 1.2 : 0.5) + v.hpRegen));
    }
    c.hp = Math.min(v.maxHp, c.hp);
    this.checkGuards(sess);
    this.store.save('characters', c);
  }
  status(sess) {
    const c = sess.c;
    const v = this.maxVitals(c);
    const buffs = v.buffs.map(b => ({
      item: b.item,
      hp: b.hp,
      energy: b.energy,
      hpRegen: b.hpRegen,
      enRegen: b.enRegen,
      rem: Math.max(0, Math.ceil(b.end - this.time)),
      dur: b.dur,
    }));
    this.send(sess, {
      t: 'status',
      hp: c.hp, maxHp: v.maxHp,
      hunger: c.hunger, thirst: c.thirst,
      energy: c.energy, maxEnergy: v.maxEnergy,
      exhausted: c.energy < 6,
      temp: c.temp,
      sick: c.sick?.type ?? null,
      buffs,
      level: v.lvl.level, curXp: v.lvl.curXp, nextXp: v.lvl.nextXp, totalXp: v.lvl.totalXp,
    });
  }
  damage(c, n, cause, ambient = false) {
    if (c.dead) return;
    const s = this.online.get(c.id);
    const gs = this.gearStats(c);
    const blockMult = (!ambient && s?.blocking && c.energy >= 4) ? Math.max(0.18, 0.45 - gs.blockBonus) : 1;
    if (blockMult < 1) c.energy = Math.max(0, c.energy - 8);
    const shield = blockMult < 1 ? this.ensureGear(c).offHand : null;
    if (shield) this.consumeToolDurability(c, shield); // al romperse se quita solo
    c.hp = Math.max(0, c.hp - n * blockMult * (!ambient ? (1 - gs.armor) : 1));
    this.store.save('characters', c);
    if (s && !ambient) {
      const blocked = blockMult < 1;
      this.send(s, { t: 'hurt', dmg: Math.round(n * blockMult), blocked });
      this.status(s);
      this.near(c.x, c.z, { t: 'swing', id: c.id, kind: blocked ? 'blockHit' : 'hurt' });
    }
    if (c.hp <= 0) this.die(c, cause);
  }
  die(c, cause) {
    if (c.dead) return;
    c.dead = true; c.hp = 0;
    this.cancelTrade(c.id, 'El otro jugador murió');
    let deathBag = null;
    if (Object.keys(c.inv).length) {                       // el inventario cae en una bolsa persistente en SQLite
      const dropped = { ...c.inv };
      deathBag = {
        id: randomUUID(),
        x: c.x,
        y: floorAt(c.x, c.z, c.y, this.structuresNear(c.x, c.z)),
        z: c.z,
        inv: dropped,
        born: this.time,
        createdAt: Date.now(),
        fromPlayer: true,
        isDeathBag: true,
        owner: c.id,
        ownerName: c.name,
        cause: String(cause || 'muerte'),
      };
      this.store.save('bags', deathBag);
      this.provTransfer('player', c.id, 'bag', deathBag.id, dropped, { eventType: 'drop_bag', note: `Caído al morir (${cause})` });
      c.inv = {}; c.invSlots = {}; c.hotbar = null; c.equip = null; c.armor = null; c.gear = {}; c.dur = {};
    }
    this.invChanged(c);
    this.store.flush();
    const s = this.online.get(c.id);
    if (s) {
      this.leaveBoat(s); this.releaseCart(s); s.mount = null; s.anim = 7;
      this.send(s, { t: 'dead', cause, bag: deathBag ? { id: deathBag.id, x: Math.round(deathBag.x), z: Math.round(deathBag.z) } : null });
      if (deathBag) this.note(s, `Tus pertenencias quedaron en X:${Math.round(deathBag.x)} Z:${Math.round(deathBag.z)}. Volvé a recuperarlas.`);
    }
    this.broadcast({ t: 'chat', from: '', text: `${c.name} murió por ${cause}` });
  }
  respawn(sess) {
    const c = sess.c;
    if (!c.dead) return;
    const bed = c.bed && this.store.structures.get(c.bed);
    const x = bed ? bed.x : SPAWN.x + (Math.random() - .5) * 3, z = bed ? bed.z : SPAWN.z + 4 + (Math.random() - .5) * 3;
    c.buffs = [];
    const v = this.maxVitals(c);
    Object.assign(c, { x, z, y: bed ? bed.y + 0.3 : height(x, z), vy: 0, dead: false, sick: null, chill: 0, hp: v.maxHp, hunger: 60, thirst: 60, energy: v.maxEnergy, lastHit: -99 });
    sess.anim = 0; sess.pitch = 0; sess.bowDraw = 0; sess.blocking = false;
    this.store.save('characters', c);
    this.send(sess, { t: 'teleport', x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: sess.pitch });
    this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'respawn' });
    this.status(sess);
    sess._secKey = null;
    this.subscribe(sess);
    const myBags = [...this.store.bags.values()].filter(b => b.isDeathBag && b.owner === c.id);
    if (myBags.length) {
      const last = myBags[myBags.length - 1];
      this.note(sess, `Recordatorio: tu bolsa de pertenencias sigue en X:${Math.round(last.x)} Z:${Math.round(last.z)}`);
    }
  }

  // ---------- bucle ----------
  tick(dt) {
    this.time += dt;
    stepWeatherState(this.weatherState, this.time);
    this.tickAnimals(dt);
    this.tickNpcs(dt);
    this.tickNpcAi(dt);
    this.tickBoats(dt);
    this.tickCarts(dt);
    this.tickFishing();
    this.tickNets(dt);
    this.tickCrops(dt);
    this.tickTraps();
    this.acc = (this.acc ?? 0) + dt;
    const slow = this.acc >= 1;
    if (slow) {
      this.tickFires();
      this.tickGold(this.acc);
      this._bankAcc = (this._bankAcc ?? 0) + this.acc;
      if (this._bankAcc >= 15) { this._bankAcc = 0; this.tickBank(); }
      for (const n of this.store.nodes.values()) if (!n.finite && this.time >= n.at) { // regeneración de recursos no finitos
        this.store.remove('nodes', n.id);
        if (this.gone.delete(n.id)) this.broadcast({ t: 'node', id: n.id, gone: false });
      }
      // Solo expiran (60 s) las bolsas no-jugador (animales/mundo). Las bolsas de jugadores permanecen hasta ser recuperadas.
      for (const b of this.store.bags.values()) if (!b.fromPlayer && !b.isDeathBag && this.time - b.born > 60) {
        if (b.inv) this.provConsume('bag', b.id, b.inv, { finalStatus: 'destroyed', eventType: 'destroyed', note: 'Bolsa expirada en el suelo' });
        if (b.gold > 0) this.postGoldEntry({ txType: 'destroy', debitAcct: `struct:bag:${b.id}`, creditAcct: 'sink:destroyed', amount: b.gold, category: 'bag_expired', reason: 'Oro perdido en una bolsa que expiró' });
        this.store.remove('bags', b.id);
      }
    }
    for (const s of this.online.values()) {
      if (slow) { this.survival(s, this.acc); this.status(s); this.checkTrade(s); }
      this.subscribe(s);
    }
    if (slow) this.acc = 0;
    this.snapshot();
  }
  snapshot() {
    if (!this.online.size) return;
    const R = SECTOR * 1.8;
    const close = (a, b) => Math.abs(a.x - b.x) < R && Math.abs(a.z - b.z) < R;
    const r = v => Math.round(v * 100) / 100;
    const weather = packWeather(this.weatherState);
    const npcs = this.packNpcs();
    const onlineCount = this.online.size;
    for (const me of this.online.values()) {
      const players = [], animals = [], bags = [], boats = [], carts = [];
      for (const o of this.online.values()) if (o !== me && close(o.c, me.c))
        players.push([o.c.id, o.c.name, o.c.color, r(o.c.x), r(o.c.y), r(o.c.z), r(o.c.yaw), o.c.dead ? 7 : o.anim, o.c.equip, o.c.armor ?? null, o.boatId ?? null, o.driving ? 1 : 0, o.mount ?? null, packLook(o.c.look), this.ensureGear(o.c), r(o.pitch ?? 0), r(o.c.equip === 'arco' ? (o.bowDraw ?? 0) : 0)]);
      for (const a of this.store.animals.values()) if (close(a, me.c)) {
        const def = ANIMALS[a.type];
        // state: 0 pacífico, 1 hostil, 2 atacando, 3 huyendo, 4 domesticado, 5 hambriento
        const st = a.targetId ? 2
          : (a.fleeUntil && this.time < a.fleeUntil) ? 3
          : (a.owner && a.hunger < 30) ? 5
          : a.owner ? 4
          : (def?.hostile || def?.dmg) ? 1 : 0;
        const ownerName = a.owner ? (this.store.characters.get(a.owner)?.name ?? '') : '';
        animals.push([a.id, a.type, r(a.x), r(a.z), r(a.yaw), a.young ? 1 : 0, a.owner, a.moving ? 1 : 0, Math.ceil(a.hp), def?.hp ?? 50, Math.round(a.hunger), st, ownerName, a.act ?? '']);
      }
      for (const b of this.store.bags.values()) {
        if (close(b, me.c) || (b.isDeathBag && b.owner === me.c.id)) {
          bags.push([b.id, r(b.x), r(b.y), r(b.z), b.isDeathBag ? 1 : 0, b.owner ?? '', b.ownerName ?? '']);
        }
      }
      for (const bt of this.store.boats.values()) if (close(bt, me.c) || bt.owner === me.c.id)
        boats.push([bt.id, bt.type, bt.owner, bt.ownerName, r(bt.x), r(bt.z), r(bt.yaw), r(bt.speed ?? 0), Math.ceil(bt.hp), bt.maxHp, bt.anchored ? 1 : 0, bt.sails ? 1 : 0, bt.captain ?? null, (bt.crew ?? []).length, bt.npc ? 1 : 0,
          bt.net ? [bt.net.phase, NETS[bt.net.key].tier, r(bt.net.n / NETS[bt.net.key].cap), r(this.time - bt.net.at)] : null]);
      for (const ct of this.store.carts.values()) if (close(ct, me.c) || ct.owner === me.c.id)
        carts.push([ct.id, ct.owner, ct.ownerName, r(ct.x), r(ct.z), r(ct.yaw), ct.puller ?? null, Math.round(this.weight(ct.inv ?? {}))]);
      this.send(me, {
        t: 'snap', time: this.time, day: DAY, weather, seq: me.seq,
        you: [me.c.x, me.c.y, me.c.z, me.c.vy, me.c.ground],
        boat: me.boatId ? { id: me.boatId, driving: !!me.driving } : null,
        cart: me.cartId ?? null,
        mount: me.mount ?? null,
        players, animals, bags, boats, carts, npcs, online: onlineCount,
      });
    }
  }
  persist() {
    const db = this.store.db;
    this._metaStmt ??= db.prepare("INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v");
    db.exec('BEGIN');
    try {
      this._metaStmt.run('time', String(this.time));
      this._metaStmt.run('lastRealMs', String(Date.now()));
      this._metaStmt.run('weather', JSON.stringify(this.weatherState));
      db.exec('COMMIT');
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch {}
      throw err;
    }
    this.store.flush();
  }
}
