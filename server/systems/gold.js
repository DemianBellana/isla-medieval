// Economía autoritativa del oro: fundición con tiempo, acuñación con molde, libro contable,
// oro en cofres, gastos/servicios de oro, robos con testigos/recompensa y guardia de la plaza.
import { SPAWN, height } from '../../shared/world.js';
import { ITEMS, PIECES, levelOf } from '../../shared/data.js';
import {
  SMELT_FUEL, SMELT_MAX_FUEL, SMELT_RECIPES, MINT_RULES, GOLD_SINKS,
  REINFORCE_COST, THEFT_RULES, smeltDuration,
} from '../../shared/gold.js';

const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const fail = msg => { throw new Error(msg); };

export const goldSystem = {
  // ---------- Libro contable y oro guardado ----------
  recordGold(c, delta, reason) {
    if (!delta) return;
    c.ledger ??= [];
    c.ledger.unshift({ at: Math.round(this.time), delta, bal: c.coins, reason });
    if (c.ledger.length > 40) c.ledger.length = 40;
    this.store.save('characters', c);
    const s = this.online.get(c.id);
    if (s) this.send(s, { t: 'gold', delta, bal: c.coins, reason });
  },

  storedGoldOf(charId) {
    let sum = 0;
    for (const s of this.store.structures.values()) if (s.owner === charId && s.gold > 0) sum += s.gold;
    return sum;
  },

  // ---------- Cupo horario de acuñación por cuenta (anti-bot / anti-inflación) ----------
  mintCapLeft(c) {
    let used = 0;
    for (const ch of this.charactersOf(c.account)) {
      ch.mintLog = (ch.mintLog ?? []).filter(([at]) => this.time - at < 3600);
      for (const [, n] of ch.mintLog) used += n;
    }
    return Math.max(0, MINT_RULES.hourlyCap - used);
  },
  recordMintQuota(c, coins) {
    c.mintLog ??= [];
    c.mintLog.push([this.time, coins]);
    this.store.save('characters', c);
  },

  // ---------- Horno de fundición (horno) ----------
  ensureSmelt(s) {
    if (s.type !== 'horno') return null;
    s.smelt ??= { fuel: 0, job: null, out: {} };
    return s.smelt;
  },
  sendSmeltPanel(sess, s) {
    this.send(sess, { t: 'panel', kind: 'horno', s: this.publicStruct(s), smelt: this.ensureSmelt(s) });
  },
  smeltOp(sess, m = {}) {
    const c = sess.c, s = this.struct(c, m.id, 4.5);
    if (s.type !== 'horno') fail('Esto no es un horno de fundición');
    if (!this.canUse(c, s)) fail(`Propiedad de ${s.ownerName}`);
    const sm = this.ensureSmelt(s);

    if (m.op === 'open') return this.sendSmeltPanel(sess, s);

    if (m.op === 'fuel') {
      const k = typeof m.item === 'string' && Object.hasOwn(SMELT_FUEL, m.item) ? m.item : fail('Combustible inválido');
      const reqQty = Number(m.qty ?? 1);
      if (!Number.isInteger(reqQty) || reqQty < 1 || reqQty > 50) fail('Cantidad inválida (1 a 50)');
      if (sm.fuel >= SMELT_MAX_FUEL) fail('El horno ya tiene el máximo de combustible');
      const needUnits = Math.max(1, Math.ceil((SMELT_MAX_FUEL - sm.fuel) / SMELT_FUEL[k]));
      const actualQty = Math.min(reqQty, needUnits, c.inv[k] ?? 0);
      if (actualQty < 1) fail('No tenés ese combustible');
      this.take(c, { [k]: actualQty });
      sm.fuel = Math.min(SMELT_MAX_FUEL, sm.fuel + SMELT_FUEL[k] * actualQty);
      this.structChanged(s);
      return this.sendSmeltPanel(sess, s);
    }

    if (m.op === 'start') {
      const qty = Number(m.qty ?? 1);
      if (!Number.isInteger(qty) || qty < 1 || qty > 50) fail('Cantidad inválida (1 a 50)');
      const runStart = () => {
        if (sm.job) fail('El horno ya está fundiendo una carga');
        const rKey = typeof m.recipe === 'string' && Object.hasOwn(SMELT_RECIPES, m.recipe) ? m.recipe : fail('Receta de fundición inválida');
        const rec = SMELT_RECIPES[rKey];
        const dur = smeltDuration(rec.secs, levelOf(c.xp.fundicion));
        const totalFuel = dur * qty;
        const maxByFuel = Math.floor(sm.fuel / dur);
        if (sm.fuel < totalFuel) {
          fail(maxByFuel > 0
            ? `Combustible insuficiente: alcanza para fundir ${maxByFuel} como máximo (${Math.floor(sm.fuel)} s)`
            : `Necesitás al menos ${dur} s de combustible (tenés ${Math.floor(sm.fuel)} s)`);
        }
        const totalIn = {};
        for (const [k, per] of Object.entries(rec.in)) totalIn[k] = per * qty;
        const consumedOre = this.take(c, totalIn, { note: `Fundición de ${qty}× ${ITEMS[rec.out].n}` });
        sm.job = {
          recipe: rKey, out: rec.out, dur, left: dur,
          batchTotal: qty, batchLeft: qty,
          owner: c.id, ownerName: c.name, xp: rec.xp, lineage: consumedOre,
        };
        this.structChanged(s);
        this.note(sess, qty > 1 ? `Fundición iniciada: ${qty}× ${ITEMS[rec.out].n} (${totalFuel} s)` : `Fundición iniciada: ${ITEMS[rec.out].n} (${dur} s)`);
        return { ok: true, qty };
      };
      if (m.opId) {
        const wrapped = this.withIdempotency(c.id, `smelt_start:${s.id}`, m.opId, () => runStart());
        if (wrapped?.replayed) return this.sendSmeltPanel(sess, s);
      } else {
        runStart();
      }
      return this.sendSmeltPanel(sess, s);
    }

    if (m.op === 'collect') {
      const out = sm.out ?? {};
      if (!Object.keys(out).length) fail('No hay lingotes listos para retirar');
      this.room(c, out);
      this.provTransfer('furnace', s.id, 'player', c.id, out, { eventType: 'smelt_collect', note: 'Retirado del horno de fundición' });
      sm.out = {};
      this.structChanged(s);
      this.give(c, out, false);
      const summary = Object.entries(out).map(([k, q]) => `${q} ${ITEMS[k].n}`).join(', ');
      this.note(sess, `Retiraste del horno: ${summary}`);
      return this.sendSmeltPanel(sess, s);
    }

    fail('Acción de horno inválida');
  },

  // ---------- Prensa de acuñación (acunadora) ----------
  ensureMint(s) {
    if (s.type !== 'acunadora') return null;
    s.mint ??= { job: null, coins: 0 };
    return s.mint;
  },
  sendMintPanel(sess, s) {
    this.send(sess, { t: 'panel', kind: 'acunadora', s: this.publicStruct(s), mint: this.ensureMint(s), capLeft: this.mintCapLeft(sess.c) });
  },
  mintOp(sess, m = {}) {
    const c = sess.c, s = this.struct(c, m.id, 4.5);
    if (s.type !== 'acunadora') fail('Esto no es una prensa de acuñación');
    if (!this.canUse(c, s)) fail(`Propiedad de ${s.ownerName}`);
    const mt = this.ensureMint(s);

    if (m.op === 'open') return this.sendMintPanel(sess, s);

    if (m.op === 'start') {
      if (mt.job) fail('La prensa ya está acuñando monedas');
      if (levelOf(c.xp[MINT_RULES.reqProf]) < MINT_RULES.reqLvl) fail(`Necesitás Herrería nivel ${MINT_RULES.reqLvl} para acuñar oro`);
      if (!(c.inv[MINT_RULES.mold] > 0)) fail('Necesitás un Molde de monedas en tu inventario');
      if (!(c.inv[MINT_RULES.ingot] > 0)) fail('Necesitás 1 Lingote de oro para acuñar');
      if (this.mintCapLeft(c) < MINT_RULES.netCoins) fail(`Llegaste al límite de ${MINT_RULES.hourlyCap} monedas acuñadas por hora`);
      this.take(c, { [MINT_RULES.ingot]: 1 });
      this.consumeToolDurability(c, MINT_RULES.mold);
      this.recordMintQuota(c, MINT_RULES.netCoins);
      mt.job = { dur: MINT_RULES.secs, left: MINT_RULES.secs, owner: c.id, coins: MINT_RULES.netCoins };
      this.structChanged(s);
      this.note(sess, `Acuñando ${MINT_RULES.netCoins} monedas de oro (tasa: ${MINT_RULES.feeCoins} oro · ${MINT_RULES.secs} s)`);
      return this.sendMintPanel(sess, s);
    }

    if (m.op === 'collect') {
      const amt = mt.coins ?? 0;
      if (amt <= 0) fail('No hay monedas acuñadas para retirar');
      mt.coins = 0;
      c.coins += amt;
      this.postGoldEntry?.({
        opId: m.opId ?? null,
        txType: 'mint_collect',
        debitAcct: `struct:mint:${s.id}`,
        creditAcct: `player:${c.id}`,
        amount: amt,
        category: 'mint_collect',
        reason: 'Retiro de monedas acuñadas en prensa',
      });
      this.structChanged(s);
      this.recordGold(c, amt, 'Acuñación de lingote de oro');
      this.addXp(c, 'herreria', 4);
      this.grantXp(c, 22, 'acuñación de oro', 'mint');
      this.invChanged(c);
      return this.sendMintPanel(sess, s);
    }

    fail('Acción de prensa inválida');
  },

  // ---------- Bucle de fundición y acuñación ----------
  tickGold(dt) {
    for (const s of this.store.structures.values()) {
      if (s.type === 'horno' && s.smelt?.job) {
        const sm = s.smelt, job = sm.job;
        const burn = Math.min(dt, job.left, sm.fuel);
        if (burn > 0) {
          sm.fuel = Math.max(0, sm.fuel - burn);
          job.left = Math.max(0, job.left - burn);
        }
        if (job.left <= 0) {
          sm.out ??= {};
          sm.out[job.out] = (sm.out[job.out] ?? 0) + 1;
          const owner = this.store.characters.get(job.owner);
          this.provMint('furnace', s.id, job.out, 1, {
            originKind: 'smelt',
            actorKind: 'player',
            actorId: job.owner,
            actorName: owner?.name ?? job.ownerName ?? 'Fundidor',
            crafterKind: 'player',
            crafterId: job.owner,
            crafterName: owner?.name ?? job.ownerName ?? 'Fundidor',
            lineage: job.lineage ?? [],
            meta: { recipe: job.recipe, station: 'horno' },
            note: `Fundido por ${owner?.name ?? job.ownerName ?? 'Fundidor'}`,
          });
          if (owner) {
            this.addXp(owner, 'fundicion', job.xp ?? 6);
            this.grantXp(owner, 18, 'fundición', 'smelt');
            const os = this.online.get(owner.id);
            if (os) this.note(os, `🔥 Horno listo: +1 ${ITEMS[job.out].n}`);
          }
          const rem = (job.batchLeft ?? 1) - 1;
          if (rem > 0) {
            job.batchLeft = rem;
            job.left = job.dur;
          } else {
            sm.job = null;
          }
          this.structChanged(s);
        } else {
          this.store.save('structures', s);
        }
      } else if (s.type === 'acunadora' && s.mint?.job) {
        const mt = s.mint, job = mt.job;
        job.left = Math.max(0, job.left - dt);
        if (job.left <= 0) {
          mt.coins = (mt.coins ?? 0) + job.coins;
          this.postGoldEntry?.({
            txType: 'mint',
            debitAcct: 'mint:gold',
            creditAcct: `struct:mint:${s.id}`,
            amount: job.coins,
            category: 'mint',
            reason: `Acuñación legítima de lingote de oro (neto ${job.coins})`,
            meta: { structId: s.id, owner: job.owner },
          });
          const os = this.online.get(job.owner);
          if (os) this.note(os, `🪙 Prensa lista: ${job.coins} monedas de oro para retirar`);
          mt.job = null;
          this.structChanged(s);
        } else {
          this.store.save('structures', s);
        }
      }
    }
  },

  // ---------- Oro en cofres, gastos (sinks) e historial ----------
  goldOp(sess, m = {}) {
    const c = sess.c;

    if (m.op === 'chestDeposit' || m.op === 'chestWithdraw') {
      const s = this.struct(c, m.id, 4.5);
      if (!PIECES[s.type]?.store) fail('Esta estructura no guarda oro');
      if (!this.canOpenStruct(c, s)) fail('Cofre cerrado con llave');
      const amt = Number(m.amount);
      if (!Number.isInteger(amt) || amt <= 0 || amt > 1e6) fail('Cantidad de oro inválida');
      s.gold ??= 0;
      if (m.op === 'chestDeposit') {
        if (c.coins < amt) fail('No tenés tantas monedas de oro');
        c.coins -= amt;
        s.gold += amt;
        this.postGoldEntry?.({ opId: m.opId ?? null, txType: 'chest_deposit', debitAcct: `player:${c.id}`, creditAcct: `struct:chest:${s.id}`, amount: amt, category: 'chest_deposit', reason: `Depósito en ${PIECES[s.type].n}` });
        this.recordGold(c, -amt, `Depósito en ${PIECES[s.type].n}`);
      } else {
        if (s.gold < amt) fail('No hay tanto oro en este cofre');
        s.gold -= amt;
        c.coins += amt;
        this.postGoldEntry?.({ opId: m.opId ?? null, txType: 'chest_withdraw', debitAcct: `struct:chest:${s.id}`, creditAcct: `player:${c.id}`, amount: amt, category: 'chest_withdraw', reason: `Retiro de ${PIECES[s.type].n}` });
        this.recordGold(c, amt, `Retiro de ${PIECES[s.type].n}`);
      }
      this.structChanged(s);
      this.invChanged(c);
      return this.send(sess, { t: 'panel', kind: 'cofre', s: this.publicStruct(s), inv: s.inv, gold: s.gold, cap: PIECES[s.type].capacity });
    }

    if (m.op === 'service') {
      const kind = typeof m.kind === 'string' && Object.hasOwn(GOLD_SINKS, m.kind) ? m.kind : fail('Servicio inválido');
      const def = GOLD_SINKS[kind];
      if (c.coins < def.cost) fail(`Necesitás ${def.cost} monedas de oro`);
      if (kind === 'terreno') {
        if ((c.deeds ?? 0) >= def.max) fail(`Ya tenés el máximo de ${def.max} escrituras de terreno`);
        c.coins -= def.cost;
        c.deeds = (c.deeds ?? 0) + 1;
        this.ledgerSpend?.(c, def.cost, 'sink:destroyed', 'service_deed', 'Escritura de terreno', m.opId ?? null);
        this.recordGold(c, -def.cost, 'Escritura de terreno');
        this.invChanged(c);
        return this.note(sess, `📜 Escritura adquirida: tu dominio es ahora de ${8 + c.deeds * 4} m`);
      }
      if (kind === 'licencia_comercio') {
        if (c.hasPatent) fail('Ya tenés la Patente de mercader');
        c.coins -= def.cost;
        c.hasPatent = true;
        this.ledgerSpend?.(c, def.cost, 'sink:destroyed', 'service_patent', 'Patente de mercader', m.opId ?? null);
        this.recordGold(c, -def.cost, 'Patente de mercader');
        this.invChanged(c);
        return this.note(sess, '📜 Patente de mercader activa: -2% en tasas de mercado');
      }
      if (kind === 'viaje_plaza') {
        if ((c.bounty ?? 0) > 0) fail('La caravana no transporta buscados por la guardia');
        if (this.time - (c.lastHit ?? -99) < 15) fail('No podés contratar caravana en combate');
        if (sess.boatId || sess.mount) fail('Bajate primero de tu barco o montura');
        c.coins -= def.cost;
        c.x = SPAWN.x; c.z = SPAWN.z + 4; c.y = height(c.x, c.z); c.vy = 0;
        this.ledgerSpend?.(c, def.cost, 'sink:destroyed', 'service_caravan', 'Caravana a la Plaza Central', m.opId ?? null);
        this.recordGold(c, -def.cost, 'Caravana a la Plaza Central');
        this.invChanged(c);
        this.send(sess, { t: 'teleport', x: c.x, y: c.y, z: c.z });
        this.subscribe(sess);
        return this.note(sess, 'Llegaste en caravana a la Plaza Central');
      }
    }

    if (m.op === 'reinforce') {
      const s = this.struct(c, m.id, 5.0);
      this.ensureStructHp(s);
      if (s.owner !== c.id) fail('Solo el dueño puede reforzar esta estructura');
      if ((s.reinforce ?? 0) >= REINFORCE_COST.maxLevel) fail('Esta estructura ya alcanzó el refuerzo máximo');
      if (c.coins < REINFORCE_COST.gold) fail(`Necesitás ${REINFORCE_COST.gold} monedas de oro`);
      c.coins -= REINFORCE_COST.gold;
      s.reinforce = (s.reinforce ?? 0) + 1;
      const addHp = Math.round((PIECES[s.type]?.hp ?? 200) * REINFORCE_COST.hpMult);
      s.maxHp += addHp;
      s.hp += addHp;
      this.ledgerSpend?.(c, REINFORCE_COST.gold, 'sink:destroyed', 'service_reinforce', `Refuerzo de ${PIECES[s.type].n}`, m.opId ?? null);
      this.recordGold(c, -REINFORCE_COST.gold, `Refuerzo de ${PIECES[s.type].n}`);
      this.structChanged(s);
      this.invChanged(c);
      this.note(sess, `🛡 ${PIECES[s.type].n} reforzada (+${addHp} HP máx.)`);
      return this.send(sess, { t: 'panel', kind: 'estructura', s: this.publicStruct(s), canOpen: this.canOpenStruct(c, s), isOwner: true, isAlly: true });
    }

    if (m.op === 'payBounty') {
      const due = c.bounty ?? 0;
      if (due <= 0) fail('No tenés multas pendientes');
      if (c.coins < due) fail(`Necesitás ${due} monedas de oro para saldar tu multa`);
      c.coins -= due;
      c.bounty = 0;
      this.ledgerSpend?.(c, due, 'fund:city', 'fine_payment', 'Pago de multa a la guardia', m.opId ?? null);
      this.recordGold(c, -due, 'Pago de multa a la guardia');
      this.invChanged(c);
      return this.note(sess, '⚖ Multa pagada: quedaste limpio ante la guardia');
    }

    fail('Operación económica inválida');
  },

  // ---------- Robos con riesgo, testigos, recompensa y guardia ----------
  witnessesNear(thief, excludeIds = []) {
    const out = [];
    for (const o of this.online.values()) {
      if (o.c.id === thief.id || excludeIds.includes(o.c.id) || o.c.dead) continue;
      if (d2(o.c, thief) <= THEFT_RULES.witnessRange) out.push(o);
    }
    return out;
  },

  theftOp(sess, m = {}) {
    const c = sess.c;
    const sigLvl = levelOf(c.xp.sigilo);

    if (m.op === 'pickpocket') {
      if (!this.cooldown(sess, 'theft', THEFT_RULES.cooldownSelf)) fail('Esperá antes de volver a intentar robar');
      const tgtSess = m.targetId
        ? this.online.get(String(m.targetId))
        : [...this.online.values()].filter(o => o !== sess && !o.c.dead && d2(o.c, c) <= THEFT_RULES.range).sort((a, b) => d2(a.c, c) - d2(b.c, c))[0];
      if (!tgtSess || tgtSess === sess || tgtSess.c.dead) fail('No hay ningún jugador cerca para robar');
      const v = tgtSess.c;
      if (v.account === c.account) fail('No podés robar a personajes de tu misma cuenta');
      if (d2(c, v) > THEFT_RULES.range) fail('Estás demasiado lejos de tu objetivo');
      if (this.time - (v.robbedAt ?? -999) < THEFT_RULES.cooldownVictim) fail('Ese jugador está en alerta tras un robo reciente');

      const inPlaza = d2(c, SPAWN) < SPAWN.r;
      const crouching = sess.anim === 3 || sess.anim === 8;
      // Detectar si el ladrón está a espaldas de la víctima
      const vFx = -Math.sin(v.yaw), vFz = -Math.cos(v.yaw);
      const dx = c.x - v.x, dz = c.z - v.z, len = Math.max(0.01, Math.hypot(dx, dz));
      const behind = (dx * vFx + dz * vFz) / len < -0.25;
      const chance = Math.max(0.10, Math.min(0.78, 0.36 + sigLvl * 0.05 + (crouching ? 0.15 : 0) + (behind ? 0.18 : 0) - (inPlaza ? 0.25 : 0)));
      const roll = sess._testRoll != null ? sess._testRoll : Math.random();
      const witnesses = this.witnessesNear(c, [v.id]);

      v.robbedAt = this.time;
      if (roll < chance) {
        let stolenTxt = '';
        if (v.coins > 0) {
          const amt = Math.min(THEFT_RULES.maxGoldFlat, Math.max(1, Math.floor(v.coins * THEFT_RULES.maxGoldPct)));
          v.coins -= amt;
          c.coins += amt;
          this.ledgerPlayerTransfer?.(v, c, amt, 'theft', `Hurto de ${c.name} a ${v.name}`);
          this.recordGold(c, amt, `Robo a ${v.name}`);
          this.recordGold(v, -amt, 'Hurto sufrido');
          stolenTxt = `${amt} monedas de oro`;
        } else {
          const eqSet = new Set(Object.values(this.ensureGear(v)).filter(Boolean));
          const pool = Object.keys(v.inv).filter(k => v.inv[k] > 0 && !eqSet.has(k));
          if (!pool.length) fail('Esa persona no lleva nada que puedas sustraer');
          const pick = pool[0];
          this.room(c, { [pick]: 1 });
          this.take(v, { [pick]: 1 }, false);
          this.provTransfer('player', v.id, 'player', c.id, { [pick]: 1 }, { eventType: 'theft', note: `Sustraído a ${v.name}` });
          this.give(c, { [pick]: 1 }, false);
          stolenTxt = `1 ${ITEMS[pick].n}`;
        }
        this.addXp(c, 'sigilo', 5);
        this.grantXp(c, 16, 'hurto', 'theft');
        this.invChanged(c);
        this.invChanged(v);
        if (witnesses.length || inPlaza) {
          c.bounty = (c.bounty ?? 0) + THEFT_RULES.bountySuccess;
          this.store.save('characters', c);
          this.invChanged(c);
          this.broadcast({ t: 'chat', from: '', text: `⚠ Testigos vieron a ${c.name} robando (recompensa: ${c.bounty} oro)` });
          this.note(sess, `Robaste ${stolenTxt}, ¡pero te vieron testigos! (+${THEFT_RULES.bountySuccess} multa)`);
        } else {
          this.note(sess, `Robaste sin ser visto: ${stolenTxt}`);
        }
        return;
      }

      // Falló: descubierto por la víctima y posibles testigos
      c.bounty = (c.bounty ?? 0) + THEFT_RULES.bountyFail;
      this.addXp(c, 'sigilo', 1);
      this.invChanged(c);
      this.note(tgtSess, `⚠ ¡Atrapaste a ${c.name} intentando robarte!`);
      this.note(sess, `¡Te descubrieron robando! Recompensa criminal: ${c.bounty} oro`);
      if (witnesses.length || inPlaza) {
        this.broadcast({ t: 'chat', from: '', text: `⚠ ¡${c.name} fue sorprendido intentando robar a ${v.name}!` });
      }
      return;
    }

    if (m.op === 'picklock') {
      if (!this.cooldown(sess, 'theft', 8)) fail('Esperá antes de volver a forzar la cerradura');
      const s = this.struct(c, m.id, 4.5);
      if (!s.lock) fail('Esta estructura no tiene cerradura');
      if (s.owner === c.id) fail('Es tu propia propiedad');
      const ownerChar = this.store.characters.get(s.owner);
      if (ownerChar?.account === c.account) fail('No podés forzar propiedades de tu propia cuenta');
      if (!(c.inv[THEFT_RULES.lockpickItem] > 0)) fail('Necesitás una Ganzúa en tu inventario');
      this.take(c, { [THEFT_RULES.lockpickItem]: 1 });

      const penalty = s.lock.tier === 'reforzada' ? 0.28 : s.lock.tier === 'hierro' ? 0.14 : 0;
      const chance = Math.max(0.08, Math.min(0.75, 0.24 + sigLvl * 0.06 - penalty));
      const roll = sess._testRoll != null ? sess._testRoll : Math.random();
      const witnesses = this.witnessesNear(c, []);

      if (roll < chance) {
        this.addXp(c, 'sigilo', 6);
        if (witnesses.length) {
          c.bounty = (c.bounty ?? 0) + THEFT_RULES.bountySuccess;
          this.invChanged(c);
          this.broadcast({ t: 'chat', from: '', text: `⚠ Testigos denunciaron a ${c.name} forzando una cerradura` });
        }
        if (PIECES[s.type]?.door) {
          s.open = !s.open;
          this.structChanged(s);
          return this.note(sess, '🔓 Forzaste la cerradura y abriste la puerta');
        }
        if (PIECES[s.type]?.store) {
          this.note(sess, '🔓 Forzaste el cofre en silencio');
          return this.send(sess, { t: 'panel', kind: 'cofre', s: this.publicStruct(s), inv: s.inv, gold: s.gold ?? 0, cap: PIECES[s.type].capacity });
        }
        return;
      }

      c.bounty = (c.bounty ?? 0) + THEFT_RULES.bountyLockpickFail;
      this.invChanged(c);
      const os = this.online.get(s.owner);
      if (os) this.note(os, `⚠ ¡${c.name} intentó forzar la cerradura de tu ${PIECES[s.type].n}!`);
      if (witnesses.length) this.broadcast({ t: 'chat', from: '', text: `⚠ Testigos vieron a ${c.name} intentando forzar una cerradura` });
      return this.note(sess, `Se rompió la ganzúa y te delataron (+${THEFT_RULES.bountyLockpickFail} multa)`);
    }

    fail('Acción de robo inválida');
  },

  // Guardia de la Plaza Central: cobra multas pendientes sin dañar al jugador.
  checkGuards(sess) {
    const c = sess.c;
    if (!c.bounty || c.bounty <= 0 || c.dead) return;
    if (d2(c, SPAWN) >= SPAWN.r) return;
    if (this.time - (sess.guardAt ?? -99) < 10) return;
    sess.guardAt = this.time;
    if (c.coins > 0) {
      const seized = Math.min(c.coins, c.bounty);
      c.coins -= seized;
      c.bounty -= seized;
      this.ledgerSpend?.(c, seized, 'fund:city', 'guard_seize', 'Multa cobrada por la Guardia de la Plaza');
      this.recordGold(c, -seized, 'Multa cobrada por la Guardia de la Plaza');
      this.invChanged(c);
      this.note(sess, `⚔ La Guardia te confiscó ${seized} oro${c.bounty > 0 ? ` (aún debés ${c.bounty} oro)` : ' y saldó tu deuda'}`);
      this.broadcast({ t: 'chat', from: '', text: `⚔ La Guardia interceptó a ${c.name} en la plaza y confiscó ${seized} oro` });
    } else {
      this.note(sess, `⚠ La Guardia de la Plaza te busca por una multa pendiente de ${c.bounty} oro; no te quitó vida.`);
    }
  },
};
