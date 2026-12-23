// Esquema SQLite y operaciones atómicas de Procedencia Real de Objetos (Libro Mayor de Activos Físicos).
// Modelo híbrido de dos niveles:
// - 'lot': lotes de recursos/insumos apilables con origen, bioma y división (split) atómica.
// - 'artifact': piezas únicas (armas, herramientas, armaduras, escudos, embarcaciones, carretas, cerraduras)
//   con linaje completo de materiales y cadena histórica de propietarios/comercios.
import { randomUUID } from 'node:crypto';
import { ITEMS } from '../../shared/data.js';

export function isArtifactItem(itemKey) {
  const d = ITEMS[itemKey];
  if (!d) return false;
  return Boolean(d.equip || d.deploy || d.maxDur || d.lockTier);
}

export function initProvenanceTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS item_assets (
      id TEXT PRIMARY KEY,
      item_key TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('lot', 'artifact')),
      qty_initial INTEGER NOT NULL CHECK(qty_initial > 0),
      qty_remaining INTEGER NOT NULL CHECK(qty_remaining >= 0),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'consumed', 'broken', 'destroyed')),
      holder_kind TEXT NOT NULL,
      holder_id TEXT NOT NULL,
      origin_kind TEXT NOT NULL,
      origin_actor_kind TEXT NOT NULL DEFAULT 'world',
      origin_actor_id TEXT NOT NULL DEFAULT '',
      origin_actor_name TEXT NOT NULL DEFAULT '',
      crafter_kind TEXT NOT NULL DEFAULT '',
      crafter_id TEXT NOT NULL DEFAULT '',
      crafter_name TEXT NOT NULL DEFAULT '',
      origin_biome TEXT NOT NULL DEFAULT '',
      world_time REAL NOT NULL DEFAULT 0,
      created_ms INTEGER NOT NULL,
      meta_json TEXT NOT NULL DEFAULT '{}'
    );
    CREATE INDEX IF NOT EXISTS idx_assets_holder_item ON item_assets(holder_kind, holder_id, item_key, status);
    CREATE INDEX IF NOT EXISTS idx_assets_status ON item_assets(status, item_key);

    CREATE TABLE IF NOT EXISTS item_lineage (
      id TEXT PRIMARY KEY,
      child_asset_id TEXT NOT NULL,
      parent_asset_id TEXT NOT NULL,
      parent_item_key TEXT NOT NULL,
      qty_used INTEGER NOT NULL CHECK(qty_used > 0)
    );
    CREATE INDEX IF NOT EXISTS idx_lineage_child ON item_lineage(child_asset_id);
    CREATE INDEX IF NOT EXISTS idx_lineage_parent ON item_lineage(parent_asset_id);

    CREATE TABLE IF NOT EXISTS item_events (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      from_kind TEXT NOT NULL DEFAULT '',
      from_id TEXT NOT NULL DEFAULT '',
      from_name TEXT NOT NULL DEFAULT '',
      to_kind TEXT NOT NULL DEFAULT '',
      to_id TEXT NOT NULL DEFAULT '',
      to_name TEXT NOT NULL DEFAULT '',
      qty INTEGER NOT NULL DEFAULT 1,
      gold_amount INTEGER NOT NULL DEFAULT 0,
      world_time REAL NOT NULL DEFAULT 0,
      created_ms INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_item_events_asset ON item_events(asset_id, created_ms ASC);
  `);
}

function appendEvent(db, ev) {
  db.prepare(`
    INSERT INTO item_events(
      id, asset_id, event_type, from_kind, from_id, from_name,
      to_kind, to_id, to_name, qty, gold_amount, world_time, created_ms, note
    ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `iev_${randomUUID()}`,
    ev.assetId,
    ev.eventType,
    ev.fromKind ?? '',
    String(ev.fromId ?? ''),
    ev.fromName ?? '',
    ev.toKind ?? '',
    String(ev.toId ?? ''),
    ev.toName ?? '',
    Math.max(1, Math.round(ev.qty ?? 1)),
    Math.max(0, Math.round(ev.goldAmount ?? 0)),
    Number(ev.worldTime ?? 0),
    ev.createdMs ?? Date.now(),
    String(ev.note ?? '').slice(0, 220),
  );
}

export function createAssetRows(db, {
  holderKind, holderId, holderName = '', itemKey, qty = 1,
  originKind = 'genesis',
  actorKind = 'world', actorId = '', actorName = '',
  crafterKind = '', crafterId = '', crafterName = '',
  biome = '', worldTime = 0, meta = {}, lineage = [], note = '',
}) {
  const n = Math.floor(qty);
  if (!itemKey || n <= 0) return [];
  const artifact = isArtifactItem(itemKey);
  const now = Date.now();
  const createdIds = [];
  const insAsset = db.prepare(`
    INSERT INTO item_assets(
      id, item_key, kind, qty_initial, qty_remaining, status,
      holder_kind, holder_id, origin_kind,
      origin_actor_kind, origin_actor_id, origin_actor_name,
      crafter_kind, crafter_id, crafter_name,
      origin_biome, world_time, created_ms, meta_json
    ) VALUES(?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insLin = db.prepare(`
    INSERT INTO item_lineage(id, child_asset_id, parent_asset_id, parent_item_key, qty_used)
    VALUES(?, ?, ?, ?, ?)
  `);

  const rowsToMake = artifact ? n : 1;
  const rowQty = artifact ? 1 : n;
  const metaStr = JSON.stringify(meta ?? {});

  for (let i = 0; i < rowsToMake; i++) {
    const id = `${artifact ? 'art' : 'lot'}_${randomUUID()}`;
    insAsset.run(
      id, itemKey, artifact ? 'artifact' : 'lot', rowQty, rowQty,
      holderKind, String(holderId), originKind,
      actorKind, String(actorId ?? ''), actorName ?? '',
      crafterKind, String(crafterId ?? ''), crafterName ?? '',
      biome ?? '', Number(worldTime ?? 0), now, metaStr,
    );
    for (const lin of (lineage ?? [])) {
      if (!lin?.assetId || !lin?.itemKey || !(lin.qty > 0)) continue;
      insLin.run(`lin_${randomUUID()}`, id, lin.assetId, lin.itemKey, Math.max(1, Math.round(lin.qty)));
    }
    appendEvent(db, {
      assetId: id,
      eventType: 'created',
      fromKind: actorKind,
      fromId: actorId,
      fromName: actorName || crafterName || originKind,
      toKind: holderKind,
      toId: holderId,
      toName: holderName,
      qty: rowQty,
      worldTime,
      createdMs: now,
      note: note || `Origen: ${originKind}`,
    });
    createdIds.push(id);
  }
  return createdIds;
}

export function sumActiveHolderItem(db, holderKind, holderId, itemKey) {
  const row = db.prepare(`
    SELECT COALESCE(SUM(qty_remaining), 0) AS total
    FROM item_assets
    WHERE holder_kind = ? AND holder_id = ? AND item_key = ? AND status = 'active'
  `).get(holderKind, String(holderId), itemKey);
  return row?.total ?? 0;
}

// Reconcilia un ítem si una operación legada o test inyectó cantidad directa sin pasar por provMint
export function ensureHolderItemBacked(db, { holderKind, holderId, holderName = '', itemKey, expectedQty, worldTime = 0, originKind = 'legacy_sync' }) {
  const want = Math.max(0, Math.floor(expectedQty ?? 0));
  const cur = sumActiveHolderItem(db, holderKind, holderId, itemKey);
  if (want > cur) {
    createAssetRows(db, {
      holderKind, holderId, holderName, itemKey, qty: want - cur,
      originKind,
      actorKind: holderKind, actorId: holderId, actorName: holderName,
      worldTime,
      note: originKind === 'genesis' ? 'Inventario fundacional existente' : 'Sincronización automática de inventario',
    });
  }
}

export function transferHolderItem(db, {
  fromKind, fromId, fromName = '',
  toKind, toId, toName = '',
  itemKey, qty,
  eventType = 'transfer',
  goldAmount = 0,
  worldTime = 0,
  note = '',
}) {
  let need = Math.floor(qty);
  if (!itemKey || need <= 0) return [];
  const now = Date.now();

  const cur = sumActiveHolderItem(db, fromKind, fromId, itemKey);
  if (cur < need) {
    ensureHolderItemBacked(db, {
      holderKind: fromKind, holderId: fromId, holderName: fromName,
      itemKey, expectedQty: need, worldTime, originKind: 'legacy_sync',
    });
  }

  const rows = db.prepare(`
    SELECT * FROM item_assets
    WHERE holder_kind = ? AND holder_id = ? AND item_key = ? AND status = 'active' AND qty_remaining > 0
    ORDER BY created_ms ASC, id ASC
  `).all(fromKind, String(fromId), itemKey);

  const moved = [];
  const updOwner = db.prepare('UPDATE item_assets SET holder_kind = ?, holder_id = ? WHERE id = ?');
  const decParent = db.prepare('UPDATE item_assets SET qty_remaining = qty_remaining - ? WHERE id = ?');
  const insChild = db.prepare(`
    INSERT INTO item_assets(
      id, item_key, kind, qty_initial, qty_remaining, status,
      holder_kind, holder_id, origin_kind,
      origin_actor_kind, origin_actor_id, origin_actor_name,
      crafter_kind, crafter_id, crafter_name,
      origin_biome, world_time, created_ms, meta_json
    ) VALUES(?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insLin = db.prepare(`
    INSERT INTO item_lineage(id, child_asset_id, parent_asset_id, parent_item_key, qty_used)
    VALUES(?, ?, ?, ?, ?)
  `);

  for (const row of rows) {
    if (need <= 0) break;
    if (row.qty_remaining <= need) {
      updOwner.run(toKind, String(toId), row.id);
      appendEvent(db, {
        assetId: row.id, eventType,
        fromKind, fromId, fromName,
        toKind, toId, toName,
        qty: row.qty_remaining,
        goldAmount: moved.length === 0 ? goldAmount : 0,
        worldTime, createdMs: now, note,
      });
      moved.push({ assetId: row.id, itemKey, qty: row.qty_remaining });
      need -= row.qty_remaining;
    } else {
      // Split atómico de lote conservando exactamente su procedencia y creando enlace de linaje
      const splitQty = need;
      decParent.run(splitQty, row.id);
      const childId = `lot_${randomUUID()}`;
      insChild.run(
        childId, row.item_key, 'lot', splitQty, splitQty,
        toKind, String(toId), row.origin_kind,
        row.origin_actor_kind, row.origin_actor_id, row.origin_actor_name,
        row.crafter_kind, row.crafter_id, row.crafter_name,
        row.origin_biome, row.world_time, now, row.meta_json,
      );
      insLin.run(`lin_${randomUUID()}`, childId, row.id, row.item_key, splitQty);
      appendEvent(db, {
        assetId: row.id, eventType: 'split',
        fromKind, fromId, fromName,
        toKind, toId, toName,
        qty: splitQty, worldTime, createdMs: now,
        note: `División hacia ${childId}`,
      });
      appendEvent(db, {
        assetId: childId, eventType,
        fromKind, fromId, fromName,
        toKind, toId, toName,
        qty: splitQty,
        goldAmount: moved.length === 0 ? goldAmount : 0,
        worldTime, createdMs: now, note,
      });
      moved.push({ assetId: childId, itemKey, qty: splitQty });
      need = 0;
    }
  }
  return moved;
}

export function consumeHolderItem(db, {
  holderKind, holderId, holderName = '',
  itemKey, qty,
  finalStatus = 'consumed',
  eventType = 'consumed',
  worldTime = 0,
  note = '',
}) {
  let need = Math.floor(qty);
  if (!itemKey || need <= 0) return [];
  const now = Date.now();

  const cur = sumActiveHolderItem(db, holderKind, holderId, itemKey);
  if (cur < need) {
    ensureHolderItemBacked(db, {
      holderKind, holderId, holderName,
      itemKey, expectedQty: need, worldTime, originKind: 'legacy_sync',
    });
  }

  const rows = db.prepare(`
    SELECT * FROM item_assets
    WHERE holder_kind = ? AND holder_id = ? AND item_key = ? AND status = 'active' AND qty_remaining > 0
    ORDER BY created_ms ASC, id ASC
  `).all(holderKind, String(holderId), itemKey);

  const consumed = [];
  const closeRow = db.prepare('UPDATE item_assets SET qty_remaining = 0, status = ? WHERE id = ?');
  const decRow = db.prepare('UPDATE item_assets SET qty_remaining = qty_remaining - ? WHERE id = ?');

  for (const row of rows) {
    if (need <= 0) break;
    const takeQty = Math.min(row.qty_remaining, need);
    if (takeQty >= row.qty_remaining) {
      closeRow.run(finalStatus, row.id);
    } else {
      decRow.run(takeQty, row.id);
    }
    appendEvent(db, {
      assetId: row.id,
      eventType,
      fromKind: holderKind, fromId: holderId, fromName: holderName,
      toKind: finalStatus, toId: '', toName: finalStatus,
      qty: takeQty, worldTime, createdMs: now, note,
    });
    consumed.push({ assetId: row.id, itemKey, qty: takeQty });
    need -= takeQty;
  }
  return consumed;
}

export function getAssetDossier(db, assetId, maxDepth = 3, seen = new Set()) {
  if (!assetId || seen.has(assetId)) return null;
  seen.add(assetId);
  const row = db.prepare('SELECT * FROM item_assets WHERE id = ?').get(assetId);
  if (!row) return null;
  const events = db.prepare(`
    SELECT event_type, from_kind, from_id, from_name, to_kind, to_id, to_name, qty, gold_amount, world_time, created_ms, note
    FROM item_events WHERE asset_id = ? ORDER BY created_ms ASC, rowid ASC LIMIT 30
  `).all(assetId);

  let materials = [];
  if (maxDepth > 0) {
    const lins = db.prepare('SELECT parent_asset_id, parent_item_key, qty_used FROM item_lineage WHERE child_asset_id = ?').all(assetId);
    materials = lins.map(l => {
      const p = db.prepare('SELECT id, item_key, kind, origin_kind, origin_actor_name, crafter_name, origin_biome, world_time FROM item_assets WHERE id = ?').get(l.parent_asset_id);
      return {
        assetId: l.parent_asset_id,
        itemKey: l.parent_item_key,
        itemName: ITEMS[l.parent_item_key]?.n ?? l.parent_item_key,
        qtyUsed: l.qty_used,
        originKind: p?.origin_kind ?? 'desconocido',
        originActor: p?.origin_actor_name ?? '',
        crafter: p?.crafter_name ?? '',
        biome: p?.origin_biome ?? '',
        parents: maxDepth > 1 && p ? getAssetDossier(db, p.id, maxDepth - 1, new Set(seen))?.materials ?? [] : [],
      };
    });
  }

  let meta = {};
  try { meta = JSON.parse(row.meta_json || '{}'); } catch {}

  const merchantsPassed = [];
  const seenMerch = new Set();
  for (const e of events) {
    if (e.from_kind === 'npc' && e.from_name && !seenMerch.has(e.from_name)) { seenMerch.add(e.from_name); merchantsPassed.push(e.from_name); }
    if (e.to_kind === 'npc' && e.to_name && !seenMerch.has(e.to_name)) { seenMerch.add(e.to_name); merchantsPassed.push(e.to_name); }
  }

  return {
    id: row.id,
    itemKey: row.item_key,
    itemName: ITEMS[row.item_key]?.n ?? row.item_key,
    kind: row.kind,
    qtyInitial: row.qty_initial,
    qtyRemaining: row.qty_remaining,
    status: row.status,
    holderKind: row.holder_kind,
    holderId: row.holder_id,
    originKind: row.origin_kind,
    originActorKind: row.origin_actor_kind,
    originActorId: row.origin_actor_id,
    originActorName: row.origin_actor_name,
    crafterKind: row.crafter_kind,
    crafterId: row.crafter_id,
    crafterName: row.crafter_name,
    originBiome: row.origin_biome,
    worldTime: row.world_time,
    meta,
    materials,
    merchantsPassed,
    events,
  };
}

export function listHolderItemAssets(db, holderKind, holderId, itemKey, limit = 10) {
  return db.prepare(`
    SELECT id FROM item_assets
    WHERE holder_kind = ? AND holder_id = ? AND item_key = ? AND status = 'active' AND qty_remaining > 0
    ORDER BY created_ms DESC, id DESC LIMIT ?
  `).all(holderKind, String(holderId), itemKey, limit).map(r => getAssetDossier(db, r.id, 2)).filter(Boolean);
}
