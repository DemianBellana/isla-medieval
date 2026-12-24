import { randomUUID } from 'node:crypto';
import { CITY_NPC_BY_ID } from '../../shared/npcs.js';
import { NPC_ECONOMY, NPC_MERCHANT_IDS, INTER_NPC_ROUTES } from '../../shared/npc-economy.js';
import { ITEMS } from '../../shared/data.js';
import { runAtomic } from '../storage/ledger-db.js';
import { isResourceLocked, withResourceLock } from '../storage/lock.js';

const CONTRACT_TTL = 3600;
const CONTRACT_REPEAT_COOLDOWN = 3600;
const CONTRACT_REFRESH_INTERVAL = 60;
const MAX_REQUEST_QTY = 10;

function initContractState(saved) {
  saved.contracts ??= { current: null, history: [], nextOfferAt: 0 };
  saved.contracts.history ??= [];
  return saved.contracts;
}

function itemLabel(item) {
  return ITEMS[item]?.n ?? item;
}

export const npcContractsSystem = {
  getNpcReservedContractStock(npcId, item) {
    const current = this.store.npcs.get(npcId)?.contracts?.current;
    if (!current || !['available', 'active'].includes(current.status) || current.reward?.item !== item) return 0;
    return current.reward.qty;
  },

  refreshNpcContract(npcId, force = false) {
    if (!NPC_MERCHANT_IDS.includes(npcId)) return null;
    const refresh = () => {
      const saved = this.store.npcs.get(npcId);
      const def = CITY_NPC_BY_ID[npcId];
      const eco = NPC_ECONOMY[npcId];
      if (!saved || !def || !eco) return null;

      const state = initContractState(saved);
      let changed = false;
      if (state.current && this.time >= state.current.expiresAt) {
        this._closeNpcContract(saved, 'expired');
        changed = true;
      }

      if (!state.current && (force || this.time >= (state.nextOfferAt ?? 0))) {
        state.current = this._createNpcContract(npcId, saved);
        state.nextOfferAt = this.time + CONTRACT_REFRESH_INTERVAL;
        changed = true;
      }
      if (changed) {
        this.store.save('npcs', saved);
        this.store.flush();
      }
      return state.current;
    };
    const lockKey = `npc:${npcId}`;
    return isResourceLocked(lockKey) ? refresh() : withResourceLock(lockKey, refresh);
  },

  _createNpcContract(npcId, saved) {
    const def = CITY_NPC_BY_ID[npcId];
    const eco = NPC_ECONOMY[npcId];
    const shortages = new Map((this.getNpcShortages(npcId) ?? []).map(row => [row.item, row.deficit]));
    const recent = new Set((saved.contracts.history ?? [])
      .filter(row => this.time - (row.closedAt ?? 0) < CONTRACT_REPEAT_COOLDOWN)
      .map(row => row.signature));
    const needs = (eco.buys ?? []).map(rule => {
      const have = Math.max(0, saved.stock?.[rule.item] ?? 0);
      const room = Math.max(0, rule.max - have);
      const shortage = shortages.get(rule.item);
      const deficit = shortage ?? Math.max(0, rule.target - have);
      return {
        item: rule.item,
        maxQty: Math.min(MAX_REQUEST_QTY, room, deficit),
        urgent: shortage != null,
      };
    }).filter(row => row.maxQty > 0)
      .sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.maxQty - a.maxQty || a.item.localeCompare(b.item));

    const recipeInputs = new Set((eco.produces ?? []).flatMap(recipe => Object.keys(recipe.in ?? {})));
    const interTradeItems = new Set(INTER_NPC_ROUTES.map(route => route.item));
    const rewards = (def.stock ?? []).filter(stock => ITEMS[stock.item]
      && !recipeInputs.has(stock.item)
      && !interTradeItems.has(stock.item)
      && (saved.stock?.[stock.item] ?? 0) > 0)
      .map(stock => ({
        item: stock.item,
        available: Math.max(0, (saved.stock?.[stock.item] ?? 0) - this.getNpcReservedContractStock(npcId, stock.item)),
        unitValue: this.getNpcSellPrice(npcId, stock.item) ?? stock.price,
      }))
      .filter(row => row.available > 0)
      .sort((a, b) => a.unitValue - b.unitValue || a.item.localeCompare(b.item));

    const priorNeeds = needs;
    for (const need of priorNeeds) {
      const buyPrice = this.getNpcBuyPrice(npcId, need.item) ?? ITEMS[need.item]?.val ?? 1;
      if (buyPrice <= 0) continue;
      for (const reward of rewards) {
        if (reward.item === need.item) continue;
        const signature = `${need.item}:${reward.item}`;
        if (recent.has(signature)) continue;
        const minNeedQty = Math.max(1, Math.ceil(reward.unitValue / buyPrice));
        if (minNeedQty > need.maxQty) continue;
        const requestQty = Math.min(need.maxQty, Math.max(minNeedQty, Math.min(5, need.maxQty)));
        const rewardQty = Math.min(reward.available, Math.floor((requestQty * buyPrice) / reward.unitValue));
        if (rewardQty < 1) continue;

        return {
          id: `npc_contract_${randomUUID()}`,
          npcId,
          request: { item: need.item, qty: requestQty },
          reward: { item: reward.item, qty: rewardQty },
          maxRequestQty: need.maxQty,
          minRequestQty: minNeedQty,
          maxRewardQty: reward.available,
          requestUnitValue: buyPrice,
          rewardUnitValue: reward.unitValue,
          status: 'available',
          createdAt: this.time,
          expiresAt: this.time + CONTRACT_TTL,
          acceptedBy: null,
          rejectedBy: {},
          negotiations: 0,
          signature,
        };
      }
    }
    return null;
  },

  _closeNpcContract(saved, status) {
    const state = initContractState(saved);
    if (!state.current) return;
    state.history.unshift({ ...state.current, status, closedAt: this.time });
    state.history = state.history.slice(0, 30);
    state.current = null;
    state.nextOfferAt = this.time + 1;
  },

  getNpcContracts(npcId, charId) {
    this.refreshNpcContract(npcId, true);
    const saved = this.store.npcs.get(npcId);
    if (!saved || !NPC_MERCHANT_IDS.includes(npcId)) return { contract: null, history: [] };
    const state = initContractState(saved);
    const current = state.current;
    let contract = null;
    if (current) {
      const own = current.status === 'active' && current.acceptedBy === String(charId);
      const rejected = Boolean(current.rejectedBy?.[String(charId)]);
      const status = current.status === 'active' ? (own ? 'active' : 'claimed') : rejected ? 'rejected' : 'available';
      const counterQty = Math.max(current.minRequestQty, Math.floor(current.request.qty / 2));
      const counterReward = Math.min(current.maxRewardQty, Math.floor(counterQty * current.requestUnitValue / current.rewardUnitValue));
      contract = {
        id: current.id,
        status,
        request: { ...current.request, name: itemLabel(current.request.item) },
        reward: { ...current.reward, name: itemLabel(current.reward.item) },
        expiresAt: current.expiresAt,
        remainingSec: Math.max(0, Math.ceil(current.expiresAt - this.time)),
        canComplete: own && (this.store.characters.get(String(charId))?.inv?.[current.request.item] ?? 0) >= current.request.qty,
        counterOffer: own && current.negotiations < 1 && counterQty < current.request.qty && counterReward > 0
          ? { request: { item: current.request.item, qty: counterQty, name: itemLabel(current.request.item) }, reward: { item: current.reward.item, qty: counterReward, name: itemLabel(current.reward.item) } }
          : null,
      };
    }
    const history = state.history.slice(0, 3).map(row => ({
      id: row.id,
      status: row.status,
      request: { ...row.request, name: itemLabel(row.request.item) },
      reward: { ...row.reward, name: itemLabel(row.reward.item) },
    }));
    return { contract, history };
  },

  acceptNpcContract(sess, npcId, contractId) {
    return withResourceLock(`npc:${npcId}`, () => {
      const saved = this.store.npcs.get(npcId);
      const current = saved?.contracts?.current;
      const charId = String(sess.c.id);
      if (!current || current.id !== contractId || current.status !== 'available') throw new Error('Ese encargo ya no está disponible');
      if (current.rejectedBy?.[charId]) throw new Error('Ya rechazaste este encargo');
      current.status = 'active';
      current.acceptedBy = charId;
      current.acceptedAt = this.time;
      current.expiresAt = this.time + CONTRACT_TTL;
      this.store.save('npcs', saved);
      this.store.flush();
      return { ok: true, message: `Aceptaste el encargo de ${current.request.qty} ${itemLabel(current.request.item)} por ${current.reward.qty} ${itemLabel(current.reward.item)}` };
    });
  },

  rejectNpcContract(sess, npcId, contractId) {
    return withResourceLock(`npc:${npcId}`, () => {
      const saved = this.store.npcs.get(npcId);
      const current = saved?.contracts?.current;
      const charId = String(sess.c.id);
      if (!current || current.id !== contractId) throw new Error('Ese encargo ya no está disponible');
      if (current.status === 'active' && current.acceptedBy === charId) {
        this._closeNpcContract(saved, 'rejected');
        this.store.save('npcs', saved);
        this.store.flush();
        return { ok: true, message: 'Cancelaste el encargo sin entregar materiales ni recibir recompensa' };
      }
      if (current.status !== 'available') throw new Error('Ese encargo ya no está disponible');
      current.rejectedBy ??= {};
      current.rejectedBy[charId] = this.time;
      this.store.save('npcs', saved);
      this.store.flush();
      return { ok: true, message: 'Rechazaste el encargo; no se modificaron inventarios ni oro' };
    });
  },

  negotiateNpcContract(sess, npcId, contractId, requestedQty) {
    return withResourceLock(`npc:${npcId}`, () => {
      const saved = this.store.npcs.get(npcId);
      const current = saved?.contracts?.current;
      const qty = Number(requestedQty);
      if (!current || current.id !== contractId || current.status !== 'active' || current.acceptedBy !== String(sess.c.id)) {
        throw new Error('No tenés este encargo activo');
      }
      if (current.negotiations >= 1) throw new Error('Este encargo ya tuvo una negociación');
      if (!Number.isInteger(qty) || qty < current.minRequestQty || qty >= current.request.qty || qty > current.maxRequestQty) {
        throw new Error('La cantidad propuesta está fuera de los límites del encargo');
      }
      const rewardQty = Math.min(current.maxRewardQty, Math.floor(qty * current.requestUnitValue / current.rewardUnitValue));
      if (rewardQty < 1) throw new Error('Esa cantidad no alcanza para una recompensa disponible');
      current.request.qty = qty;
      current.reward.qty = rewardQty;
      current.negotiations = 1;
      this.store.save('npcs', saved);
      this.store.flush();
      return { ok: true, message: `Nuevo acuerdo: ${qty} ${itemLabel(current.request.item)} por ${rewardQty} ${itemLabel(current.reward.item)}` };
    });
  },

  completeNpcContract(sess, npcId, contractId) {
    const c = sess.c;
    return withResourceLock(`npc:${npcId}`, () => {
      const saved = this.store.npcs.get(npcId);
      const current = saved?.contracts?.current;
      if (!current || current.id !== contractId || current.status !== 'active' || current.acceptedBy !== String(c.id)) {
        throw new Error('No tenés este encargo activo');
      }
      if (this.time >= current.expiresAt) throw new Error('El encargo venció');
      if (!this.has(c, { [current.request.item]: current.request.qty })) {
        throw new Error(`Te faltan ${current.request.qty} ${itemLabel(current.request.item)}`);
      }
      const rewardAvailable = saved.stock?.[current.reward.item] ?? 0;
      if (rewardAvailable < current.reward.qty) throw new Error('La recompensa ya no está disponible; no se consumieron tus materiales');
      const nextInv = { ...c.inv };
      nextInv[current.request.item] -= current.request.qty;
      if (!nextInv[current.request.item]) delete nextInv[current.request.item];
      nextInv[current.reward.item] = (nextInv[current.reward.item] ?? 0) + current.reward.qty;
      if (this.weight(nextInv) > this.maxVitals(c).maxWeight) throw new Error('No tenés espacio para cargar la recompensa');

      const nextChar = { ...c, inv: nextInv };
      const nextNpc = structuredClone(saved);
      nextNpc.stock[current.request.item] = (nextNpc.stock[current.request.item] ?? 0) + current.request.qty;
      nextNpc.stock[current.reward.item] -= current.reward.qty;
      if (nextNpc.stock[current.reward.item] <= 0) delete nextNpc.stock[current.reward.item];
      this._closeNpcContract(nextNpc, 'completed');

      runAtomic(this.store.db, () => {
        this.provTransfer('player', c.id, 'npc', npcId, { [current.request.item]: current.request.qty }, {
          eventType: 'npc_contract_delivery',
          note: `Entrega del encargo ${current.id} a ${CITY_NPC_BY_ID[npcId].name}`,
        });
        this.provTransfer('npc', npcId, 'player', c.id, { [current.reward.item]: current.reward.qty }, {
          eventType: 'npc_contract_reward',
          note: `Recompensa física del encargo ${current.id} de ${CITY_NPC_BY_ID[npcId].name}`,
        });
        this.store.save('characters', nextChar);
        this.store.save('npcs', nextNpc);
        this.store.flush();
      });

      Object.assign(c, nextChar);
      this.store.characters.set(c.id, c);
      return {
        ok: true,
        request: current.request,
        reward: current.reward,
        message: `Encargo completado: entregaste ${current.request.qty} ${itemLabel(current.request.item)} y recibiste ${current.reward.qty} ${itemLabel(current.reward.item)}`,
      };
    });
  },

  tickNpcContracts() {
    if (this.time - (this._npcContractsTickAt ?? -CONTRACT_REFRESH_INTERVAL) < CONTRACT_REFRESH_INTERVAL) return;
    this._npcContractsTickAt = this.time;
    for (const npcId of NPC_MERCHANT_IDS) this.refreshNpcContract(npcId);
  },
};
