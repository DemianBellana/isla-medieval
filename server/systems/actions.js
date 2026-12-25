// Acciones de juego. Cada una valida distancia, permisos, materiales y cadencia en el servidor.
import { randomUUID } from 'node:crypto';
import { sanitizeLook } from '../../shared/look.js';
import { SPAWN, TOWN_R, WATER, WORLD_HALF, height, biome, sectorNodes, sectorOf, validateDockSpot, underFootprint } from '../../shared/world.js';
import { ITEMS, NODES, PIECES, RECIPES, ANIMALS, CROPS, levelOf, EQUIP_SLOT_IDS, itemEquipSlot, FIRE } from '../../shared/data.js';
import { withResourceLock } from '../storage/lock.js';

const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const fail = msg => { throw new Error(msg); };
const own = (table, k) => typeof k === 'string' && Object.hasOwn(table, k) ? table[k] : fail('Opción inválida');
export const count = q => Number.isInteger(q) && q > 0 && q <= 10000 ? q : fail('Cantidad inválida');

export const actions = {
  cooldown(sess, key, secs) {
    if ((sess.cool[key] ?? 0) > Date.now()) return false;
    sess.cool[key] = Date.now() + secs * 1000;
    return true;
  },
  canUse(c, s) { return s.owner === c.id || this.store.characters.get(s.owner)?.allowed.includes(c.id) || Boolean(this.canUseOnParcel?.(c, s.x, s.z)); },
  struct(c, id, range = 4.5) {
    const s = this.store.structures.get(String(id));
    if (!s || d2(s, c) > range) fail('Está demasiado lejos');
    return s;
  },

  gather(sess, { id }) {
    const c = sess.c;
    const [sx, sz] = String(id).split(',').map(Number);
    if (!Number.isInteger(sx) || !Number.isInteger(sz) || Math.abs(sx) > 20 || Math.abs(sz) > 20) return;
    const n = sectorNodes(sx, sz).find(n => n.id === id);
    if (!n || d2(n, c) > 3.2) fail('Está demasiado lejos');
    return withResourceLock(`node:${id}`, () => {
    if (this.gone.has(id)) fail('Recurso agotado');
    const existingState = this.store.nodes.get(id);
    if (existingState && existingState.left <= 0) { this.gone.add(id); fail('Recurso agotado'); }
    const def = NODES[n.type];
    if (n.type === 'rama_seca' && this.structuresNear(n.x, n.z).some(s => {
      const p = PIECES[s.type], turned = s.rot % 2;
      return underFootprint(n, s.x, s.z, turned ? p.hz : p.hx, turned ? p.hx : p.hz);
    })) fail('La rama quedó tapada por una construcción');
    const hasUsableEquip = c.equip && (c.inv[c.equip] ?? 0) > 0 && (c.dur?.[c.equip] == null || c.dur[c.equip] > 0);
    const tool = hasUsableEquip ? ITEMS[c.equip] : null;
    const good = tool && tool.tool === def.tool;
    const pickTier = good ? (tool.tier ?? 1) : 0;
    if (def.needTool && !good) fail(def.tool === 'arbol' ? 'Necesitás un hacha equipada para talar' : 'Necesitás un pico equipado');
    if (def.minTier && pickTier < def.minTier) fail(`Necesitás un pico nivel ${def.minTier} o superior para esta veta`);
    const cd = def.tool === 'roca' ? Math.max(0.55, 1.15 - pickTier * 0.12) : 0.7;
    if (!this.cooldown(sess, 'gather', cd)) return;
    if (c.energy < 4) fail('Sin energía suficiente, descansá');
    let got;
    if (def.goldVein) {
      // Veta aurífera: extracción realista y escasa, con 3 grados de pureza según bioma, pico y minería
      const minLvl = levelOf(c.xp.mineria);
      const b = biome(n.x, n.z);
      const richBonus = (b === 'cueva' ? 0.08 : b === 'nieve' ? 0.05 : 0) + (pickTier - 1) * 0.05 + Math.min(0.15, (minLvl - 1) * 0.025);
      const roll = Math.random();
      const oreKey = roll < Math.min(0.32, 0.06 + richBonus * 0.65)
        ? 'mineral_oro_alto'
        : roll < Math.min(0.70, 0.30 + richBonus)
          ? 'mineral_oro_medio'
          : 'mineral_oro_bajo';
      const qty = (pickTier >= 4 && minLvl >= 4 && Math.random() < 0.25) ? 2 : 1;
      got = { [oreKey]: qty };
      if (Math.random() < 0.45) got.piedra = 1;
    } else if (n.type === 'plata' || n.type === 'cobre') {
      const bonusQty = (pickTier >= 3 && Math.random() < 0.35 + (pickTier - 3) * 0.18) ? 1 : 0;
      const mainKey = n.type === 'plata' ? 'mineral_plata' : 'mineral_cobre';
      got = { [mainKey]: 1 + bonusQty, piedra: 1 };
    } else {
      const mult = def.tool && good ? 2 + (tool.bonus ?? 0) : 1;
      got = Object.fromEntries(Object.entries(def.give).map(([k, q]) => [k, q * mult]));
      if (n.type === 'roca' && good && ['montana', 'nieve', 'cueva'].includes(biome(n.x, n.z)) && Math.random() < 0.12) {
        got.mineral_cobre = (got.mineral_cobre ?? 0) + 1;
      }
      if (def.seeds && Math.random() < (good ? 0.55 : 0.35)) got[Math.random() < 0.5 ? 'semilla_trigo' : 'semilla_zanahoria'] = 1;
    }
    this.room(c, got);
    c.energy = Math.max(0, c.energy - (def.goldVein ? 7 : 4));
    if (good && c.equip) this.consumeToolDurability(c, c.equip);
    const state = this.store.nodes.get(id) ?? { id, left: def.max };
    if (state.left <= 0) { this.gone.add(id); fail('Yacimiento agotado'); }
    state.left--;
    state.at = def.finite ? (this.time + def.regen) : (this.time + def.regen);
    state.finite = !!def.finite;
    this.store.save('nodes', state);
    if (state.left <= 0) { this.gone.add(id); this.broadcast({ t: 'node', id, gone: true }); }
    this.addXp(c, def.prof, def.goldVein ? 3 : n.type === 'plata' ? 2 : 1);
    this.grantXp(c, def.goldVein ? 20 : n.type === 'plata' ? 16 : n.type === 'hierro' ? 14 : 9, 'recolección', 'gather');
    this.give(c, got, {
      originKind: 'gather',
      actorKind: 'player',
      actorId: c.id,
      actorName: c.name,
      biome: biome(n.x, n.z),
      note: `Recolectado (${n.type})`,
    });
    this.onTutorialGather?.(c, got);
    this.status(sess);
    const isGround = n.type === 'piedrita' || n.type === 'rama_seca';
    const isPlant = n.type === 'arbusto' || n.type === 'hierba' || n.type === 'frutal';
    const kind = n.type === 'arbol' ? (good ? 'chop' : 'gather_manual')
      : (def.tool === 'roca') ? (good ? 'mine' : 'gather_manual')
      : isGround ? 'gather_ground'
      : isPlant ? 'gather_plant'
      : 'gather_manual';
    this.near(c.x, c.z, { t: 'swing', id: c.id, kind });
    this.note(sess, '+ ' + Object.entries(got).map(([k, q]) => `${q} ${ITEMS[k].n}`).join(', ') + (def.goldVein ? ` (reserva veta: ${state.left}/${def.max})` : ''));
    });
  },

  drink(sess, { fill }) {
    const c = sess.c;
    const wet = [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].some(([x, z]) => height(c.x + x, c.z + z) < WATER);
    const fountain = d2(c, SPAWN) < 5.5;
    if (!(wet && c.y < 3.0) && !fountain) fail('No hay agua cerca');
    if (fill) {
      const hbIdx = Array.isArray(c.hotbar) ? c.hotbar.indexOf('cantimplora') : -1;
      const usedCanteen = this.take(c, { cantimplora: 1 }, { note: 'Llenado de cantimplora' });
      this.give(c, { agua: 1 }, {
        originKind: 'gather',
        actorKind: 'player',
        actorId: c.id,
        actorName: c.name,
        lineage: usedCanteen,
        note: 'Agua fresca recolectada',
      });
      if (hbIdx >= 0 && !c.inv.cantimplora) { c.hotbar[hbIdx] = 'agua'; this.invChanged(c); }
      this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'use' });
      this.note(sess, 'Llenaste la cantimplora de agua');
      return;
    }
    if (!this.cooldown(sess, 'drink', 0.8)) return;
    c.thirst = Math.min(100, c.thirst + 20);
    this.store.save('characters', c);
    this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'use' });
    this.status(sess);
  },

  // apariencia: solo estética, sin efecto sobre atributos
  look(sess, { look }) {
    const c = sess.c;
    c.look = sanitizeLook({ ...sanitizeLook(look), sex: sanitizeLook(c.look).sex });
    this.store.save('characters', c);
    this.send(sess, this.self(c));
  },

  use(sess, { item }) {
    const c = sess.c, def = own(ITEMS, item);
    if (!c.inv[item]) fail('No tenés ese objeto');
    if (item === 'cantimplora') return this.drink(sess, { fill: true });
    if (def.deploy === 'boat') return this.deployBoat(sess, def.boatType);
    if (def.deploy === 'cart') return this.deployCart(sess);
    const slot = itemEquipSlot(item);
    if (slot) {
      const g = this.ensureGear(c);
      if (g[slot] !== item) this.checkEquip(c, item);
      g[slot] = g[slot] === item ? null : item;
      c.equip = g.mainHand || null;
      c.armor = g.chest || null;
      this.onTutorialEquip?.(c);
      this.invChanged(c);
      this.status(sess);
      return;
    }
    if (!def.food && !def.water && !def.heal && !def.buff) fail('Eso no se puede usar así');
    if (!this.cooldown(sess, 'eat', 0.8)) return;
    const hbIdx = (def.returns && Array.isArray(c.hotbar)) ? c.hotbar.indexOf(item) : -1;
    const consumedUse = this.take(c, { [item]: 1 }, { note: `Consumido: ${def.n}` });
    this.applyFoodBuff(c, item);
    const v = this.maxVitals(c);
    c.hunger = Math.min(100, c.hunger + (def.food ?? 0));
    c.thirst = Math.min(100, c.thirst + (def.water ?? 0));
    c.hp = Math.min(v.maxHp, c.hp + (def.heal ?? 0));
    if (def.buff?.energy) c.energy = Math.min(v.maxEnergy, c.energy + Math.round(def.buff.energy * 0.5));
    if (def.hurt) c.sick = { type: 'indigestion', left: 120 };
    else if (def.heal) c.sick = null;
    if (def.returns) {
      this.give(c, { [def.returns]: 1 }, {
        originKind: 'craft',
        actorKind: 'player',
        actorId: c.id,
        actorName: c.name,
        lineage: consumedUse,
        note: 'Recipiente vaciado tras beber',
      });
      if (hbIdx >= 0 && !c.inv[item]) { c.hotbar[hbIdx] = def.returns; this.invChanged(c); }
    }
    if (def.hurt) this.damage(c, def.hurt, 'comer alimento crudo', true);
    this.onTutorialEat?.(c, item, def);
    this.store.save('characters', c);
    this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'use' });
    this.status(sess);
  },

  equipOp(sess, m = {}) {
    const c = sess.c;
    const g = this.ensureGear(c);
    const slots = c.invSlots;
    const setGridIdx = (itemId, idx) => {
      if (!Number.isInteger(idx) || idx < 0 || idx > 71) return;
      const occupant = Object.keys(slots).find(k => k !== itemId && slots[k] === idx && c.inv[k]);
      const prevIdx = slots[itemId];
      slots[itemId] = idx;
      if (occupant) {
        if (Number.isInteger(prevIdx)) slots[occupant] = prevIdx;
        else delete slots[occupant];
      }
    };

    if (m.op === 'equip') {
      const item = typeof m.item === 'string' ? m.item : fail('Objeto inválido');
      const def = own(ITEMS, item);
      if (!c.inv[item]) fail('No tenés ese objeto en tu inventario');
      const expected = itemEquipSlot(item);
      if (!expected) fail(`${def.n} no se puede equipar`);
      const target = typeof m.slot === 'string' && EQUIP_SLOT_IDS.includes(m.slot) ? m.slot : expected;
      if (target !== expected) fail(`${def.n} no encaja en ese casillero`);
      this.checkEquip(c, item);
      const prev = g[target];
      g[target] = item;
      c.equip = g.mainHand || null;
      c.armor = g.chest || null;
      if (prev && prev !== item && Number.isInteger(m.fromIdx) && m.fromIdx >= 0 && m.fromIdx <= 71) {
        slots[prev] = m.fromIdx;
      }
      if ((c.inv[item] ?? 0) <= 1) delete slots[item];
      this.onTutorialEquip?.(c);
      this.invChanged(c);
      this.status(sess);
      return;
    }

    if (m.op === 'unequip') {
      const slot = typeof m.slot === 'string' && EQUIP_SLOT_IDS.includes(m.slot) ? m.slot : fail('Casillero inválido');
      const cur = g[slot];
      if (!cur) return;
      // Si se soltó sobre un objeto del inventario compatible con el mismo casillero, intercambiar
      const swapItem = typeof m.swapItem === 'string' && c.inv[m.swapItem] && itemEquipSlot(m.swapItem) === slot ? m.swapItem : null;
      if (swapItem && swapItem !== cur) {
        this.checkEquip(c, swapItem);
        const swapIdx = slots[swapItem];
        g[slot] = swapItem;
        if (Number.isInteger(swapIdx)) slots[cur] = swapIdx;
        if ((c.inv[swapItem] ?? 0) <= 1) delete slots[swapItem];
      } else {
        g[slot] = null;
        if (Number.isInteger(m.toIdx) && m.toIdx >= 0 && m.toIdx <= 71) setGridIdx(cur, m.toIdx);
      }
      c.equip = g.mainHand || null;
      c.armor = g.chest || null;
      // Clamp vida/energía si bajaron los máximos
      const v = this.maxVitals(c);
      c.hp = Math.min(c.hp, v.maxHp);
      c.energy = Math.min(c.energy, v.maxEnergy);
      this.onTutorialEquip?.(c);
      this.invChanged(c);
      this.status(sess);
      return;
    }

    if (m.op === 'move') {
      const item = typeof m.item === 'string' ? m.item : fail('Objeto inválido');
      if (!c.inv[item]) fail('No tenés ese objeto');
      const toIdx = Number(m.toIdx);
      if (!Number.isInteger(toIdx) || toIdx < 0 || toIdx > 71) fail('Casillero inválido');
      setGridIdx(item, toIdx);
      this.invChanged(c);
      return;
    }

    const ensureHotbar = base => {
      if (!Array.isArray(c.hotbar)) {
        c.hotbar = Array.from({ length: 9 }, (_, i) => {
          const k = Array.isArray(base) ? base[i] : null;
          return (typeof k === 'string' && c.inv[k] && ITEMS[k]) ? k : null;
        });
      }
      return c.hotbar;
    };

    if (m.op === 'hotbarSet') {
      const idx = Number(m.slot);
      if (!Number.isInteger(idx) || idx < 0 || idx >= 9) fail('Ranura de barra rápida inválida');
      const item = typeof m.item === 'string' ? m.item : fail('Objeto inválido');
      own(ITEMS, item);
      if (!c.inv[item]) fail('No tenés ese objeto');
      const hb = ensureHotbar(m.base);
      const prevIdx = hb.indexOf(item);
      if (prevIdx >= 0 && prevIdx !== idx) hb[prevIdx] = hb[idx] ?? null;
      hb[idx] = item;
      this.invChanged(c);
      return;
    }

    if (m.op === 'hotbarSwap') {
      const a = Number(m.from), b = Number(m.to);
      if (!Number.isInteger(a) || a < 0 || a >= 9 || !Number.isInteger(b) || b < 0 || b >= 9) fail('Ranura inválida');
      const hb = ensureHotbar(m.base);
      const tmp = hb[a]; hb[a] = hb[b]; hb[b] = tmp;
      this.invChanged(c);
      return;
    }

    if (m.op === 'hotbarClear') {
      const idx = Number(m.slot);
      if (!Number.isInteger(idx) || idx < 0 || idx >= 9) fail('Ranura inválida');
      const hb = ensureHotbar(m.base);
      hb[idx] = null;
      this.invChanged(c);
      return;
    }

    fail('Operación de equipamiento inválida');
  },

  craft(sess, { recipe, qty = 1, opId = null }) {
    const c = sess.c, r = own(RECIPES, recipe);
    const n = Number(qty ?? 1);
    if (!Number.isInteger(n) || n < 1 || n > 50) fail('Cantidad inválida (1 a 50)');
    if (r.prof && c.profession !== r.prof) fail(`Solo alguien de ${r.prof} sabe fabricar esto. Comprale a otro jugador.`);
    if (r.lvl && levelOf(c.xp[r.prof]) < r.lvl) fail(`Necesitás nivel ${r.lvl} de ${r.prof}`);
    if (r.reqProf && r.reqLvl && levelOf(c.xp[r.reqProf]) < r.reqLvl) fail(`Receta bloqueada: necesitás nivel ${r.reqLvl} de ${r.reqProf} (tenés nivel ${levelOf(c.xp[r.reqProf])})`);
    let stationStruct = null;
    if (r.station) {
      stationStruct = this.structuresNear(c.x, c.z).find(s => s.type === r.station && (s.type !== 'fogata' || this.isLit(s)) && d2(s, c) < 4);
      if (!stationStruct) fail(r.station === 'fogata' ? 'Necesitás estar junto a una fogata encendida' : `Necesitás estar junto a: ${PIECES[r.station].n}`);
    }

    const runCraft = () => {
      // Validación de combustible en fogata al cocinar varias unidades (5 s por unidad)
      const COOK_FUEL_SECS = 5;
      if (r.station === 'fogata' && stationStruct) {
        const fLeft = Math.max(0, (stationStruct.fire?.end ?? 0) - this.time);
        const maxByFuel = Math.floor(fLeft / COOK_FUEL_SECS);
        if (n > 1 && fLeft < n * COOK_FUEL_SECS) {
          fail(maxByFuel > 0
            ? `Combustible insuficiente en la fogata: alcanza para ${maxByFuel} unidades como máximo`
            : 'Combustible insuficiente en la fogata para cocinar esa cantidad');
        }
      }
      // Calcular insumos totales y máximo por materiales si falta alguno
      const totalIn = {};
      let maxByMats = 50;
      for (const [k, perUnit] of Object.entries(r.in)) {
        const have = c.inv[k] ?? 0;
        maxByMats = Math.min(maxByMats, Math.floor(have / perUnit));
        totalIn[k] = perUnit * n;
      }
      if (maxByMats < n) {
        fail(maxByMats > 0
          ? `Te faltan materiales: solo podés fabricar hasta ${maxByMats}`
          : 'Te faltan materiales suficientes');
      }

      const out = { [recipe]: (r.out ?? 1) * n };
      if (r.also) for (const [k, v] of Object.entries(r.also)) out[k] = (out[k] ?? 0) + v * n;
      this.room(c, out, totalIn);

      const consumedCraft = this.take(c, totalIn, { note: `Usado para fabricar ${n}× ${ITEMS[recipe].n}` });
      for (const k of Object.keys(r.in)) if (!c.inv[k] && c.dur) delete c.dur[k];

      // Consumir combustible proporcional de la fogata al cocinar
      if (r.station === 'fogata' && stationStruct?.fire?.lit) {
        const fLeft = Math.max(0, (stationStruct.fire.end ?? 0) - this.time);
        const burn = Math.min(fLeft, n * COOK_FUEL_SECS);
        stationStruct.fire.end = Math.max(this.time, (stationStruct.fire.end ?? this.time) - burn);
        stationStruct.fire.left = Math.max(0, stationStruct.fire.end - this.time);
        if (stationStruct.fire.left <= 0) stationStruct.fire.lit = false;
        this.structChanged(stationStruct);
      }

      this.addXp(c, r.prof ?? r.xp ?? 'carpinteria', 3 * n);
      this.grantXp(c, (r.station ? 20 : 12) * n, 'fabricación', 'craft');
      this.give(c, out, {
        originKind: 'craft',
        actorKind: 'player',
        actorId: c.id,
        actorName: c.name,
        crafterKind: 'player',
        crafterId: c.id,
        crafterName: c.name,
        biome: biome(c.x, c.z),
        lineage: consumedCraft,
        meta: { recipe, qty: n, station: r.station || 'mano' },
        note: `Fabricado por ${c.name}`,
      });
      this.onTutorialCraft?.(c, recipe, out);
      const totalProduced = (r.out ?? 1) * n;
      this.note(sess, totalProduced > 1 ? `Fabricaste ${totalProduced}× ${ITEMS[recipe].n}` : `Fabricaste ${ITEMS[recipe].n}`);
      return { ok: true, qty: n, out };
    };

    if (opId) {
      const wrapped = this.withIdempotency(c.id, `craft:${recipe}`, opId, () => runCraft());
      if (wrapped?.replayed) return;
      return;
    }
    if (!this.cooldown(sess, 'craft', 0.45)) return;
    runCraft();
  },

  build(sess, m) {
    const c = sess.c, p = own(PIECES, m.piece);
    if (![m.x, m.z, m.rot].every(Number.isFinite)) fail('Posición inválida');
    const x = Math.round(m.x * 2) / 2, z = Math.round(m.z * 2) / 2, rot = ((Math.round(m.rot) % 4) + 4) % 4;
    if (d2({ x, z }, c) > 7.5) fail('Demasiado lejos para construir');
    if (d2({ x, z }, SPAWN) < TOWN_R || Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF - 40) fail('No se puede construir acá');
    if (!this.canBuildOnParcel(c, x, z)) fail('Esta parcela pertenece a otro jugador');
    const near = this.structuresNear(x, z);
    if (near.some(s => {
      if (this.canUse(c, s)) return false;
      const o = this.store.characters.get(s.owner);
      const claimR = 8 + (o?.deeds ?? 0) * 4;
      return d2(s, { x, z }) < claimR;
    })) fail('Es propiedad de otro jugador');
    let y;
    if (p.dock || p.dockAcc) {
      const v = validateDockSpot(x, z, p, near);
      if (!v.ok) fail(v.reason);
      y = v.y;
    } else {
      if (height(x, z) < WATER + 0.2) fail('No se puede construir sobre el agua');
      const base = near.find(s => PIECES[s.type].floor && Math.abs(x - s.x) <= PIECES[s.type].hx + 0.05 && Math.abs(z - s.z) <= PIECES[s.type].hz + 0.05);
      y = base ? base.y + (p.floor ? 0 : PIECES[base.type].h) : height(x, z);
      if (p.roof) y += 2.6;
    }
    if (near.some(s => s.type === m.piece && s.x === x && s.z === z && s.rot % 2 === rot % 2 && Math.abs(s.y - y) < 1)) fail('Ya hay algo ahí');
    if (near.length > 400) fail('Límite de construcciones en esta zona');
    if (!this.cooldown(sess, 'build', 0.25)) return;
    this.take(c, p.cost);
    const s = { id: randomUUID(), type: m.piece, x, y, z, rot, owner: c.id, ownerName: c.name, hp: p.hp ?? 200, maxHp: p.hp ?? 200, lock: null };
    if (p.store) s.inv = {};
    if (m.piece === 'puesto') s.stall = true;
    if (m.piece === 'cama') c.bed = s.id;
    this.index(s);
    this.addXp(c, 'construccion', p.dock ? 3 : 2);
    this.grantXp(c, p.dock ? 18 : 15, 'construcción', 'build');
    this.structChanged(s);
    this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'build' });
    this.onTutorialBuild?.(c, m.piece);
    this.invChanged(c);
  },

  demolish(sess, { id }) {
    const c = sess.c, s = this.struct(c, id);
    if (s.owner !== c.id) fail('Solo el dueño puede demoler');
    const salvage = Object.fromEntries(Object.entries(PIECES[s.type].cost).map(([k, q]) => [k, Math.floor(q / 2)]));
    const back = { ...salvage };
    for (const [k, q] of Object.entries(s.inv ?? {})) back[k] = (back[k] ?? 0) + q;
    const stock = [...this.store.listings.values()].filter(l => l.stall === s.id); // la mercadería vuelve al dueño
    for (const l of stock) back[l.item] = (back[l.item] ?? 0) + l.qty;
    if (s.smelt?.job || s.mint?.job) fail('Esperá a que termine el trabajo en curso antes de demoler');
    const smelted = s.smelt?.out ?? {};
    for (const [k, q] of Object.entries(smelted)) back[k] = (back[k] ?? 0) + q;
    this.room(c, back);
    if (Object.keys(smelted).length) this.provTransfer('furnace', s.id, 'player', c.id, smelted, { eventType: 'demolish_recover', note: 'Retirado al demoler el horno' });
    const gold = (s.gold ?? 0) + (s.mint?.coins ?? 0); // el oro guardado vuelve al dueño
    if (gold > 0) {
      c.coins += gold;
      this.postGoldEntry({ txType: 'demolish_recover', debitAcct: `struct:${s.id}`, creditAcct: `player:${c.id}`, amount: gold, category: 'demolish_recover', reason: `Oro recuperado al demoler ${PIECES[s.type].n}` });
      this.recordGold(c, gold, `Oro recuperado al demoler ${PIECES[s.type].n}`);
    }
    if (s.inv && Object.keys(s.inv).length) this.provTransfer('chest', s.id, 'player', c.id, s.inv, { eventType: 'demolish_recover', note: 'Recuperado al demoler estructura' });
    for (const l of stock) {
      this.provTransfer('market', l.id, 'player', c.id, { [l.item]: l.qty }, { eventType: 'market_cancel', note: 'Puesto demolido' });
      this.store.remove('listings', l.id);
    }
    this.provMintBatch('player', c.id, salvage, { holderName: c.name, originKind: 'salvage', actorKind: 'player', actorId: c.id, actorName: c.name, note: `Materiales recuperados de ${PIECES[s.type].n}` });
    this.bySector.get(`${sectorOf(s.x)},${sectorOf(s.z)}`)?.delete(s.id);
    this.store.remove('structures', s.id);
    this.near(s.x, s.z, { t: 'unstruct', id: s.id });
    this.give(c, back, false);
  },

  addFuel(sess, s) {
    const c = sess.c, item = Object.keys(FIRE.fuel).find(k => c.inv[k] > 0);
    if (!item) fail('No tenés combustible (ramas, madera, tablas o fibra)');
    const left = this.fireLeft(s);
    if (left > FIRE.max - 1) fail('La fogata no admite más combustible');
    if (!this.cooldown(sess, 'fuel', 0.4)) return;
    this.take(c, { [item]: 1 });
    const total = Math.min(FIRE.max, left + FIRE.fuel[item]);
    Object.assign(s.fire, { left: total, end: this.time + total }); // una apagada sigue apagada hasta encenderla
    this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'interact' });
    this.invChanged(c);
    this.structChanged(s);
  },
  fireToggle(sess, { id }) {
    const c = sess.c, s = this.struct(c, id);
    if (s.type !== 'fogata') return;
    if (!this.canUse(c, s)) fail(`Propiedad de ${s.ownerName}`);
    const left = this.fireLeft(s);
    if (s.fire.lit) Object.assign(s.fire, { lit: false, left });
    else if (left > 0) Object.assign(s.fire, { lit: true, end: this.time + left });
    else fail('Primero agregá combustible');
    this.structChanged(s);
  },

  interact(sess, { id }) {
    const c = sess.c, s = this.struct(c, id);
    this.ensureStructHp(s);
    const p = PIECES[s.type];
    if (s.type === 'fogata') return this.addFuel(sess, s);
    if (s.type === 'horno') return this.smeltOp(sess, { id: s.id, op: 'open' });
    if (s.type === 'acunadora') return this.mintOp(sess, { id: s.id, op: 'open' });
    if (s.type === 'puesto' || s.type === 'cultivo') return this.send(sess, { t: 'panel', kind: s.type, s: this.publicStruct(s), mine: this.canUse(c, s) });
    if (p.door) {
      if (!this.canOpenStruct(c, s)) fail(`Puerta con cerradura (${s.lock.tier}). Necesitás la llave o romperla con un martillo.`);
      s.open = !s.open;
      this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'interact' });
      return this.structChanged(s);
    }
    if (p.store) {
      if (!this.canOpenStruct(c, s)) fail(`Cofre con cerradura (${s.lock.tier}). Necesitás la llave o romperlo con un martillo.`);
      this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'interact' });
      return this.send(sess, { t: 'panel', kind: 'cofre', s: this.publicStruct(s), inv: s.inv, gold: s.gold ?? 0 });
    }
    if (s.type === 'cama') {
      if (!this.canUse(c, s)) fail(`Propiedad de ${s.ownerName}`);
      c.bed = s.id; this.store.save('characters', c); return this.note(sess, 'Vas a reaparecer en esta cama');
    }
    if (p.moor) {
      const nearBoat = [...this.store.boats.values()]
        .filter(b => !b.npc && d2(b, s) < 13 && this.canAccessBoat(c, b))
        .sort((a, b) => d2(a, s) - d2(b, s))[0];
      if (!nearBoat) fail('Acercá uno de tus barcos al muelle (< 13 m) para amarrarlo');
      nearBoat.anchored = !nearBoat.anchored;
      if (nearBoat.anchored) nearBoat.speed = 0;
      this.store.save('boats', nearBoat);
      this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'interact' });
      return this.note(sess, nearBoat.anchored ? `Amarraste tu embarcación al muelle` : `Soltaste las amarras de la embarcación`);
    }
    return this.structOp(sess, { id: s.id, op: 'inspect' });
  },

  chest(sess, { id, item, qty, put }) {
    const c = sess.c, s = this.struct(c, id);
    const p = PIECES[s.type];
    if (!p?.store || !this.canOpenStruct(c, s)) fail('Cerrado con llave: necesitás la llave o romper la cerradura');
    own(ITEMS, item); count(qty);
    const cap = p.capacity ?? 600;
    if (put) {
      if (this.weight(s.inv) + ITEMS[item].w * qty > cap) fail(`El almacén está lleno (${cap} kg)`);
      this.assertNotWorn(c, { [item]: qty });
      this.take(c, { [item]: qty }, false);
      this.provTransfer('player', c.id, 'chest', s.id, { [item]: qty }, { eventType: 'chest_put', note: `Guardado en ${p.n}` });
      s.inv[item] = (s.inv[item] ?? 0) + qty;
    } else {
      if ((s.inv[item] ?? 0) < qty) fail('No hay suficiente');
      this.room(c, { [item]: qty });
      s.inv[item] -= qty; if (!s.inv[item]) delete s.inv[item];
      this.provTransfer('chest', s.id, 'player', c.id, { [item]: qty }, { eventType: 'chest_take', note: `Retirado de ${p.n}` });
      this.give(c, { [item]: qty }, false);
    }
    this.store.save('structures', s);
    this.send(sess, { t: 'panel', kind: 'cofre', s: this.publicStruct(s), inv: s.inv, gold: s.gold ?? 0 });
  },

  plot(sess, { id, op, seed }) {
    const c = sess.c, s = this.struct(c, id);
    if (s.type !== 'cultivo' || !this.canUse(c, s)) fail('No tenés permiso');
    if (op === 'plant') {
      own(CROPS, seed);
      if (s.crop) fail('Ya hay algo plantado');
      this.take(c, { [seed]: 1 });
      s.crop = { seed, p: 0, water: 0 };
    } else if (op === 'water') {
      if (!s.crop) fail('No hay nada plantado');
      this.take(c, { agua: 1 }); this.give(c, { cantimplora: 1 });
      s.crop.water = 150;
    } else if (op === 'harvest') {
      if (!s.crop || s.crop.p < 1) fail('Todavía no está lista');
      const d = CROPS[s.crop.seed];
      const hoe = c.equip && ITEMS[c.equip]?.tool === 'agricultura' ? ITEMS[c.equip] : null;
      const got = { [d.out]: d.qty + (c.profession === 'agricultura' ? 2 : 0) + (hoe?.bonus ?? 0), [s.crop.seed]: 1 };
      if (hoe) this.consumeToolDurability(c, c.equip);
      this.room(c, got);
      s.crop = null;
      this.addXp(c, 'agricultura', 4);
      this.grantXp(c, 22, 'cosecha', 'harvest');
      this.give(c, got, { originKind: 'harvest', actorKind: 'player', actorId: c.id, actorName: c.name, biome: biome(s.x, s.z), note: 'Cosecha agrícola' });
    }
    this.structChanged(s);
    this.send(sess, { t: 'panel', kind: 'cultivo', s: this.publicStruct(s), mine: true });
  },
  tickCrops(dt) {
    this.cropAcc = (this.cropAcc ?? 0) + dt;
    if (this.cropAcc < 5) return;
    for (const s of this.store.structures.values()) {
      if (!s.crop || s.crop.water <= 0 || s.crop.p >= 1) continue;  // sin riego no crece
      s.crop.water -= this.cropAcc;
      s.crop.p = Math.min(1, s.crop.p + this.cropAcc / CROPS[s.crop.seed].secs);
      this.structChanged(s);
    }
    this.cropAcc = 0;
  },

  animal(sess, { id, op }) {
    const c = sess.c, a = this.store.animals.get(String(id));
    if (!a || d2(a, c) > 4) fail('El animal está lejos');
    const def = ANIMALS[a.type];
    if (a.owner && a.owner !== c.id && !this.store.characters.get(a.owner)?.allowed.includes(c.id)) fail('Este animal tiene dueño');
    if (!this.cooldown(sess, 'animal', 0.8)) return;
    if (op === 'feed') {
      this.take(c, { [def.food]: 1 });
      a.hunger = 100;
      if (!a.owner) {
        if (a.trustBy !== c.id) { a.trustBy = c.id; a.trust = 0; }
        a.trust += c.profession === 'ganaderia' ? 2 : 1;
        if (a.trust >= def.tame) { a.owner = c.id; a.targetId = null; a.follow = true; this.note(sess, `¡Domesticaste: ${def.n}!`); }
        else this.note(sess, `Confianza ${a.trust}/${def.tame}`);
      }
      this.addXp(c, 'ganaderia', 2);
      this.grantXp(c, a.owner === c.id ? 8 : 14, 'ganadería', 'animal');
    } else if (op === 'follow') {
      if (!a.owner) fail('Primero tenés que domesticarlo');
      a.follow = !a.follow;
      this.note(sess, a.follow ? `${def.n} te sigue` : `${def.n} se queda quieto`);
    } else if (op === 'product') {
      const p = def.product;
      if (!a.owner || !p) fail('No da nada para recolectar');
      if (a.young || a.hunger < 30) fail('Necesita ser adulto y estar alimentado');
      if (this.time - a.productAt < p.every) fail(`Todavía no. Faltan ${Math.ceil(p.every - (this.time - a.productAt))} s`);
      const { every, ...got } = p;
      this.room(c, got);
      a.productAt = this.time;
      this.addXp(c, 'ganaderia', 3);
      this.grantXp(c, 18, 'ganadería', 'animal');
      this.give(c, got, { originKind: 'husbandry', actorKind: 'player', actorId: c.id, actorName: c.name, note: `Producción de ${def.n}` });
      this.note(sess, '+ ' + Object.keys(got).map(k => ITEMS[k].n));
    }
    this.store.save('animals', a);
  },

  attack(sess, m = {}) {
    const c = sess.c, w = (c.equip && ITEMS[c.equip]) || {};
    const netOut = !c.equip && sess.boatId && this.store.boats.get(sess.boatId)?.net;
    if (w.tool === 'pesca' || w.tool === 'red' || netOut) return this.fish(sess);
    if (c.energy < 6) fail('Sin energía suficiente para atacar');
    if (!this.cooldown(sess, 'attack', w.ammo ? 1.1 : 0.6)) return;
    const range = w.range ?? 2.4, dmg = (w.dmg ?? 6) + (w.ammo ? 0 : this.gearStats(c).dmgBonus);
    if (w.ammo) {
      this.take(c, { [w.ammo]: 1 });
      sess.bowDraw = 0;
    }
    c.energy = Math.max(0, c.energy - 6);
    this.store.save('characters', c);
    this.status(sess);
    const pitch = Number.isFinite(m?.pitch) ? Math.max(-1.3, Math.min(1.2, m.pitch)) : (sess.pitch ?? 0);
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), cone = w.ammo ? 0.993 : 0.6;
    const cp = Math.cos(pitch), adx = fx * cp, ady = Math.sin(pitch), adz = fz * cp;
    let best = null, bd = range;
    const consider = (t, kind, extra = 0) => {
      const d = d2(c, t) - extra;
      if (d < bd && d > -extra && ((t.x - c.x) * fx + (t.z - c.z) * fz) / Math.max(0.01, d2(c, t)) > cone) { best = { t, kind }; bd = d; }
    };
    for (const o of this.online.values()) if (o !== sess && !o.c.dead) consider(o.c, 'player');
    for (const a of this.store.animals.values()) consider(a, 'animal');
    for (const b of this.store.boats.values()) if (b.id !== sess.boatId && (b.npc || b.owner !== c.id)) consider(b, 'boat', 2.0);
    if (!best && !w.ammo) {
      for (const s of this.structuresNear(c.x, c.z)) {
        if (!s) continue;
        const p = PIECES[s.type];
        const pad = Math.max(p?.hx ?? 0.5, p?.hz ?? 0.5);
        consider(s, 'struct', pad);
      }
    }
    this.near(c.x, c.z, { t: 'swing', id: c.id, kind: w.ammo ? 'bow_release' : (w.tool === 'demoler' ? 'mine' : 'attack') });

    // Trayectoria visual real de la flecha sincronizada con la dirección de mira (yaw + pitch) para todos los jugadores
    let arrowBlocked = false;
    if (w.ammo) {
      const eyeH = (sess.anim === 3 || sess.anim === 8) ? 1.08 : 1.48;
      const ox = c.x + adx * 0.45, oy = c.y + eyeH + ady * 0.45, oz = c.z + adz * 0.45;
      const maxTrace = best ? Math.min(range, Math.max(1.2, bd)) : range;
      let hitDist = maxTrace, hitMat = null;
      for (let d = 1; d <= maxTrace; d += 0.85) {
        const x = ox + adx * d, y = oy + ady * d, z = oz + adz * d;
        if (y <= height(x, z) + 0.08) {
          hitDist = d; hitMat = 'stone';
          if (best && d < bd - 0.6) arrowBlocked = true;
          break;
        }
        const hitStruct = this.structuresNear(x, z).find(s => PIECES[s.type].solid && !s.open && PIECES[s.type].h > 1.5 && Math.abs(x - s.x) < 0.8 && Math.abs(z - s.z) < 0.8 && y < (s.y ?? height(s.x, s.z)) + (PIECES[s.type].h ?? 2.4));
        if (hitStruct) {
          hitDist = d;
          const p = PIECES[hitStruct.type];
          hitMat = p?.mat === 'piedra' ? 'stone' : p?.mat === 'hierro' ? 'armor' : 'wood';
          if (best && d < bd - 0.6) arrowBlocked = true;
          break;
        }
      }
      this.near(c.x, c.z, { t: 'arrow', id: c.id, x: ox, y: oy, z: oz, dx: adx, dy: ady, dz: adz, dist: hitDist, hitMat });
    }
    if (!best || arrowBlocked) return;
    if (c.equip) this.consumeToolDurability(c, c.equip);
    if (best.kind === 'struct') {
      const sDmg = w.structDmg ?? 8;
      const p = PIECES[best.t.type];
      const mat = p?.mat === 'piedra' ? 'stone' : p?.mat === 'hierro' ? 'armor' : 'wood';
      this.near(c.x, c.z, { t: 'hit', attacker: c.id, targetKind: 'struct', targetId: best.t.id, x: best.t.x, y: (best.t.y ?? c.y) + 1.0, z: best.t.z, mat, heavy: sDmg >= 20 });
      return this.damageStructure(sess, best.t, sDmg, c.equip);
    }
    if (best.kind === 'boat') {
      this.near(c.x, c.z, { t: 'hit', attacker: c.id, targetKind: 'boat', targetId: best.t.id, x: best.t.x, y: WATER + 0.6, z: best.t.z, mat: 'wood', heavy: dmg >= 20 });
      this.damageBoat(best.t, dmg, c.name);
      return this.note(sess, `Dañaste embarcación (${Math.ceil(best.t.hp)}/${best.t.maxHp} HP)`);
    }
    if (w.ammo) for (let d = 1; d < bd; d += 1) {          // paredes y terreno frenan las flechas
      const x = c.x + fx * d, z = c.z + fz * d;
      if (height(x, z) > c.y + 1.4 || this.structuresNear(x, z).some(s => PIECES[s.type].solid && !s.open && PIECES[s.type].h > 1.5 && Math.abs(x - s.x) < 0.8 && Math.abs(z - s.z) < 0.8)) return;
    }
    const t = best.t;
    if (best.kind === 'player') {
      if (d2(c, SPAWN) < SPAWN.r || d2(t, SPAWN) < SPAWN.r) fail('La plaza es zona segura');
      if (Math.abs(t.y - c.y) > 2.5 && !w.ammo) return;
      t.lastHit = c.lastHit = this.time;
      const ts = this.online.get(t.id);
      const blocked = !!(ts?.blocking && t.energy >= 4);
      const oh = t.gear?.offHand ?? '';
      const mat = blocked
        ? (oh.includes('hierro') || oh === 'aspis' ? 'shield_metal' : 'shield_wood')
        : (t.armor?.includes('hierro') || t.armor?.includes('coraza') ? 'armor' : 'flesh');
      this.near(c.x, c.z, { t: 'hit', attacker: c.id, targetKind: 'player', targetId: t.id, x: t.x, y: t.y + 1.15, z: t.z, mat, blocked, heavy: dmg >= 22 });
      this.damage(t, dmg, `${c.name}`);
    } else {
      const def = ANIMALS[t.type];
      if (t.owner && t.owner !== c.id) fail('Ese animal tiene dueño');
      t.hp -= dmg * (c.profession === 'caza' ? 1.3 : 1);
      const killed = t.hp <= 0;
      this.near(c.x, c.z, { t: 'hit', attacker: c.id, targetKind: 'animal', targetId: t.id, animalType: t.type, x: t.x, y: height(t.x, t.z) + 0.8, z: t.z, mat: 'flesh', killed, heavy: dmg >= 22 });
      if (def.dmg) t.targetId = c.id; else { t.fleeFrom = { x: c.x, z: c.z }; t.fleeUntil = this.time + 8; }
      if (killed) {
        const knifeBonus = (w.tool === 'caza' ? (w.bonus ?? 0) : 0);
        const got = Object.fromEntries(Object.entries(def.drop).map(([k, q]) => [k, Math.max(1, Math.round(q * (t.young ? 0.4 : 1))) + (c.profession === 'caza' ? 1 : 0) + knifeBonus]));
        this.store.remove('animals', t.id);
        this.addXp(c, 'caza', 5);
        this.grantXp(c, Math.round(18 + (def.hp || 40) * 0.25), `caza (${def.n})`, 'hunt');
        // Lo que no entra en la mochila queda en una bolsa junto a la presa (antes se cargaba sin límite de peso)
        const hunt = { originKind: 'hunt', actorKind: 'player', actorId: c.id, actorName: c.name, biome: biome(t.x, t.z), note: `Caza de ${def.n}` };
        const { fits, rest } = this.splitByCapacity(c, got);
        this.give(c, fits, hunt);
        if (Object.keys(rest).length) {
          const bag = { id: randomUUID(), x: t.x, y: height(t.x, t.z), z: t.z, inv: rest, born: this.time, fromPlayer: false };
          this.store.save('bags', bag);
          this.provMintBatch('bag', bag.id, rest, hunt);
          this.note(sess, 'Mochila llena: parte del botín quedó en una bolsa en el suelo');
        }
        this.onTutorialHuntWild?.(c, t, got);
        this.note(sess, `Cazaste ${def.n}: ` + Object.entries(got).map(([k, q]) => `${q} ${ITEMS[k].n}`).join(', '));
      } else this.store.save('animals', t);
    }
  },

  sendBagPanel(sess, b) {
    this.send(sess, {
      t: 'panel',
      kind: 'bolsa',
      bag: {
        id: b.id,
        owner: b.owner ?? '',
        ownerName: b.ownerName ?? '',
        cause: b.cause ?? '',
        isDeathBag: Boolean(b.isDeathBag || b.fromPlayer),
        x: Math.round(b.x),
        z: Math.round(b.z),
        inv: { ...(b.inv ?? {}) },
        gold: b.gold ?? 0,
      },
    });
  },

  bagOp(sess, m = {}) {
    const c = sess.c, bagId = String(m.id ?? '');
    if (!bagId) fail('Bolsa inválida');
    const b = this.store.bags.get(bagId);
    if (!b || d2(b, c) > 3.8) fail('La bolsa está lejos o ya fue recogida');

    if (m.op === 'open') return this.sendBagPanel(sess, b);

    if (m.op === 'takeAll') {
      this.loot(sess, { id: bagId, opId: m.opId });
      const rem = this.store.bags.get(bagId);
      if (rem) this.sendBagPanel(sess, rem);
      else this.send(sess, { t: 'panel', kind: 'close' });
      return;
    }

    if (m.op === 'take') {
      const item = String(m.item ?? '');
      const reqQty = Number(m.qty ?? 1);
      if (!ITEMS[item] || !Number.isInteger(reqQty) || reqQty < 1 || reqQty > 999) fail('Cantidad inválida');
      const runTake = () => withResourceLock(`bag:${bagId}`, () => {
        const curBag = this.store.bags.get(bagId);
        if (!curBag || d2(curBag, c) > 3.8) fail('La bolsa ya no está disponible');
        const have = curBag.inv?.[item] ?? 0;
        if (have < 1) fail('Ese objeto ya no está en la bolsa');
        const want = Math.min(have, reqQty);
        const { fits } = this.splitByCapacity(c, { [item]: want });
        const takeQty = fits[item] ?? 0;
        if (takeQty < 1) this.room(c, { [item]: 1 }); // arroja mensaje claro de peso
        this.provTransfer('bag', curBag.id, 'player', c.id, { [item]: takeQty }, { eventType: 'loot_bag', note: 'Recuperado de bolsa en suelo' });
        this.give(c, { [item]: takeQty }, false);
        const left = have - takeQty;
        if (left > 0) curBag.inv[item] = left;
        else delete curBag.inv[item];
        const hasMore = Object.keys(curBag.inv ?? {}).length > 0 || (curBag.gold ?? 0) > 0;
        if (hasMore) this.store.save('bags', curBag);
        else this.store.remove('bags', curBag.id);
        this.store.flush();
        this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'gather_ground' });
        this.note(sess, takeQty < want
          ? `Recuperaste ${takeQty}× ${ITEMS[item].n} (el resto quedó en la bolsa por peso)`
          : `Recuperaste ${takeQty}× ${ITEMS[item].n}`);
        return { ok: true, takeQty };
      });
      if (m.opId) {
        const wrapped = this.withIdempotency(c.id, `bag_take:${bagId}`, m.opId, () => runTake());
        if (wrapped?.replayed) return;
      } else {
        runTake();
      }
      const rem = this.store.bags.get(bagId);
      if (rem) this.sendBagPanel(sess, rem);
      else this.send(sess, { t: 'panel', kind: 'close' });
      return;
    }

    fail('Acción de bolsa inválida');
  },

  loot(sess, { id, opId = null }) {
    const c = sess.c, bagId = String(id ?? '');
    const runLoot = () => withResourceLock(`bag:${bagId}`, () => {
      const b = this.store.bags.get(bagId);
      if (!b || d2(b, c) > 3.8) fail('La bolsa está lejos');
      const inv = b.inv ?? {};
      const { fits, rest } = this.splitByCapacity(c, inv);
      if (Object.keys(inv).length && !Object.keys(fits).length && !(b.gold > 0)) this.room(c, inv);
      if (Object.keys(fits).length) {
        this.provTransfer('bag', b.id, 'player', c.id, fits, { eventType: 'loot_bag', note: 'Recogido de bolsa en suelo' });
        this.give(c, fits, false);
      }
      if (b.gold > 0) {
        c.coins += b.gold;
        this.postGoldEntry({ txType: 'loot_bag', debitAcct: `struct:bag:${b.id}`, creditAcct: `player:${c.id}`, amount: b.gold, category: 'loot_bag', reason: 'Oro recogido de bolsa en suelo' });
        this.recordGold(c, b.gold, 'Botín de bolsa');
        b.gold = 0;
        this.invChanged(c);
      }
      if (Object.keys(rest).length) {
        b.inv = rest;
        this.store.save('bags', b);
        this.note(sess, 'Recogiste lo que podías cargar; el resto sigue en la bolsa');
      } else {
        this.store.remove('bags', b.id);
        this.note(sess, 'Recuperaste todas las pertenencias de la bolsa');
      }
      this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'gather_ground' });
      this.store.flush();
      return { ok: true };
    });
    if (opId) {
      const wrapped = this.withIdempotency(c.id, `bag_loot:${bagId}`, opId, () => runLoot());
      if (wrapped?.replayed) return;
      return;
    }
    runLoot();
  },

  perm(sess, { name, allow }) {
    const c = sess.c;
    const o = [...this.store.characters.values()].find(o => o.name.toLowerCase() === String(name).toLowerCase());
    if (!o || o === c) fail('No existe ese personaje');
    c.allowed = c.allowed.filter(id => id !== o.id);
    if (allow) c.allowed.push(o.id);
    this.invChanged(c);
    this.note(sess, `${o.name} ${allow ? 'ahora puede' : 'ya no puede'} usar tus propiedades`);
  },
};
