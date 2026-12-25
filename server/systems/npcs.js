// Sistema autoritativo de los NPC permanentes de la ciudad principal.
// Controla rutinas por horario, movimiento seguro dentro de su puesto, reacción al jugador,
// y comercio atómico respaldado por cuentas individuales (npc:<id>), producción física real
// (sin reposición mágica) y procedencia P1.
import { CITY_NPCS, CITY_NPC_BY_ID, PRIEST_TASKS, PRIEST_TASK_BY_ID, churchRankTitle } from '../../shared/npcs.js';
import { NPC_ECONOMY, NPC_MERCHANT_IDS, npcLedgerAcct } from '../../shared/npc-economy.js';
import { ITEMS } from '../../shared/data.js';
import { height, CHURCH_BENCHES, CHURCH_BELL_POS } from '../../shared/world.js';
import { dayPhaseInfo } from '../../shared/season.js';
import { runAtomic } from '../storage/ledger-db.js';
import { withResourceLock } from '../storage/lock.js';

const fail = msg => { throw new Error(msg); };
const WALK_SPEED = 1.45;
const BELL_HOURS = new Set([6, 12, 18, 21]);

function restoreObject(target, snapshot) {
  for (const key of Object.keys(target)) if (!Object.hasOwn(snapshot, key)) delete target[key];
  for (const [key, value] of Object.entries(snapshot)) target[key] = structuredClone(value);
}

export const npcsSystem = {
  initNpcs() {
    this.npcRuntime = new Map();
    for (const def of CITY_NPCS) {
      let saved = this.store.npcs.get(def.id);
      const eco = NPC_ECONOMY[def.id];
      if (!saved) {
        const stock = {};
        for (const s of def.stock) stock[s.item] = s.max;
        for (const [k, q] of Object.entries(eco?.initialMaterials ?? {})) {
          stock[k] = Math.max(stock[k] ?? 0, q);
        }
        saved = { id: def.id, stock, lastCraft: this.time, lastHarvest: this.time };
        this.store.save('npcs', saved);
      } else {
        // Nunca rellenar stock agotado mágicamente al reiniciar: conservar el inventario físico exacto
        let changed = false;
        if (!saved.stock || typeof saved.stock !== 'object') { saved.stock = {}; changed = true; }
        if (saved.lastCraft == null) { saved.lastCraft = this.time; changed = true; }
        if (saved.lastHarvest == null) { saved.lastHarvest = this.time; changed = true; }
        if (changed) this.store.save('npcs', saved);
      }

      const y0 = def.home.y ?? height(def.home.x, def.home.z);
      this.npcRuntime.set(def.id, {
        id: def.id,
        x: def.home.x,
        y: y0,
        z: def.home.z,
        yaw: def.home.yaw,
        wpIdx: 0,
        waitTimer: def.waypoints[0]?.dur ?? 12,
        workPulse: 0,
        state: 'work', // 'work' | 'walk' | 'greet' | 'rest'
        anim: 0,       // 0 idle, 1 walk, 11 sit/rest
        pulseSeq: 0,
        pulseKind: '',
      });
    }
  },

  tickNpcs(dt) {
    if (!this.npcRuntime) return;
    const dayInfo = dayPhaseInfo(this.time, this.opts?.day ?? 7200);
    const hr = dayInfo.hour;
    // Campana automática de la ciudad a horas señaladas (06:00, 12:00, 18:00, 21:00)
    const bellKey = `${Math.floor(this.time / (this.opts?.day ?? 7200))}:${hr}`;
    if (BELL_HOURS.has(hr) && dayInfo.minute < 3 && this._lastBellKey !== bellKey) {
      this._lastBellKey = bellKey;
      const tolls = hr === 12 ? 3 : 2;
      const label = hr === 6 ? 'Amanecer en la ciudad' : hr === 12 ? 'Mediodía en la plaza' : hr === 18 ? 'Vísperas del atardecer' : 'Toque de queda nocturno';
      this.broadcast({ t: 'bell', tolls, reason: label, pos: CHURCH_BELL_POS });
    }

    // Producción física real (solo con materias primas) y comercio inter-NPC — CERO reposición mágica
    this.tickNpcProduction?.(dt, hr);

    for (const def of CITY_NPCS) {
      const rt = this.npcRuntime.get(def.id);
      const saved = this.store.npcs.get(def.id);
      if (!rt || !saved) continue;

      // Buscar si hay un jugador muy cerca para saludarlo y atenderlo
      let nearPlayer = null, bestD = 4.2;
      for (const s of this.online.values()) {
        if (s.c.dead) continue;
        const d = Math.hypot(s.c.x - rt.x, s.c.z - rt.z);
        if (d < bestD) { bestD = d; nearPlayer = s.c; }
      }

      const workingHours = hr >= def.schedule.workStart && hr < def.schedule.workEnd;

      if (nearPlayer) {
        rt.state = 'greet';
        rt.anim = 0;
        rt.yaw = Math.atan2(-(nearPlayer.x - rt.x), -(nearPlayer.z - rt.z));
        continue;
      }

      if (!workingHours) {
        const dx = def.rest.x - rt.x, dz = def.rest.z - rt.z, d = Math.hypot(dx, dz);
        if (d > 0.12) {
          const stepD = Math.min(d, WALK_SPEED * dt);
          rt.x += (dx / d) * stepD;
          rt.z += (dz / d) * stepD;
          rt.y = def.rest.y ?? height(rt.x, rt.z);
          rt.yaw = Math.atan2(-dx, -dz);
          rt.state = 'walk';
          rt.anim = 1;
        } else {
          rt.x = def.rest.x; rt.z = def.rest.z;
          rt.y = def.rest.y ?? height(rt.x, rt.z);
          rt.yaw = def.rest.yaw;
          rt.state = 'rest';
          rt.anim = 11; // sentado descansando
        }
        continue;
      }

      // Rutina diurna entre los waypoints seguros de su taller/casa
      const wp = def.waypoints[rt.wpIdx % def.waypoints.length];
      const dx = wp.x - rt.x, dz = wp.z - rt.z, d = Math.hypot(dx, dz);
      if (d > 0.12) {
        const stepD = Math.min(d, WALK_SPEED * dt);
        rt.x += (dx / d) * stepD;
        rt.z += (dz / d) * stepD;
        rt.y = def.home.y ?? height(rt.x, rt.z);
        rt.yaw = Math.atan2(-dx, -dz);
        rt.state = 'walk';
        rt.anim = 1;
      } else {
        rt.x = wp.x; rt.z = wp.z;
        rt.y = def.home.y ?? height(rt.x, rt.z);
        rt.yaw = wp.yaw;
        rt.anim = 0;
        rt.state = wp.work ? 'work' : 'idle';
        rt.waitTimer -= dt;
        if (wp.work) {
          rt.workPulse -= dt;
          if (rt.workPulse <= 0) {
            rt.workPulse = def.workAnim === 'fish' ? 3.8 : 2.3;
            rt.pulseSeq++;
            rt.pulseKind = def.workAnim;
          }
        }
        if (rt.waitTimer <= 0) {
          rt.wpIdx = (rt.wpIdx + 1) % def.waypoints.length;
          rt.waitTimer = def.waypoints[rt.wpIdx].dur;
        }
      }
    }
  },

  packNpcs() {
    if (!this.npcRuntime) return [];
    const r = v => Math.round(v * 100) / 100;
    const out = [];
    for (const def of CITY_NPCS) {
      const rt = this.npcRuntime.get(def.id);
      if (!rt) continue;
      out.push([rt.id, r(rt.x), r(rt.y), r(rt.z), r(rt.yaw), rt.anim, rt.state, rt.pulseSeq, rt.pulseKind]);
    }
    return out;
  },

  ensureChurchState(c) {
    c.churchTasks ??= {}; // taskId -> { status: 'active'|'delivered'|'done', at: number }
    c.churchRep ??= 0;
    return c.churchTasks;
  },

  sendNpcPanel(sess, npcId) {
    const def = CITY_NPC_BY_ID[npcId];
    const rt = this.npcRuntime?.get(npcId);
    const saved = this.store.npcs.get(npcId);
    if (!def || !rt || !saved) fail('Comerciante no encontrado');
    const c = sess.c;
    if (Math.hypot(c.x - rt.x, c.z - rt.z) > 6.5) fail('Acercate un poco más');

    const stateLabel = rt.state === 'rest' ? 'En oración / Descanso' : rt.state === 'greet' ? 'Atendiendo' : def.isPriest ? 'En oración' : 'Trabajando';

    if (def.isBanker) {
      return this.sendBankPanel(sess, 'cuenta');
    }
    if (def.isGuide) {
      return this.sendGuidePanel(sess);
    }

    if (def.isPriest) {
      const stateMap = this.ensureChurchState(c);
      const tasks = PRIEST_TASKS.map(t => {
        const st = stateMap[t.id];
        const onCooldown = st?.status === 'done' && (this.time - (st.at ?? 0)) < t.cooldown;
        const status = onCooldown ? 'cooldown' : (st?.status === 'active' || st?.status === 'delivered') ? st.status : 'available';
        const remSec = onCooldown ? Math.max(0, Math.ceil(t.cooldown - (this.time - (st.at ?? 0)))) : 0;
        const canComplete = t.deliverTo
          ? status === 'delivered'
          : (status === 'active' && this.has(c, t.need));
        return {
          id: t.id, title: t.title, desc: t.desc,
          need: t.need, reward: t.reward,
          deliverTo: t.deliverTo ? CITY_NPC_BY_ID[t.deliverTo]?.name : null,
          ringsBell: !!t.ringsBell,
          status, remSec, canComplete,
        };
      });
      return this.send(sess, {
        t: 'panel',
        kind: 'priest',
        npc: { id: def.id, name: def.name, role: def.role, greeting: def.greeting, state: stateLabel },
        ai: this.getNpcAiSummary?.(def.id, c.id) ?? null,
        rep: c.churchRep ?? 0,
        rank: churchRankTitle(c.churchRep ?? 0),
        tasks,
      });
    }

    const contractData = this.getNpcContracts?.(npcId, c.id) ?? { contract: null, history: [] };
    const offers = def.stock
      .filter(s => ITEMS[s.item])
      .map(s => ({
        item: s.item,
        price: this.getNpcSellPrice?.(def.id, s.item) ?? s.price,
        basePrice: s.price,
        stock: Math.max(0, (saved.stock[s.item] ?? 0) - (this.getNpcReservedContractStock?.(def.id, s.item) ?? 0)),
        max: s.max,
      }));
    const buyOffers = this.getNpcBuyOffers?.(def.id) ?? [];
    const npcGold = this.getNpcGold?.(def.id) ?? 0;
    // Comprobar si el jugador trae una entrega de ayuda de Padre Anselmo para este habitante
    const cTasks = this.ensureChurchState(c);
    const pendingAid = PRIEST_TASKS.find(t => t.deliverTo === npcId && cTasks[t.id]?.status === 'active');
    this.send(sess, {
      t: 'panel',
      kind: 'npc',
      npc: { id: def.id, name: def.name, role: def.role, greeting: def.greeting, state: stateLabel, gold: npcGold },
      ai: this.getNpcAiSummary?.(def.id, c.id) ?? null,
      offers,
      buyOffers,
      shortages: this.getNpcShortages?.(def.id) ?? [],
      contractData,
      aidTask: pendingAid ? { id: pendingAid.id, title: pendingAid.title, need: pendingAid.need, canDeliver: this.has(c, pendingAid.need) } : null,
    });
  },

  npcOp(sess, m = {}) {
    if (m.op === 'sitBench') {
      const c = sess.c;
      const b = CHURCH_BENCHES.find(x => x.id === String(m.benchId ?? ''));
      if (!b || Math.hypot(c.x - b.x, c.z - b.z) > 4.2) fail('Acercate a un banco de la iglesia');
      if (sess.boatId || sess.mount) fail('Bajate primero para sentarte en el banco');
      c.x = b.x; c.z = b.z; c.y = height(b.x, b.z) + 0.14; c.yaw = b.yaw; c.vy = 0; c.ground = true;
      sess.anim = 11;
      this.store.save('characters', c);
      this.send(sess, { t: 'sitBench', x: c.x, y: c.y, z: c.z, yaw: b.yaw });
      this.note(sess, 'Te sentaste en un banco de la iglesia');
      return;
    }

    const npcId = String(m.id ?? '');
    const def = CITY_NPC_BY_ID[npcId];
    const rt = this.npcRuntime?.get(npcId);
    if (!def || !rt) fail('Habitante inválido');

    if (m.op === 'open') {
      return this.sendNpcPanel(sess, npcId);
    }

    if (['acceptContract', 'rejectContract', 'negotiateContract', 'completeContract'].includes(m.op)) {
      const c = sess.c;
      if (!NPC_MERCHANT_IDS.includes(npcId)) fail('Este habitante no ofrece encargos de taller');
      if (Math.hypot(c.x - rt.x, c.z - rt.z) > 6.5) fail('Acercate al habitante para gestionar el encargo');
      this.refreshNpcContract(npcId);
      const contractId = String(m.contractId ?? '');
      let result;
      if (m.op === 'acceptContract') result = this.acceptNpcContract(sess, npcId, contractId);
      else if (m.op === 'rejectContract') result = this.rejectNpcContract(sess, npcId, contractId);
      else if (m.op === 'negotiateContract') result = this.negotiateNpcContract(sess, npcId, contractId, m.requestQty);
      else {
        const opId = String(m.opId ?? `npc_contract_complete_${contractId}`);
        const wrapped = this.withIdempotency(c.id, `npc_contract_complete:${npcId}`, opId, () => this.completeNpcContract(sess, npcId, contractId));
        result = wrapped.result;
        if (!wrapped.replayed) {
          this.invChanged(c);
          this.recordNpcInteractionEvent?.(npcId, c, {
            kind: 'trade',
            summary: `${c.name} completó un encargo de materiales con ${def.name}`,
            importance: 3,
            trustDelta: 5,
            tradeDelta: 1,
            worldSummary: `${c.name} completó un encargo económico de ${def.name} mediante trueque de objetos`,
          });
        }
      }
      this.note(sess, result.message);
      this.status(sess);
      return this.sendNpcPanel(sess, npcId);
    }

    if (m.op === 'ringBell' && def.isPriest) {
      const c = sess.c;
      if (Math.hypot(c.x - rt.x, c.z - rt.z) > 9.0) fail('Acercate a la iglesia para tocar la campana');
      if (!this.cooldown(sess, 'churchBell', 25)) fail('La campana acaba de sonar, esperá un momento');
      this.broadcast({ t: 'bell', tolls: 3, reason: `${c.name} hizo repicar la campana de la iglesia`, pos: CHURCH_BELL_POS });
      this.note(sess, 'La campana de la iglesia resuena sobre toda la ciudad');
      return;
    }

    if (m.op === 'acceptTask' && def.isPriest) {
      const c = sess.c;
      if (Math.hypot(c.x - rt.x, c.z - rt.z) > 6.5) fail('Acercate al sacerdote');
      const task = PRIEST_TASK_BY_ID[String(m.taskId ?? '')];
      if (!task) fail('Encargo inválido');
      const stateMap = this.ensureChurchState(c);
      const cur = stateMap[task.id];
      if (cur?.status === 'active' || cur?.status === 'delivered') fail('Ya tenés este encargo activo');
      if (cur?.status === 'done' && (this.time - (cur.at ?? 0)) < task.cooldown) fail('Este encargo ya se completó hace poco');
      stateMap[task.id] = { status: 'active', at: this.time };
      this.store.save('characters', c);
      this.note(sess, `Encargo aceptado: ${task.title}`);
      return this.sendNpcPanel(sess, npcId);
    }

    if (m.op === 'deliverAid') {
      const c = sess.c;
      if (Math.hypot(c.x - rt.x, c.z - rt.z) > 6.5) fail('Acercate un poco más');
      const task = PRIEST_TASK_BY_ID[String(m.taskId ?? '')];
      if (!task || task.deliverTo !== npcId) fail('Esta entrega no corresponde a este habitante');
      const stateMap = this.ensureChurchState(c);
      if (stateMap[task.id]?.status !== 'active') fail('No tenés este encargo activo');
      this.take(c, task.need);
      stateMap[task.id] = { status: 'delivered', at: this.time };
      this.store.save('characters', c);
      this.recordNpcInteractionEvent?.(npcId, c, {
        kind: 'favor',
        summary: `${c.name} trajo provisiones solidarias para los vecinos (${task.title})`,
        importance: 4,
        trustDelta: 8,
        favorDelta: 1,
        worldSummary: `${c.name} entregó provisiones a ${def.name} por encargo de la parroquia`,
      });
      this.note(sess, `Entregaste las provisiones a ${def.name}. Volvé con Padre Anselmo para recibir tu recompensa.`);
      return this.sendNpcPanel(sess, npcId);
    }

    if (m.op === 'completeTask' && def.isPriest) {
      const c = sess.c;
      if (Math.hypot(c.x - rt.x, c.z - rt.z) > 6.5) fail('Acercate al sacerdote');
      const task = PRIEST_TASK_BY_ID[String(m.taskId ?? '')];
      if (!task) fail('Encargo inválido');
      const stateMap = this.ensureChurchState(c);
      const cur = stateMap[task.id];
      // Verificar el peso ANTES de consumir materiales: si no entra la recompensa no se pierde nada
      if (task.reward.items) this.room(c, task.reward.items, task.deliverTo ? {} : task.need);
      if (task.deliverTo) {
        if (cur?.status !== 'delivered') fail(`Primero entregá las provisiones a ${CITY_NPC_BY_ID[task.deliverTo]?.name}`);
      } else {
        if (cur?.status !== 'active') fail('Aceptá primero este encargo');
        this.take(c, task.need);
      }
      const rw = task.reward;
      if (rw.items) {
        this.give(c, rw.items, {
          originKind: 'parish_reward',
          actorKind: 'npc',
          actorId: 'npc_sacerdote',
          actorName: 'Padre Anselmo',
          note: `Recompensa parroquial: ${task.title}`,
        });
      }
      let paidGold = 0;
      if (rw.gold) {
        paidGold = this.payFromParishFund ? this.payFromParishFund(c, rw.gold, `Encargo parroquial: ${task.title}`) : 0;
      }
      c.churchRep = (c.churchRep ?? 0) + (rw.rep ?? 1);
      stateMap[task.id] = { status: 'done', at: this.time };
      this.grantXp(c, 35, 'parroquia', 'church');
      this.invChanged(c);
      this.status(sess);
      if (task.ringsBell) {
        this.broadcast({ t: 'bell', tolls: 3, reason: `${c.name} reparó la campana de la ciudad`, pos: CHURCH_BELL_POS });
      }
      this.recordNpcInteractionEvent?.(npcId, c, {
        kind: 'favor',
        summary: `${c.name} ayudó a la parroquia completando «${task.title}»`,
        importance: 4,
        trustDelta: 10,
        favorDelta: 1,
        worldSummary: `${c.name} colaboró con Padre Anselmo completando «${task.title}»`,
      });
      const goldMsg = paidGold > 0 ? `+${paidGold} oro y ` : '(Tesoro parroquial sin fondos de oro, ';
      this.note(sess, `Completaste «${task.title}»: ${goldMsg}reconocimiento en la ciudad (${churchRankTitle(c.churchRep)})${paidGold === 0 && rw.gold ? ')' : ''}`);
      return this.sendNpcPanel(sess, npcId);
    }

    if (m.op === 'sell') {
      return this.npcSellToMerchant(sess, npcId, m);
    }

    if (m.op === 'buy') {
      const item = String(m.item ?? '');
      const qty = Number(m.qty ?? 1);
      if (!Number.isInteger(qty) || qty < 1 || qty > 50) fail('Cantidad inválida (1 a 50)');
      const offer = def.stock.find(s => s.item === item);
      if (!offer || !ITEMS[item]) fail('Este comerciante no vende ese producto');

      const runBuy = opId => withResourceLock(`npc:${npcId}`, () => {
        const c = sess.c;
        if (Math.hypot(c.x - rt.x, c.z - rt.z) > 6.5) fail('Estás demasiado lejos del comerciante');
        const saved = this.store.npcs.get(npcId);
        const stockQty = saved?.stock?.[item] ?? 0;
        const avail = Math.max(0, stockQty - (this.getNpcReservedContractStock?.(npcId, item) ?? 0));
        if (avail < qty) fail(avail === 0 ? 'Sin existencias por ahora, volvé más tarde' : `Solo quedan ${avail} unidades disponibles`);
        const unitPrice = this.getNpcSellPrice?.(npcId, item) ?? offer.price;
        const total = unitPrice * qty;
        if (c.coins < total) fail(`Necesitás ${total} monedas de oro (tenés ${c.coins})`);
        this.room(c, { [item]: qty });

        runAtomic(this.store.db, () => {
          this.ledgerSpend?.(c, total, npcLedgerAcct(npcId), 'npc_purchase', `Compra a ${def.name} (${def.role}): ${qty}× ${ITEMS[item].n}`, opId);
          this.provTransfer?.('npc', npcId, 'player', c.id, { [item]: qty }, {
            eventType: 'bought_from_npc',
            goldAmount: total,
            note: `Comprado a ${def.name} (${def.role}) a ${unitPrice} oro c/u`,
          });
        });

        saved.stock[item] = stockQty - qty;
        if (saved.stock[item] <= 0) delete saved.stock[item];
        c.coins -= total;
        this.store.save('npcs', saved);
        this.store.save('characters', c);
        this.store.flush();
        this.recordGold?.(c, -total, `Compra a ${def.name} (${def.role}): ${qty}× ${ITEMS[item].n}`);
        this.give(c, { [item]: qty }, false);
        this.onTutorialItemGain?.(c, { [item]: qty });
        this.onTutorialTrade?.(c, 'buy');
        this.recordNpcInteractionEvent?.(npcId, c, {
          kind: 'trade',
          summary: `${c.name} compró ${qty}× ${ITEMS[item].n} por ${total} oro`,
          importance: total >= 30 ? 3 : 2,
          trustDelta: total >= 30 ? 4 : 2,
          tradeDelta: 1,
          goldSpent: total,
          worldSummary: total >= 50 ? `${c.name} hizo una compra importante (${qty}× ${ITEMS[item].n}) en el puesto de ${def.name}` : '',
        });
        return { ok: true, item, qty, unitPrice, total };
      });

      const c = sess.c;
      const saved = this.store.npcs.get(npcId);
      const before = {
        character: structuredClone(c),
        npc: saved ? structuredClone(saved) : null,
        dirty: new Map(this.store.dirty),
      };
      let wrapped;
      try {
        wrapped = this.withIdempotency(sess.c.id, `npc_buy:${npcId}`, m.opId, opId => runBuy(opId));
      } catch (error) {
        restoreObject(c, before.character);
        this.store.characters.set(c.id, c);
        if (saved && before.npc) {
          restoreObject(saved, before.npc);
          this.store.npcs.set(npcId, saved);
        }
        this.store.dirty.clear();
        for (const [key, value] of before.dirty) this.store.dirty.set(key, value);
        throw error;
      }
      if (!wrapped.replayed) {
        this.status(sess);
        this.note(sess, `Compraste ${qty}× ${ITEMS[item].n} a ${def.name} por ${wrapped.result.total} oro`);
        this.sendNpcPanel(sess, npcId);
      }
      return wrapped.result;
    }
  },
};
