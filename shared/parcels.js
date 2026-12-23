// Sistema mundial de parcelas (grilla determinista única para todo el planeta).
// Cada parcela tiene un ID global único "px,pz", categoría real (granja, residencial, comercial, especial),
// un único propietario y permisos configurables.
import { SPAWN, TOWN_R, WORLD_HALF, WATER, CAVES, height, biome } from './world.js';

export const PARCEL_SIZE = 16;
export const PARCEL_CATEGORIES = ['granja', 'residencial', 'comercial', 'especial'];
export const PARCEL_CATEGORY_META = {
  granja: {
    id: 'granja',
    label: 'Granja',
    color: '#86c957',
    desc: 'Tierras fértiles de pradera ideales para cultivos, huertas y corrales.',
  },
  residencial: {
    id: 'residencial',
    label: 'Residencial',
    color: '#7ab6e8',
    desc: 'Zonas tranquilas de bosque o llanura aptas para casas y refugios.',
  },
  comercial: {
    id: 'comercial',
    label: 'Comercial',
    color: '#e8c166',
    desc: 'Entorno cercano a la Plaza Central o al camino portuario ideal para talleres y puestos.',
  },
  especial: {
    id: 'especial',
    label: 'Especial',
    color: '#c48ae8',
    desc: 'Terrenos estratégicos de montaña, costa, nieve, pantano o cercanías de cuevas.',
  },
};
export const isValidParcelCategory = cat => typeof cat === 'string' && PARCEL_CATEGORIES.includes(cat);

export const PARCEL_ROLES = ['collaborator', 'guest', 'visitor'];
export const PARCEL_ROLE_LABELS = {
  owner: 'Propietario',
  collaborator: 'Colaborador (construye y repara)',
  guest: 'Invitado (acceso a puertas/cofres)',
  visitor: 'Visitante (visita y comercio)',
};

export function parcelCoord(x, z) {
  const px = Math.floor(x / PARCEL_SIZE);
  const pz = Math.floor(z / PARCEL_SIZE);
  const minX = px * PARCEL_SIZE;
  const minZ = pz * PARCEL_SIZE;
  return {
    px, pz,
    id: `${px},${pz}`,
    minX, maxX: minX + PARCEL_SIZE,
    minZ, maxZ: minZ + PARCEL_SIZE,
    cx: minX + PARCEL_SIZE * 0.5,
    cz: minZ + PARCEL_SIZE * 0.5,
  };
}

export function parseParcelId(id) {
  if (typeof id !== 'string' || !/^-?\d+,-?\d+$/.test(id)) return null;
  const [px, pz] = id.split(',').map(Number);
  return parcelCoord(px * PARCEL_SIZE + 1, pz * PARCEL_SIZE + 1);
}

export function parcelBuyable(px, pz) {
  const info = parcelCoord(px * PARCEL_SIZE + 1, pz * PARCEL_SIZE + 1);
  if (Math.max(Math.abs(info.cx), Math.abs(info.cz)) > WORLD_HALF - 48) {
    return { ok: false, reason: 'Fuera de los límites habitables del mundo' };
  }
  if (Math.hypot(info.cx - SPAWN.x, info.cz - SPAWN.z) < TOWN_R + PARCEL_SIZE * 0.6) {
    return { ok: false, reason: 'La Plaza Central es territorio público común' };
  }
  const hC = height(info.cx, info.cz);
  const corners = [
    height(info.minX + 2, info.minZ + 2),
    height(info.maxX - 2, info.minZ + 2),
    height(info.minX + 2, info.maxZ - 2),
    height(info.maxX - 2, info.maxZ - 2),
  ];
  const dryCount = corners.filter(h => h >= WATER + 0.25).length + (hC >= WATER + 0.25 ? 1 : 0);
  if (dryCount < 3) return { ok: false, reason: 'Esta parcela está mayormente bajo el agua' };
  return { ok: true, biome: biome(info.cx, info.cz), info };
}

export function parcelPrice(px, pz) {
  const info = parcelCoord(px * PARCEL_SIZE + 1, pz * PARCEL_SIZE + 1);
  const b = biome(info.cx, info.cz);
  const distPlaza = Math.hypot(info.cx - SPAWN.x, info.cz - SPAWN.z);
  const base = b === 'pradera' ? 110 : b === 'bosque' ? 100 : b === 'montana' ? 130 : b === 'playa' ? 120 : 90;
  const nearBonus = distPlaza < 90 ? 35 : distPlaza < 180 ? 15 : 0;
  return base + nearBonus;
}

// Clasificación determinista global de cada parcela real en 4 categorías sin duplicar ni alterar precios.
export function parcelCategory(px, pz) {
  const info = parcelCoord(px * PARCEL_SIZE + 1, pz * PARCEL_SIZE + 1);
  const b = biome(info.cx, info.cz);
  const distPlaza = Math.hypot(info.cx - SPAWN.x, info.cz - SPAWN.z);
  const distPort = Math.hypot(info.cx - 112, info.cz);
  const nearCave = CAVES.some(c => Math.hypot(info.cx - c.x, info.cz - c.z) < 42);

  if (nearCave || b === 'montana' || b === 'nieve' || b === 'pantano' || b === 'playa') {
    return 'especial';
  }
  const onPortRoad = info.cx >= 30 && info.cx <= 115 && Math.abs(info.cz) <= 22;
  if (distPlaza <= 92 || distPort <= 48 || onPortRoad) {
    return 'comercial';
  }
  if (b === 'pradera') {
    return 'granja';
  }
  return 'residencial';
}
