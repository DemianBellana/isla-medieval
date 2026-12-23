// Configuración declarativa de la Economía Física Real de los 7 NPC de Isla Primitiva.
// Cada taller tiene capital inicial finito (una sola vez en génesis), materias primas que compra,
// recetas de producción física que consumen insumos reales y precios dinámicos por oferta/demanda.

export const NPC_MERCHANT_IDS = [
  'npc_pescador',
  'npc_carnicero',
  'npc_herrero',
  'npc_agricultor',
  'npc_carpintero',
];

export const npcLedgerAcct = npcId => `npc:${npcId}`;

export const NPC_ECONOMY = {
  npc_pescador: {
    initialCapital: 160,
    initialMaterials: { madera: 4, fibra: 6, cuerda: 3, hierba: 4 },
    harvest: { kind: 'fish', x: 118, z: -1, items: ['sardina', 'carpa', 'trucha'], maxTotal: 18, interval: 420 },
    buys: [
      { item: 'madera', basePrice: 2, target: 8, max: 18 },
      { item: 'fibra', basePrice: 1, target: 10, max: 24 },
      { item: 'cuerda', basePrice: 3, target: 6, max: 14 },
      { item: 'hierba', basePrice: 1, target: 8, max: 20 },
      { item: 'sardina', basePrice: 4, target: 8, max: 14 },
      { item: 'carpa', basePrice: 6, target: 6, max: 10 },
      { item: 'trucha', basePrice: 8, target: 5, max: 8 },
      { item: 'lubina', basePrice: 13, target: 3, max: 6 },
      { item: 'salmon', basePrice: 17, target: 2, max: 5 },
    ],
    produces: [
      { out: 'cebo', qty: 2, max: 15, in: { hierba: 2, fibra: 1 }, workSecs: 180 },
      { out: 'cana', qty: 1, max: 3, in: { madera: 2, cuerda: 1 }, workSecs: 240 },
      { out: 'cana_2', qty: 1, max: 2, in: { tabla: 2, cuerda: 2, cuero: 1 }, workSecs: 360 },
    ],
  },

  npc_carnicero: {
    initialCapital: 220,
    initialMaterials: { madera: 6, piel: 4, carne: 4 },
    harvest: null,
    buys: [
      { item: 'carne', basePrice: 4, target: 8, max: 16 },
      { item: 'piel', basePrice: 6, target: 8, max: 16 },
      { item: 'huevo', basePrice: 3, target: 8, max: 14 },
      { item: 'leche', basePrice: 5, target: 6, max: 10 },
      { item: 'madera', basePrice: 2, target: 8, max: 16 },
      { item: 'piedra', basePrice: 2, target: 6, max: 12 },
    ],
    produces: [
      { out: 'cuero', qty: 1, max: 8, in: { piel: 1 }, workSecs: 180 },
      { out: 'carne_asada', qty: 1, max: 6, in: { carne: 1, madera: 1 }, workSecs: 180 },
      { out: 'cuchillo', qty: 1, max: 3, in: { madera: 1, piedra: 2 }, workSecs: 240 },
      { out: 'cuchillo_2', qty: 1, max: 2, in: { madera: 1, piedra: 2, cuero: 1 }, workSecs: 300 },
    ],
  },

  npc_herrero: {
    initialCapital: 340,
    initialMaterials: { hierro: 8, piedra: 8, madera: 8, cuero: 4, lingote: 4 },
    harvest: null,
    buys: [
      { item: 'hierro', basePrice: 6, target: 12, max: 28 },
      { item: 'lingote', basePrice: 18, target: 6, max: 14 },
      { item: 'piedra', basePrice: 2, target: 10, max: 24 },
      { item: 'madera', basePrice: 2, target: 10, max: 24 },
      { item: 'cuero', basePrice: 9, target: 6, max: 14 },
      { item: 'mineral_cobre', basePrice: 4, target: 6, max: 14 },
      { item: 'mineral_plata', basePrice: 10, target: 4, max: 10 },
    ],
    produces: [
      { out: 'lingote', qty: 1, max: 10, in: { hierro: 3, madera: 1 }, workSecs: 180 },
      { out: 'clavos', qty: 4, max: 16, in: { lingote: 1 }, workSecs: 160 },
      { out: 'hacha', qty: 1, max: 4, in: { madera: 2, piedra: 2 }, workSecs: 200 },
      { out: 'pico', qty: 1, max: 4, in: { madera: 2, piedra: 3 }, workSecs: 200 },
      { out: 'martillo', qty: 1, max: 3, in: { madera: 2, piedra: 3 }, workSecs: 220 },
      { out: 'hacha_hierro', qty: 1, max: 2, in: { madera: 2, lingote: 2 }, workSecs: 300 },
      { out: 'pico_hierro', qty: 1, max: 2, in: { madera: 2, lingote: 2 }, workSecs: 300 },
      { out: 'martillo_hierro', qty: 1, max: 2, in: { madera: 2, lingote: 3 }, workSecs: 320 },
      { out: 'espada', qty: 1, max: 2, in: { lingote: 3, cuero: 1, madera: 1 }, workSecs: 360 },
      { out: 'casco_hierro', qty: 1, max: 2, in: { lingote: 3, cuero: 1 }, workSecs: 340 },
      { out: 'escudo_hierro', qty: 1, max: 1, in: { lingote: 3, madera: 2, cuero: 1 }, workSecs: 380 },
    ],
  },

  npc_agricultor: {
    initialCapital: 180,
    initialMaterials: { trigo: 6, madera: 6 },
    harvest: { kind: 'farm', items: ['trigo', 'zanahoria', 'hierba', 'fruta'], maxTotal: 36, interval: 420 },
    buys: [
      { item: 'semilla_trigo', basePrice: 2, target: 12, max: 24 },
      { item: 'semilla_zanahoria', basePrice: 2, target: 12, max: 24 },
      { item: 'trigo', basePrice: 3, target: 10, max: 20 },
      { item: 'zanahoria', basePrice: 4, target: 8, max: 16 },
      { item: 'fruta', basePrice: 3, target: 8, max: 14 },
      { item: 'baya', basePrice: 2, target: 8, max: 16 },
      { item: 'hierba', basePrice: 1, target: 12, max: 24 },
      { item: 'madera', basePrice: 2, target: 8, max: 16 },
      { item: 'piedra', basePrice: 2, target: 4, max: 10 },
    ],
    produces: [
      { out: 'pan', qty: 1, max: 8, in: { trigo: 2, madera: 1 }, workSecs: 180 },
      { out: 'azada', qty: 1, max: 3, in: { madera: 2, piedra: 1 }, workSecs: 240 },
      { out: 'azada_2', qty: 1, max: 2, in: { madera: 2, piedra: 2, cuero: 1 }, workSecs: 320 },
    ],
  },

  npc_carpintero: {
    initialCapital: 260,
    initialMaterials: { madera: 14, fibra: 10, clavos: 8, cuero: 4, piedra: 4 },
    harvest: null,
    buys: [
      { item: 'madera', basePrice: 2, target: 16, max: 36 },
      { item: 'fibra', basePrice: 1, target: 14, max: 30 },
      { item: 'piedra', basePrice: 2, target: 6, max: 14 },
      { item: 'cuero', basePrice: 9, target: 6, max: 14 },
      { item: 'clavos', basePrice: 4, target: 10, max: 22 },
      { item: 'tabla', basePrice: 4, target: 10, max: 20 },
      { item: 'cuerda', basePrice: 3, target: 8, max: 18 },
    ],
    produces: [
      { out: 'tabla', qty: 2, max: 14, in: { madera: 2 }, workSecs: 150 },
      { out: 'cuerda', qty: 2, max: 12, in: { fibra: 2 }, workSecs: 150 },
      { out: 'tela', qty: 1, max: 8, in: { fibra: 3 }, workSecs: 180 },
      { out: 'cerradura_madera', qty: 1, max: 4, in: { tabla: 2, cuerda: 1 }, workSecs: 220 },
      { out: 'escudo_madera', qty: 1, max: 2, in: { tabla: 3, clavos: 2, cuero: 1 }, workSecs: 280 },
      { out: 'arco', qty: 1, max: 2, in: { madera: 3, cuerda: 2 }, workSecs: 280 },
      { out: 'flecha', qty: 4, max: 24, in: { madera: 1, piedra: 1 }, workSecs: 180 },
      { out: 'balsa', qty: 1, max: 2, in: { madera: 6, cuerda: 2 }, workSecs: 360 },
      { out: 'carreta', qty: 1, max: 2, in: { tabla: 4, madera: 4, cuerda: 2 }, workSecs: 380 },
    ],
  },

  npc_sacerdote: {
    initialCapital: 0, // usa fund:parish (ya dotado en genesis:initial + 40% tasas de mercado)
    initialMaterials: {},
    harvest: null,
    buys: [],
    produces: [],
  },

  npc_banquero: {
    initialCapital: 0, // usa bank:pool / bank:revenue / bank:reserve
    initialMaterials: {},
    harvest: null,
    buys: [],
    produces: [],
  },
};

// Rutas comerciales reales entre los talleres de la ciudad (transfieren stock físico y oro real entre cuentas npc:<id>)
export const INTER_NPC_ROUTES = [
  { seller: 'npc_carpintero', buyer: 'npc_herrero', item: 'madera', qty: 2, minSellerStock: 6 },
  { seller: 'npc_carpintero', buyer: 'npc_carnicero', item: 'madera', qty: 2, minSellerStock: 6 },
  { seller: 'npc_carpintero', buyer: 'npc_agricultor', item: 'madera', qty: 2, minSellerStock: 6 },
  { seller: 'npc_carpintero', buyer: 'npc_pescador', item: 'cuerda', qty: 2, minSellerStock: 5 },
  { seller: 'npc_carpintero', buyer: 'npc_pescador', item: 'tabla', qty: 2, minSellerStock: 6 },
  { seller: 'npc_herrero', buyer: 'npc_carpintero', item: 'clavos', qty: 4, minSellerStock: 6 },
  { seller: 'npc_carnicero', buyer: 'npc_herrero', item: 'cuero', qty: 2, minSellerStock: 4 },
  { seller: 'npc_carnicero', buyer: 'npc_carpintero', item: 'cuero', qty: 2, minSellerStock: 4 },
  { seller: 'npc_agricultor', buyer: 'npc_pescador', item: 'hierba', qty: 3, minSellerStock: 6 },
];

// Precio dinámico de VENTA del NPC al jugador según disponibilidad/escasez real.
// En stock normal/completo (= max) coincide exactamente con basePrice; ante escasez sube hasta +25%;
// ante excedente por sobre max baja hasta -12%.
export function dynamicSellPrice(basePrice, curStock, maxStock) {
  const base = Math.max(1, Math.round(basePrice));
  const max = Math.max(1, maxStock || 1);
  const ratio = Math.max(0, curStock) / max;
  let mult = 1.0;
  if (ratio <= 0.25) mult = 1.25;
  else if (ratio < 1.0) mult = 1.0 + (1.0 - ratio) * (0.25 / 0.75);
  else if (ratio > 1.25) mult = Math.max(0.88, 1.0 - (ratio - 1.25) * 0.16);
  return Math.max(1, Math.round(base * mult));
}

// Precio dinámico de COMPRA del NPC al jugador según necesidad real de insumos.
// Siempre estrictamente menor que el precio de venta (anti-arbitraje: jamás permite comprar y revender al mismo NPC con ganancia).
export function dynamicBuyPrice(baseBuyPrice, curQty, targetQty, sellPriceIfSold = null) {
  const base = Math.max(1, Math.round(baseBuyPrice));
  const tgt = Math.max(1, targetQty || 1);
  const ratio = Math.max(0, curQty) / tgt;
  let mult = 1.0;
  if (ratio <= 0.15) mult = 1.25;
  else if (ratio < 1.0) mult = 1.0 + (1.0 - ratio) * 0.22;
  else mult = Math.max(0.70, 1.0 - (ratio - 1.0) * 0.25);

  let price = Math.max(1, Math.round(base * mult));
  if (sellPriceIfSold != null && sellPriceIfSold > 0) {
    const cap = Math.max(1, Math.min(sellPriceIfSold - 1, Math.floor(sellPriceIfSold * 0.75)));
    price = Math.min(price, cap);
  }
  return Math.max(1, price);
}
