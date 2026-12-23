// Combate cuerpo completo en 4 etapas: preparación -> ataque -> impacto -> recuperación.
// Coordina caderas, columna, pecho, hombros, brazos, muñecas, cabeza y apoyo de piernas.
// Inspirado en Mount & Blade / Kingdom Come (sin cambiar daños, tiempos ni balance).
import { BONE as B } from './skeleton.js';
import { ITEMS } from '/shared/data.js';

const pose = (sp, ch, shR, uaR, faR, haR, uaL, faL, thL, shL, thR, shRleg, hd = [0, 0, 0]) => ({
  [B.SPINE]: sp, [B.CHEST]: ch, [B.HEAD]: hd,
  [B.SHOULDER_R]: shR, [B.UPPER_ARM_R]: uaR, [B.FOREARM_R]: faR, [B.HAND_R]: haR,
  [B.UPPER_ARM_L]: uaL, [B.FOREARM_L]: faL,
  [B.THIGH_L]: thL, [B.SHIN_L]: shL, [B.THIGH_R]: thR, [B.SHIN_R]: shRleg,
});

const ATTACKS = {
  // Espada: alterna corte diagonal der→izq, corte lateral izq→der y estocada frontal
  espada: [
    {
      name: 'slash_diag', dur: 0.56, cd: 0.6, wind: 0.30, strike: 0.50, hold: 0.60,
      a: pose([0.08, -0.36, -0.04], [0.10, -0.48, -0.06], [0.15, -0.25, 0.12], [2.25, -0.15, 0.62], [1.08, 0, 0], [0.28, 0, -0.1], [0.65, 0.15, -0.32], [0.85, 0, 0], [0.16, 0, -0.08], [-0.24, 0, 0], [-0.14, 0, 0.08], [-0.12, 0, 0], [0.02, 0.36, 0]),
      b: pose([-0.18, 0.38, 0.06], [-0.22, 0.54, 0.08], [-0.10, 0.30, -0.10], [0.72, 0.55, -0.28], [0.18, 0, -0.15], [-0.95, 0, 0.18], [0.32, -0.10, -0.44], [0.65, 0, 0], [-0.16, 0, -0.08], [-0.18, 0, 0], [0.34, 0, 0.08], [-0.36, 0, 0], [0.12, -0.34, 0]),
    },
    {
      name: 'slash_horiz', dur: 0.54, cd: 0.6, wind: 0.28, strike: 0.48, hold: 0.58,
      a: pose([0.04, 0.34, 0.05], [0.06, 0.44, 0.06], [0.10, 0.25, -0.08], [1.18, 0.58, -0.35], [1.15, 0, -0.2], [0.15, 0, 0.2], [0.75, 0.22, -0.28], [0.95, 0, 0], [-0.10, 0, -0.08], [-0.16, 0, 0], [0.22, 0, 0.08], [-0.26, 0, 0], [0.04, -0.30, 0]),
      b: pose([-0.14, -0.40, -0.05], [-0.16, -0.52, -0.06], [0.08, -0.28, 0.14], [1.38, -0.52, 0.68], [0.22, 0, 0.12], [-0.72, 0, -0.22], [0.42, 0.12, -0.42], [0.72, 0, 0], [0.32, 0, -0.08], [-0.34, 0, 0], [-0.16, 0, 0.08], [-0.16, 0, 0], [0.08, 0.34, 0]),
    },
    {
      name: 'thrust', dur: 0.52, cd: 0.6, wind: 0.28, strike: 0.46, hold: 0.56,
      a: pose([0.06, -0.34, 0], [0.06, -0.44, 0], [-0.12, -0.22, 0.08], [0.38, -0.10, 0.22], [1.55, 0, 0], [-0.85, 0, 0], [0.88, 0.28, -0.22], [0.95, 0, 0], [0.12, 0, -0.08], [-0.22, 0, 0], [-0.22, 0, 0.08], [-0.18, 0, 0], [0.04, 0.34, 0]),
      b: pose([-0.24, 0.28, 0], [-0.20, 0.36, 0], [0.14, 0.26, -0.06], [1.52, 0.12, 0.04], [0.08, 0, 0], [-1.35, 0, 0], [0.48, 0.18, -0.42], [0.85, 0, 0], [-0.18, 0, -0.08], [-0.14, 0, 0], [0.42, 0, 0.08], [-0.46, 0, 0], [0.14, -0.22, 0]),
    },
  ],
  // Hacha: golpe pesado descendente y tajo lateral con peso corporal
  hacha: [
    {
      name: 'chop_heavy', dur: 0.58, cd: 0.6, wind: 0.38, strike: 0.56, hold: 0.66,
      a: pose([0.24, -0.24, -0.04], [0.26, -0.34, -0.04], [0.24, -0.18, 0.14], [2.78, -0.10, 0.28], [1.18, 0, 0], [0.36, 0, 0], [1.75, 0.28, -0.12], [1.15, 0, 0], [0.18, 0, -0.10], [-0.26, 0, 0], [-0.18, 0, 0.10], [-0.16, 0, 0], [-0.08, 0.22, 0]),
      b: pose([-0.38, 0.22, 0.05], [-0.34, 0.32, 0.05], [-0.14, 0.22, -0.08], [0.68, 0.24, -0.05], [0.18, 0, 0], [-1.12, 0, 0], [0.62, 0.24, -0.18], [0.42, 0, 0], [-0.18, 0, -0.10], [-0.20, 0, 0], [0.42, 0, 0.10], [-0.48, 0, 0], [0.22, -0.18, 0]),
    },
    {
      name: 'chop_side', dur: 0.56, cd: 0.6, wind: 0.36, strike: 0.54, hold: 0.64,
      a: pose([0.12, -0.44, -0.06], [0.14, -0.55, -0.06], [0.18, -0.28, 0.20], [1.95, -0.35, 0.72], [1.05, 0, 0], [0.25, 0, 0], [0.85, 0.25, -0.28], [0.95, 0, 0], [0.16, 0, -0.10], [-0.22, 0, 0], [-0.16, 0, 0.10], [-0.14, 0, 0], [0.04, 0.42, 0]),
      b: pose([-0.22, 0.42, 0.08], [-0.24, 0.56, 0.08], [-0.12, 0.32, -0.12], [0.92, 0.60, -0.32], [0.22, 0, 0], [-0.95, 0, 0], [0.34, -0.10, -0.46], [0.62, 0, 0], [-0.16, 0, -0.10], [-0.18, 0, 0], [0.36, 0, 0.10], [-0.40, 0, 0], [0.12, -0.36, 0]),
    },
  ],
  // Martillo / Maza: golpe contundente pesado con impulso de hombros y rodillas
  martillo: [
    {
      name: 'blunt_crush', dur: 0.60, cd: 0.6, wind: 0.42, strike: 0.60, hold: 0.70,
      a: pose([0.28, -0.28, -0.05], [0.30, -0.38, -0.05], [0.28, -0.20, 0.16], [2.85, -0.14, 0.34], [1.26, 0, 0], [0.42, 0, 0], [1.55, 0.32, -0.14], [1.18, 0, 0], [0.22, 0, -0.10], [-0.32, 0, 0], [-0.20, 0, 0.10], [-0.18, 0, 0], [-0.10, 0.24, 0]),
      b: pose([-0.42, 0.26, 0.06], [-0.38, 0.34, 0.06], [-0.16, 0.24, -0.10], [0.58, 0.22, -0.08], [0.16, 0, 0], [-1.20, 0, 0], [0.55, 0.22, -0.24], [0.48, 0, 0], [-0.20, 0, -0.10], [-0.22, 0, 0], [0.46, 0, 0.10], [-0.52, 0, 0], [0.24, -0.20, 0]),
    },
  ],
  // Lanza: estocada profunda con gran alcance y pierna adelantada
  lanza: [
    {
      name: 'spear_lunge', dur: 0.56, cd: 0.6, wind: 0.34, strike: 0.52, hold: 0.62,
      a: pose([0.04, -0.36, 0], [0.02, -0.46, 0], [-0.10, -0.24, 0.08], [0.22, 0, 0.32], [1.62, 0, 0], [-1.75, 0, 0], [1.15, 0.42, -0.12], [0.78, 0, 0], [0.16, 0, -0.08], [-0.26, 0, 0], [-0.22, 0, 0.08], [-0.18, 0, 0], [0.04, 0.38, 0]),
      b: pose([-0.26, 0.26, 0], [-0.18, 0.34, 0], [0.16, 0.28, -0.06], [1.56, 0.05, 0.04], [0.08, 0, 0], [-1.52, 0, 0], [1.32, 0.52, -0.10], [0.22, 0, 0], [-0.22, 0, -0.08], [-0.16, 0, 0], [0.46, 0, 0.08], [-0.48, 0, 0], [0.16, -0.24, 0]),
    },
  ],
  // Cuchillo: corte ágil y punzada rápida
  cuchillo: [
    {
      name: 'knife_flick', dur: 0.42, cd: 0.6, wind: 0.24, strike: 0.44, hold: 0.54,
      a: pose([0.04, -0.26, 0], [0.04, -0.34, 0], [0.06, -0.14, 0.06], [1.45, -0.10, 0.38], [1.18, 0, 0], [0.18, 0, 0], [0.75, 0.22, -0.28], [0.95, 0, 0], [0.10, 0, -0.06], [-0.16, 0, 0], [-0.10, 0, 0.06], [-0.10, 0, 0], [0.02, 0.26, 0]),
      b: pose([-0.14, 0.30, 0], [-0.14, 0.38, 0], [-0.06, 0.22, -0.06], [1.05, 0.48, -0.22], [0.22, 0, 0], [-0.82, 0, 0], [0.55, 0.16, -0.36], [0.85, 0, 0], [-0.10, 0, -0.06], [-0.14, 0, 0], [0.24, 0, 0.06], [-0.26, 0, 0], [0.08, -0.26, 0]),
    },
  ],
  // Arco: disparo rápido de respaldo si se activa 'attack' directo (el tensado interactivo usa bowAim + bow_release en animator.js)
  arco: [
    {
      name: 'bow_shot', dur: 0.42, cd: 1.1, wind: 0.28, strike: 0.48, hold: 0.60,
      a: pose([0, -0.24, 0], [0, -0.42, 0], [0.06, -0.18, 0.12], [1.40, -0.52, 0.68], [1.88, 0, 0], [0, 0, 0], [1.50, 0.56, -0.06], [0.10, 0, 0], [0.12, 0, -0.08], [-0.18, 0, 0], [-0.10, 0, 0.08], [-0.14, 0, 0], [0, 0.42, 0]),
      b: pose([0, -0.20, 0], [0, -0.34, 0], [0.02, -0.22, 0.14], [1.20, -0.74, 0.84], [1.62, 0, 0], [0, 0, 0], [1.44, 0.52, -0.08], [0.16, 0, 0], [0.12, 0, -0.08], [-0.18, 0, 0], [-0.10, 0, 0.08], [-0.14, 0, 0], [0, 0.36, 0]),
    },
  ],
};

export const attackFor = (item, comboIdx = 0) => {
  if (!item) return null;
  const key = ITEMS[item]?.like ?? item;
  let list = null;
  if (key.startsWith('martillo') || key.includes('maza')) list = ATTACKS.martillo;
  else if (key.startsWith('hacha') || key.startsWith('pico')) list = ATTACKS.hacha;
  else if (key.startsWith('cuchillo')) list = ATTACKS.cuchillo;
  else if (key.includes('lanza')) list = ATTACKS.lanza;
  else if (key.includes('espada')) list = ATTACKS.espada;
  else list = ATTACKS[key] ?? null;
  if (!list) return null;
  return list[Math.abs(comboIdx) % list.length];
};

const smooth = (x) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };

// 4 etapas: 1) preparación (0..wind), 2) ataque acelerado (wind..strike),
// 3) impacto sostenido con peso (strike..hold), 4) recuperación suave (hold..1).
// Las piernas se mezclan suavemente cuando el personaje está quieto o caminando lento.
export function applyAttack(tgt, atk, prog, moving = false) {
  let from = null, to = atk.a, k = 0;
  if (prog < atk.wind) {
    k = smooth(prog / atk.wind);
  } else if (prog < atk.strike) {
    from = atk.a; to = atk.b;
    const t = (prog - atk.wind) / Math.max(0.01, atk.strike - atk.wind);
    k = t * t * (2 - t); // aceleración con peso real hacia el impacto
  } else if (prog < atk.hold) {
    from = atk.b; to = atk.b; k = 1; // instante claro del impacto
  } else {
    from = atk.b; to = null;
    k = smooth((prog - atk.hold) / Math.max(0.01, 1 - atk.hold));
  }

  for (const idxStr in atk.a) {
    const i = Number(idxStr);
    const isLeg = i === B.THIGH_L || i === B.SHIN_L || i === B.THIGH_R || i === B.SHIN_R;
    const w = isLeg ? (moving ? 0.25 : 0.78) : 1.0;
    const base = tgt[i];
    const p = from?.[i] ?? base;
    const q = to?.[i] ?? base;
    tgt[i] = [
      base[0] + ((p[0] + (q[0] - p[0]) * k) - base[0]) * w,
      base[1] + ((p[1] + (q[1] - p[1]) * k) - base[1]) * w,
      base[2] + ((p[2] + (q[2] - p[2]) * k) - base[2]) * w,
    ];
  }
}
