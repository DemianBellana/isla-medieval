// Percepción autoritativa del mundo para cada NPC:
// lee clima real, hora, estación, peligros cercanos, stock/precios reales, banco y tareas parroquiales.
import { CITY_NPC_BY_ID, PRIEST_TASKS } from '../../shared/npcs.js';
import { ITEMS, levelOf, playerLevelInfo } from '../../shared/data.js';
import { climate, dayPhaseInfo } from '../../shared/season.js';

export function perceiveNpcWorld(game, npcId, playerChar = null, { lite = false } = {}) {
  const def = CITY_NPC_BY_ID[npcId];
  const rt = game.npcRuntime?.get(npcId);
  const saved = game.store.npcs.get(npcId);
  if (!def || !rt) return null;

  const dayLen = game.opts?.day ?? 7200;
  const dayInfo = dayPhaseInfo(game.time, dayLen);
  const cl = climate(game.time, dayLen, game.weatherState);
  const wId = game.weatherState?.current ?? 'soleado';

  // Peligros cercanos (animales hostiles o lobos a menos de 18m)
  const dangers = [];
  for (const a of game.store.animals.values()) {
    if (a.type === 'lobo' && !a.owner && Math.hypot(a.x - rt.x, a.z - rt.z) < 18) {
      dangers.push({ type: a.type, dist: Math.round(Math.hypot(a.x - rt.x, a.z - rt.z)) });
    }
  }

  // Jugadores y otros NPCs cercanos
  const nearbyPlayers = [];
  for (const s of game.online.values()) {
    if (s.c.dead) continue;
    const d = Math.hypot(s.c.x - rt.x, s.c.z - rt.z);
    if (d <= 14) nearbyPlayers.push({ id: s.c.id, name: s.c.name, dist: Math.round(d), bounty: s.c.bounty ?? 0 });
  }
  const nearbyNpcs = [];
  for (const [oid, ort] of game.npcRuntime.entries()) {
    if (oid === npcId) continue;
    const d = Math.hypot(ort.x - rt.x, ort.z - rt.z);
    if (d <= 16) nearbyNpcs.push({ id: oid, name: CITY_NPC_BY_ID[oid]?.name ?? oid, role: CITY_NPC_BY_ID[oid]?.role ?? '', dist: Math.round(d) });
  }

  const contractData = playerChar ? game.getNpcContracts?.(npcId, playerChar.id) : null;

  // Stock real y precios dinámicos reales del NPC (la IA NUNCA puede inventar existencias ni precios)
  const stock = (def.stock ?? []).filter(s => ITEMS[s.item]).map(s => {
    const physical = Math.max(0, saved?.stock?.[s.item] ?? 0);
    const reserved = Math.min(physical, game.getNpcReservedContractStock?.(npcId, s.item) ?? 0);
    return {
      item: s.item,
      name: ITEMS[s.item].n,
      price: game.getNpcSellPrice?.(npcId, s.item) ?? s.price,
      stock: physical,
      reserved,
      available: physical - reserved,
      max: s.max,
    };
  });

  // Contexto económico real P2 + procedencia destacada P1 (100% autoritativo desde servidor)
  const npcGold = game.getNpcGold?.(npcId) ?? 0;
  const shortages = (game.getNpcShortages?.(npcId) ?? []).slice(0, 4);
  const buyOffers = (game.getNpcBuyOffers?.(npcId) ?? []).filter(b => b.roomLeft > 0).slice(0, 6);
  const provenanceHighlights = [];
  if (!lite && game.provInspectItem && stock.length) {
    for (const entry of stock) {
      if (provenanceHighlights.length >= 3) break;
      if (entry.available <= 0) continue;
      const assets = game.provInspectItem('npc', npcId, entry.item);
      const top = assets.find(a => a.crafterName || (a.materials && a.materials.length > 0)) ?? assets[0];
      if (!top) continue;
      const matNote = (top.materials ?? []).slice(0, 2).map(m => {
        const deep = (m.parents ?? []).find(p => p.originActor);
        if (deep) return `${m.itemName} (de ${deep.itemName} extraído por ${deep.originActor})`;
        return m.originActor ? `${m.itemName} (de ${m.originActor})` : m.itemName;
      }).join(', ');
      provenanceHighlights.push({
        item: entry.item,
        name: entry.name,
        assetId: top.id,
        kind: top.kind,
        originKind: top.originKind,
        originActor: top.originActorName || '',
        crafter: top.crafterName || '',
        materialsText: matNote,
      });
    }
  }

  // Contexto de parroquia o banco si corresponde
  let priestInfo = null;
  if (def.isPriest && playerChar) {
    const taskMap = game.ensureChurchState(playerChar);
    const availableTasks = PRIEST_TASKS.filter(t => {
      const st = taskMap[t.id];
      return !st || (st.status === 'done' && (game.time - (st.at ?? 0)) >= t.cooldown);
    }).map(t => ({ id: t.id, title: t.title, rewardGold: t.reward?.gold ?? 0 }));
    const activeTasks = PRIEST_TASKS.filter(t => taskMap[t.id]?.status === 'active' || taskMap[t.id]?.status === 'delivered')
      .map(t => ({ id: t.id, title: t.title, status: taskMap[t.id].status }));
    priestInfo = { availableTasks, activeTasks, playerRep: playerChar.churchRep ?? 0 };
  }

  let bankInfo = null;
  if (!lite && def.isBanker) {
    const m = game.bankMetrics?.();
    if (m) {
      let playerBank = null;
      if (playerChar) {
        const db = game.store.db;
        const acct = db.prepare('SELECT demand_bal, credit_score, loans_repaid FROM bank_accounts WHERE char_id = ?').get(playerChar.id);
        const starter = db.prepare('SELECT principal, repaid_amount, status FROM bank_starter_loans WHERE account_id = ?').get(playerChar.account);
        const activeDebt = db.prepare("SELECT COALESCE(SUM(principal_remaining + interest_remaining + mora_fee), 0) AS d FROM bank_loans WHERE (char_id = ? OR (loan_type = 'starter' AND id = COALESCE((SELECT loan_id FROM bank_starter_loans WHERE account_id = ?), ''))) AND status IN ('active', 'overdue')").get(playerChar.id, playerChar.account)?.d ?? 0;
        playerBank = { hasAccount: !!acct, demandBal: acct?.demand_bal ?? 0, creditScore: acct?.credit_score ?? 0, activeDebt, starter };
      }
      bankInfo = {
        totalDeposits: m.totalDeposits,
        cashPool: m.cashPool,
        lendable: m.lendable,
        reserveRatioPct: Math.round(m.reserveRatio * 100),
        starterDisbursed: m.starterLoans?.totalDisbursed ?? 0,
        starterRepaid: m.starterLoans?.totalRepaid ?? 0,
        playerBank,
      };
    }
  }

  const playerInfo = playerChar ? {
    id: playerChar.id,
    name: playerChar.name,
    profession: playerChar.profession,
    level: playerLevelInfo(playerChar.totalXp ?? 0).level,
    coins: playerChar.coins ?? 0,
    bounty: playerChar.bounty ?? 0,
    fishingLvl: levelOf(playerChar.xp?.pesca),
    smithLvl: levelOf(playerChar.xp?.herreria),
    miningLvl: levelOf(playerChar.xp?.mineria),
  } : null;

  return {
    npcId,
    pos: { x: rt.x, y: rt.y, z: rt.z },
    state: rt.state,
    time: { hour: dayInfo.hour, minute: dayInfo.minute, phase: dayInfo.label },
    season: cl.seasonInfo?.season?.name ?? cl.seasonInfo?.name ?? 'Primavera',
    weather: { id: wId, name: cl.weather?.name ?? wId, storm: (cl.weather?.storm ?? 0) > 0.3, rain: (cl.weather?.rain ?? 0) > 0.2, snow: (cl.weather?.snow ?? 0) > 0.2, temp: Math.round(cl.temp ?? 18) },
    dangers,
    nearbyPlayers,
    nearbyNpcs,
    stock,
    npcGold,
    shortages,
    buyOffers,
    contract: contractData?.contract ?? null,
    contractHistory: contractData?.history ?? [],
    provenanceHighlights,
    priestInfo,
    bankInfo,
    playerInfo,
  };
}
