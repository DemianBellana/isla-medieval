// Reglas compartidas de la economía del oro: minería, fundición, acuñación, tasas, servicios y robos.

export const SMELT_FUEL = { madera: 30, tabla: 60, fibra: 10 };
export const SMELT_MAX_FUEL = 600;

export const SMELT_RECIPES = {
  oro_bajo:  { in: { mineral_oro_bajo: 6 },  out: 'lingote_oro',   secs: 45, xp: 8,  label: 'Oro pobre (6 → 1 Lingote de oro)' },
  oro_medio: { in: { mineral_oro_medio: 3 }, out: 'lingote_oro',   secs: 35, xp: 10, label: 'Oro medio (3 → 1 Lingote de oro)' },
  oro_alto:  { in: { mineral_oro_alto: 2 },  out: 'lingote_oro',   secs: 25, xp: 12, label: 'Oro puro (2 → 1 Lingote de oro)' },
  plata:     { in: { mineral_plata: 3 },     out: 'lingote_plata', secs: 25, xp: 6,  label: 'Plata (3 → 1 Lingote de plata)' },
  cobre:     { in: { mineral_cobre: 3 },     out: 'lingote_cobre', secs: 20, xp: 5,  label: 'Cobre (3 → 1 Lingote de cobre)' },
  hierro:    { in: { hierro: 3 },            out: 'lingote',       secs: 20, xp: 5,  label: 'Hierro (3 → 1 Lingote de hierro)' },
};

export const MINT_RULES = {
  ingot: 'lingote_oro',
  mold: 'molde_monedas',
  reqProf: 'herreria',
  reqLvl: 2,
  secs: 15,
  grossCoins: 20,
  feeCoins: 2,     // merma / tasa de acuñación real (20 bruto → 18 neto)
  netCoins: 18,
  hourlyCap: 180,  // máx. 180 monedas acuñadas por cuenta por hora (anti-bot / anti-inflación)
};

export const GOLD_SINKS = {
  terreno: {
    n: 'Escritura de terreno (+4 m dominio)',
    cost: 60,
    max: 3,
    desc: 'Amplía en +4 m el radio protegido alrededor de tus construcciones.',
  },
  licencia_comercio: {
    n: 'Patente de mercader (-2% tasa mercado)',
    cost: 50,
    max: 1,
    desc: 'Reduce permanentemente tu comisión de venta en el mercado.',
  },
  viaje_plaza: {
    n: 'Caravana a la Plaza Central',
    cost: 12,
    max: 999,
    desc: 'Viaje seguro hasta la plaza (no disponible si te busca la guardia o en combate).',
  },
};

export const REINFORCE_COST = { gold: 25, maxLevel: 2, hpMult: 0.30 };

export const THEFT_RULES = {
  range: 2.6,
  cooldownSelf: 15,
  cooldownVictim: 120,
  maxGoldPct: 0.15,
  maxGoldFlat: 15,
  witnessRange: 18,
  bountySuccess: 20,
  bountyFail: 35,
  bountyLockpickFail: 25,
  guardDmg: 28,
  lockpickItem: 'ganzua',
};

export function marketTaxRate(isStall, comercioLvl = 1, hasPatent = false) {
  const base = isStall ? 0.03 : 0.06;
  const skillDisc = Math.min(0.02, Math.max(0, comercioLvl - 1) * 0.004);
  const patDisc = hasPatent ? 0.02 : 0;
  return Math.max(0.02, base - skillDisc - patDisc);
}

export function marketTaxAmount(price, isStall, comercioLvl = 1, hasPatent = false) {
  if (price < 10) return 0;
  return Math.max(1, Math.floor(price * marketTaxRate(isStall, comercioLvl, hasPatent)));
}

export function smeltDuration(baseSecs, fundicionLvl = 1) {
  const mult = Math.max(0.60, 1 - Math.max(0, fundicionLvl - 1) * 0.06);
  return Math.max(8, Math.round(baseSecs * mult));
}
