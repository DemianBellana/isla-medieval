// Mercado, puestos de venta, intercambio seguro y chat.
import { randomUUID } from 'node:crypto';
import { SPAWN } from '../../shared/world.js';
import { ITEMS, levelOf } from '../../shared/data.js';
import { count } from './actions.js';
import { NET_RULES } from '../../shared/fishing.js';
import { marketTaxAmount } from '../../shared/gold.js';
import { isFish } from './nets.js';

const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const fail = msg => { throw new Error(msg); };
const item = k => typeof k === 'string' && Object.hasOwn(ITEMS, k) ? k : fail('Objeto inválido');
const price = p => Number.isInteger(p) && p > 0 && p <= 1e6 ? p : fail('Precio inválido');

export const economy = {
  // stall = id del puesto, o null para el mercado de la plaza
  marketAccess(c, stall) {
    if (stall) {
      const s = this.store.structures.get(String(stall));
      if (!s?.stall || d2(s, c) > 5) fail('El puesto está lejos');
      return s;
    }
    if (d2(c, SPAWN) > SPAWN.r) fail('El mercado general está en la plaza central');
    return null;
  },
  sendMarket(sess, stall) {
    const list = [...this.store.listings.values()].filter(l => l.stall === (stall ?? null)).slice(0, 100)
      .map(l => ({ ...l, mine: l.seller === sess.c.id }));
    this.send(sess, { t: 'market', stall: stall ?? null, list });
  },
  market(sess, m) {
    const c = sess.c, stall = m.stall ? String(m.stall) : null;
    const s = this.marketAccess(c, stall);
    if (m.op === 'sell') {
      item(m.item); count(m.qty); price(m.price);
      if (s && s.owner !== c.id) fail('Solo el dueño vende en su puesto');
      if ([...this.store.listings.values()].filter(l => l.seller === c.id).length >= 20) fail('Máximo 20 publicaciones');
      if (isFish(m.item)) {
        const listed = [...this.store.listings.values()].filter(l => l.seller === c.id && isFish(l.item)).reduce((a, l) => a + l.qty, 0);
        if (listed + m.qty > NET_RULES.marketFishLimit) fail(`Máximo ${NET_RULES.marketFishLimit} peces publicados por vendedor (tenés ${listed})`);
      }
      this.assertNotWorn(c, { [m.item]: m.qty });
      this.take(c, { [m.item]: m.qty }, false);                    // queda en depósito
      const lid = randomUUID();
      this.store.save('listings', { id: lid, seller: c.id, sellerName: c.name, item: m.item, qty: m.qty, price: m.price, stall });
      this.provTransfer('player', c.id, 'market', lid, { [m.item]: m.qty }, { eventType: 'market_list', goldAmount: m.price, note: `Publicado por ${c.name}` });
    } else if (m.op === 'buy' || m.op === 'cancel') {
      const l = this.store.listings.get(String(m.id));
      if (!l || l.stall !== stall) fail('Esa publicación ya no existe');
      this.room(c, { [l.item]: l.qty });
      if (m.op === 'cancel') {
        if (l.seller !== c.id) fail('No es tuya');
      } else {
        if (l.seller === c.id) fail('Es tu propia publicación');
        if (c.coins < l.price) fail('No te alcanzan las monedas');
        const seller = this.store.characters.get(l.seller);
        const tax = marketTaxAmount(l.price, !!stall, levelOf(seller.xp.comercio), !!seller.hasPatent);
        const net = Math.max(0, l.price - tax);
        c.coins -= l.price;
        seller.coins += net;                                 // cobra aunque esté desconectado (neto tras tasa)
        if (net > 0) this.ledgerPlayerTransfer?.(c, seller, net, 'market_sale', `Venta mercado: ${l.qty} ${ITEMS[l.item].n}`, m.opId ?? null);
        if (tax > 0) this.ledgerMarketTax?.(c, tax, `Tasa de mercado (${l.qty} ${ITEMS[l.item].n})`, m.opId ?? null);
        this.recordGold(c, -l.price, `Compra: ${l.qty} ${ITEMS[l.item].n}`);
        this.recordGold(seller, net, `Venta: ${l.qty} ${ITEMS[l.item].n}${tax ? ` (tasa -${tax})` : ''}`);
        this.addXp(c, 'comercio', 2);
        this.addXp(seller, 'comercio', 3);
        this.invChanged(seller);
        this.grantXp(c, 12, 'comercio', 'market');
        this.grantXp(seller, 12, 'comercio', 'market');
        this.onTutorialTrade?.(c, 'buy');
        this.onTutorialTrade?.(seller, 'sell');
        const ss = this.online.get(seller.id);
        if (ss) this.note(ss, `🪙 Vendiste ${l.qty} ${ITEMS[l.item].n} por +${net} oro${tax ? ` (tasa ${tax})` : ''}`);
      }
      this.provTransfer('market', l.id, 'player', c.id, { [l.item]: l.qty }, {
        eventType: m.op === 'buy' ? 'market_buy' : 'market_cancel',
        goldAmount: m.op === 'buy' ? l.price : 0,
        note: m.op === 'buy' ? `Comprado en mercado a ${l.sellerName}` : 'Publicación cancelada',
      });
      this.store.remove('listings', l.id);
      this.give(c, { [l.item]: l.qty }, false);
    }
    if (m.op !== 'list') this.store.flush();
    this.sendMarket(sess, stall);
  },

  tradeView(t) {
    for (const [i, id] of t.ids.entries()) {
      const s = this.online.get(id);
      if (s) this.send(s, { t: 'trade', with: this.online.get(t.ids[1 - i])?.c.name, mine: t.offer[i], theirs: t.offer[1 - i], ok: [t.ok[i], t.ok[1 - i]] });
    }
  },
  cancelTrade(charId, reason) {
    const t = this.trades.get(charId);
    if (!t) return;
    for (const id of t.ids) {
      this.trades.delete(id);
      const s = this.online.get(id);
      if (s) this.send(s, { t: 'tradeEnd', reason });
    }
  },
  checkTrade(sess) {
    const t = this.trades.get(sess.c.id);
    if (t && d2(this.online.get(t.ids[0]).c, this.online.get(t.ids[1]).c) > 8) this.cancelTrade(sess.c.id, 'Se alejaron demasiado');
  },
  trade(sess, m) {
    const c = sess.c;
    if (m.op === 'request') {
      const o = [...this.online.values()].filter(o => o !== sess && !o.c.dead && d2(o.c, c) < 5).sort((a, b) => d2(a.c, c) - d2(b.c, c))[0];
      if (!o) fail('No hay ningún jugador al lado tuyo');
      if (this.trades.has(c.id) || this.trades.has(o.c.id)) fail('Hay otro intercambio en curso');
      if (o.invite === c.id) fail('Ya enviaste la invitación');
      if (sess.invite === o.c.id) {                          // el otro ya me había invitado: se abre
        sess.invite = null;
        const t = { ids: [o.c.id, c.id], offer: [{ items: {}, coins: 0 }, { items: {}, coins: 0 }], ok: [false, false] };
        this.trades.set(o.c.id, t); this.trades.set(c.id, t);
        return this.tradeView(t);
      }
      o.invite = c.id;
      this.note(o, `${c.name} quiere comerciar. Acercate y apretá T para aceptar.`);
      return this.note(sess, `Invitación enviada a ${o.c.name}`);
    }
    const t = this.trades.get(c.id);
    if (!t) fail('No hay intercambio activo');
    const i = t.ids.indexOf(c.id);
    if (m.op === 'cancel') return this.cancelTrade(c.id, 'Intercambio cancelado');
    if (m.op === 'offer') {
      const items = {};
      for (const [k, q] of Object.entries(m.items ?? {}).slice(0, 40)) items[item(k)] = count(q);
      const coins = Number.isInteger(m.coins) && m.coins >= 0 ? m.coins : fail('Monedas inválidas');
      if (!this.has(c, items) || coins > c.coins) fail('No tenés eso');
      this.assertNotWorn(c, items);
      t.offer[i] = { items, coins };
      t.ok = [false, false];                                 // cualquier cambio anula las confirmaciones
    } else if (m.op === 'confirm') {
      // se confirma exactamente lo que se ve en pantalla
      if (JSON.stringify(m.seen) !== JSON.stringify(t.offer[1 - i])) fail('La oferta cambió, revisala');
      t.ok[i] = true;
      if (t.ok[0] && t.ok[1]) return this.completeTrade(t);
    }
    this.tradeView(t);
  },
  completeTrade(t) {
    const [a, b] = t.ids.map(id => this.online.get(id).c);
    const [oa, ob] = t.offer;
    try {                                                    // se valida TODO antes de mover nada
      if (!this.has(a, oa.items) || !this.has(b, ob.items) || a.coins < oa.coins || b.coins < ob.coins) fail('Alguien ya no tiene lo ofrecido');
      this.room(a, ob.items, oa.items); this.room(b, oa.items, ob.items);
      this.assertNotWorn(a, oa.items); this.assertNotWorn(b, ob.items);
    } catch (e) { return this.cancelTrade(a.id, e.message); }
    this.take(a, oa.items, false); this.take(b, ob.items, false);
    const dA = ob.coins - oa.coins, dB = oa.coins - ob.coins;
    a.coins += dA; b.coins += dB;
    if (dA < 0) this.ledgerPlayerTransfer?.(a, b, -dA, 'p2p_trade', `Intercambio ${a.name} → ${b.name}`);
    else if (dB < 0) this.ledgerPlayerTransfer?.(b, a, -dB, 'p2p_trade', `Intercambio ${b.name} → ${a.name}`);
    if (dA) this.recordGold(a, dA, `Intercambio con ${b.name}`);
    if (dB) this.recordGold(b, dB, `Intercambio con ${a.name}`);
    this.addXp(a, 'comercio', 2); this.addXp(b, 'comercio', 2);
    this.provTransfer('player', a.id, 'player', b.id, oa.items, { eventType: 'p2p_trade', goldAmount: Math.max(0, dA), note: `Intercambio P2P con ${b.name}` });
    this.provTransfer('player', b.id, 'player', a.id, ob.items, { eventType: 'p2p_trade', goldAmount: Math.max(0, dB), note: `Intercambio P2P con ${a.name}` });
    this.give(a, ob.items, false); this.give(b, oa.items, false);
    this.store.flush();
    this.cancelTrade(a.id, 'Intercambio completado');
  },

  chat(sess, { text }) {
    if (typeof text !== 'string' || !(text = text.replace(/[\x00-\x1f]/g, '').trim().slice(0, 200))) return;
    if (!this.cooldown(sess, 'chat', 0.5)) return;
    const [cmd, name, ...rest] = text.split(' ');
    if (cmd === '/w') {
      const o = [...this.online.values()].find(o => o.c.name.toLowerCase() === name?.toLowerCase());
      if (!o) fail('Ese jugador no está conectado');
      const msg = { t: 'chat', from: sess.c.name, to: o.c.name, text: rest.join(' ') };
      this.send(o, msg);
      if (o !== sess) this.send(sess, msg);
    } else if (cmd === '/permitir' || cmd === '/quitar') this.perm(sess, { name, allow: cmd === '/permitir' });
    else this.broadcast({ t: 'chat', from: sess.c.name, text });
  },
};
