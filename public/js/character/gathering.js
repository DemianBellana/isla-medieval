// Animaciones diferenciadas de recolección y trabajo con control INDEPENDIENTE de cada brazo.
// Cada acción mueve solo las articulaciones que realmente participan:
// - Acciones de una mano (recolección manual, plantas, suelo, martillo, hacha ligera) animan
//   principalmente el brazo derecho y dejan el izquierdo relajado como contrapeso natural.
// - Herramientas pesadas de dos manos (pico, hacha pesada nivel 3+) coordinan ambos brazos.
import { BONE as B } from './skeleton.js';

const smooth = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };

const HEAVY_AXES = new Set(['hacha_hierro', 'hacha_4', 'hacha_5']);

// Helper ligero que solo incluye los huesos presentes (nunca sobrescribe el brazo inactivo por accidente)
const kf = map => map;

// Contrapeso natural y relajado del brazo izquierdo para acciones de una sola mano (nunca se levanta)
const RELAXED_LEFT_A = {
  [B.SHOULDER_L]: [-0.03, 0.04, -0.04],
  [B.UPPER_ARM_L]: [-0.10, 0.05, -0.10],
  [B.FOREARM_L]: [0.22, 0, 0],
  [B.FINGERS_L]: [0.24, 0, 0],
};
const RELAXED_LEFT_B = {
  [B.SHOULDER_L]: [-0.05, 0.06, -0.05],
  [B.UPPER_ARM_L]: [-0.14, 0.06, -0.12],
  [B.FOREARM_L]: [0.26, 0, 0],
  [B.FINGERS_L]: [0.28, 0, 0],
};

const PROFILES = {
  // 1) RECOLECCIÓN MANUAL (un solo brazo derecho extiende, agarra y recoge; brazo izquierdo relajado)
  gather_manual: {
    t1: 0.34, t2: 0.56, t3: 0.78, hipsA: -0.04, hipsB: -0.06, hipsC: -0.02,
    a: kf({
      [B.SPINE]: [-0.12, -0.10, 0],
      [B.CHEST]: [-0.10, -0.14, 0],
      [B.HEAD]: [0.12, 0.10, 0],
      [B.SHOULDER_R]: [0.08, 0.14, 0.04],
      [B.UPPER_ARM_R]: [0.98, -0.10, 0.08],
      [B.FOREARM_R]: [0.38, 0, 0],
      [B.HAND_R]: [0.14, 0, 0],
      [B.FINGERS_R]: [0.12, 0, 0],
      ...RELAXED_LEFT_A,
      [B.THIGH_L]: [0.12, 0, -0.05], [B.SHIN_L]: [-0.20, 0, 0], [B.FOOT_L]: [0.08, 0, 0],
      [B.THIGH_R]: [0.06, 0, 0.05], [B.SHIN_R]: [-0.12, 0, 0], [B.FOOT_R]: [0.06, 0, 0],
    }),
    b: kf({
      [B.SPINE]: [-0.16, -0.06, 0],
      [B.CHEST]: [-0.14, -0.08, 0],
      [B.HEAD]: [0.14, 0.06, 0],
      [B.SHOULDER_R]: [0.10, 0.18, 0.04],
      [B.UPPER_ARM_R]: [1.14, -0.16, 0.04],
      [B.FOREARM_R]: [0.46, 0, 0],
      [B.HAND_R]: [-0.20, 0, 0],
      [B.FINGERS_R]: [1.32, 0, 0],
      ...RELAXED_LEFT_B,
      [B.THIGH_L]: [0.14, 0, -0.05], [B.SHIN_L]: [-0.24, 0, 0],
      [B.THIGH_R]: [0.08, 0, 0.05], [B.SHIN_R]: [-0.16, 0, 0],
    }),
    c: kf({
      [B.SPINE]: [-0.06, 0.06, 0],
      [B.CHEST]: [-0.04, 0.08, 0],
      [B.HEAD]: [0.06, -0.04, 0],
      [B.SHOULDER_R]: [0.02, -0.04, 0.02],
      [B.UPPER_ARM_R]: [0.42, -0.12, 0.06],
      [B.FOREARM_R]: [1.05, 0, 0],
      [B.HAND_R]: [0.12, 0, 0],
      [B.FINGERS_R]: [1.22, 0, 0],
      ...RELAXED_LEFT_A,
      [B.THIGH_L]: [0.06, 0, -0.04], [B.SHIN_L]: [-0.10, 0, 0],
      [B.THIGH_R]: [0.04, 0, 0.04], [B.SHIN_R]: [-0.08, 0, 0],
    }),
  },

  // 2) RECOLECCIÓN DE PLANTAS (torso inclinado, flexión moderada de piernas, solo brazo derecho arranca/corta y retira)
  gather_plant: {
    t1: 0.32, t2: 0.56, t3: 0.78, hipsA: -0.10, hipsB: -0.14, hipsC: -0.04,
    a: kf({
      [B.SPINE]: [-0.28, -0.08, 0],
      [B.CHEST]: [-0.20, -0.12, 0],
      [B.HEAD]: [0.22, 0.06, 0],
      [B.SHOULDER_R]: [0.10, 0.14, 0.05],
      [B.UPPER_ARM_R]: [1.16, -0.12, 0.08],
      [B.FOREARM_R]: [0.28, 0, 0],
      [B.HAND_R]: [0.10, 0, 0],
      [B.FINGERS_R]: [0.10, 0, 0],
      ...RELAXED_LEFT_A,
      [B.THIGH_L]: [0.34, 0, -0.07], [B.SHIN_L]: [-0.56, 0, 0],
      [B.THIGH_R]: [0.18, 0, 0.07], [B.SHIN_R]: [-0.30, 0, 0],
    }),
    b: kf({
      [B.SPINE]: [-0.36, -0.04, 0],
      [B.CHEST]: [-0.24, -0.06, 0],
      [B.HEAD]: [0.26, 0.04, 0],
      [B.SHOULDER_R]: [0.12, 0.16, 0.04],
      [B.UPPER_ARM_R]: [1.28, -0.18, 0.04],
      [B.FOREARM_R]: [0.40, 0, 0],
      [B.HAND_R]: [-0.32, 0, 0],
      [B.FINGERS_R]: [1.34, 0, 0],
      ...RELAXED_LEFT_B,
      [B.THIGH_L]: [0.40, 0, -0.07], [B.SHIN_L]: [-0.66, 0, 0],
      [B.THIGH_R]: [0.22, 0, 0.07], [B.SHIN_R]: [-0.36, 0, 0],
    }),
    c: kf({
      [B.SPINE]: [-0.10, 0.06, 0],
      [B.CHEST]: [-0.08, 0.08, 0],
      [B.HEAD]: [0.08, -0.04, 0],
      [B.SHOULDER_R]: [0.02, -0.04, 0.02],
      [B.UPPER_ARM_R]: [0.54, -0.14, 0.06],
      [B.FOREARM_R]: [1.10, 0, 0],
      [B.HAND_R]: [0.18, 0, 0],
      [B.FINGERS_R]: [1.25, 0, 0],
      ...RELAXED_LEFT_A,
      [B.THIGH_L]: [0.14, 0, -0.05], [B.SHIN_L]: [-0.22, 0, 0],
      [B.THIGH_R]: [0.08, 0, 0.05], [B.SHIN_R]: [-0.14, 0, 0],
    }),
  },

  // 3) RECOLECCIÓN DEL SUELO (agacharse flexionando rodillas, solo mano derecha alcanza el suelo y lleva al inventario)
  gather_ground: {
    t1: 0.34, t2: 0.56, t3: 0.78, hipsA: -0.18, hipsB: -0.26, hipsC: -0.08,
    a: kf({
      [B.SPINE]: [-0.42, -0.08, 0],
      [B.CHEST]: [-0.28, -0.10, 0],
      [B.HEAD]: [0.28, 0.06, 0],
      [B.SHOULDER_R]: [0.12, 0.12, 0.04],
      [B.UPPER_ARM_R]: [1.32, -0.12, 0.06],
      [B.FOREARM_R]: [0.24, 0, 0],
      [B.HAND_R]: [0.08, 0, 0],
      [B.FINGERS_R]: [0.10, 0, 0],
      // Brazo izquierdo apoyado suavemente cerca del muslo izquierdo para equilibrio (nunca elevado)
      [B.SHOULDER_L]: [-0.02, -0.04, -0.04],
      [B.UPPER_ARM_L]: [0.10, 0.04, -0.12],
      [B.FOREARM_L]: [0.26, 0, 0],
      [B.FINGERS_L]: [0.22, 0, 0],
      [B.THIGH_L]: [0.52, 0, -0.08], [B.SHIN_L]: [-0.88, 0, 0], [B.FOOT_L]: [0.36, 0, 0],
      [B.THIGH_R]: [0.30, 0, 0.08], [B.SHIN_R]: [-0.52, 0, 0], [B.FOOT_R]: [0.22, 0, 0],
    }),
    b: kf({
      [B.SPINE]: [-0.54, -0.06, 0],
      [B.CHEST]: [-0.34, -0.08, 0],
      [B.HEAD]: [0.32, 0.04, 0],
      [B.SHOULDER_R]: [0.16, 0.16, 0.04],
      [B.UPPER_ARM_R]: [1.48, -0.16, 0.04],
      [B.FOREARM_R]: [0.26, 0, 0],
      [B.HAND_R]: [-0.22, 0, 0],
      [B.FINGERS_R]: [1.38, 0, 0],
      [B.SHOULDER_L]: [-0.02, -0.05, -0.04],
      [B.UPPER_ARM_L]: [0.14, 0.04, -0.14],
      [B.FOREARM_L]: [0.30, 0, 0],
      [B.FINGERS_L]: [0.26, 0, 0],
      [B.THIGH_L]: [0.64, 0, -0.08], [B.SHIN_L]: [-1.08, 0, 0], [B.FOOT_L]: [0.44, 0, 0],
      [B.THIGH_R]: [0.38, 0, 0.08], [B.SHIN_R]: [-0.68, 0, 0], [B.FOOT_R]: [0.30, 0, 0],
    }),
    c: kf({
      [B.SPINE]: [-0.14, 0.06, 0],
      [B.CHEST]: [-0.10, 0.08, 0],
      [B.HEAD]: [0.10, -0.04, 0],
      [B.SHOULDER_R]: [0.02, -0.04, 0.02],
      [B.UPPER_ARM_R]: [0.58, -0.14, 0.05],
      [B.FOREARM_R]: [1.18, 0, 0],
      [B.HAND_R]: [0.20, 0, 0],
      [B.FINGERS_R]: [1.30, 0, 0],
      ...RELAXED_LEFT_A,
      [B.THIGH_L]: [0.22, 0, -0.06], [B.SHIN_L]: [-0.36, 0, 0],
      [B.THIGH_R]: [0.12, 0, 0.06], [B.SHIN_R]: [-0.20, 0, 0],
    }),
  },

  // 4A) TALAR CON HACHA DE UNA MANO (postura firme, giro de cintura, tajo diagonal y recuperación suave; brazo izquierdo bajo en equilibrio)
  chop_1h: {
    t1: 0.34, t2: 0.54, t3: 0.72, hipsA: -0.04, hipsB: -0.08, hipsC: -0.04,
    a: kf({
      [B.SPINE]: [0.06, -0.34, -0.04],
      [B.CHEST]: [0.08, -0.44, -0.05],
      [B.HEAD]: [0.04, 0.34, 0],
      [B.SHOULDER_R]: [0.14, -0.20, 0.14],
      [B.UPPER_ARM_R]: [1.56, -0.26, 0.44],
      [B.FOREARM_R]: [1.04, 0, 0],
      [B.HAND_R]: [0.24, 0, 0],
      [B.FINGERS_R]: [1.34, 0, 0],
      [B.SHOULDER_L]: [-0.04, 0.10, -0.06],
      [B.UPPER_ARM_L]: [-0.14, 0.08, -0.16],
      [B.FOREARM_L]: [0.30, 0, 0],
      [B.FINGERS_L]: [0.35, 0, 0],
      [B.THIGH_L]: [0.22, 0.06, -0.09], [B.SHIN_L]: [-0.32, 0, 0], [B.FOOT_L]: [0.10, 0, 0],
      [B.THIGH_R]: [-0.14, -0.06, 0.09], [B.SHIN_R]: [-0.18, 0, 0], [B.FOOT_R]: [0.24, 0, 0],
    }),
    b: kf({
      [B.SPINE]: [-0.20, 0.34, 0.06],
      [B.CHEST]: [-0.22, 0.42, 0.06],
      [B.HEAD]: [0.12, -0.28, 0],
      [B.SHOULDER_R]: [-0.10, 0.26, -0.10],
      [B.UPPER_ARM_R]: [0.84, 0.44, -0.22],
      [B.FOREARM_R]: [0.26, 0, 0],
      [B.HAND_R]: [-0.76, 0, 0],
      [B.FINGERS_R]: [1.36, 0, 0],
      [B.SHOULDER_L]: [-0.06, -0.10, -0.06],
      [B.UPPER_ARM_L]: [-0.24, -0.06, -0.18],
      [B.FOREARM_L]: [0.26, 0, 0],
      [B.FINGERS_L]: [0.32, 0, 0],
      [B.THIGH_L]: [0.10, 0.04, -0.09], [B.SHIN_L]: [-0.24, 0, 0], [B.FOOT_L]: [0.14, 0, 0],
      [B.THIGH_R]: [0.28, -0.04, 0.09], [B.SHIN_R]: [-0.38, 0, 0], [B.FOOT_R]: [0.10, 0, 0],
    }),
    c: kf({
      [B.SPINE]: [-0.08, 0.12, 0.02],
      [B.CHEST]: [-0.08, 0.14, 0.02],
      [B.HEAD]: [0.06, -0.10, 0],
      [B.SHOULDER_R]: [-0.02, 0.08, -0.02],
      [B.UPPER_ARM_R]: [0.56, 0.16, -0.06],
      [B.FOREARM_R]: [0.46, 0, 0],
      [B.HAND_R]: [-0.24, 0, 0],
      [B.FINGERS_R]: [1.32, 0, 0],
      ...RELAXED_LEFT_A,
      [B.THIGH_L]: [0.12, 0.04, -0.07], [B.SHIN_L]: [-0.18, 0, 0], [B.FOOT_L]: [0.06, 0, 0],
      [B.THIGH_R]: [0.08, -0.04, 0.07], [B.SHIN_R]: [-0.14, 0, 0], [B.FOOT_R]: [0.06, 0, 0],
    }),
  },

  // 4B) TALAR CON HACHA PESADA DE DOS MANOS (ambas manos juntas sobre el mango, giro de torso y apoyo firme)
  chop_2h: {
    t1: 0.36, t2: 0.56, t3: 0.72, hipsA: -0.05, hipsB: -0.10, hipsC: -0.05,
    a: kf({
      [B.SPINE]: [0.08, -0.40, -0.05],
      [B.CHEST]: [0.10, -0.50, -0.06],
      [B.HEAD]: [0.04, 0.40, 0],
      [B.SHOULDER_R]: [0.14, -0.22, 0.16],
      [B.UPPER_ARM_R]: [1.62, -0.26, 0.46],
      [B.FOREARM_R]: [1.10, 0, 0],
      [B.HAND_R]: [0.26, 0, 0],
      [B.FINGERS_R]: [1.35, 0, 0],
      // Brazo izquierdo cruza hacia el mango derecho (no separado al aire)
      [B.SHOULDER_L]: [0.08, 0.28, 0.04],
      [B.UPPER_ARM_L]: [1.22, -0.48, 0.52],
      [B.FOREARM_L]: [0.98, 0.32, 0],
      [B.FINGERS_L]: [1.30, 0, 0],
      [B.THIGH_L]: [0.26, 0.08, -0.10], [B.SHIN_L]: [-0.38, 0, 0], [B.FOOT_L]: [0.12, 0, 0],
      [B.THIGH_R]: [-0.18, -0.08, 0.10], [B.SHIN_R]: [-0.20, 0, 0], [B.FOOT_R]: [0.26, 0, 0],
    }),
    b: kf({
      [B.SPINE]: [-0.24, 0.38, 0.07],
      [B.CHEST]: [-0.26, 0.46, 0.07],
      [B.HEAD]: [0.14, -0.32, 0],
      [B.SHOULDER_R]: [-0.10, 0.26, -0.12],
      [B.UPPER_ARM_R]: [0.84, 0.46, -0.24],
      [B.FOREARM_R]: [0.28, 0, 0],
      [B.HAND_R]: [-0.82, 0, 0],
      [B.FINGERS_R]: [1.36, 0, 0],
      [B.SHOULDER_L]: [-0.04, -0.12, 0.08],
      [B.UPPER_ARM_L]: [0.76, -0.22, 0.26],
      [B.FOREARM_L]: [0.44, 0.14, 0],
      [B.FINGERS_L]: [1.32, 0, 0],
      [B.THIGH_L]: [0.12, 0.04, -0.10], [B.SHIN_L]: [-0.26, 0, 0], [B.FOOT_L]: [0.14, 0, 0],
      [B.THIGH_R]: [0.34, -0.04, 0.10], [B.SHIN_R]: [-0.46, 0, 0], [B.FOOT_R]: [0.12, 0, 0],
    }),
    c: kf({
      [B.SPINE]: [-0.10, 0.12, 0.02],
      [B.CHEST]: [-0.08, 0.14, 0.02],
      [B.HEAD]: [0.06, -0.10, 0],
      [B.SHOULDER_R]: [-0.02, 0.08, -0.02],
      [B.UPPER_ARM_R]: [0.58, 0.18, -0.08],
      [B.FOREARM_R]: [0.52, 0, 0],
      [B.HAND_R]: [-0.28, 0, 0],
      [B.FINGERS_R]: [1.32, 0, 0],
      [B.SHOULDER_L]: [0.02, 0.12, 0.02],
      [B.UPPER_ARM_L]: [0.54, -0.24, 0.22],
      [B.FOREARM_L]: [0.56, 0.14, 0],
      [B.FINGERS_L]: [1.28, 0, 0],
      [B.THIGH_L]: [0.14, 0.04, -0.08], [B.SHIN_L]: [-0.22, 0, 0], [B.FOOT_L]: [0.08, 0, 0],
      [B.THIGH_R]: [0.10, -0.04, 0.08], [B.SHIN_R]: [-0.18, 0, 0], [B.FOOT_R]: [0.08, 0, 0],
    }),
  },

  // 5) PICAR CON PICO (postura atlética estable, ambas manos juntas en el mango por encima del hombro derecho, golpe firme y recuperación)
  mine: {
    t1: 0.36, t2: 0.56, t3: 0.72, hipsA: -0.05, hipsB: -0.13, hipsC: -0.06,
    a: kf({
      [B.SPINE]: [0.06, -0.26, -0.04],
      [B.CHEST]: [0.08, -0.34, -0.05],
      [B.HEAD]: [0.04, 0.28, 0],
      // Hombro y brazo derecho alzan el pico sobre el hombro derecho (mano en y≈1.76, x≈+0.35; sin postura en "Y")
      [B.SHOULDER_R]: [0.16, -0.18, 0.16],
      [B.UPPER_ARM_R]: [2.15, -0.18, 0.22],
      [B.FOREARM_R]: [0.75, 0, 0],
      [B.HAND_R]: [0.24, 0, 0],
      [B.FINGERS_R]: [1.36, 0, 0],
      // Brazo izquierdo cruza al tramo inferior del mango (mano en y≈1.58, x≈+0.03, a 0.38 m de la derecha)
      [B.SHOULDER_L]: [0.12, 0.28, 0.06],
      [B.UPPER_ARM_L]: [1.85, -0.45, 0.42],
      [B.FOREARM_L]: [0.78, 0.25, 0],
      [B.FINGERS_L]: [1.32, 0, 0],
      // Pies plantados en postura abierta de minero con flexión moderada de rodillas
      [B.THIGH_L]: [0.24, 0.08, -0.09], [B.SHIN_L]: [-0.36, 0, 0], [B.FOOT_L]: [0.12, 0, 0],
      [B.THIGH_R]: [-0.18, -0.10, 0.09], [B.SHIN_R]: [-0.22, 0, 0], [B.FOOT_R]: [0.28, 0, 0],
    }),
    b: kf({
      [B.SPINE]: [-0.32, 0.16, 0.04],
      [B.CHEST]: [-0.28, 0.20, 0.04],
      [B.HEAD]: [0.22, -0.14, 0],
      [B.SHOULDER_R]: [-0.10, 0.18, -0.08],
      [B.UPPER_ARM_R]: [0.76, 0.24, -0.18],
      [B.FOREARM_R]: [0.30, 0, 0],
      [B.HAND_R]: [-0.74, 0, 0],
      [B.FINGERS_R]: [1.38, 0, 0],
      [B.SHOULDER_L]: [-0.06, 0.14, 0.08],
      [B.UPPER_ARM_L]: [0.74, -0.24, 0.24],
      [B.FOREARM_L]: [0.36, 0.12, 0],
      [B.FINGERS_L]: [1.34, 0, 0],
      [B.THIGH_L]: [0.36, 0.06, -0.09], [B.SHIN_L]: [-0.54, 0, 0], [B.FOOT_L]: [0.18, 0, 0],
      [B.THIGH_R]: [0.14, -0.06, 0.09], [B.SHIN_R]: [-0.28, 0, 0], [B.FOOT_R]: [0.14, 0, 0],
    }),
    c: kf({
      [B.SPINE]: [-0.14, 0.06, 0],
      [B.CHEST]: [-0.12, 0.08, 0],
      [B.HEAD]: [0.10, -0.04, 0],
      [B.SHOULDER_R]: [-0.02, 0.08, -0.02],
      [B.UPPER_ARM_R]: [0.56, 0.14, -0.08],
      [B.FOREARM_R]: [0.54, 0, 0],
      [B.HAND_R]: [-0.28, 0, 0],
      [B.FINGERS_R]: [1.34, 0, 0],
      [B.SHOULDER_L]: [0.02, 0.12, 0.04],
      [B.UPPER_ARM_L]: [0.54, -0.22, 0.22],
      [B.FOREARM_L]: [0.60, 0.12, 0],
      [B.FINGERS_L]: [1.30, 0, 0],
      [B.THIGH_L]: [0.18, 0.06, -0.08], [B.SHIN_L]: [-0.28, 0, 0], [B.FOOT_L]: [0.10, 0, 0],
      [B.THIGH_R]: [0.08, -0.06, 0.08], [B.SHIN_R]: [-0.18, 0, 0], [B.FOOT_R]: [0.10, 0, 0],
    }),
  },

  // 6) CONSTRUIR / MARTILLAR (martillo de una mano: solo brazo derecho martilla con muñeca firme; izquierdo bajo)
  build: {
    t1: 0.30, t2: 0.52, t3: 0.66, hipsA: -0.03, hipsB: -0.06, hipsC: -0.04,
    a: kf({
      [B.SPINE]: [-0.10, -0.14, 0],
      [B.CHEST]: [-0.08, -0.16, 0],
      [B.HEAD]: [0.08, 0.08, 0],
      [B.SHOULDER_R]: [0.12, -0.08, 0.08],
      [B.UPPER_ARM_R]: [1.52, -0.08, 0.14],
      [B.FOREARM_R]: [1.18, 0, 0],
      [B.HAND_R]: [0.28, 0, 0],
      [B.FINGERS_R]: [1.32, 0, 0],
      // Brazo izquierdo bajo y natural (sin levantarlo frente a la cara)
      [B.SHOULDER_L]: [-0.02, 0.04, -0.04],
      [B.UPPER_ARM_L]: [0.14, 0.08, -0.12],
      [B.FOREARM_L]: [0.34, 0, 0],
      [B.FINGERS_L]: [0.36, 0, 0],
      [B.THIGH_L]: [0.16, 0, -0.07], [B.SHIN_L]: [-0.24, 0, 0],
      [B.THIGH_R]: [0.06, 0, 0.07], [B.SHIN_R]: [-0.12, 0, 0],
    }),
    b: kf({
      [B.SPINE]: [-0.20, 0.10, 0],
      [B.CHEST]: [-0.16, 0.12, 0],
      [B.HEAD]: [0.14, -0.06, 0],
      [B.SHOULDER_R]: [-0.06, 0.12, -0.04],
      [B.UPPER_ARM_R]: [0.80, 0.12, 0.04],
      [B.FOREARM_R]: [0.28, 0, 0],
      [B.HAND_R]: [-0.66, 0, 0],
      [B.FINGERS_R]: [1.36, 0, 0],
      [B.SHOULDER_L]: [-0.03, 0.04, -0.04],
      [B.UPPER_ARM_L]: [0.10, 0.06, -0.12],
      [B.FOREARM_L]: [0.30, 0, 0],
      [B.FINGERS_L]: [0.36, 0, 0],
      [B.THIGH_L]: [0.20, 0, -0.07], [B.SHIN_L]: [-0.30, 0, 0],
      [B.THIGH_R]: [0.12, 0, 0.07], [B.SHIN_R]: [-0.20, 0, 0],
    }),
  },

  // Oración serena del sacerdote (manos juntas frente al pecho, cabeza inclinada)
  pray: {
    t1: 0.35, t2: 0.55, t3: 0.78, hipsA: -0.02, hipsB: -0.03, hipsC: -0.02,
    a: kf({
      [B.SPINE]: [-0.10, 0, 0], [B.CHEST]: [-0.12, 0, 0], [B.HEAD]: [0.32, 0, 0],
      [B.SHOULDER_R]: [0.06, 0.14, -0.08], [B.UPPER_ARM_R]: [0.95, 0.48, -0.28], [B.FOREARM_R]: [1.25, 0, 0], [B.HAND_R]: [0.18, 0, 0], [B.FINGERS_R]: [0.35, 0, 0],
      [B.SHOULDER_L]: [0.06, -0.14, 0.08], [B.UPPER_ARM_L]: [0.95, -0.48, 0.28], [B.FOREARM_L]: [1.25, 0, 0], [B.FINGERS_L]: [0.35, 0, 0],
      [B.THIGH_L]: [0.04, 0, -0.04], [B.SHIN_L]: [-0.08, 0, 0], [B.THIGH_R]: [0.04, 0, 0.04], [B.SHIN_R]: [-0.08, 0, 0],
    }),
    b: kf({
      [B.SPINE]: [-0.14, 0, 0], [B.CHEST]: [-0.16, 0, 0], [B.HEAD]: [0.42, 0, 0],
      [B.SHOULDER_R]: [0.08, 0.16, -0.10], [B.UPPER_ARM_R]: [1.05, 0.52, -0.32], [B.FOREARM_R]: [1.32, 0, 0], [B.HAND_R]: [0.22, 0, 0], [B.FINGERS_R]: [0.30, 0, 0],
      [B.SHOULDER_L]: [0.08, -0.16, 0.10], [B.UPPER_ARM_L]: [1.05, -0.52, 0.32], [B.FOREARM_L]: [1.32, 0, 0], [B.FINGERS_L]: [0.30, 0, 0],
      [B.THIGH_L]: [0.05, 0, -0.04], [B.SHIN_L]: [-0.10, 0, 0], [B.THIGH_R]: [0.05, 0, 0.04], [B.SHIN_R]: [-0.10, 0, 0],
    }),
  },
};

export function resolveGatherProfile(kind, item) {
  if (kind === 'pickup' || kind === 'gather_ground') return PROFILES.gather_ground;
  if (kind === 'gather_plant') return PROFILES.gather_plant;
  if (kind === 'gather_manual' || kind === 'gather') return PROFILES.gather_manual;
  if (kind === 'chop') {
    if (item && HEAVY_AXES.has(item)) return PROFILES.chop_2h;
    if (item && item.startsWith('hacha')) return PROFILES.chop_1h;
    return PROFILES.gather_manual; // sin hacha: recolección manual con un solo brazo
  }
  if (kind === 'mine') {
    if (item && item.startsWith('pico')) return PROFILES.mine;
    return PROFILES.gather_manual; // sin pico: un solo brazo, nunca agitar dos manos vacías
  }
  return PROFILES[kind] ?? null;
}

export function applyGather(tgt, kind, prog, moving = false, item = null) {
  const g = resolveGatherProfile(kind, item);
  if (!g) return 0;

  let from = null, to = g.a, k = 0, hipsDip = 0;
  const poseC = g.c ?? g.b;

  if (prog < g.t1) {
    k = smooth(prog / g.t1);
    hipsDip = g.hipsA * k;
  } else if (prog < g.t2) {
    from = g.a; to = g.b;
    const t = (prog - g.t1) / Math.max(0.01, g.t2 - g.t1);
    k = t * t * (2 - t);
    hipsDip = g.hipsA + (g.hipsB - g.hipsA) * k;
  } else if (prog < g.t3) {
    from = g.b; to = poseC;
    k = smooth((prog - g.t2) / Math.max(0.01, g.t3 - g.t2));
    hipsDip = g.hipsB + ((g.hipsC ?? g.hipsB) - g.hipsB) * k;
  } else {
    from = poseC; to = null;
    k = smooth((prog - g.t3) / Math.max(0.01, 1 - g.t3));
    hipsDip = (g.hipsC ?? g.hipsB) * (1 - k);
  }

  for (const idxStr in g.a) {
    const i = Number(idxStr);
    const isLeg = i === B.THIGH_L || i === B.SHIN_L || i === B.FOOT_L || i === B.THIGH_R || i === B.SHIN_R || i === B.FOOT_R;
    const w = isLeg ? (moving ? 0.22 : 0.82) : 1.0;
    const base = tgt[i];
    const p = from?.[i] ?? base;
    const q = to?.[i] ?? base;
    tgt[i] = [
      base[0] + ((p[0] + (q[0] - p[0]) * k) - base[0]) * w,
      base[1] + ((p[1] + (q[1] - p[1]) * k) - base[1]) * w,
      base[2] + ((p[2] + (q[2] - p[2]) * k) - base[2]) * w,
    ];
  }
  return hipsDip * (moving ? 0.35 : 1);
}
