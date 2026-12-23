// Partición espacial interna del ÚNICO mundo global en regiones transparentes al jugador.
// Todos los nodos regionales comparten el mismo estado global (personajes, parcelas, mercado y economía).

export const REGION_IDS = ['nw', 'ne', 'sw', 'se'];
export const REGION_HYSTERESIS = 8; // metros de margen para evitar saltos repetidos en los bordes

export function regionOf(x, z) {
  if (x < 0 && z < 0) return 'nw';
  if (x >= 0 && z < 0) return 'ne';
  if (x < 0 && z >= 0) return 'sw';
  return 'se';
}

// Solo dispara traspaso cuando el jugador cruzó claramente el borde (+histéresis)
export function shouldHandoff(currentRegion, x, z) {
  if (!currentRegion || !REGION_IDS.includes(currentRegion)) return null;
  const target = regionOf(x, z);
  if (target === currentRegion) return null;
  if ((currentRegion === 'nw' || currentRegion === 'sw') && x < REGION_HYSTERESIS && target !== (currentRegion === 'nw' ? 'sw' : 'nw')) return null;
  if ((currentRegion === 'ne' || currentRegion === 'se') && x > -REGION_HYSTERESIS && target !== (currentRegion === 'ne' ? 'se' : 'ne')) return null;
  if ((currentRegion === 'nw' || currentRegion === 'ne') && z < REGION_HYSTERESIS && target !== (currentRegion === 'nw' ? 'ne' : 'nw')) return null;
  if ((currentRegion === 'sw' || currentRegion === 'se') && z > -REGION_HYSTERESIS && target !== (currentRegion === 'sw' ? 'se' : 'sw')) return null;
  return target;
}

export function parseRegionUrls(raw) {
  if (!raw) return {};
  try {
    if (raw.trim().startsWith('{')) return JSON.parse(raw);
  } catch {}
  const map = {};
  for (const part of String(raw).split(',')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (REGION_IDS.includes(k) && /^https?:\/\//.test(v)) map[k] = v;
  }
  return map;
}
