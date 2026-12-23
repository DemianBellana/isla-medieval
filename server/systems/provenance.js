// Servicio de dominio para la Procedencia Real de Objetos en Isla Primitiva.
// Mantiene los inventarios existentes (c.inv, cofres, mercado, barcos, carretas, bolsas, hornos, NPCs)
// 100% sincronizados con el Libro Mayor de Activos Físicos (item_assets + item_lineage + item_events).
import { CITY_NPC_BY_ID } from '../../shared/npcs.js';
import { ITEMS, PIECES } from '../../shared/data.js';
import {
  createAssetRows,
  ensureHolderItemBacked,
  transferHolderItem,
  consumeHolderItem,
  getAssetDossier,
  listHolderItemAssets,
} from '../storage/provenance-db.js';

const fail = msg => { throw new Error(msg); };

export const provenanceSystem = {
  _holderLabel(kind, id) {
    if (kind === 'player') return this.store.characters.get(String(id))?.name ?? String(id);
    if (kind === 'npc') return CITY_NPC_BY_ID[String(id)]?.name ?? String(id);
    if (kind === 'chest' || kind === 'furnace') {
      const s = this.store.structures.get(String(id));
      return s ? `${PIECES[s.type]?.n ?? s.type} de ${s.ownerName}` : String(id);
    }
    if (kind === 'boat') return `Barco (${this.store.boats.get(String(id))?.ownerName ?? id})`;
    if (kind === 'cart') return `Carreta (${this.store.carts.get(String(id))?.ownerName ?? id})`;
    if (kind === 'market') return 'Mercado';
    if (kind === 'bag') return 'Bolsa en suelo';
    if (kind === 'world') return 'Desplegado en mundo';
    return String(id ?? kind);
  },

  // Migración idempotente al arrancar: respalda inventarios preexistentes sin duplicar nunca
  initProvenance() {
    const db = this.store?.db;
    if (!db) return;
    const syncInv = (holderKind, holderId, inv, holderName = '') => {
      if (!inv) return;
      for (const [k, q] of Object.entries(inv)) {
        if (q > 0 && ITEMS[k]) {
          ensureHolderItemBacked(db, {
            holderKind, holderId, holderName: holderName || this._holderLabel(holderKind, holderId),
            itemKey: k, expectedQty: q, worldTime: this.time, originKind: 'genesis',
          });
        }
      }
    };
    for (const c of this.store.characters.values()) syncInv('player', c.id, c.inv, c.name);
    for (const s of this.store.structures.values()) {
      if (s.inv) syncInv('chest', s.id, s.inv);
      if (s.smelt?.out) syncInv('furnace', s.id, s.smelt.out);
    }
    for (const l of this.store.listings.values()) syncInv('market', l.id, { [l.item]: l.qty }, `Publicación de ${l.sellerName}`);
    for (const b of this.store.bags.values()) syncInv('bag', b.id, b.inv);
    for (const bt of this.store.boats.values()) syncInv('boat', bt.id, bt.inv);
    for (const ct of this.store.carts.values()) syncInv('cart', ct.id, ct.inv);
    for (const n of this.store.npcs.values()) syncInv('npc', n.id, n.stock, CITY_NPC_BY_ID[n.id]?.name ?? n.id);
  },

  provMint(holderKind, holderId, itemKey, qty, opts = {}) {
    if (!this.store?.db || !itemKey || !(qty > 0)) return [];
    return createAssetRows(this.store.db, {
      holderKind,
      holderId: String(holderId),
      holderName: opts.holderName ?? this._holderLabel(holderKind, holderId),
      itemKey,
      qty,
      originKind: opts.originKind ?? 'genesis',
      actorKind: opts.actorKind ?? holderKind,
      actorId: opts.actorId ?? holderId,
      actorName: opts.actorName ?? this._holderLabel(opts.actorKind ?? holderKind, opts.actorId ?? holderId),
      crafterKind: opts.crafterKind ?? '',
      crafterId: opts.crafterId ?? '',
      crafterName: opts.crafterName ?? '',
      biome: opts.biome ?? '',
      worldTime: this.time,
      meta: opts.meta ?? {},
      lineage: opts.lineage ?? [],
      note: opts.note ?? '',
    });
  },

  provMintBatch(holderKind, holderId, items, opts = {}) {
    const out = [];
    for (const [k, q] of Object.entries(items ?? {})) {
      if (q > 0 && ITEMS[k]) out.push(...this.provMint(holderKind, holderId, k, q, opts));
    }
    return out;
  },

  provTransfer(fromKind, fromId, toKind, toId, items, opts = {}) {
    if (!this.store?.db) return [];
    const moved = [];
    const entries = Object.entries(items ?? {}).filter(([k, q]) => q > 0 && ITEMS[k]);
    entries.forEach(([k, q], idx) => {
      moved.push(...transferHolderItem(this.store.db, {
        fromKind,
        fromId: String(fromId),
        fromName: opts.fromName ?? this._holderLabel(fromKind, fromId),
        toKind,
        toId: String(toId),
        toName: opts.toName ?? this._holderLabel(toKind, toId),
        itemKey: k,
        qty: q,
        eventType: opts.eventType ?? 'transfer',
        goldAmount: idx === 0 ? (opts.goldAmount ?? 0) : 0,
        worldTime: this.time,
        note: opts.note ?? '',
      }));
    });
    return moved;
  },

  provConsume(holderKind, holderId, items, opts = {}) {
    if (!this.store?.db) return [];
    const consumed = [];
    for (const [k, q] of Object.entries(items ?? {})) {
      if (q > 0 && ITEMS[k]) {
        consumed.push(...consumeHolderItem(this.store.db, {
          holderKind,
          holderId: String(holderId),
          holderName: opts.holderName ?? this._holderLabel(holderKind, holderId),
          itemKey: k,
          qty: q,
          finalStatus: opts.finalStatus ?? 'consumed',
          eventType: opts.eventType ?? 'consumed',
          worldTime: this.time,
          note: opts.note ?? '',
        }));
      }
    }
    return consumed;
  },

  provBreakOrDestroy(holderKind, holderId, itemKey, qty = 1, kind = 'broken', note = '') {
    return this.provConsume(holderKind, holderId, { [itemKey]: qty }, {
      finalStatus: kind === 'destroyed' ? 'destroyed' : 'broken',
      eventType: kind === 'destroyed' ? 'destroyed' : 'broken',
      note,
    });
  },

  provInspectItem(holderKind, holderId, itemKey) {
    if (!this.store?.db) return [];
    return listHolderItemAssets(this.store.db, holderKind, holderId, itemKey, 8);
  },

  provGetAssetHistory(assetId) {
    if (!this.store?.db) return null;
    return getAssetDossier(this.store.db, String(assetId), 3);
  },

  // Consulta segura desde cliente (inspección de procedencia en inventario, cofre o tienda NPC)
  provenanceOp(sess, m = {}) {
    const c = sess.c;
    const op = String(m.op ?? 'inspect');
    if (op === 'inspect') {
      const itemKey = String(m.item ?? '');
      if (!ITEMS[itemKey]) fail('Objeto inválido');
      const holderKind = m.npcId ? 'npc' : 'player';
      const holderId = m.npcId ? String(m.npcId) : c.id;
      const assets = this.provInspectItem(holderKind, holderId, itemKey);
      this.send(sess, { t: 'provenance', itemKey, holderKind, holderId, assets });
      return { assets };
    }
    if (op === 'asset') {
      const dossier = this.provGetAssetHistory(String(m.assetId ?? ''));
      if (!dossier) fail('Registro de procedencia no encontrado');
      this.send(sess, { t: 'provenance', assetId: dossier.id, itemKey: dossier.itemKey, assets: [dossier] });
      return { dossier };
    }
    fail('Operación de procedencia inválida');
  },

  // Invariante física global: SUM(qty_remaining) de activos 'active' === suma real en todos los contenedores
  auditProvenance() {
    const db = this.store?.db;
    if (!db) return { ok: true, totalActiveAssets: 0, totalTrackedUnits: 0, mismatches: [] };

    const expected = new Map();
    const addExp = (kind, id, inv) => {
      if (!inv) return;
      for (const [k, q] of Object.entries(inv)) {
        if (q > 0 && ITEMS[k]) {
          const key = `${kind}|${id}|${k}`;
          expected.set(key, (expected.get(key) ?? 0) + q);
        }
      }
    };

    for (const c of this.store.characters.values()) addExp('player', c.id, c.inv);
    for (const s of this.store.structures.values()) {
      if (s.inv) addExp('chest', s.id, s.inv);
      if (s.smelt?.out) addExp('furnace', s.id, s.smelt.out);
    }
    for (const l of this.store.listings.values()) addExp('market', l.id, { [l.item]: l.qty });
    for (const b of this.store.bags.values()) addExp('bag', b.id, b.inv);
    for (const bt of this.store.boats.values()) addExp('boat', bt.id, bt.inv);
    for (const ct of this.store.carts.values()) addExp('cart', ct.id, ct.inv);
    for (const n of this.store.npcs.values()) addExp('npc', n.id, n.stock);

    const rows = db.prepare(`
      SELECT holder_kind, holder_id, item_key, COUNT(*) AS cnt, COALESCE(SUM(qty_remaining), 0) AS qty
      FROM item_assets
      WHERE status = 'active' AND holder_kind != 'world'
      GROUP BY holder_kind, holder_id, item_key
    `).all();

    const actual = new Map();
    let totalActiveAssets = 0;
    let totalTrackedUnits = 0;
    for (const r of rows) {
      totalActiveAssets += r.cnt;
      totalTrackedUnits += r.qty;
      actual.set(`${r.holder_kind}|${r.holder_id}|${r.item_key}`, r.qty);
    }

    const mismatches = [];
    const allKeys = new Set([...expected.keys(), ...actual.keys()]);
    for (const key of allKeys) {
      const exp = expected.get(key) ?? 0;
      const act = actual.get(key) ?? 0;
      if (exp !== act) {
        mismatches.push({ key, expected: exp, actual: act });
      }
    }

    return {
      ok: mismatches.length === 0,
      totalActiveAssets,
      totalTrackedUnits,
      mismatches: mismatches.slice(0, 20),
    };
  },
};
