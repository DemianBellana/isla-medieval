// Sistema de Economía Física Real de los 7 NPC de Isla Primitiva (Etapa P2).
// - Cuentas económicas individuales por NPC (npc:<id>) en el libro mayor de doble entrada (diff = 0).
// - CERO reposición mágica: toda producción consume materias primas físicas reales y preserva linaje P1.
// - Compras reales a jugadores (npcOp: 'sell') y comercio periódico entre talleres NPC.
// - Precios dinámicos según oferta, demanda y disponibilidad, con protección anti-arbitraje.
import { CITY_NPC_BY_ID } from '../../shared/npcs.js';
import {
  NPC_MERCHANT_IDS, NPC_ECONOMY, INTER_NPC_ROUTES,
  npcLedgerAcct, dynamicSellPrice, dynamicBuyPrice,
} from '../../shared/npc-economy.js';
import { ITEMS } from '../../shared/data.js';
import { climate, seasonState } from '../../shared/season.js';
import { getEconomyAccount, postJournalEntry, runAtomic } from '../storage/ledger-db.js';
import { withResourceLock } from '../storage/lock.js';
import { recordWorldEvent } from '../ai/memory.js';

const fail = msg => { throw new Error(msg); };
const INTER_NPC_INTERVAL = 300; // comercio entre talleres cada 5 min de tiempo de mundo

function withSortedLocks(keys, fn) {
  const uniq = [...new Set(keys)].sort();
  const runAt = i => (i >= uniq.length ? fn() : withResourceLock(uniq[i], () => runAt(i + 1)));
  return runAt(0);
}

function restoreObject(target, snapshot) {
  for (const key of Object.keys(target)) if (!Object.hasOwn(snapshot, key)) delete target[key];
  for (const [key, value] of Object.entries(snapshot)) target[key] = structuredClone(value);
}

export const npcProductionSystem = {
  getNpcGold(npcId) {
    if (!this.store?.db) return 0;
    if (npcId === 'npc_sacerdote') return getEconomyAccount(this.store.db, 'fund:parish').balance;
    if (npcId === 'npc_banquero') return getEconomyAccount(this.store.db, 'bank:pool').balance;
    return getEconomyAccount(this.store.db, npcLedgerAcct(npcId)).balance;
  },

  getNpcSellPrice(npcId, itemKey) {
    const def = CITY_NPC_BY_ID[npcId];
    const offer = def?.stock?.find(s => s.item === itemKey);
    if (!offer) return null;
    const saved = this.store.npcs.get(npcId);
    const cur = Math.max(0, saved?.stock?.[itemKey] ?? 0);
    return dynamicSellPrice(offer.price, cur, offer.max);
  },

  getNpcBuyPrice(npcId, itemKey) {
    const eco = NPC_ECONOMY[npcId];
    const rule = eco?.buys?.find(b => b.item === itemKey);
    if (!rule) return null;
    const saved = this.store.npcs.get(npcId);
    const cur = Math.max(0, saved?.stock?.[itemKey] ?? 0);
    const sellPrice = this.getNpcSellPrice(npcId, itemKey);
    return dynamicBuyPrice(rule.basePrice, cur, rule.target, sellPrice);
  },

  getNpcShortages(npcId) {
    const eco = NPC_ECONOMY[npcId];
    const saved = this.store.npcs.get(npcId);
    if (!eco || !saved) return [];
    const missingMap = new Map();
    for (const rec of (eco.produces ?? [])) {
      const curOut = saved.stock?.[rec.out] ?? 0;
      if (curOut >= rec.max) continue;
      for (const [k, need] of Object.entries(rec.in)) {
        const have = saved.stock?.[k] ?? 0;
        if (have < need) {
          const prev = missingMap.get(k);
          if (!prev || need - have > prev.deficit) {
            missingMap.set(k, { item: k, name: ITEMS[k]?.n ?? k, have, need, deficit: need - have, forItem: rec.out });
          }
        }
      }
    }
    return [...missingMap.values()].sort((a, b) => b.deficit - a.deficit);
  },

  getNpcBuyOffers(npcId) {
    const eco = NPC_ECONOMY[npcId];
    const saved = this.store.npcs.get(npcId);
    if (!eco || !saved) return [];
    const npcGold = this.getNpcGold(npcId);
    return (eco.buys ?? []).filter(b => ITEMS[b.item]).map(b => {
      const curQty = Math.max(0, saved.stock?.[b.item] ?? 0);
      const roomLeft = Math.max(0, b.max - curQty);
      const unitPrice = this.getNpcBuyPrice(npcId, b.item);
      const canAffordQty = unitPrice > 0 ? Math.floor(npcGold / unitPrice) : 0;
      return {
        item: b.item,
        name: ITEMS[b.item].n,
        unitPrice,
        curQty,
        target: b.target,
        max: b.max,
        roomLeft,
        canAffordQty,
        urgent: curQty < Math.ceil(b.target * 0.4),
      };
    });
  },

  // Venta real de jugador a NPC (npcOp: 'sell'):
  // descuenta oro exclusivamente de la cuenta individual npc:<id>, transfiere item_assets reales P1 y mantiene diff = 0.
  npcSellToMerchant(sess, npcId, m = {}) {
    const def = CITY_NPC_BY_ID[npcId];
    const eco = NPC_ECONOMY[npcId];
    const rt = this.npcRuntime?.get(npcId);
    if (!def || !eco || !rt || !eco.buys?.length) fail('Este habitante no compra mercadería');

    const item = String(m.item ?? '');
    const qty = Number(m.qty ?? 1);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) fail('Cantidad inválida (1 a 50)');
    const buyRule = eco.buys.find(b => b.item === item);
    if (!buyRule || !ITEMS[item]) fail(`${def.name} no compra ${ITEMS[item]?.n ?? 'ese objeto'}`);

    const execute = opId => withResourceLock(`npc:${npcId}`, () => {
      const c = sess.c;
      if (Math.hypot(c.x - rt.x, c.z - rt.z) > 6.5) fail('Estás demasiado lejos del comerciante');
      if ((c.inv[item] ?? 0) < qty) fail(`No tenés ${qty}× ${ITEMS[item].n}`);
      this.assertNotWorn(c, { [item]: qty });

      const saved = this.store.npcs.get(npcId);
      if (!saved) fail('Taller no disponible');
      saved.stock ??= {};
      const curQty = Math.max(0, saved.stock[item] ?? 0);
      if (curQty + qty > buyRule.max) {
        const room = Math.max(0, buyRule.max - curQty);
        fail(room === 0 ? `${def.name} ya tiene el depósito lleno de ${ITEMS[item].n}` : `${def.name} solo puede recibir hasta ${room}× ${ITEMS[item].n}`);
      }

      const unitPrice = this.getNpcBuyPrice(npcId, item);
      const total = unitPrice * qty;
      const acct = npcLedgerAcct(npcId);
      const npcGold = getEconomyAccount(this.store.db, acct).balance;
      if (npcGold < total) {
        fail(`${def.name} no tiene fondos suficientes para comprar (disponible: ${npcGold} oro, requiere: ${total} oro)`);
      }

      runAtomic(this.store.db, () => {
        postJournalEntry(this.store.db, {
          opId,
          txType: 'npc_buy_from_player',
          debitAcct: acct,
          creditAcct: `player:${c.id}`,
          amount: total,
          category: 'npc_buy_raw',
          reason: `${def.name} compró ${qty}× ${ITEMS[item].n} a ${c.name}`,
          meta: { npcId, charId: c.id, item, qty, unitPrice },
        });
        this.provTransfer('player', c.id, 'npc', npcId, { [item]: qty }, {
          eventType: 'sold_to_npc',
          goldAmount: total,
          note: `Vendido a ${def.name} (${def.role}) a ${unitPrice} oro c/u`,
        });
      });

      c.coins += total;
      saved.stock[item] = curQty + qty;
      this.take(c, { [item]: qty }, false);
      this.store.save('npcs', saved);
      this.store.save('characters', c);
      this.store.flush();

      this.recordGold?.(c, total, `Venta a ${def.name}: ${qty}× ${ITEMS[item].n}`);
      this.addXp(c, 'comercio', Math.min(6, Math.max(1, Math.ceil(total / 12))));
      this.grantXp(c, Math.min(24, 6 + Math.floor(total / 6)), 'comercio', 'npc_sell');
      this.onTutorialTrade?.(c, 'sell');
      this.recordNpcInteractionEvent?.(npcId, c, {
        kind: 'supply',
        summary: `${c.name} abasteció al taller con ${qty}× ${ITEMS[item].n} por ${total} oro`,
        importance: total >= 25 ? 4 : 3,
        trustDelta: Math.min(6, Math.max(2, Math.ceil(qty / 2))),
        tradeDelta: 1,
        worldSummary: total >= 40 ? `${c.name} abasteció a ${def.name} con ${qty}× ${ITEMS[item].n}` : '',
      });
      return { ok: true, item, qty, unitPrice, total, npcGoldAfter: this.getNpcGold(npcId) };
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
      wrapped = this.withIdempotency(sess.c.id, `npc_sell:${npcId}`, m.opId, opId => execute(opId));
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
      this.note(sess, `Vendiste ${qty}× ${ITEMS[item].n} a ${def.name} por +${wrapped.result.total} oro (${wrapped.result.unitPrice} oro c/u)`);
      this.sendNpcPanel(sess, npcId);
    }
    return wrapped.result;
  },

  // Producción física real de un taller NPC: consume insumos existentes y crea producto con linaje P1.
  // Si faltan materias primas, NO produce nada (cero generación mágica).
  npcRunCraftCycle(npcId, opts = {}) {
    const def = CITY_NPC_BY_ID[npcId];
    const eco = NPC_ECONOMY[npcId];
    if (!def || !eco?.produces?.length) return { produced: false, reason: 'no_recipes' };

    return withResourceLock(`npc:${npcId}`, () => {
      const saved = this.store.npcs.get(npcId);
      if (!saved) return { produced: false, reason: 'missing_npc' };
      saved.stock ??= {};

      const preferred = opts.recipeOut ? eco.produces.filter(r => r.out === opts.recipeOut) : eco.produces;
      // Priorizar recetas cuyo producto esté más bajo respecto a su máximo y que tengan TODOS sus insumos reales
      const candidates = preferred
        .filter(r => (saved.stock[r.out] ?? 0) < r.max)
        .sort((a, b) => ((saved.stock[a.out] ?? 0) / a.max) - ((saved.stock[b.out] ?? 0) / b.max));

      if (!candidates.length) return { produced: false, reason: 'stock_full' };

      const ready = candidates.find(r => Object.entries(r.in).every(([k, q]) => (saved.stock[k] ?? 0) >= q));
      if (!ready) {
        return { produced: false, reason: 'no_materials', shortages: this.getNpcShortages(npcId) };
      }

      let lineage = [];
      let createdIds = [];
      runAtomic(this.store.db, () => {
        lineage = this.provConsume('npc', npcId, ready.in, {
          holderName: def.name,
          eventType: 'consumed',
          note: `Insumo usado por ${def.name} para fabricar ${ITEMS[ready.out]?.n ?? ready.out}`,
        });
        for (const [k, q] of Object.entries(ready.in)) {
          saved.stock[k] = (saved.stock[k] ?? 0) - q;
          if (saved.stock[k] <= 0) delete saved.stock[k];
        }
        const addQty = Math.min(ready.qty, Math.max(1, ready.max - (saved.stock[ready.out] ?? 0)));
        saved.stock[ready.out] = (saved.stock[ready.out] ?? 0) + addQty;
        createdIds = this.provMint('npc', npcId, ready.out, addQty, {
          holderName: def.name,
          originKind: 'npc_work',
          actorKind: 'npc',
          actorId: npcId,
          actorName: def.name,
          crafterKind: 'npc',
          crafterId: npcId,
          crafterName: def.name,
          lineage,
          meta: { recipe: ready.out, workshop: def.role },
          note: `Fabricado en taller de ${def.name} con insumos reales`,
        });
      });

      saved.lastCraft = this.time;
      this.store.save('npcs', saved);
      this.store.flush();
      return { produced: true, npcId, item: ready.out, qty: createdIds.length ? (saved.stock[ready.out] ?? 0) : 0, assetIds: createdIds, lineage };
    });
  },

  // Cosecha / pesca física acotada a recursos reales del mundo (Mateo usa shoals reales; Clara depende de estación/clima)
  npcRunHarvestCycle(npcId) {
    const def = CITY_NPC_BY_ID[npcId];
    const eco = NPC_ECONOMY[npcId];
    const h = eco?.harvest;
    if (!def || !h) return { harvested: false, reason: 'no_harvest' };

    return withResourceLock(`npc:${npcId}`, () => {
      const saved = this.store.npcs.get(npcId);
      if (!saved) return { harvested: false, reason: 'missing_npc' };
      saved.stock ??= {};

      const curTotal = h.items.reduce((s, k) => s + (saved.stock[k] ?? 0), 0);
      if (curTotal >= h.maxTotal) return { harvested: false, reason: 'cap_reached' };

      if (h.kind === 'fish') {
        const sh = this.shoal?.(h.x, h.z);
        if (!sh || sh.stock < 2) return { harvested: false, reason: 'shoal_depleted' };
        const targetItem = h.items.find(k => {
          const cap = def.stock.find(s => s.item === k)?.max ?? 6;
          return (saved.stock[k] ?? 0) < cap;
        });
        if (!targetItem) return { harvested: false, reason: 'stock_full' };
        this.drawShoal(h.x, h.z, 1);
        saved.stock[targetItem] = (saved.stock[targetItem] ?? 0) + 1;
        this.provMint('npc', npcId, targetItem, 1, {
          holderName: def.name,
          originKind: 'fish',
          actorKind: 'npc',
          actorId: npcId,
          actorName: def.name,
          biome: 'costa',
          note: `Pescado en el muelle del este por ${def.name}`,
        });
        saved.lastHarvest = this.time;
        this.store.save('npcs', saved);
        return { harvested: true, npcId, item: targetItem, qty: 1 };
      }

      if (h.kind === 'farm') {
        const cl = climate(this.time, this.opts?.day ?? 7200, this.weatherState);
        const sAct = seasonState(this.time).activity;
        if ((cl.weather?.storm ?? 0) > 0.3 || (cl.weather?.snow ?? 0) > 0.2 || sAct < 0.6) {
          return { harvested: false, reason: 'bad_weather' };
        }
        const targetItem = h.items.find(k => {
          const cap = def.stock.find(s => s.item === k)?.max ?? 10;
          return (saved.stock[k] ?? 0) < cap;
        });
        if (!targetItem) return { harvested: false, reason: 'stock_full' };
        saved.stock[targetItem] = (saved.stock[targetItem] ?? 0) + 1;
        this.provMint('npc', npcId, targetItem, 1, {
          holderName: def.name,
          originKind: 'harvest',
          actorKind: 'npc',
          actorId: npcId,
          actorName: def.name,
          biome: 'pradera',
          note: `Cosechado en la huerta de ${def.name}`,
        });
        saved.lastHarvest = this.time;
        this.store.save('npcs', saved);
        return { harvested: true, npcId, item: targetItem, qty: 1 };
      }
      return { harvested: false, reason: 'unknown_kind' };
    });
  },

  // Comercio real entre dos NPCs (bloqueo ordenado anti-deadlock + doble entrada + transferencia item_assets P1)
  npcRunInterNpcTrade(routeOverride = null) {
    const routes = routeOverride ? [routeOverride] : INTER_NPC_ROUTES;
    for (const r of routes) {
      const sellerDef = CITY_NPC_BY_ID[r.seller];
      const buyerDef = CITY_NPC_BY_ID[r.buyer];
      const buyerEco = NPC_ECONOMY[r.buyer];
      const buyRule = buyerEco?.buys?.find(b => b.item === r.item);
      if (!sellerDef || !buyerDef || !buyRule) continue;

      const out = withSortedLocks([`npc:${r.seller}`, `npc:${r.buyer}`], () => {
        const sSaved = this.store.npcs.get(r.seller);
        const bSaved = this.store.npcs.get(r.buyer);
        if (!sSaved || !bSaved) return null;

        const sHave = sSaved.stock?.[r.item] ?? 0;
        const bHave = bSaved.stock?.[r.item] ?? 0;
        if (sHave < Math.max(r.qty, r.minSellerStock ?? r.qty)) return null;
        if (bHave >= buyRule.target || bHave + r.qty > buyRule.max) return null;

        const sellP = this.getNpcSellPrice(r.seller, r.item) ?? buyRule.basePrice;
        const buyP = this.getNpcBuyPrice(r.buyer, r.item) ?? buyRule.basePrice;
        const unitPrice = Math.max(1, Math.min(sellP, Math.max(buyP, Math.round((sellP + buyP) / 2))));
        const total = unitPrice * r.qty;

        const buyerAcct = npcLedgerAcct(r.buyer);
        const sellerAcct = npcLedgerAcct(r.seller);
        const buyerBal = getEconomyAccount(this.store.db, buyerAcct).balance;
        if (buyerBal < total) return { traded: false, reason: 'insufficient_funds', buyer: r.buyer, need: total, have: buyerBal };

        let moved = [];
        const sellerNext = { ...sSaved, stock: { ...(sSaved.stock ?? {}) } };
        const buyerNext = { ...bSaved, stock: { ...(bSaved.stock ?? {}) } };
        const dirtyBefore = new Map(this.store.dirty);
        try {
          runAtomic(this.store.db, () => {
            postJournalEntry(this.store.db, {
              txType: 'npc_inter_trade',
              debitAcct: buyerAcct,
              creditAcct: sellerAcct,
              amount: total,
              category: 'npc_inter_trade',
              reason: `Comercio entre talleres: ${buyerDef.name} compró ${r.qty}× ${ITEMS[r.item]?.n ?? r.item} a ${sellerDef.name}`,
              meta: { seller: r.seller, buyer: r.buyer, item: r.item, qty: r.qty, unitPrice },
            });
            moved = this.provTransfer('npc', r.seller, 'npc', r.buyer, { [r.item]: r.qty }, {
              eventType: 'npc_trade',
              goldAmount: total,
              note: `Traspaso comercial ${sellerDef.name} → ${buyerDef.name}`,
            });
            sellerNext.stock[r.item] = sHave - r.qty;
            if (sellerNext.stock[r.item] <= 0) delete sellerNext.stock[r.item];
            buyerNext.stock[r.item] = bHave + r.qty;
            this.store.save('npcs', sellerNext);
            this.store.save('npcs', buyerNext);
            this.store.flush();
          });
        } catch (error) {
          this.store.npcs.set(r.seller, sSaved);
          this.store.npcs.set(r.buyer, bSaved);
          this.store.dirty.clear();
          for (const [key, value] of dirtyBefore) this.store.dirty.set(key, value);
          throw error;
        }

        try {
          recordWorldEvent(this.store.db, {
            kind: 'npc_trade',
            actorName: buyerDef.name,
            npcId: r.buyer,
            summary: `${buyerDef.name} compró ${r.qty}× ${ITEMS[r.item]?.n ?? r.item} a ${sellerDef.name} por ${total} oro`,
            importance: 2,
          });
        } catch {}

        return { traded: true, seller: r.seller, buyer: r.buyer, item: r.item, qty: r.qty, unitPrice, total, moved };
      });

      if (out?.traded || (routeOverride && out)) return out;
    }
    return { traded: false, reason: 'no_eligible_route' };
  },

  tickNpcProduction(dt, hr) {
    this.tickNpcContracts?.();
    this._npcProdAcc = (this._npcProdAcc ?? 0) + dt;
    if (this._npcProdAcc < 10) return;
    this._npcProdAcc = 0;

    for (const npcId of NPC_MERCHANT_IDS) {
      const def = CITY_NPC_BY_ID[npcId];
      const eco = NPC_ECONOMY[npcId];
      const saved = this.store.npcs.get(npcId);
      if (!def || !eco || !saved) continue;
      if (hr < def.schedule.workStart || hr >= def.schedule.workEnd) continue;

      if (eco.harvest && (this.time - (saved.lastHarvest ?? 0)) >= eco.harvest.interval) {
        this.npcRunHarvestCycle(npcId);
      }
      const minWorkSecs = eco.produces?.length ? Math.min(...eco.produces.map(r => r.workSecs ?? 180)) : 240;
      if (eco.produces?.length && (this.time - (saved.lastCraft ?? 0)) >= minWorkSecs) {
        this.npcRunCraftCycle(npcId);
      }
    }

    if ((this.time - (this._lastInterNpcTrade ?? 0)) >= INTER_NPC_INTERVAL) {
      this._lastInterNpcTrade = this.time;
      this.npcRunInterNpcTrade();
    }
  },
};
