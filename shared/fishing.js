// Reglas y balance de la pesca con redes (compartido por cliente y servidor).
// Todos los números para ajustar el equilibrio están acá.
import { hash } from './world.js';

export const NETS = {
  // cap: peces por lance · soak: segundos para llenarse en zona normal con banco sano
  // dur: lances antes de romperse · maxFish: exigencia máxima de especie (minRod de FISH_TABLE)
  red:   { tier:1, cap:6,  soak:180, dur:12, maxFish:2, boats:['bote','pesquero'], repair:{ cuerda:1 } },
  red_2: { tier:2, cap:10, soak:240, dur:18, maxFish:3, boats:['bote','pesquero'], repair:{ cuerda:3 } },
  red_3: { tier:3, cap:14, soak:270, dur:30, maxFish:3, boats:['pesquero'],        repair:{ cuerda:4, tela:1 } },
  red_4: { tier:4, cap:18, soak:300, dur:36, maxFish:4, boats:['pesquero'],        repair:{ cuerda:6, tela:1 } },
  red_5: { tier:5, cap:24, soak:330, dur:40, maxFish:4, boats:['pesquero'],        repair:{ cuerda:9, tela:2 } },
};

// Peces que entran en la bodega de cada barco pesquero (además del límite de peso)
export const FISH_HOLD = { bote:30, pesquero:60 };

export const NET_RULES = {
  castSecs: 3, haulSecs: 5,
  maxDeploySpeed: 1.2,   // m/s para largar la red
  maxDragSpeed: 2.4,     // velocidad máxima con la red en el agua
  dragMin: 0.5, dragBonus: 1.2,
  maxHaulSpeed: 1.0,
  minDepth: 1.2,
  energyCast: 8, energyHaul: 12,
  hourlyQuota: 200,      // peces con red por cuenta en una hora
  gearPerHaul: 8,        // desgaste de los aparejos del barco por lance (0-100)
  gearCost: { tabla:2, cuerda:2 },
  marketFishLimit: 40,   // peces que un vendedor puede tener publicados a la vez
};

export const SHOAL_SIZE = 96;          // lado en metros de cada banco de peces
export const SHOAL_REGEN = 40 * 60;    // segundos para recuperarse desde cero (más si quedó sobreexplotado)
export const SHOAL_LOW = 0.15;         // por debajo de esto se recupera a la mitad de velocidad
export const ZONES = {
  escaso:    { n:'Escasa',    cap:14, rate:0.5 },
  normal:    { n:'Normal',    cap:30, rate:1 },
  abundante: { n:'Abundante', cap:60, rate:1.25 },
};

export function shoalAt(x, z) {
  const cx = Math.floor(x / SHOAL_SIZE), cz = Math.floor(z / SHOAL_SIZE);
  const r = hash(cx, cz, 911);
  const zone = r < 0.35 ? 'escaso' : r < 0.8 ? 'normal' : 'abundante';
  return { id: `${cx},${cz}`, zone, ...ZONES[zone] };
}

// Recuperación de un banco tras `secs` segundos
export function regrow(stock, cap, secs) {
  const rate = cap / SHOAL_REGEN, low = cap * SHOAL_LOW;
  if (stock < low) {
    const toLow = (low - stock) / (rate / 2);
    if (secs <= toLow) return stock + secs * rate / 2;
    stock = low; secs -= toLow;
  }
  return Math.min(cap, stock + secs * rate);
}
