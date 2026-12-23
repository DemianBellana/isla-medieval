// Sistema autoritativo global de terrenos y parcelas persistentes.
// Garantiza propiedad única mundial, permisos configurables, venta/transferencia atómica y registro histórico.
import { randomUUID } from 'node:crypto';
import {
  PARCEL_SIZE, PARCEL_ROLES, PARCEL_CATEGORIES, PARCEL_CATEGORY_META,
  isValidParcelCategory, parcelCoord, parseParcelId, parcelBuyable, parcelPrice, parcelCategory,
} from '../../shared/parcels.js';
import { withResourceLock } from '../storage/lock.js';

const fail = msg => { throw new Error(msg); };
const CATALOG_STATUS_FILTERS = new Set(['all', 'available', 'owned', 'mine', 'forSale']);

export const parcelsSystem = {
  publicParcel(p) {
    if (!p) return null;
    const category = isValidParcelCategory(p.category) ? p.category : parcelCategory(p.px, p.pz);
    return {
      id: p.id, px: p.px, pz: p.pz, cx: p.cx, cz: p.cz,
      minX: p.px * PARCEL_SIZE, maxX: (p.px + 1) * PARCEL_SIZE,
      minZ: p.pz * PARCEL_SIZE, maxZ: (p.pz + 1) * PARCEL_SIZE,
      owner: p.owner, ownerName: p.ownerName,
      biome: p.biome, category, forSale: p.forSale ?? null,
      visitorAccess: p.visitorAccess !== false,
      members: p.members ?? {},
      boughtAt: p.boughtAt ?? 0,
    };
  },

  parcelAt(x, z) {
    const c = parcelCoord(x, z);
    return this.store.parcels.get(c.id) ?? null;
  },

  parcelRole(charId, parcel) {
    if (!parcel) return 'visitor';
    if (parcel.owner === charId) return 'owner';
    return parcel.members?.[charId]?.role ?? 'visitor';
  },

  canBuildOnParcel(c, x, z) {
    const p = this.parcelAt(x, z);
    if (!p) return true;
    const role = this.parcelRole(c.id, p);
    return role === 'owner' || role === 'collaborator';
  },

  canUseOnParcel(c, x, z) {
    const p = this.parcelAt(x, z);
    if (!p) return false;
    const role = this.parcelRole(c.id, p);
    return role === 'owner' || role === 'collaborator' || role === 'guest';
  },

  parcelStructs(parcel) {
    const info = parcelCoord(parcel.cx, parcel.cz);
    const out = [];
    for (const s of this.store.structures.values()) {
      if (s.x >= info.minX && s.x < info.maxX && s.z >= info.minZ && s.z < info.maxZ) out.push(s);
    }
    return out;
  },

  recordParcelTx(parcelId, kind, fromId, fromName, toId, toName, price) {
    const tx = {
      id: randomUUID(), parcelId, kind,
      fromId: fromId ?? null, fromName: fromName ?? 'Mundo',
      toId: toId ?? null, toName: toName ?? 'Mundo',
      price: price ?? 0, at: Math.round(this.time), realMs: Date.now(),
    };
    this.store.save('parcel_tx', tx);
    return tx;
  },

  broadcastParcel(p) {
    this.broadcast({ t: 'parcel', p: this.publicParcel(p) });
  },

  buildParcelCatalog(c, opts = {}) {
    const catFilter = opts.category ? String(opts.category) : 'all';
    if (catFilter !== 'all' && !isValidParcelCategory(catFilter)) fail('Categoría de parcela inválida');
    const statusFilter = opts.status ? String(opts.status) : 'all';
    if (!CATALOG_STATUS_FILTERS.has(statusFilter)) fail('Filtro de estado de parcela inválido');

    const radius = Math.max(4, Math.min(10, Number(opts.radius) || 8));
    const center = parcelCoord(c.x, c.z);
    const seen = new Map();

    const makeEntry = (px, pz, existing) => {
      const info = parcelCoord(px * PARCEL_SIZE + 1, pz * PARCEL_SIZE + 1);
      const check = existing ? { ok: true, biome: existing.biome } : parcelBuyable(px, pz);
      if (!existing && !check.ok) return null;
      const category = existing && isValidParcelCategory(existing.category) ? existing.category : parcelCategory(px, pz);
      const status = !existing ? 'available' : existing.owner === c.id ? 'mine' : existing.forSale ? 'forSale' : 'owned';
      return {
        id: info.id,
        px: info.px,
        pz: info.pz,
        cx: info.cx,
        cz: info.cz,
        minX: info.minX,
        maxX: info.maxX,
        minZ: info.minZ,
        maxZ: info.maxZ,
        size: PARCEL_SIZE,
        biome: existing?.biome ?? check.biome ?? '',
        category,
        categoryLabel: PARCEL_CATEGORY_META[category]?.label ?? category,
        status,
        price: existing?.forSale ?? parcelPrice(px, pz),
        basePrice: parcelPrice(px, pz),
        forSale: existing?.forSale ?? null,
        owner: existing?.owner ?? null,
        ownerName: existing?.ownerName ?? null,
        structs: existing ? this.parcelStructs(existing).length : 0,
        dist: Math.round(Math.hypot(info.cx - c.x, info.cz - c.z)),
      };
    };

    // 1) Incluir siempre todas las parcelas ya registradas en el mundo global (sin duplicados)
    for (const p of this.store.parcels.values()) {
      const e = makeEntry(p.px, p.pz, p);
      if (e) seen.set(e.id, e);
    }

    // 2) Escanear parcelas reales alrededor del jugador y del entorno de la ciudad
    const centers = [center, parcelCoord(0, 0)];
    for (const ctr of centers) {
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          const px = ctr.px + dx, pz = ctr.pz + dz;
          const id = `${px},${pz}`;
          if (seen.has(id)) continue;
          const e = makeEntry(px, pz, this.store.parcels.get(id) ?? null);
          if (e) seen.set(e.id, e);
        }
      }
    }

    const allEntries = [...seen.values()];
    const counts = {
      all: allEntries.length,
      granja: 0, residencial: 0, comercial: 0, especial: 0,
      available: 0, owned: 0, mine: 0, forSale: 0,
    };
    for (const e of allEntries) {
      counts[e.category] = (counts[e.category] ?? 0) + 1;
      if (e.status === 'available') counts.available++;
      else {
        counts.owned++;
        if (e.status === 'mine') counts.mine++;
        if (e.status === 'forSale') counts.forSale++;
      }
    }

    const filtered = allEntries.filter(e => {
      if (catFilter !== 'all' && e.category !== catFilter) return false;
      if (statusFilter === 'available' && e.status !== 'available') return false;
      if (statusFilter === 'owned' && e.status === 'available') return false;
      if (statusFilter === 'mine' && e.status !== 'mine') return false;
      if (statusFilter === 'forSale' && e.status !== 'forSale') return false;
      return true;
    }).sort((a, b) => a.dist - b.dist || a.id.localeCompare(b.id));

    return {
      category: catFilter,
      status: statusFilter,
      categories: PARCEL_CATEGORIES.map(k => PARCEL_CATEGORY_META[k]),
      counts,
      items: filtered.slice(0, 90),
      totalMatched: filtered.length,
    };
  },

  sendParcelPanel(sess, px, pz, catalogOpts = {}) {
    const c = sess.c;
    const info = parcelCoord(px * PARCEL_SIZE + 1, pz * PARCEL_SIZE + 1);
    const existing = this.store.parcels.get(info.id) ?? null;
    const check = parcelBuyable(info.px, info.pz);
    const basePrice = parcelPrice(info.px, info.pz);
    const category = existing && isValidParcelCategory(existing.category) ? existing.category : parcelCategory(info.px, info.pz);
    const role = this.parcelRole(c.id, existing);
    const structs = existing ? this.parcelStructs(existing).length : 0;
    const history = [...this.store.parcel_tx.values()]
      .filter(tx => tx.parcelId === info.id)
      .sort((a, b) => (b.realMs ?? 0) - (a.realMs ?? 0))
      .slice(0, 8);
    const catalog = this.buildParcelCatalog(c, catalogOpts);
    this.send(sess, {
      t: 'panel', kind: 'parcela',
      info, buyable: check.ok, reason: check.reason ?? '',
      biome: check.biome ?? existing?.biome ?? '',
      category, categoryMeta: PARCEL_CATEGORY_META[category],
      basePrice, parcel: this.publicParcel(existing),
      role, structs, history, catalog,
    });
  },

  parcelOp(sess, m = {}) {
    const c = sess.c;
    if (m.op === 'catalog') {
      this.onTutorialEvent?.(c, 'check_land');
      const target = m.id ? parseParcelId(String(m.id)) : parcelCoord(c.x, c.z);
      if (!target) fail('Parcela inválida');
      const catalogOpts = { category: m.category ?? 'all', status: m.status ?? 'all' };
      this.sendParcelPanel(sess, target.px, target.pz, catalogOpts);
      return this.buildParcelCatalog(c, catalogOpts);
    }

    const targetInfo = m.id ? parseParcelId(String(m.id)) : parcelCoord(c.x, c.z);
    if (!targetInfo) fail('Parcela inválida');

    if (m.op === 'inspect') {
      this.onTutorialEvent?.(c, 'check_land');
      return this.sendParcelPanel(sess, targetInfo.px, targetInfo.pz, { category: m.category ?? 'all', status: m.status ?? 'all' });
    }

    // Operaciones de escritura protegidas con bloqueo atómico por parcela
    return withResourceLock(`parcel:${targetInfo.id}`, () => {
      const existing = this.store.parcels.get(targetInfo.id) ?? null;

      if (m.op === 'buy') {
        const dist = Math.hypot(c.x - targetInfo.cx, c.z - targetInfo.cz);
        if (dist > 28) fail('Acercate a la parcela para comprarla');

        // Caso A: Parcela sin dueño en el mundo global
        if (!existing) {
          const check = parcelBuyable(targetInfo.px, targetInfo.pz);
          if (!check.ok) fail(check.reason);
          // No pisar estructuras existentes de otro jugador
          const foreign = this.parcelStructs(targetInfo).some(s => s.owner !== c.id);
          if (foreign) fail('Hay construcciones de otro jugador en esta parcela');
          const ownedCount = [...this.store.parcels.values()].filter(p => p.owner === c.id).length;
          if (ownedCount >= 6) fail('Alcanzaste el límite de 6 parcelas por personaje');
          const price = parcelPrice(targetInfo.px, targetInfo.pz);
          if (c.coins < price) fail(`Necesitás ${price} monedas de oro para comprar esta parcela`);

          c.coins -= price;
          const p = {
            id: targetInfo.id, px: targetInfo.px, pz: targetInfo.pz,
            cx: targetInfo.cx, cz: targetInfo.cz, biome: check.biome,
            category: parcelCategory(targetInfo.px, targetInfo.pz),
            owner: c.id, ownerName: c.name, forSale: null,
            visitorAccess: true, members: {}, boughtAt: Math.round(this.time),
          };
          this.store.save('parcels', p);
          this.ledgerSpend?.(c, price, 'sink:destroyed', 'parcel_claim', `Compra de parcela (${p.id})`, m.opId ?? null);
          this.recordParcelTx(p.id, 'claim', null, 'Mundo', c.id, c.name, price);
          this.recordGold(c, -price, `Compra de parcela (${p.id})`);
          this.store.flush();
          this.invChanged(c);
          this.broadcastParcel(p);
          this.note(sess, `📜 Parcela (${p.id}) registrada a tu nombre en el mundo global`);
          return this.sendParcelPanel(sess, p.px, p.pz);
        }

        // Caso B: Reventa de una parcela puesta en venta por su propietario actual
        if (existing.owner === c.id) fail('Ya sos el propietario de esta parcela');
        if (!existing.forSale || existing.forSale <= 0) fail(`Esta parcela pertenece a ${existing.ownerName} y no está en venta`);
        const price = existing.forSale;
        if (c.coins < price) fail(`Necesitás ${price} monedas de oro para comprarla`);

        const prevOwner = this.store.characters.get(existing.owner);
        const prevOwnerName = existing.ownerName;
        const prevOwnerId = existing.owner;
        c.coins -= price;
        if (prevOwner) {
          prevOwner.coins += price;
          this.ledgerPlayerTransfer?.(c, prevOwner, price, 'parcel_resale', `Reventa de parcela (${existing.id})`, m.opId ?? null);
          this.recordGold(prevOwner, price, `Venta de parcela (${existing.id}) a ${c.name}`);
          this.invChanged(prevOwner);
        }
        existing.owner = c.id;
        existing.ownerName = c.name;
        existing.forSale = null;
        existing.members = {};
        // Las construcciones vinculadas a la parcela pasan con la escritura
        for (const s of this.parcelStructs(existing)) {
          s.owner = c.id;
          s.ownerName = c.name;
          this.structChanged(s);
        }
        this.store.save('parcels', existing);
        this.recordParcelTx(existing.id, 'sale', prevOwnerId, prevOwnerName, c.id, c.name, price);
        this.recordGold(c, -price, `Compra de parcela (${existing.id}) a ${prevOwnerName}`);
        this.store.flush();
        this.invChanged(c);
        this.broadcastParcel(existing);
        this.note(sess, `📜 Compraste la parcela (${existing.id}) de ${prevOwnerName}`);
        return this.sendParcelPanel(sess, existing.px, existing.pz);
      }

      if (!existing) fail('Esta parcela todavía no tiene dueño');
      if (existing.owner !== c.id) fail(`Solo el propietario (${existing.ownerName}) puede gestionar esta parcela`);

      if (m.op === 'listSale') {
        const price = m.price == null || m.price === 0 ? null : Number(m.price);
        if (price !== null && (!Number.isInteger(price) || price < 10 || price > 50000)) fail('Precio inválido (10 a 50.000 oro)');
        existing.forSale = price;
        this.store.save('parcels', existing);
        this.store.flush();
        this.broadcastParcel(existing);
        this.note(sess, price ? `Parcela (${existing.id}) puesta en venta por ${price} oro` : `Parcela (${existing.id}) retirada de la venta`);
        return this.sendParcelPanel(sess, existing.px, existing.pz);
      }

      if (m.op === 'setRole') {
        const name = String(m.name ?? '').trim();
        const role = String(m.role ?? 'visitor');
        if (!PARCEL_ROLES.includes(role) && role !== 'remove') fail('Permiso inválido');
        const target = [...this.store.characters.values()].find(ch => ch.name.toLowerCase() === name.toLowerCase());
        if (!target) fail('Jugador no encontrado');
        if (target.id === c.id) fail('Ya sos el propietario');
        existing.members ??= {};
        if (role === 'remove') delete existing.members[target.id];
        else existing.members[target.id] = { name: target.name, role };
        this.store.save('parcels', existing);
        this.store.flush();
        this.broadcastParcel(existing);
        this.note(sess, role === 'remove' ? `Permiso revocado a ${target.name}` : `${target.name} ahora es ${role} en (${existing.id})`);
        return this.sendParcelPanel(sess, existing.px, existing.pz);
      }

      if (m.op === 'transfer') {
        const name = String(m.name ?? '').trim();
        const target = [...this.store.characters.values()].find(ch => ch.name.toLowerCase() === name.toLowerCase());
        if (!target) fail('Jugador destino no encontrado');
        if (target.id === c.id) fail('Ya sos el propietario');
        existing.owner = target.id;
        existing.ownerName = target.name;
        existing.forSale = null;
        existing.members = {};
        for (const s of this.parcelStructs(existing)) {
          s.owner = target.id;
          s.ownerName = target.name;
          this.structChanged(s);
        }
        this.store.save('parcels', existing);
        this.recordParcelTx(existing.id, 'transfer', c.id, c.name, target.id, target.name, 0);
        this.store.flush();
        this.broadcastParcel(existing);
        this.note(sess, `📜 Transferiste la parcela (${existing.id}) a ${target.name}`);
        return this.sendParcelPanel(sess, existing.px, existing.pz);
      }

      fail('Acción de parcela inválida');
    });
  },
};
