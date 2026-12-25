// Authoritative maritime navigation, boats, fishing (rod & net), pull-carts, and NPC pirate patrol.
import { randomUUID } from 'node:crypto';
import { WORLD_HALF, WATER, height, waterDepth, biome } from '../../shared/world.js';
import { floorAt, cartBlocked } from '../../shared/movement.js';
import { ITEMS, BOATS, CART_MAX_WEIGHT, FISH_TABLE, levelOf } from '../../shared/data.js';
import { TIME_CONFIG, climate } from '../../shared/season.js';
import { stepBoat, hullDepth, deckToWorld, helmPos } from '../../shared/boats.js';
import { count } from './actions.js';

const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const fail = msg => { throw new Error(msg); };
const own = (table, k) => typeof k === 'string' && Object.hasOwn(table, k) ? table[k] : fail('Opción inválida');

export const boatsSystem = {
  publicBoat(b) {
    const spec = BOATS[b.type] ?? BOATS.balsa;
    return {
      id: b.id, type: b.type, name: spec.n, owner: b.owner, ownerName: b.ownerName,
      x: b.x, z: b.z, yaw: b.yaw, speed: b.speed ?? 0,
      hp: Math.ceil(b.hp), maxHp: b.maxHp, cargo: spec.cargo,
      anchored: !!b.anchored, sails: !!b.sails, captain: b.captain ?? null,
      crew: b.crew ?? [], npc: !!b.npc, packable: !!spec.packable, gear: b.gear ?? 100,
    };
  },
  publicCart(ct) {
    return {
      id: ct.id, owner: ct.owner, ownerName: ct.ownerName,
      x: ct.x, z: ct.z, yaw: ct.yaw, puller: ct.puller ?? null, maxWeight: CART_MAX_WEIGHT,
    };
  },
  canAccessBoat(c, b) {
    if (b.npc || b.hp < b.maxHp * 0.5) return true; // abordaje/saqueo si es pirata o está muy dañado
    return b.owner === c.id || this.store.characters.get(b.owner)?.allowed.includes(c.id);
  },
  canAccessCart(c, ct) {
    return ct.owner === c.id || this.store.characters.get(ct.owner)?.allowed.includes(c.id);
  },

  ensurePirates() {
    if (this.opts?.noAnimals) return; // keep deterministic unit tests clean
    const pirates = [...this.store.boats.values()].filter(b => b.npc);
    if (pirates.length >= 2) return;
    const spots = [
      { x: 700, z: 0, yaw: 0 },
      { x: -700, z: 200, yaw: Math.PI },
    ];
    for (const sp of spots) {
      if (pirates.some(p => d2(p, sp) < 250)) continue;
      const spec = BOATS.velero_chico;
      const b = {
        id: randomUUID(), type: 'velero_chico', owner: 'pirata', ownerName: 'Piratas', npc: true,
        x: sp.x, z: sp.z, yaw: sp.yaw, speed: 3.5, hp: spec.hp, maxHp: spec.hp,
        inv: { madera: 12, lingote: 2, atun: 4, cuerda: 4 }, anchored: false, sails: true,
        upgrades: {}, captain: 'pirata', crew: [],
      };
      this.store.save('boats', b);
      this.provMintBatch?.('boat', b.id, b.inv, {
        originKind: 'genesis',
        actorKind: 'world',
        actorId: 'pirata',
        actorName: 'Piratas del mar',
        note: 'Carga de navío pirata',
      });
    }
  },

  // Botar un barco al agua buscando profundidad suficiente frente al jugador
  deployBoat(sess, type) {
    const c = sess.c, spec = own(BOATS, type);
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    let found = null;
    for (let dist = 3; dist <= 16 && !found; dist += 1.2) {
      for (const ang of [0, 0.35, -0.35, 0.7, -0.7, Math.PI]) {
        const ax = -Math.sin(c.yaw + ang), az = -Math.cos(c.yaw + ang);
        const tx = c.x + ax * dist, tz = c.z + az * dist;
        if (hullDepth(tx, tz, c.yaw + ang, spec) >= spec.draft) {
          found = { x: tx, z: tz, yaw: c.yaw + ang };
          break;
        }
      }
    }
    if (!found) fail(`Necesitás agua con al menos ${spec.draft}m de profundidad cerca para botar: ${spec.n}`);
    this.take(c, { [type]: 1 }, false);
    const b = {
      id: randomUUID(), type, owner: c.id, ownerName: c.name, npc: false,
      x: found.x, z: found.z, yaw: found.yaw, speed: 0,
      hp: spec.hp, maxHp: spec.hp, inv: {}, anchored: false, sails: !!spec.sails,
      upgrades: {}, captain: null, crew: [],
    };
    this.provTransfer('player', c.id, 'world', b.id, { [type]: 1 }, { eventType: 'deploy', note: `Botado en agua: ${spec.n}` });
    this.store.save('boats', b);
    this.store.flush();
    this.note(sess, `Botaste ${spec.n}. Acercate y pulsá [E] para subir.`);
    return b;
  },

  deployCart(sess) {
    const c = sess.c;
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    const x = c.x + fx * 2.0, z = c.z + fz * 2.0;
    if (height(x, z) < WATER + 0.1) fail('No podés colocar la carreta sobre el agua');
    this.take(c, { carreta: 1 }, false);
    const ct = {
      id: randomUUID(), owner: c.id, ownerName: c.name,
      x, z, yaw: c.yaw, inv: {}, puller: null,
    };
    this.provTransfer('player', c.id, 'world', ct.id, { carreta: 1 }, { eventType: 'deploy', note: 'Carreta desplegada' });
    this.store.save('carts', ct);
    this.store.flush();
    this.note(sess, 'Colocaste tu carreta. [E] para enganchar/soltar · [R] para abrir carga.');
    return ct;
  },

  leaveBoat(sess) {
    if (!sess.boatId) return;
    const b = this.store.boats.get(sess.boatId);
    const c = sess.c;
    if (b) {
      b.crew = (b.crew ?? []).filter(id => id !== c.id);
      if (b.captain === c.id) b.captain = null;
      const spec = BOATS[b.type] ?? BOATS.balsa;
      // Buscar muelle o tierra seca cercana para desembarcar cómodamente; si no, bajar al agua al costado
      let placed = false;
      const nearS = this.structuresNear(b.x, b.z);
      for (let rad = spec.wid * 0.6 + 1; rad <= spec.wid + 4.5 && !placed; rad += 0.9) {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const lx = b.x + Math.cos(a) * rad, lz = b.z + Math.sin(a) * rad;
          const h = floorAt(lx, lz, 2.0, nearS);
          if (h >= WATER + 0.15) {
            c.x = lx; c.z = lz; c.y = h; c.vy = 0; c.ground = true;
            placed = true; break;
          }
        }
      }
      if (!placed) {
        const rx = Math.cos(b.yaw), rz = -Math.sin(b.yaw);
        c.x = b.x + rx * (spec.wid * 0.7 + 0.8);
        c.z = b.z + rz * (spec.wid * 0.7 + 0.8);
        c.y = Math.max(WATER - 0.6, height(c.x, c.z));
        c.vy = 0; c.ground = false;
      }
      this.store.save('boats', b);
      this.store.save('characters', c);
    }
    sess.boatId = null;
    sess.driving = false;
    sess.boatInp = null;
    sess.deckX = 0; sess.deckZ = 0;
  },

  releaseCart(sess) {
    if (!sess.cartId) return;
    const ct = this.store.carts.get(sess.cartId);
    if (ct && ct.puller === sess.c.id) { ct.puller = null; this.store.save('carts', ct); }
    sess.cartId = null;
  },

  boat(sess, m) {
    const c = sess.c;
    const id = m.id ? String(m.id) : sess.boatId;
    const b = id && this.store.boats.get(id);
    if (!b) fail('Embarcación no encontrada');
    const spec = BOATS[b.type] ?? BOATS.balsa;

    if (m.op === 'board') {
      if (sess.boatId === b.id) return this.leaveBoat(sess);
      if (sess.boatId) this.leaveBoat(sess);
      if (sess.cartId) this.releaseCart(sess);
      if (sess.mount) sess.mount = null;
      if (d2(c, b) > Math.max(spec.len, spec.wid) + 4.0) fail('El barco está demasiado lejos');
      b.crew = (b.crew ?? []).filter(uid => this.online.has(uid));
      if (!b.crew.includes(c.id)) {
        if (b.crew.length >= spec.crew) fail('La embarcación está llena');
        b.crew.push(c.id);
      }
      sess.boatId = b.id;
      const hp = helmPos(b.type);
      sess.deckX = hp.x;
      sess.deckZ = hp.z;
      sess.deckDy = hp.dy;
      // Si no hay capitán (o es barco pirata abordado), tomar el timón automáticamente y soltar amarras
      if (!b.captain || b.captain === 'pirata' || !this.online.has(b.captain)) {
        b.captain = c.id;
        b.npc = false;
        b.anchored = false;
        sess.driving = true;
        sess.boatInp = { f: 0, s: 0 };
        c.yaw = b.yaw;
        this.note(sess, `Subiste a ${spec.n} (al timón). W/S navegar · A/D girar · Espacio: ${spec.special} · F soltar timón · E bajar`);
      } else {
        sess.driving = false;
        sess.deckX = 0; sess.deckZ = 0; sess.deckDy = 0;
        this.note(sess, `Subiste a ${spec.n} como pasajero. Podés caminar por cubierta · E para bajar.`);
      }
      const pos = deckToWorld(b, sess.deckX, sess.deckZ, this.time, sess.deckDy);
      Object.assign(c, { x: pos.x, y: pos.y, z: pos.z, vy: 0, ground: true });
      this.store.save('boats', b);
      this.store.save('characters', c);
      return;
    }

    if (m.op === 'leave') {
      if (sess.boatId !== b.id) return;
      this.leaveBoat(sess);
      this.note(sess, 'Bajaste de la embarcación');
      return;
    }

    if (m.op === 'helm') {
      if (sess.boatId !== b.id) fail('Tenés que estar a bordo');
      if (sess.driving) {
        if (b.captain === c.id) b.captain = null;
        sess.driving = false;
        sess.boatInp = null;
        sess.deckDy = 0;
        this.note(sess, 'Soltaste el timón: podés caminar por cubierta');
      } else {
        if (b.captain && b.captain !== c.id && this.online.has(b.captain)) fail('Otro jugador ya está conduciendo este barco');
        const hp = helmPos(b.type);
        b.captain = c.id;
        b.anchored = false;
        sess.driving = true;
        sess.boatInp = { f: 0, s: 0 };
        sess.deckX = hp.x; sess.deckZ = hp.z; sess.deckDy = hp.dy;
        c.yaw = b.yaw;
        this.note(sess, 'Tomaste el timón');
      }
      this.store.save('boats', b);
      return;
    }

    if (m.op === 'special') {
      if (sess.boatId !== b.id) fail('Tenés que estar a bordo');
      if (spec.special === 'red' || b.net || ITEMS[c.equip]?.tool === 'red') return this.netAction(sess);
      if (!sess.driving && b.captain !== c.id) fail('Solo el capitán puede accionar esto');
      if (spec.sails) {
        b.sails = !b.sails;
        this.note(sess, b.sails ? 'Velas desplegadas (mayor velocidad)' : 'Velas recogidas');
      } else {
        b.anchored = !b.anchored;
        this.note(sess, b.anchored ? 'Ancla echada' : 'Ancla levada');
      }
      this.store.save('boats', b);
      return;
    }

    if (m.op === 'openCargo') {
      if (d2(c, b) > Math.max(spec.len, spec.wid) + 4.0) fail('Estás demasiado lejos del barco');
      if (!this.canAccessBoat(c, b)) fail(`Bodega de ${b.ownerName} (solo dueño o abordaje si HP < 50%)`);
      return this.send(sess, { t: 'panel', kind: 'bodega', b: this.publicBoat(b), inv: b.inv });
    }

    if (m.op === 'cargo') {
      if (d2(c, b) > Math.max(spec.len, spec.wid) + 4.0) fail('Estás demasiado lejos del barco');
      if (!this.canAccessBoat(c, b)) fail('No tenés permiso en esta bodega');
      own(ITEMS, m.item); count(m.qty);
      if (m.put) {
        if (this.weight(b.inv) + ITEMS[m.item].w * m.qty > spec.cargo) fail(`La bodega está llena (${spec.cargo} kg)`);
        this.assertHold(b, m.item, m.qty);
        this.assertNotWorn(c, { [m.item]: m.qty });
        this.take(c, { [m.item]: m.qty }, false);
        this.provTransfer('player', c.id, 'boat', b.id, { [m.item]: m.qty }, { eventType: 'boat_cargo_put', note: `Cargado en ${spec.n}` });
        b.inv[m.item] = (b.inv[m.item] ?? 0) + m.qty;
      } else {
        if ((b.inv[m.item] ?? 0) < m.qty) fail('No hay suficiente en la bodega');
        this.room(c, { [m.item]: m.qty });
        b.inv[m.item] -= m.qty;
        if (!b.inv[m.item]) delete b.inv[m.item];
        this.provTransfer('boat', b.id, 'player', c.id, { [m.item]: m.qty }, { eventType: 'boat_cargo_take', note: `Descargado de ${spec.n}` });
        this.give(c, { [m.item]: m.qty }, false);
      }
      this.store.save('boats', b);
      return this.send(sess, { t: 'panel', kind: 'bodega', b: this.publicBoat(b), inv: b.inv });
    }

    if (m.op === 'repair') {
      if (d2(c, b) > Math.max(spec.len, spec.wid) + 4.0) fail('Estás demasiado lejos');
      if (b.hp >= b.maxHp) fail('El barco ya está en perfecto estado');
      this.take(c, { madera: 2 });
      b.hp = Math.min(b.maxHp, b.hp + 50);
      this.store.save('boats', b);
      this.note(sess, `Reparaste ${spec.n} (${Math.ceil(b.hp)}/${b.maxHp} HP)`);
      return this.send(sess, { t: 'panel', kind: 'bodega', b: this.publicBoat(b), inv: b.inv });
    }

    if (m.op === 'maintain') {
      if (d2(c, b) > Math.max(spec.len, spec.wid) + 4.0) fail('Estás demasiado lejos');
      if (!this.canAccessBoat(c, b)) fail('No tenés permiso en este barco');
      this.maintainGear(sess, b);
      return this.send(sess, { t: 'panel', kind: 'bodega', b: this.publicBoat(b), inv: b.inv });
    }

    if (m.op === 'boardAnimal') {
      if (!spec.carriesAnimals) fail('Solo el Barco de transporte puede llevar animales');
      if (d2(c, b) > spec.len + 4) fail('Estás demasiado lejos');
      // Si ya hay un animal a bordo, bajarlo; sino subir el animal domesticado más cercano
      const aboard = [...this.store.animals.values()].find(a => a.boatId === b.id && a.owner === c.id);
      if (aboard) {
        aboard.boatId = null;
        aboard.x = c.x; aboard.z = c.z;
        this.store.save('animals', aboard);
        return this.note(sess, 'Bajaste el animal del barco');
      }
      const nearA = [...this.store.animals.values()].find(a => a.owner === c.id && !a.boatId && d2(a, b) < 8);
      if (!nearA) fail('Acercá uno de tus animales domesticados al barco');
      nearA.boatId = b.id;
      this.store.save('animals', nearA);
      return this.note(sess, 'Subiste tu animal al barco de transporte');
    }

    if (m.op === 'pack') {
      if (!spec.packable) fail('Esta embarcación es demasiado grande para guardarla');
      if (b.owner !== c.id) fail('Solo el dueño puede recogerla');
      if (b.net) fail('Recogé la red antes de guardar el barco');
      if (Object.keys(b.inv ?? {}).length) fail('Vaciá la bodega antes de recogerla');
      const others = (b.crew ?? []).filter(uid => uid !== c.id && this.online.has(uid));
      if (others.length) fail('Hay otros jugadores a bordo');
      if (sess.boatId === b.id) this.leaveBoat(sess);
      this.room(c, { [b.type]: 1 });
      this.provTransfer('world', b.id, 'player', c.id, { [b.type]: 1 }, { eventType: 'pack', note: `Embarcación guardada: ${spec.n}` });
      this.store.remove('boats', b.id);
      this.give(c, { [b.type]: 1 }, false);
      this.store.flush();
      return this.note(sess, `Recogiste ${spec.n}`);
    }
  },

  // Pesca con caña (5 niveles, habilidad, profundidad, horario, bioma y cebo). Las redes están en nets.js
  fish(sess, m = {}) {
    const c = sess.c;
    const b = sess.boatId ? this.store.boats.get(sess.boatId) : null;
    const bSpec = b ? BOATS[b.type] : null;
    const eqDef = c.equip ? ITEMS[c.equip] : null;
    const isRod = eqDef?.tool === 'pesca';

    if (m.op === 'repair') return this.repairNet(sess, m.item);
    if (m.op === 'net' || eqDef?.tool === 'red' || (!eqDef && b?.net)) return this.netAction(sess);

    if (m.op === 'cancel') {
      if (sess.fishing) { sess.fishing = null; this.send(sess, { t: 'fishState', phase: 'idle' }); }
      return;
    }

    if (isRod) {
      const f = sess.fishing;
      const rodTier = eqDef.fishTier ?? 1;
      const rodBonus = eqDef.fishBonus ?? 0;
      const reelBonus = eqDef.reelBonus ?? 0;

      if (m.op === 'hook' || (f?.phase === 'bite' && (!m.op || m.op === 'cast'))) {
        if (!f || f.phase !== 'bite') return;
        f.phase = 'reel';
        f.reelStart = this.time;
        f.reelExpire = this.time + 24;
        this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'gather' });
        return this.send(sess, { t: 'fishState', phase: 'reel', x: f.x, z: f.z, fishId: f.fishId, diff: f.diff, reelBonus: f.reelBonus ?? 0 });
      }
      if (m.op === 'catch') {
        if (!f || f.phase !== 'reel') return;
        sess.fishing = null;
        if (!m.ok) {
          this.send(sess, { t: 'fishState', phase: 'lost', reason: m.reason || 'Se escapó el pez' });
          return this.note(sess, m.reason || '¡Se escapó el pez!');
        }
        if (this.time - f.reelStart < 0.8 / (0.39 + (f.reelBonus ?? 0) * 0.18)) return this.send(sess, { t: 'fishState', phase: 'idle' });
        const stock = Math.floor(this.shoal(f.x, f.z).stock);
        if (stock < 1) return this.send(sess, { t: 'fishState', phase: 'lost', reason: 'El banco quedó agotado' });
        const qty = Math.min(stock, (f.depth > 2.2 && Math.random() < 0.25 + rodBonus * 0.2) ? 2 : 1);
        const got = { [f.fishId]: qty };
        const fishEntry = FISH_TABLE.find(x => x.id === f.fishId);
        const pearlProb = (fishEntry?.pearlChance ?? 0) + (rodTier >= 5 ? 0.08 : rodTier >= 4 ? 0.03 : 0);
        if (pearlProb > 0 && Math.random() < pearlProb) got.perla = 1;

        let toBoat = false;
        try { this.room(c, got); } catch {
          if (b && this.canAccessBoat(c, b)) {
            const wAdd = Object.entries(got).reduce((a, [k, q]) => a + (ITEMS[k]?.w ?? 1) * q, 0);
            this.assertHold(b, f.fishId, qty);
            if (this.weight(b.inv) + wAdd <= bSpec.cargo) toBoat = true;
            else fail('Tu inventario y la bodega del barco están llenos');
          } else fail('No podés cargar tanto peso');
        }
        this.drawShoal(f.x, f.z, qty);
        if (f.usedBait && (c.inv.cebo ?? 0) > 0) this.take(c, { cebo: 1 });
        if (c.equip) this.consumeToolDurability(c, c.equip);
        if (toBoat) {
          for (const [k, q] of Object.entries(got)) b.inv[k] = (b.inv[k] ?? 0) + q;
          this.provMintBatch('boat', b.id, got, { originKind: 'fish', actorKind: 'player', actorId: c.id, actorName: c.name, note: 'Pescado con caña (a bodega)' });
          this.store.save('boats', b);
        } else {
          this.give(c, got, { originKind: 'fish', actorKind: 'player', actorId: c.id, actorName: c.name, note: 'Pescado con caña' });
        }
        const rarity = fishEntry?.rarity ?? 1;
        this.addXp(c, 'pesca', 3 + rarity * 2);
        this.grantXp(c, (12 + rarity * 7) * qty, `pesca (${ITEMS[f.fishId]?.n})`, 'fish');
        this.status(sess);
        this.send(sess, { t: 'fishState', phase: 'caught', x: f.x, z: f.z, fishId: f.fishId, qty });
        const summary = Object.entries(got).map(([k, q]) => `${q} ${ITEMS[k].n}`).join(', ');
        return this.note(sess, `¡Pescado atrapado! + ${summary}${toBoat ? ' (a bodega)' : ''}`);
      }
      if (f?.phase === 'wait') {
        if (this.time - (f.castAt ?? 0) < 0.7) return;
        sess.fishing = null;
        this.send(sess, { t: 'fishState', phase: 'idle' });
        return this.note(sess, 'Recogiste la caña antes de que picara.');
      }
      if (f?.phase === 'reel') return;

      // Nuevo lance (cast)
      if (!this.cooldown(sess, 'fish', 0.6)) return;
      if (c.energy < 4) fail('Sin energía suficiente para pescar');
      const maxRange = eqDef.range ?? 18;
      let castX = null, castZ = null, depth = 0;
      for (const aOff of [0, 0.2, -0.2, 0.42, -0.42]) {
        const ax = -Math.sin(c.yaw + aOff), az = -Math.cos(c.yaw + aOff);
        for (let d = 1.5; d <= maxRange; d += 0.85) {
          const tx = c.x + ax * d, tz = c.z + az * d;
          const dp = waterDepth(tx, tz);
          if (dp >= 0.05) {
            if (castX == null || (d <= 12.0 && dp > depth)) { castX = tx; castZ = tz; depth = dp; }
          }
        }
        if (castX != null) break;
      }
      if (castX == null && b) {
        const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
        const dp = waterDepth(b.x + fx * 3.5, b.z + fz * 3.5);
        if (dp >= 0.05) { castX = b.x + fx * 3.5; castZ = b.z + fz * 3.5; depth = dp; }
      }
      if (castX == null) fail('Acercate un poco más a la orilla o a un muelle y apuntá al agua');

      // Selección probabilística equilibrada por caña, nivel de pesca, profundidad, horario, región y cebo
      const effDepth = Math.max(0.35, depth);
      const fishLvl = levelOf(c.xp.pesca);
      const usedBait = (c.inv.cebo ?? 0) > 0;
      const isNight = Math.cos(((this.time % TIME_CONFIG.DAY_SECONDS) / TIME_CONFIG.DAY_SECONDS) * Math.PI * 2) < -0.1;
      const shoreBiome = biome(c.x, c.z);
      const curClimate = climate(this.time, TIME_CONFIG.DAY_SECONDS, this.weatherState);
      const isCold = c.z < -120 || shoreBiome === 'nieve' || shoreBiome === 'montana' || curClimate.season.id === 'invierno';
      const isSwamp = shoreBiome === 'pantano';
      const isInland = Math.max(Math.abs(castX), Math.abs(castZ)) < 500;
      const wetFishBonus = (curClimate.weather.rain > 0.2 || curClimate.weather.storm > 0.2) ? 0.3 : 0;

      const weighted = [];
      for (const fp of FISH_TABLE) {
        if (effDepth < fp.minDepth) continue;
        // Permitir especies hasta el nivel de la caña (o +1 con probabilidad muy baja si tenés nivel alto y cebo)
        if (fp.minRod > rodTier + (fishLvl >= 4 && usedBait ? 1 : 0)) continue;
        let w = fp.weight;
        if (fp.minRod > rodTier) w *= 0.18;
        // Caña y nivel mejoran probabilidad de especies superiores sin garantizarlas
        if (fp.rarity >= 2) {
          w *= (1 + rodBonus * 0.65 + (fishLvl - 1) * 0.14);
          if (usedBait) w *= 1.40;
        }
        if (fp.nightBonus && isNight) w *= fp.nightBonus;
        if (fp.swampBonus && isSwamp) w *= fp.swampBonus;
        if (fp.coldBonus && isCold) w *= fp.coldBonus;
        if (fp.inlandBonus && isInland) w *= fp.inlandBonus;
        weighted.push({ fp, w });
      }
      const totalW = weighted.reduce((a, x) => a + x.w, 0);
      let roll = Math.random() * totalW, chosen = FISH_TABLE[0];
      for (const x of weighted) { roll -= x.w; if (roll <= 0) { chosen = x.fp; break; } }

      // Un banco sobreexplotado tarda más en picar; agotado no da nada hasta recuperarse
      const shoal = this.shoal(castX, castZ);
      if (shoal.stock < 1) fail('Acá no queda pesca: el banco está agotado. Probá otra zona.');
      const scarcity = 1 + 2 * Math.max(0, 0.5 - shoal.stock / shoal.cap);
      const waitSecs = scarcity * Math.max(1.4, (2.2 + Math.random() * 2.6) - rodBonus * 0.55 - (usedBait ? 0.35 : 0) - wetFishBonus);
      c.energy = Math.max(0, c.energy - 4);
      this.store.save('characters', c);
      this.status(sess);
      this.near(c.x, c.z, { t: 'swing', id: c.id, kind: 'gather' });
      sess.fishing = {
        phase: 'wait', x: castX, z: castZ, depth: effDepth, fishId: chosen.id,
        diff: chosen.diff, reelBonus, rodKey: c.equip, usedBait,
        startX: c.x, startZ: c.z, castAt: this.time, biteAt: this.time + waitSecs, expireAt: 0,
      };
      return this.send(sess, { t: 'fishState', phase: 'wait', x: castX, z: castZ, fishId: chosen.id, diff: chosen.diff, rodTier, reelBonus, depth: +effDepth.toFixed(1), bait: usedBait });
    }

    fail('Equipá una Caña de pescar o una Red de pesca');
  },

  tickFishing() {
    for (const sess of this.online.values()) {
      const f = sess.fishing;
      if (!f) continue;
      const c = sess.c;
      if (c.dead || ITEMS[c.equip]?.tool !== 'pesca' || (!sess.boatId && d2(c, { x: f.startX, z: f.startZ }) > 4.5)) {
        sess.fishing = null;
        this.send(sess, { t: 'fishState', phase: 'idle' });
        continue;
      }
      if (f.phase === 'wait' && this.time >= f.biteAt) {
        f.phase = 'bite';
        f.expireAt = this.time + 3.2;
        this.send(sess, { t: 'fishState', phase: 'bite', x: f.x, z: f.z, fishId: f.fishId, diff: f.diff });
      } else if (f.phase === 'bite' && this.time >= f.expireAt) {
        sess.fishing = null;
        this.send(sess, { t: 'fishState', phase: 'missed' });
        this.note(sess, '¡Tardaste demasiado! El pez se escapó.');
      } else if (f.phase === 'reel' && this.time >= f.reelExpire) {
        sess.fishing = null;
        this.send(sess, { t: 'fishState', phase: 'lost', reason: 'Se soltó el pez' });
        this.note(sess, 'Se soltó el pez.');
      }
    }
  },

  // Carreta de carga arrastrable para caminar y llevar recolección
  cart(sess, m) {
    const c = sess.c;
    const id = m.id ? String(m.id) : sess.cartId;
    const ct = id && this.store.carts.get(id);
    if (!ct) fail('Carreta no encontrada');

    if (m.op === 'hitch') {
      if (sess.cartId === ct.id) {
        this.releaseCart(sess);
        return this.note(sess, 'Soltaste la carreta');
      }
      if (sess.boatId) fail('No podés enganchar una carreta desde un barco');
      if (d2(c, ct) > 4.5) fail('La carreta está demasiado lejos');
      if (ct.puller && ct.puller !== c.id && this.online.has(ct.puller)) fail('Otro jugador ya lleva esta carreta');
      if (!this.canAccessCart(c, ct)) fail(`Carreta de ${ct.ownerName}`);
      if (sess.cartId) this.releaseCart(sess);
      ct.puller = c.id;
      sess.cartId = ct.id;
      // Alinear inmediatamente las varas detrás del personaje para que las manos queden sobre las manijas
      const followDist = sess.mount ? 2.95 : 1.62;
      const dx0 = c.x - ct.x, dz0 = c.z - ct.z, d0 = Math.hypot(dx0, dz0);
      const dirX = d0 > 0.2 ? dx0 / d0 : -Math.sin(c.yaw);
      const dirZ = d0 > 0.2 ? dz0 / d0 : -Math.cos(c.yaw);
      const nx = c.x - dirX * followDist, nz = c.z - dirZ * followDist;
      const nearSt = this.structuresNear(nx, nz, 1);
      if (!cartBlocked(nx, nz, nearSt, this.gone)) {
        ct.x = nx; ct.z = nz;
      }
      ct.yaw = Math.atan2(-(c.x - ct.x), -(c.z - ct.z));
      this.store.save('carts', ct);
      return this.note(sess, 'Enganchaste la carreta. Caminá para llevarla · [R] abrir carga · [G] soltar');
    }

    if (m.op === 'openCargo') {
      if (d2(c, ct) > 5.0) fail('La carreta está demasiado lejos');
      if (!this.canAccessCart(c, ct)) fail(`Carreta de ${ct.ownerName}`);
      return this.send(sess, { t: 'panel', kind: 'carreta', cart: this.publicCart(ct), inv: ct.inv });
    }

    if (m.op === 'cargo') {
      if (d2(c, ct) > 5.0) fail('La carreta está demasiado lejos');
      if (!this.canAccessCart(c, ct)) fail('No tenés permiso en esta carreta');
      own(ITEMS, m.item); count(m.qty);
      if (m.put) {
        if (this.weight(ct.inv) + ITEMS[m.item].w * m.qty > CART_MAX_WEIGHT) fail(`La carreta está llena (${CART_MAX_WEIGHT} kg)`);
        this.assertNotWorn(c, { [m.item]: m.qty });
        this.take(c, { [m.item]: m.qty }, false);
        this.provTransfer('player', c.id, 'cart', ct.id, { [m.item]: m.qty }, { eventType: 'cart_cargo_put', note: 'Cargado en carreta' });
        ct.inv[m.item] = (ct.inv[m.item] ?? 0) + m.qty;
      } else {
        if ((ct.inv[m.item] ?? 0) < m.qty) fail('No hay suficiente en la carreta');
        this.room(c, { [m.item]: m.qty });
        ct.inv[m.item] -= m.qty;
        if (!ct.inv[m.item]) delete ct.inv[m.item];
        this.provTransfer('cart', ct.id, 'player', c.id, { [m.item]: m.qty }, { eventType: 'cart_cargo_take', note: 'Descargado de carreta' });
        this.give(c, { [m.item]: m.qty }, false);
      }
      this.store.save('carts', ct);
      return this.send(sess, { t: 'panel', kind: 'carreta', cart: this.publicCart(ct), inv: ct.inv });
    }

    if (m.op === 'pack') {
      if (ct.owner !== c.id) fail('Solo el dueño puede recoger la carreta');
      if (Object.keys(ct.inv ?? {}).length) fail('Vaciá la carreta antes de guardarla');
      if (sess.cartId === ct.id) this.releaseCart(sess);
      this.room(c, { carreta: 1 });
      this.provTransfer('world', ct.id, 'player', c.id, { carreta: 1 }, { eventType: 'pack', note: 'Carreta guardada' });
      this.store.remove('carts', ct.id);
      this.give(c, { carreta: 1 }, false);
      this.store.flush();
      return this.note(sess, 'Guardaste tu carreta');
    }
  },

  damageBoat(b, dmg, attackerName = '') {
    b.hp = Math.max(0, b.hp - dmg);
    this.store.save('boats', b);
    if (b.hp <= 0) {
      const boatInvBefore = { ...(b.inv ?? {}) };
      const netCatch = b.net?.catch ?? {};
      for (const [k, q] of Object.entries(netCatch)) b.inv[k] = (b.inv[k] ?? 0) + q; // la red se pierde; la captura flota
      if (b.net?.key) this.provBreakOrDestroy?.('world', `${b.id}:net`, b.net.key, 1, 'destroyed', 'Red perdida al hundirse el barco');
      this.provBreakOrDestroy?.('world', b.id, b.type, 1, 'destroyed', `Barco hundido${attackerName ? ` por ${attackerName}` : ''}`);
      // Al hundirse, la carga cae en una bolsa y los tripulantes pasan al agua
      for (const uid of [...(b.crew ?? [])]) {
        const s = this.online.get(uid);
        if (s) { this.leaveBoat(s); this.note(s, `¡${BOATS[b.type]?.n ?? 'El barco'} se hundió!`); }
      }
      if (Object.keys(b.inv ?? {}).length) {
        const bag = { id: randomUUID(), x: b.x, y: WATER, z: b.z, inv: b.inv, born: this.time, fromPlayer: !b.npc };
        this.store.save('bags', bag);
        if (Object.keys(boatInvBefore).length) this.provTransfer?.('boat', b.id, 'bag', bag.id, boatInvBefore, { eventType: 'drop_bag', note: 'Carga caída al hundirse el barco' });
        if (Object.keys(netCatch).length) this.provMintBatch?.('bag', bag.id, netCatch, { originKind: 'fish', actorKind: 'player', actorId: b.owner ?? '', actorName: b.ownerName ?? '', note: 'Captura flotante de red perdida' });
      }
      this.store.remove('boats', b.id);
      if (attackerName) this.broadcast({ t: 'chat', from: '', text: `${attackerName} hundió ${BOATS[b.type]?.n ?? 'una embarcación'}` });
    }
  },

  tickBoats(dt) {
    const allBoats = [...this.store.boats.values()];
    for (const b of allBoats) {
      if (!this.store.boats.has(b.id)) continue;
      const spec = BOATS[b.type] ?? BOATS.balsa;
      let inp = null;
      if (b.npc) {
        // Navegación patrulla en mar abierto
        const edge = Math.max(Math.abs(b.x), Math.abs(b.z));
        inp = { f: 0.55, s: edge > WORLD_HALF - 40 ? 0.6 : Math.sin(this.time * 0.15 + b.x * 0.01) * 0.25 };
      } else if (b.captain) {
        const cap = this.online.get(b.captain);
        if (!cap || cap.c.dead || cap.boatId !== b.id) b.captain = null;
        else inp = cap.boatInp ?? { f: 0, s: 0 };
      }

      const prevX = b.x, prevZ = b.z, prevYaw = b.yaw;
      const nearDocks = this.structuresNear(b.x, b.z, 1);
      const res = stepBoat(b, inp, allBoats, dt, nearDocks);
      if (res.ramTarget && !b.npc) {
        this.damageBoat(res.ramTarget, 18, b.ownerName);
        this.damageBoat(b, 8);
        if (!this.store.boats.has(b.id)) continue;
      }
      if (res.grounded && b.captain && !b.npc) {
        const cap = this.online.get(b.captain);
        if (cap && this.time - (b.groundWarn ?? 0) > 4) {
          b.groundWarn = this.time;
          this.note(cap, `Aguas muy poco profundas (calado mínimo ${spec.draft}m). Retrocedé con S.`);
        }
      }

      // Actualizar posición de todos los tripulantes a bordo (caminan libremente sobre cubierta!)
      b.crew = (b.crew ?? []).filter(uid => {
        const s = this.online.get(uid);
        return s && !s.c.dead && s.boatId === b.id;
      });
      for (const uid of b.crew) {
        const s = this.online.get(uid);
        const hp = s.driving ? helmPos(b.type) : null;
        const pos = deckToWorld(b, hp ? hp.x : (s.deckX ?? 0), hp ? hp.z : (s.deckZ ?? 0), this.time, hp ? hp.dy : (s.deckDy ?? 0));
        s.c.x = pos.x; s.c.y = pos.y; s.c.z = pos.z; s.c.vy = 0; s.c.ground = true;
        if (s.driving) s.c.yaw = b.yaw;
      }

      // Actualizar animales a bordo de barcos de transporte
      for (const a of this.store.animals.values()) {
        if (a.boatId === b.id) {
          const pos = deckToWorld(b, 0, -spec.len * 0.1, this.time);
          a.x = pos.x; a.z = pos.z; a.yaw = b.yaw;
        }
      }

      if (this.store.boats.has(b.id) && (Math.abs(b.x - prevX) > 0.001 || Math.abs(b.z - prevZ) > 0.001 || Math.abs(b.yaw - prevYaw) > 0.001 || Math.abs(b.speed) > 0.01)) {
        this.store.save('boats', b);
      }
    }
  },

  tickCarts(dt) {
    for (const ct of [...this.store.carts.values()]) {
      if (!this.store.carts.has(ct.id) || !ct.puller) continue;
      const s = this.online.get(ct.puller);
      if (!s || s.c.dead || s.cartId !== ct.id) { ct.puller = null; this.store.save('carts', ct); continue; }
      const c = s.c;
      const dx = c.x - ct.x, dz = c.z - ct.z;
      const dist = Math.hypot(dx, dz);
      const followDist = s.mount ? 2.95 : 1.62; // a pie: manos exactamente en las manijas; a caballo: detrás del animal
      if (dist > 6.5) {
        ct.puller = null; s.cartId = null; this.store.save('carts', ct);
        this.note(s, 'La carreta se soltó al quedar trabada atrás');
        continue;
      }
      if (Math.abs(dist - followDist) > 0.015) {
        const ax = dist > 0.05 ? dx / dist : -Math.sin(ct.yaw);
        const az = dist > 0.05 ? dz / dist : -Math.cos(ct.yaw);
        const nx = c.x - ax * followDist;
        const nz = c.z - az * followDist;
        const nearSt = this.structuresNear(nx, nz, 1);
        if (!cartBlocked(nx, nz, nearSt, this.gone)) {
          ct.x = nx; ct.z = nz;
          ct.yaw = Math.atan2(-ax, -az);
          this.store.save('carts', ct);
        } else if (!cartBlocked(nx, ct.z, nearSt, this.gone)) {
          ct.x = nx;
          ct.yaw = Math.atan2(-(c.x - ct.x), -(c.z - ct.z));
          this.store.save('carts', ct);
        } else if (!cartBlocked(ct.x, nz, nearSt, this.gone)) {
          ct.z = nz;
          ct.yaw = Math.atan2(-(c.x - ct.x), -(c.z - ct.z));
          this.store.save('carts', ct);
        }
      }
    }
  },
};
