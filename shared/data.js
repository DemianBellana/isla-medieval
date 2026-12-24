export const PROFESSIONS = ['pesca','carpinteria','mineria','herreria','fundicion','comercio','sigilo','agricultura','ganaderia','cocina','construccion','caza'];
export const levelOf = xp => 1 + Math.floor(Math.sqrt((xp || 0) / 20));
export function profLevelInfo(xp = 0) {
  const v = Math.max(0, Math.floor(xp || 0));
  const level = levelOf(v);
  const start = Math.pow(level - 1, 2) * 20;
  const end = Math.pow(level, 2) * 20;
  return { level, xp: v, curXp: v - start, nextXp: end - start };
}

// Progresión global de nivel y experiencia del personaje
export function xpForLevel(lvl) {
  return Math.round(100 * Math.pow(Math.max(1, lvl), 1.35));
}
export function playerLevelInfo(totalXp = 0) {
  let xp = Math.max(0, Math.floor(totalXp || 0));
  let level = 1;
  let need = xpForLevel(level);
  while (xp >= need && level < 100) {
    xp -= need;
    level++;
    need = xpForLevel(level);
  }
  return {
    level,
    curXp: xp,
    nextXp: need,
    totalXp: Math.max(0, Math.floor(totalXp || 0)),
    hpBonus: (level - 1) * 5,
    energyBonus: (level - 1) * 4,
    weightBonus: (level - 1) * 2,
  };
}

export const ITEM_CATEGORIES = {
  recurso: 'Recurso básico',
  material: 'Material procesado',
  alimento: 'Alimento',
  medicina: 'Medicina',
  herramienta: 'Herramienta',
  arma: 'Arma',
  armadura: 'Armadura',
  seguridad: 'Seguridad',
  vehiculo: 'Embarcación / Vehículo',
  semilla: 'Semilla',
  especial: 'Objeto especial',
};

export const TIER_NAMES = ['', 'Nivel 1 · Básico', 'Nivel 2 · Mejorado', 'Nivel 3 · Intermedio', 'Nivel 4 · Avanzado', 'Nivel 5 · Maestro'];

// Base de datos centralizada de objetos (Item Database).
// TODOS los ítems tienen nombre, peso, categoría, rareza, valor comercial, descripción y uso.
export const ITEMS = {
  madera: {
    n:'Madera', w:1, cat:'recurso', rarity:'comun', val:2,
    desc:'Madera en bruto de árboles talados, o preparada a partir de ramas caídas.',
    use:'Construcción de refugios, muelles, puertas, herramientas y embarcaciones.',
  },
  rama: {
    n:'Rama', w:.3, cat:'recurso', rarity:'comun', val:1,
    desc:'Rama caída de un árbol, recogida del suelo a mano.',
    use:'Juntar 2 para preparar 1 de Madera, o usar como leña en la fogata.',
  },
  piedra: {
    n:'Piedra', w:1, cat:'recurso', rarity:'comun', val:2,
    desc:'Roca sólida extraída de canteras y afloramientos rocosos.',
    use:'Fabricación de herramientas de piedra, muros resistentes, forjas y torres.',
  },
  hierba: {
    n:'Hierba', w:.2, cat:'recurso', rarity:'comun', val:1,
    desc:'Pasto fresco recolectado en praderas y llanuras.',
    use:'Alimentar animales, tejer techos, preparar cebo y vendas medicinales.',
  },
  fibra: {
    n:'Fibra', w:.2, cat:'recurso', rarity:'comun', val:1,
    desc:'Fibras vegetales resistentes extraídas de arbustos y maleza.',
    use:'Fabricar cuerdas, telas, cantimploras, camas, redes, cañas y arcos.',
  },
  cuerda: {
    n:'Cuerda', w:.3, cat:'material', rarity:'comun', val:4,
    desc:'Soga trenzada a mano a partir de fibras vegetales.',
    use:'Amarrar muelles, balsas, barcos, carretas, cerraduras y cañas de pescar.',
  },
  tela: {
    n:'Tela', w:.4, cat:'material', rarity:'poco_comun', val:6,
    desc:'Lienzo resistente tejido con fibra prensada.',
    use:'Confección de velas para veleros, barcos pesqueros y mercantes.',
  },
  hierro: {
    n:'Mineral de hierro', w:2, cat:'recurso', rarity:'poco_comun', val:8,
    desc:'Mena metálica pesada extraída de vetas oscuras con un pico.',
    use:'Fundir en una forja o Horno de fundición para obtener lingotes de hierro y acero.',
  },
  mineral_cobre: {
    n:'Mineral de cobre', w:1.4, cat:'recurso', rarity:'comun', val:5,
    desc:'Roca con vetas cobrizas extraída en colinas, montañas y cuevas.',
    use:'Fundir en un Horno de fundición para obtener Lingotes de cobre.',
  },
  mineral_plata: {
    n:'Mineral de plata', w:1.6, cat:'recurso', rarity:'raro', val:14,
    desc:'Mineral brillante de plata poco común en altas montañas y cuevas.',
    use:'Requiere pico nivel 2+. Fundir en Horno de fundición para Lingotes de plata.',
  },
  mineral_oro_bajo: {
    n:'Mineral aurífero pobre', w:1.8, cat:'recurso', rarity:'poco_comun', val:10,
    desc:'Roca con trazas finas de oro (baja concentración). Se necesitan 6 para fundir 1 lingote.',
    use:'Llevar a un Horno de fundición con combustible para refinar en Lingote de oro.',
  },
  mineral_oro_medio: {
    n:'Mineral aurífero medio', w:1.8, cat:'recurso', rarity:'raro', val:18,
    desc:'Veta aurífera de concentración media. Se necesitan 3 para fundir 1 lingote.',
    use:'Fundir en un Horno de fundición con combustible para obtener Lingote de oro.',
  },
  mineral_oro_alto: {
    n:'Mineral aurífero puro', w:1.9, cat:'recurso', rarity:'epico', val:28,
    desc:'Pepitas y roca de altísima pureza aurífera. Solo 2 bastan para 1 lingote de oro.',
    use:'Fundir en Horno de fundición para obtener Lingote de oro de forma eficiente.',
  },
  lingote_cobre: {
    n:'Lingote de cobre', w:1.6, cat:'material', rarity:'poco_comun', val:18,
    desc:'Barra de cobre fundido útil para comercio, moldes y herrería.',
    use:'Comerciar en el mercado o fabricar moldes de acuñación y piezas finas.',
  },
  lingote_plata: {
    n:'Lingote de plata', w:1.8, cat:'material', rarity:'raro', val:45,
    desc:'Lingote refinado de plata pura de alto valor comercial.',
    use:'Reserva de valor comercial o intercambio entre jugadores.',
  },
  lingote_oro: {
    n:'Lingote de oro', w:2.2, cat:'material', rarity:'epico', val:60,
    desc:'Oro refinado en horno de fundición. Base real de la economía del reino.',
    use:'Llevar a una Prensa de acuñación con Molde de monedas (Herrería niv. 2) para acuñar 18 monedas de oro.',
  },
  molde_monedas: {
    n:'Molde de monedas', w:1.5, cat:'herramienta', rarity:'raro', tier:2, val:42, maxDur:25,
    desc:'Cuño metálico tallado para estampar monedas de oro en la prensa.',
    use:'Tener en el inventario al usar una Prensa de acuñación (se desgasta con cada acuñación).',
  },
  ganzua: {
    n:'Ganzúa', w:.2, cat:'herramienta', rarity:'poco_comun', tier:1, val:12,
    desc:'Varilla fina de hierro templado usada por ladrones para forzar cerraduras.',
    use:'Intentar forzar un cofre cerrado desde [F]. Conlleva riesgo de rotura y denuncia.',
  },
  lingote: {
    n:'Lingote', w:2, cat:'material', rarity:'raro', val:24,
    desc:'Barra de hierro forjado lista para herrería intermedia.',
    use:'Forjar herramientas nivel 3, espadas, cerraduras metálicas y barcos grandes.',
  },
  acero: {
    n:'Lingote de acero', w:2.2, cat:'material', rarity:'epico', val:58,
    desc:'Aleación templada de hierro refinado y carbón vegetal en forja.',
    use:'Forjar herramientas avanzadas (Nivel 4) y maestras (Nivel 5) de máxima calidad.',
  },
  perla: {
    n:'Perla marina', w:.2, cat:'especial', rarity:'epico', val:95,
    desc:'Gema nacarada rara obtenida al pescar especies profundas o especiales.',
    use:'Ingrediente maestro para fabricar herramientas de Nivel 5 o vender a alto precio.',
  },
  cebo: {
    n:'Cebo de pesca', w:.1, cat:'especial', rarity:'comun', val:5,
    desc:'Carnada preparada que atrae peces medianos y raros hacia tu anzuelo.',
    use:'Llevalo en el inventario al pescar con caña: se consume 1 automáticamente al clavar para mejorar la captura.',
  },
  tabla: {
    n:'Tabla', w:.8, cat:'material', rarity:'comun', val:5,
    desc:'Madera cepillada y cortada en un taller de carpintería.',
    use:'Construir muelles avanzados, puertas reforzadas, graneros, barcos y cañas.',
  },
  clavos: {
    n:'Clavos', w:.1, cat:'material', rarity:'poco_comun', val:4,
    desc:'Clavos de hierro forjado de alta fijación.',
    use:'Ensamblar muelles reforzados, puertas metálicas, depósitos portuarios y navíos.',
  },
  cuero: {
    n:'Cuero', w:.5, cat:'material', rarity:'poco_comun', val:12,
    desc:'Piel curtida y tratada en el taller.',
    use:'Empuñaduras de herramientas de nivel alto, espadas, cerraduras y barcos.',
  },
  piel: {
    n:'Piel', w:1, cat:'recurso', rarity:'comun', val:6,
    desc:'Pellejo animal obtenido mediante caza.',
    use:'Curtir en cuero o confeccionar abrigos térmicos contra el frío.',
  },
  lana: {
    n:'Lana', w:.3, cat:'recurso', rarity:'comun', val:5,
    desc:'Vellón suave esquilado de ovejas y cabras domesticadas.',
    use:'Confeccionar abrigos cálidos para sobrevivir en montañas y noches frías.',
  },

  // --- Alimentos y 10 especies de peces ---
  fruta: {
    n:'Fruta', w:.3, cat:'alimento', rarity:'comun', val:3, food:12, water:8,
    buff:{ hp:8, energy:15, hpRegen:.3, enRegen:1.0, dur:120 },
    desc:'Fruta silvestre fresca recogida de árboles frutales.',
    use:'Consumir para calmar hambre y sed, y ganar energía extra temporal. También domestica ciervos.',
  },
  baya: {
    n:'Bayas', w:.1, cat:'alimento', rarity:'comun', val:2, food:6, water:4,
    buff:{ hp:5, energy:12, hpRegen:.2, enRegen:.8, dur:90 },
    desc:'Frutos silvestres dulces hallados en arbustos.',
    use:'Consumir como refrigerio rápido, preparar cebo o alimentar cerdos.',
  },
  carne: {
    n:'Carne cruda', w:.8, cat:'alimento', rarity:'comun', val:4, food:10, hurt:6,
    desc:'Corte de carne fresca obtenida al cazar animales.',
    use:'Asar en una fogata antes de comer (cruda quita vida). Sirve para domesticar lobos y osos.',
  },
  carne_asada: {
    n:'Carne asada', w:.6, cat:'alimento', rarity:'poco_comun', val:12, food:40, heal:10,
    buff:{ hp:30, energy:15, hpRegen:.8, enRegen:.8, dur:240 },
    desc:'Carne sellada al fuego en fogata, rica en proteínas.',
    use:'Consumir para recuperar vida y aumentar considerablemente tu vida máxima durante 4 minutos.',
  },
  sardina: {
    n:'Sardina', w:.4, cat:'alimento', rarity:'comun', val:5, food:10, hurt:3,
    desc:'Pez pequeño común capturado en cualquier orilla o río con caña básica.',
    use:'Asar en fogata para obtener pescado asado, preparar cebo o vender.',
  },
  carpa: {
    n:'Carpa de río', w:.7, cat:'alimento', rarity:'comun', val:7, food:14, hurt:3,
    desc:'Pez de agua dulce común en ríos tranquilos y lagos interiores.',
    use:'Cocinar en fogata o comerciar en el mercado local.',
  },
  trucha: {
    n:'Trucha', w:.8, cat:'alimento', rarity:'comun', val:10, food:16, hurt:3,
    desc:'Pez moteado de ríos y lagos de carne muy apreciada.',
    use:'Cocinar sopa de pescado, asar en fogata o vender en el mercado.',
  },
  lubina: {
    n:'Lubina', w:1.2, cat:'alimento', rarity:'poco_comun', val:16, food:22, hurt:4,
    desc:'Pez marino rayado de aguas costeras medias (requiere Caña Nivel 2+).',
    use:'Cocinar platos nutritivos o vender en el mercado portuario.',
  },
  salmon: {
    n:'Salmón plateado', w:1.5, cat:'alimento', rarity:'poco_comun', val:22, food:26, hurt:3,
    desc:'Pez vigoroso de corrientes frías y ríos de montaña (requiere Caña Nivel 2+).',
    use:'Excelente para cocinar sopa de pescado o comerciar entre jugadores.',
  },
  atun: {
    n:'Atún', w:2.2, cat:'alimento', rarity:'raro', val:34, food:30, hurt:5,
    desc:'Gran pez pelágico de mar profundo muy cotizado (requiere Caña Nivel 3+).',
    use:'Vender a gran precio en el mercado o transportar en barcos pesqueros.',
  },
  bacalao: {
    n:'Bacalao boreal', w:2.0, cat:'alimento', rarity:'raro', val:38, food:32, hurt:4,
    desc:'Pez grande de aguas heladas y costas profundas del norte (requiere Caña Nivel 3+).',
    use:'Comercio marítimo de alto valor o alimento de expedición.',
  },
  pez_espada: {
    n:'Pez espada', w:3.0, cat:'alimento', rarity:'epico', val:68, food:36, hurt:4,
    desc:'Depredador veloz de mar abierto que pone a prueba tu sedal (requiere Caña Nivel 4+).',
    use:'Trofeo pesquero de altísimo valor comercial o ingrediente de banquete.',
  },
  anguila_nocturna: {
    n:'Anguila nocturna', w:1.3, cat:'alimento', rarity:'epico', val:62, food:26, heal:10,
    buff:{ hp:20, energy:42, hpRegen:.6, enRegen:2.4, dur:260 },
    desc:'Especie rara y escurridiza que aparece de noche o en pantanos (requiere Caña Nivel 4+).',
    use:'Consumir para potenciar enormemente la energía y regeneración, o vender como rareza.',
  },
  pez_dorado: {
    n:'Pez dorado real', w:1.4, cat:'alimento', rarity:'epico', val:110, food:35, heal:20,
    buff:{ hp:45, energy:45, hpRegen:1.6, enRegen:2.2, dur:330 },
    desc:'Especie legendaria reluciente de aguas profundas (mejor acceso con Caña Nivel 5).',
    use:'Otorga un buff legendario de supervivencia o se vende por una fortuna en el mercado.',
  },
  pescado_asado: {
    n:'Pescado asado', w:.6, cat:'alimento', rarity:'poco_comun', val:15, food:42, heal:12,
    buff:{ hp:25, energy:28, hpRegen:.7, enRegen:1.6, dur:240 },
    desc:'Pescado dorado a las brasas con alto valor nutritivo.',
    use:'Consumir para recuperar salud y potenciar tanto tu vida como tu resistencia.',
  },
  sopa_pescado: {
    n:'Caldo marinero', w:.9, cat:'alimento', rarity:'raro', val:36, food:60, water:35, heal:26,
    buff:{ hp:40, energy:48, hpRegen:1.3, enRegen:2.4, dur:320 },
    desc:'Sopa aromática de pescado fresco, zanahoria y hierbas cocida en fogata.',
    use:'Alimento ideal para largas jornadas de pesca, navegación y construcción.',
  },
  huevo: {
    n:'Huevo', w:.1, cat:'alimento', rarity:'comun', val:4, food:8,
    buff:{ hp:8, energy:10, hpRegen:.3, enRegen:.7, dur:120 },
    desc:'Huevo fresco puesto por gallinas domesticadas.',
    use:'Consumir como alimento liviano que aporta vida y energía temporal.',
  },
  leche: {
    n:'Leche', w:.5, cat:'alimento', rarity:'poco_comun', val:7, food:10, water:25,
    buff:{ hp:14, energy:20, hpRegen:.5, enRegen:1.2, dur:180 },
    desc:'Leche fresca ordeñada de vacas o cabras alimentadas.',
    use:'Beber para hidratarte rápido y mejorar la recuperación de energía.',
  },
  trigo: {
    n:'Trigo', w:.2, cat:'recurso', rarity:'comun', val:3,
    desc:'Espigas de cereal cosechadas en parcelas de cultivo.',
    use:'Hornear pan en fogata o alimentar gallinas.',
  },
  zanahoria: {
    n:'Zanahoria', w:.2, cat:'alimento', rarity:'comun', val:4, food:14, water:5,
    buff:{ hp:10, energy:18, hpRegen:.4, enRegen:1.2, dur:150 },
    desc:'Hortaliza cultivada en parcelas regadas.',
    use:'Comer para aumentar resistencia, cocinar guisos o domesticar caballos, jabalíes y conejos.',
  },
  pan: {
    n:'Pan', w:.3, cat:'alimento', rarity:'poco_comun', val:10, food:30,
    buff:{ hp:12, energy:36, hpRegen:.4, enRegen:2.2, dur:210 },
    desc:'Hogaza horneada al fuego con harina de trigo.',
    use:'Alimento ideal para explorar, talar o correr: gran bonificación de energía máxima.',
  },
  guiso: {
    n:'Guiso', w:.8, cat:'alimento', rarity:'raro', val:30, food:65, water:25, heal:25,
    buff:{ hp:45, energy:35, hpRegen:1.2, enRegen:2.0, dur:300 },
    desc:'Plato completo cocinado con carne asada, zanahorias y agua.',
    use:'Restaura hambre, sed y vida y otorga +45 Vida y +35 Energía por 5 min.',
  },
  semilla_trigo: {
    n:'Semilla de trigo', w:.05, cat:'semilla', rarity:'comun', val:2,
    desc:'Semillas seleccionadas recolectadas de hierbas y cultivos.',
    use:'Plantar en una Parcela de cultivo y regar con agua para cosechar trigo.',
  },
  semilla_zanahoria: {
    n:'Semilla de zanahoria', w:.05, cat:'semilla', rarity:'comun', val:2,
    desc:'Semillas de zanahoria obtenidas al recolectar flora silvestre.',
    use:'Plantar en una Parcela de cultivo y regar para cosechar zanahorias.',
  },
  agua: {
    n:'Cantimplora llena', w:1, cat:'alimento', rarity:'comun', val:5, water:40, returns:'cantimplora',
    buff:{ hp:0, energy:10, hpRegen:0, enRegen:1.5, dur:90 },
    desc:'Agua potable almacenada para travesías largas.',
    use:'Beber para restaurar sed y acelerar tu recuperación de energía. Devuelve la cantimplora vacía.',
  },
  cantimplora: {
    n:'Cantimplora vacía', w:.3, cat:'especial', rarity:'comun', val:4,
    desc:'Recipiente portátil de fibras impermeabilizadas.',
    use:'Acercate a un río, lago o a la fuente de la plaza y pulsá su número en la barra rápida (o [X]) para llenarla de agua.',
  },
  venda: {
    n:'Venda', w:.2, cat:'medicina', rarity:'poco_comun', val:9, heal:35,
    buff:{ hp:0, energy:0, hpRegen:2.5, enRegen:0, dur:15 },
    desc:'Vendaje limpio hecho con fibras e hierbas curativas.',
    use:'Aplicar desde el inventario o barra rápida para curar heridas y regenerar vida.',
  },

  // --- CAÑAS DE PESCAR (5 NIVELES) ---
  cana: {
    n:'Caña de pescar básica', w:1.4, cat:'herramienta', rarity:'comun', tier:1, val:14,
    equip:'tool', tool:'pesca', range:14, maxDur:45, fishTier:1, fishBonus:0, reelBonus:0,
    desc:'Caña artesanal de madera y cuerda simple (Nivel 1 · Básico).',
    use:'Permite pescar especies comunes en costas, ríos y muelles.',
  },
  cana_2: {
    n:'Caña reforzada', w:1.5, cat:'herramienta', rarity:'comun', tier:2, val:28,
    equip:'tool', tool:'pesca', range:16, maxDur:75, fishTier:2, fishBonus:0.25, reelBonus:0.08,
    desc:'Caña de tablas flexibles con empuñadura de cuero y sedal tenso (Nivel 2 · Mejorado).',
    use:'Mejora el control del pique y habilita peces medianos como Lubina y Salmón.',
  },
  cana_3: {
    n:'Caña de hierro', w:1.7, cat:'herramienta', rarity:'poco_comun', tier:3, val:56,
    equip:'tool', tool:'pesca', range:18, maxDur:115, fishTier:3, fishBonus:0.50, reelBonus:0.16,
    desc:'Caña con anillas y carrete de hierro forjado (Nivel 3 · Intermedio).',
    use:'Resiste tirones fuertes y da acceso a Atún y Bacalao boreal en aguas profundas.',
  },
  cana_4: {
    n:'Caña avanzada de acero', w:1.8, cat:'herramienta', rarity:'raro', tier:4, val:115,
    equip:'tool', tool:'pesca', range:20, maxDur:165, fishTier:4, fishBonus:0.80, reelBonus:0.25,
    desc:'Caña equilibrada con carrete de acero templado (Nivel 4 · Avanzado).',
    use:'Aumenta notablemente la probabilidad de especies raras como Pez espada y Anguila nocturna.',
  },
  cana_5: {
    n:'Caña maestra', w:1.9, cat:'herramienta', rarity:'epico', tier:5, val:220,
    equip:'tool', tool:'pesca', range:22, maxDur:240, fishTier:5, fishBonus:1.20, reelBonus:0.35,
    desc:'Obra maestra con carrete dorado y perla marina incrustada (Nivel 5 · Maestro).',
    use:'Máxima estabilidad en el minijuego y mejor probabilidad de capturar Pez dorado real y perlas.',
  },
  red: {
    n:'Red de pesca', w:2.2, cat:'herramienta', rarity:'poco_comun', tier:1, val:26,
    equip:'tool', tool:'red', range:10, maxDur:12,
    desc:'Red pequeña de fibra anudada a mano (Nivel 1). Hasta 6 peces por lance.',
    use:'Equiparla en un bote de remos o pesquero, frenar y largarla. Requiere Pesca nivel 1.',
  },
  red_2: {
    n:'Red de cáñamo', w:3, cat:'herramienta', rarity:'poco_comun', tier:2, val:55,
    equip:'tool', tool:'red', range:10, maxDur:18,
    desc:'Red de cuerda con corchos (Nivel 2). Hasta 10 peces por lance.',
    use:'Bote de remos o pesquero. Requiere Pesca nivel 2.',
  },
  red_3: {
    n:'Red reforzada', w:4, cat:'herramienta', rarity:'raro', tier:3, val:105,
    equip:'tool', tool:'red', range:10, maxDur:30,
    desc:'Red con relingas de cuero, muy resistente (Nivel 3). Hasta 14 peces por lance.',
    use:'Solo barco pesquero. Requiere Pesca nivel 3.',
  },
  red_4: {
    n:'Red de arrastre profesional', w:5.5, cat:'herramienta', rarity:'raro', tier:4, val:155,
    equip:'tool', tool:'red', range:10, maxDur:36,
    desc:'Red de arrastre para pescadores de oficio (Nivel 4). Hasta 18 peces por lance.',
    use:'Solo barco pesquero. Requiere Pesca nivel 4.',
  },
  red_5: {
    n:'Gran red de altamar', w:7, cat:'herramienta', rarity:'epico', tier:5, val:270,
    equip:'tool', tool:'red', range:10, maxDur:40,
    desc:'La mayor red que puede izar una tripulación (Nivel 5). Hasta 24 peces por lance.',
    use:'Solo barco pesquero. Requiere Pesca nivel 5.',
  },

  // --- HACHAS (5 NIVELES) ---
  hacha: {
    n:'Hacha de piedra', w:2, cat:'herramienta', rarity:'comun', tier:1, val:12,
    equip:'tool', tool:'arbol', dmg:14, bonus:0, structDmg:22, maxDur:55,
    desc:'Hacha primitiva con filo de piedra atado (Nivel 1 · Básico).',
    use:'Tala árboles el doble de rápido y sirve para defensa básica.',
  },
  hacha_2: {
    n:'Hacha reforzada', w:2.1, cat:'herramienta', rarity:'comun', tier:2, val:24,
    equip:'tool', tool:'arbol', dmg:17, bonus:1, structDmg:32, maxDur:80,
    desc:'Hacha de piedra pulida con mango de tabla y ligadura de cuero (Nivel 2 · Mejorado).',
    use:'Mayor rendimiento de madera por golpe y mejor durabilidad.',
  },
  hacha_hierro: {
    n:'Hacha de hierro', w:2.2, cat:'herramienta', rarity:'poco_comun', tier:3, val:48,
    equip:'tool', tool:'arbol', dmg:21, bonus:2, structDmg:44, maxDur:115,
    desc:'Hacha barbada forjada en hierro (Nivel 3 · Intermedio).',
    use:'Alta extracción de madera y excelente daño contra estructuras de madera.',
  },
  hacha_4: {
    n:'Hacha avanzada de acero', w:2.3, cat:'herramienta', rarity:'raro', tier:4, val:105,
    equip:'tool', tool:'arbol', dmg:26, bonus:3, structDmg:60, maxDur:165,
    desc:'Hoja de acero templado de corte profundo (Nivel 4 · Avanzado).',
    use:'Obtiene grandes cantidades de madera por árbol con desgaste mínimo.',
  },
  hacha_5: {
    n:'Hacha maestra', w:2.4, cat:'herramienta', rarity:'epico', tier:5, val:210,
    equip:'tool', tool:'arbol', dmg:32, bonus:4, structDmg:82, maxDur:230,
    desc:'Hacha legendaria de acero y filos dorados (Nivel 5 · Maestro).',
    use:'Máxima velocidad de tala, durabilidad superior y gran poder en combate.',
  },

  // --- PICOS (5 NIVELES) ---
  pico: {
    n:'Pico de piedra', w:2, cat:'herramienta', rarity:'comun', tier:1, val:14,
    equip:'tool', tool:'roca', dmg:12, bonus:0, structDmg:26, maxDur:55,
    desc:'Pico primitivo con punta de roca tallada (Nivel 1 · Básico).',
    use:'Imprescindible para picar rocas y extraer mineral de hierro.',
  },
  pico_2: {
    n:'Pico reforzado', w:2.1, cat:'herramienta', rarity:'comun', tier:2, val:26,
    equip:'tool', tool:'roca', dmg:15, bonus:1, structDmg:38, maxDur:80,
    desc:'Pico endurecido con mango de tabla y refuerzo de cuero (Nivel 2 · Mejorado).',
    use:'Extrae más piedra y mineral de hierro con menor desgaste.',
  },
  pico_hierro: {
    n:'Pico de hierro', w:2.2, cat:'herramienta', rarity:'poco_comun', tier:3, val:50,
    equip:'tool', tool:'roca', dmg:19, bonus:2, structDmg:52, maxDur:115,
    desc:'Pico de herrería templado para minería seria (Nivel 3 · Intermedio).',
    use:'Aumenta el botín de vetas de hierro y daña muros de piedra.',
  },
  pico_4: {
    n:'Pico avanzado de acero', w:2.3, cat:'herramienta', rarity:'raro', tier:4, val:108,
    equip:'tool', tool:'roca', dmg:24, bonus:3, structDmg:70, maxDur:165,
    desc:'Pico de acero forjado de doble punta (Nivel 4 · Avanzado).',
    use:'Rápida extracción de minerales y piedra de alta densidad.',
  },
  pico_5: {
    n:'Pico maestro', w:2.4, cat:'herramienta', rarity:'epico', tier:5, val:215,
    equip:'tool', tool:'roca', dmg:30, bonus:4, structDmg:92, maxDur:230,
    desc:'Pico maestro con puntas de acero refinado y remate dorado (Nivel 5 · Maestro).',
    use:'Máxima producción minera del juego y enorme resistencia.',
  },

  // --- MARTILLOS DE CONSTRUCCIÓN Y DEMOLICIÓN (5 NIVELES) ---
  martillo: {
    n:'Martillo básico', w:2.4, cat:'herramienta', rarity:'comun', tier:1, val:18,
    equip:'tool', tool:'demoler', dmg:14, structDmg:48, repairBonus:0, maxDur:60,
    desc:'Mazo pesado de piedra para demolición y obra básica (Nivel 1 · Básico).',
    use:'Rompe puertas y muros enemigos en PvP y ayuda en tareas de construcción.',
  },
  martillo_2: {
    n:'Martillo reforzado de obra', w:2.7, cat:'herramienta', rarity:'comun', tier:2, val:36,
    equip:'tool', tool:'demoler', dmg:18, structDmg:68, repairBonus:30, maxDur:85,
    desc:'Mazo balanceado con refuerzos metálicos y mango de tabla (Nivel 2 · Mejorado).',
    use:'Mayor daño estructural y +30 HP extra al reparar construcciones.',
  },
  martillo_hierro: {
    n:'Martillo de hierro', w:3.1, cat:'herramienta', rarity:'poco_comun', tier:3, val:72,
    equip:'tool', tool:'demoler', dmg:23, structDmg:96, repairBonus:60, maxDur:115,
    desc:'Martillo de asedio de hierro macizo (Nivel 3 · Intermedio).',
    use:'Destruye puertas reforzadas, cerraduras avanzadas y acelera reparaciones.',
  },
  martillo_4: {
    n:'Martillo avanzado de acero', w:3.4, cat:'herramienta', rarity:'raro', tier:4, val:130,
    equip:'tool', tool:'demoler', dmg:28, structDmg:135, repairBonus:100, maxDur:165,
    desc:'Mazo de acero templado con cabezal pesado (Nivel 4 · Avanzado).',
    use:'Alto poder de asedio contra piedra y hierro + reparaciones rápidas.',
  },
  martillo_5: {
    n:'Martillo maestro', w:3.6, cat:'herramienta', rarity:'epico', tier:5, val:245,
    equip:'tool', tool:'demoler', dmg:35, structDmg:185, repairBonus:160, maxDur:240,
    desc:'Martillo de gran maestro constructor y sitiador (Nivel 5 · Maestro).',
    use:'Máximo daño de demolición y reparación superior en cualquier estructura.',
  },

  // --- AZADAS DE AGRICULTURA (5 NIVELES) ---
  azada: {
    n:'Azada básica', w:1.6, cat:'herramienta', rarity:'comun', tier:1, val:12,
    equip:'tool', tool:'agricultura', dmg:10, bonus:1, maxDur:50,
    desc:'Azada primitiva de madera y piedra (Nivel 1 · Básico).',
    use:'Equipala al recolectar hierba/arbustos o cosechar parcelas para obtener +1 recurso extra.',
  },
  azada_2: {
    n:'Azada reforzada', w:1.7, cat:'herramienta', rarity:'comun', tier:2, val:24,
    equip:'tool', tool:'agricultura', dmg:12, bonus:2, maxDur:75,
    desc:'Azada con hoja ancha reforzada y mango firme (Nivel 2 · Mejorado).',
    use:'Aumenta el rendimiento de cosechas y flora silvestre (+2).',
  },
  azada_3: {
    n:'Azada de hierro', w:1.8, cat:'herramienta', rarity:'poco_comun', tier:3, val:48,
    equip:'tool', tool:'agricultura', dmg:15, bonus:3, maxDur:110,
    desc:'Azada agrícola de hierro forjado (Nivel 3 · Intermedio).',
    use:'Rendimiento superior de trigo, zanahorias, fibras y semillas (+3).',
  },
  azada_4: {
    n:'Azada avanzada de acero', w:1.9, cat:'herramienta', rarity:'raro', tier:4, val:98,
    equip:'tool', tool:'agricultura', dmg:18, bonus:4, maxDur:160,
    desc:'Azada liviana de acero templado (Nivel 4 · Avanzado).',
    use:'Cosechas abundantes y gran durabilidad (+4).',
  },
  azada_5: {
    n:'Azada maestra', w:2.0, cat:'herramienta', rarity:'epico', tier:5, val:195,
    equip:'tool', tool:'agricultura', dmg:22, bonus:5, maxDur:225,
    desc:'Azada maestra de acero dorado para grandes granjas (Nivel 5 · Maestro).',
    use:'Máxima cosecha por parcela y recolección vegetal (+5).',
  },

  // --- CUCHILLOS DE CAZA / DESUELLO (5 NIVELES) ---
  cuchillo: {
    n:'Cuchillo básico', w:.8, cat:'herramienta', rarity:'comun', tier:1, val:12,
    equip:'tool', tool:'caza', dmg:15, bonus:1, range:2.5, maxDur:55,
    desc:'Cuchillo de piedra tallada para desollar presas (Nivel 1 · Básico).',
    use:'Al cazar animales con él equipado obtenés +1 carne y piel extra.',
  },
  cuchillo_2: {
    n:'Cuchillo reforzado', w:.9, cat:'herramienta', rarity:'comun', tier:2, val:25,
    equip:'tool', tool:'caza', dmg:19, bonus:2, range:2.5, maxDur:80,
    desc:'Cuchillo con empuñadura de cuero y hoja pulida (Nivel 2 · Mejorado).',
    use:'Mejor daño en caza cercana y +2 al botín animal.',
  },
  cuchillo_3: {
    n:'Cuchillo de hierro', w:1.0, cat:'herramienta', rarity:'poco_comun', tier:3, val:52,
    equip:'tool', tool:'caza', dmg:24, bonus:3, range:2.6, maxDur:115,
    desc:'Hoja de hierro afilada para cazadores expertos (Nivel 3 · Intermedio).',
    use:'Gran daño rápido y +3 carne/piel al abatir fauna.',
  },
  cuchillo_4: {
    n:'Cuchillo avanzado de acero', w:1.0, cat:'herramienta', rarity:'raro', tier:4, val:104,
    equip:'tool', tool:'caza', dmg:30, bonus:4, range:2.6, maxDur:165,
    desc:'Cuchillo de acero templado de filo quirúrgico (Nivel 4 · Avanzado).',
    use:'Aprovecha al máximo cada presa cazada (+4 botín).',
  },
  cuchillo_5: {
    n:'Cuchillo maestro', w:1.1, cat:'herramienta', rarity:'epico', tier:5, val:205,
    equip:'tool', tool:'caza', dmg:38, bonus:5, range:2.7, maxDur:230,
    desc:'Daga de caza maestra con guarda dorada y perla (Nivel 5 · Maestro).',
    use:'Máximo daño y botín de carne y pieles (+5) en expediciones de caza.',
  },

  // --- Armas, Armadura, Seguridad, Vehículos ---
  lanza: {
    n:'Lanza', w:2, cat:'arma', rarity:'comun', tier:1, val:16,
    equip:'tool', dmg:22, range:3.4, structDmg:10, maxDur:70,
    desc:'Arma de asta larga con punta afilada para mantener distancia.',
    use:'Cazar animales hostiles o combatir jugadores a mayor alcance.',
  },
  espada: {
    n:'Espada de hierro', w:3, cat:'arma', rarity:'raro', tier:3, val:68,
    equip:'tool', dmg:35, range:2.8, structDmg:14, maxDur:90,
    desc:'Hoja de hierro equilibrada forjada por un maestro herrero.',
    use:'Arma cuerpo a cuerpo principal para PvP y caza de osos o lobos.',
  },
  arco: {
    n:'Arco', w:1.5, cat:'arma', rarity:'raro', tier:3, val:38,
    equip:'tool', dmg:24, range:32, ammo:'flecha', maxDur:80,
    desc:'Arco de madera tensada para disparos precisos a larga distancia.',
    use:'Equipar llevando flechas en el inventario; clic izquierdo dispara hacia la mira.',
  },
  flecha: {
    n:'Flecha', w:.1, cat:'arma', rarity:'comun', val:2,
    desc:'Proyectil con punta de piedra para usar con arco.',
    use:'Se consume automáticamente al disparar el arco.',
  },
  abrigo: {
    n:'Abrigo de piel', w:3, cat:'armadura', rarity:'raro', tier:2, val:52,
    equip:'armor', equipSlot:'chest', warm:14, armor:.20,
    desc:'Capa y peto acolchado de piel y lana que protege del frío y los golpes.',
    use:'Equipar en el pecho para reducir 20% el daño recibido y ganar +14°C de abrigo térmico.',
  },
  // --- EQUIPAMIENTO MEDIEVAL POR RANURA ---
  casco_cuero: {
    n:'Gorro de cuero', w:1.0, cat:'armadura', rarity:'comun', tier:1, val:24,
    equip:'gear', equipSlot:'head', armor:.06, warm:4,
    desc:'Yelmo ligero de cuero curtido que protege la cabeza del frío y golpes.',
    use:'Equipar en la ranura Cabeza (+6% defensa, +4°C abrigo).',
  },
  casco_hierro: {
    n:'Casco nasal de hierro', w:2.2, cat:'armadura', rarity:'raro', tier:3, val:64,
    equip:'gear', equipSlot:'head', armor:.12, warm:2,
    desc:'Casco medieval forjado con protector nasal de hierro remachado.',
    use:'Equipar en la ranura Cabeza (+12% defensa, +2°C abrigo).',
  },
  armadura_cuero: {
    n:'Coraza de cuero', w:3.4, cat:'armadura', rarity:'poco_comun', tier:2, val:48,
    equip:'armor', equipSlot:'chest', armor:.14, warm:6,
    desc:'Peto de cuero endurecido con correas cruzadas en el torso.',
    use:'Equipar en Pecho (+14% defensa, +6°C abrigo).',
  },
  armadura_hierro: {
    n:'Cota de malla', w:5.5, cat:'armadura', rarity:'raro', tier:3, val:110,
    equip:'armor', equipSlot:'chest', armor:.24, warm:4,
    desc:'Túnica tejida con anillas de hierro forjado para combate cercano.',
    use:'Equipar en Pecho (+24% defensa, +4°C abrigo).',
  },
  armadura_acero: {
    n:'Armadura de escamas', w:6.8, cat:'armadura', rarity:'epico', tier:4, val:195,
    equip:'armor', equipSlot:'chest', armor:.32, warm:5,
    desc:'Peto blindado de escamas de acero superpuestas de gran resistencia.',
    use:'Equipar en Pecho (+32% defensa, +5°C abrigo).',
  },
  pantalon_cuero: {
    n:'Pantalones de cuero', w:2.0, cat:'armadura', rarity:'poco_comun', tier:2, val:36,
    equip:'gear', equipSlot:'legs', armor:.08, warm:5,
    desc:'Calzas resistentes de cuero cosido para travesías y combate.',
    use:'Equipar en Piernas (+8% defensa, +5°C abrigo).',
  },
  grebas_hierro: {
    n:'Grebas reforzadas', w:3.2, cat:'armadura', rarity:'raro', tier:3, val:76,
    equip:'gear', equipSlot:'legs', armor:.12, warm:3,
    desc:'Protecciones de hierro y vendaje grueso para piernas y rodillas.',
    use:'Equipar en Piernas (+12% defensa, +3°C abrigo).',
  },
  botas_cuero: {
    n:'Botas de cuero', w:1.4, cat:'armadura', rarity:'comun', tier:1, val:26,
    equip:'gear', equipSlot:'feet', armor:.05, warm:5, energyBonus:8,
    desc:'Botas atadas de cuero flexible que alivian caminatas largas.',
    use:'Equipar en Pies (+5% defensa, +5°C abrigo, +8 Energía máx.).',
  },
  botas_hierro: {
    n:'Botas altas reforzadas', w:2.2, cat:'armadura', rarity:'raro', tier:3, val:62,
    equip:'gear', equipSlot:'feet', armor:.09, warm:6, energyBonus:14,
    desc:'Botas altas con puntera de hierro y suela reforzada.',
    use:'Equipar en Pies (+9% defensa, +6°C abrigo, +14 Energía máx.).',
  },
  guantes_cuero: {
    n:'Guantes de cuero', w:.8, cat:'armadura', rarity:'comun', tier:1, val:22,
    equip:'gear', equipSlot:'hands', armor:.04, warm:4,
    desc:'Guantes cosidos a mano que mejoran el agarre y abrigan las manos.',
    use:'Equipar en Manos (+4% defensa, +4°C abrigo).',
  },
  brazales_hierro: {
    n:'Brazales de hierro', w:1.5, cat:'armadura', rarity:'raro', tier:3, val:58,
    equip:'gear', equipSlot:'hands', armor:.08, warm:3, dmgBonus:3,
    desc:'Brazales metálicos con guanteletes reforzados para el combate.',
    use:'Equipar en Manos (+8% defensa, +3 Daño cuerpo a cuerpo).',
  },
  escudo_madera: {
    n:'Escudo de madera', w:3.0, cat:'armadura', rarity:'poco_comun', tier:2, val:42,
    equip:'gear', equipSlot:'offHand', armor:.10, blockBonus:.15,
    desc:'Escudo redondo de tablas reforzadas con aro y umbo central.',
    use:'Equipar en Mano secundaria (+10% defensa y mayor mitigación al bloquear).',
  },
  escudo_hierro: {
    n:'Escudo de hierro', w:4.5, cat:'armadura', rarity:'raro', tier:3, val:92,
    equip:'gear', equipSlot:'offHand', armor:.18, blockBonus:.25,
    desc:'Escudo pesado chapado en hierro capaz de resistir golpes brutales.',
    use:'Equipar en Mano secundaria (+18% defensa y bloqueo superior).',
  },
  mochila_cuero: {
    n:'Morral de viajero', w:1.2, cat:'armadura', rarity:'poco_comun', tier:2, val:45,
    equip:'gear', equipSlot:'back', weightBonus:40,
    desc:'Mochila de cuero con manta enrollada para expediciones de recolección.',
    use:'Equipar en Espalda (+40 kg de capacidad de carga).',
  },
  mochila_armazon: {
    n:'Mochila de armazón', w:2.0, cat:'armadura', rarity:'raro', tier:3, val:95,
    equip:'gear', equipSlot:'back', weightBonus:80,
    desc:'Armazón de madera y cuero diseñado para acarrear grandes cargas.',
    use:'Equipar en Espalda (+80 kg de capacidad de carga).',
  },
  capa_lobo: {
    n:'Capa de piel de lobo', w:1.8, cat:'armadura', rarity:'raro', tier:3, val:74,
    equip:'gear', equipSlot:'back', armor:.06, warm:12,
    desc:'Capa gruesa forrada con pieles para sobrevivir a las nevadas de invierno.',
    use:'Equipar en Espalda (+12°C abrigo térmico, +6% defensa).',
  },
  anillo_vital: {
    n:'Anillo de hierro vital', w:.2, cat:'especial', rarity:'raro', tier:3, val:85,
    equip:'gear', equipSlot:'accessory', hpBonus:25,
    desc:'Sortija medieval forjada con runas de resistencia física.',
    use:'Equipar en Accesorio (+25 Vida máxima).',
  },
  amuleto_energia: {
    n:'Amuleto de perla marina', w:.2, cat:'especial', rarity:'epico', tier:4, val:160,
    equip:'gear', equipSlot:'accessory', energyBonus:30, weightBonus:15,
    desc:'Colgante con perla marina engarzada que renueva el vigor del portador.',
    use:'Equipar en Accesorio (+30 Energía máxima, +15 kg de carga).',
  },
  cerradura_madera: {
    n:'Cerradura de madera', w:.6, cat:'seguridad', rarity:'comun', val:16, lockTier:'madera',
    desc:'Cerrojo básico de madera con 120 HP de resistencia.',
    use:'Apuntá a tu puerta o cofre, pulsá [F] e instalala. Genera una llave única automática.',
  },
  cerradura_hierro: {
    n:'Cerradura de hierro', w:1.2, cat:'seguridad', rarity:'poco_comun', val:36, lockTier:'hierro',
    desc:'Cerradura metálica resistente con 320 HP de durabilidad.',
    use:'Instalar en puertas o almacenes con [F] para proteger tus bienes contra saqueos.',
  },
  cerradura_reforzada: {
    n:'Cerradura reforzada', w:2.0, cat:'seguridad', rarity:'epico', val:78, lockTier:'reforzada',
    desc:'Cerrojo blindado de acero y cuero con 650 HP de resistencia.',
    use:'Máxima seguridad para bases PvP. Solo cede ante llaves válidas o asedio con martillo.',
  },
  carreta: {
    n:'Carreta de carga', w:10, cat:'vehiculo', rarity:'poco_comun', val:45, deploy:'cart',
    desc:'Carreta de madera con ruedas para arrastrar a pie hasta 400 kg.',
    use:'Usar desde el inventario para colocarla en tierra. [E] enganchar · [R] abrir carga.',
  },
  balsa: {
    n:'Balsa primitiva', w:8, cat:'vehiculo', rarity:'comun', val:35, deploy:'boat', boatType:'balsa',
    desc:'Embarcación simple de troncos atados con 120 kg de bodega.',
    use:'Usar cerca de la costa o muelle para botarla al agua.',
  },
  canoa: {
    n:'Canoa', w:8, cat:'vehiculo', rarity:'comun', val:38, deploy:'boat', boatType:'canoa',
    desc:'Embarcación ligera y ágil de calado mínimo (0.3 m).',
    use:'Botar al agua para explorar ríos estrechos con gran maniobrabilidad.',
  },
  bote: {
    n:'Bote de remos', w:12, cat:'vehiculo', rarity:'poco_comun', val:60, deploy:'boat', boatType:'bote',
    desc:'Bote de tablas cepilladas con remos y bodega de 220 kg.',
    use:'Botar al agua para viajes costeros rápidos con hasta 3 tripulantes.',
  },
  pesquero: {
    n:'Barco pesquero', w:16, cat:'vehiculo', rarity:'raro', val:110, deploy:'boat', boatType:'pesquero',
    desc:'Barco de pesca con pluma para redes, bodega de 380 kg y hasta 60 peces.',
    use:'Botar en aguas profundas, equipar una red, frenar y pulsar [Espacio] para largarla y recogerla.',
  },
  velero_chico: {
    n:'Velero pequeño', w:16, cat:'vehiculo', rarity:'raro', val:125, deploy:'boat', boatType:'velero_chico',
    desc:'Velero veloz con velas desplegables y bodega de 320 kg.',
    use:'Botar en el puerto o muelle. [Espacio] despliega o recoge las velas.',
  },
  velero_grande: {
    n:'Velero grande', w:22, cat:'vehiculo', rarity:'epico', val:240, deploy:'boat', boatType:'velero_grande',
    desc:'Navío de gran porte para alta mar, rápido y con 650 kg de bodega.',
    use:'Navegar océanos y transportar tripulaciones de hasta 6 jugadores.',
  },
  mercante: {
    n:'Barco mercante', w:25, cat:'vehiculo', rarity:'epico', val:300, deploy:'boat', boatType:'mercante',
    desc:'Carguero marítimo de enorme capacidad (1200 kg de bodega, 450 HP).',
    use:'Comercio a gran escala y traslado masivo de materiales entre islas.',
  },
  transporte: {
    n:'Barco de transporte', w:24, cat:'vehiculo', rarity:'epico', val:280, deploy:'boat', boatType:'transporte',
    desc:'Barco amplio con cubierta apta para transportar animales domesticados y 900 kg.',
    use:'Botar al agua y usar [R] para embarcar/desembarcar tus animales domesticados.',
  },
};

export const EQUIP_SLOTS = [
  { id: 'head',      n: 'Cabeza',          hint: 'Casco, capucha o sombrero' },
  { id: 'chest',     n: 'Pecho',           hint: 'Armadura, camisa o abrigo' },
  { id: 'legs',      n: 'Piernas',         hint: 'Pantalones o grebas' },
  { id: 'feet',      n: 'Pies',            hint: 'Botas o calzado' },
  { id: 'hands',     n: 'Manos',           hint: 'Guantes o brazales' },
  { id: 'mainHand',  n: 'Mano principal',  hint: 'Espada, hacha o herramienta' },
  { id: 'offHand',   n: 'Mano secundaria', hint: 'Escudo u objeto secundario' },
  { id: 'back',      n: 'Espalda',         hint: 'Mochila o capa' },
  { id: 'accessory', n: 'Accesorio',       hint: 'Anillo o amuleto' },
];
export const EQUIP_SLOT_IDS = EQUIP_SLOTS.map(s => s.id);

export function itemEquipSlot(id) {
  const d = ITEMS[id];
  if (!d) return null;
  if (d.equipSlot) return d.equipSlot;
  if (d.equip === 'armor') return 'chest';
  if (d.equip === 'tool') return 'mainHand';
  return null;
}

export function calcGearStats(gear) {
  const out = { armor: 0, warm: 0, hpBonus: 0, energyBonus: 0, weightBonus: 0, dmgBonus: 0, blockBonus: 0 };
  if (!gear) return out;
  for (const slot of EQUIP_SLOT_IDS) {
    const id = gear[slot];
    const d = id && ITEMS[id];
    if (!d) continue;
    out.armor += d.armor || 0;
    out.warm += d.warm || 0;
    out.hpBonus += d.hpBonus || 0;
    out.energyBonus += d.energyBonus || 0;
    out.weightBonus += d.weightBonus || 0;
    out.dmgBonus += d.dmgBonus || 0;
    out.blockBonus += d.blockBonus || 0;
  }
  out.armor = Math.min(0.70, out.armor);
  return out;
}

export function itemInfo(id) {
  const it = ITEMS[id];
  if (it) return it;
  return {
    n: id, w: 0.1, cat: 'especial', rarity: 'comun', val: 0,
    desc: 'Objeto registrado en el mundo de Isla Primitiva.',
    use: 'Utilizable desde el inventario.',
  };
}

export const BOATS = {
  balsa:        { n:'Balsa primitiva',     len:3.2, wid:2.1, deckY:.36, speed:4.8,  rev:2.2, accel:3.0, turn:1.6, draft:.35, cargo:120,  crew:2, hp:90,  special:'ancla', packable:true },
  canoa:        { n:'Canoa',               len:3.9, wid:1.2, deckY:.34, speed:6.6,  rev:2.8, accel:4.2, turn:2.1, draft:.30, cargo:100,  crew:2, hp:80,  special:'ancla', packable:true },
  bote:         { n:'Bote de remos',       len:4.5, wid:1.9, deckY:.44, speed:7.2,  rev:3.0, accel:4.0, turn:1.8, draft:.45, cargo:220,  crew:3, hp:130, special:'ancla', packable:true, oars:true },
  pesquero:     { n:'Barco pesquero',      len:6.4, wid:2.7, deckY:.78, speed:7.8,  rev:3.2, accel:3.2, turn:1.3, draft:.85, cargo:380,  crew:4, hp:220, special:'red' },
  velero_chico: { n:'Velero pequeño',      len:6.8, wid:2.6, deckY:.82, speed:10.4, rev:3.2, accel:3.4, turn:1.4, draft:.90, cargo:320,  crew:4, hp:200, special:'velas', sails:true },
  velero_grande:{ n:'Velero grande',       len:9.8, wid:3.6, deckY:1.12,speed:12.4, rev:3.5, accel:2.8, turn:1.0, draft:1.45,cargo:650,  crew:6, hp:360, special:'velas', sails:true },
  mercante:     { n:'Barco mercante',      len:10.6,wid:4.2, deckY:1.22,speed:8.8,  rev:2.8, accel:2.2, turn:.85, draft:1.55,cargo:1200, crew:6, hp:450, special:'velas', sails:true },
  transporte:   { n:'Barco de transporte', len:9.4, wid:4.0, deckY:1.05,speed:8.4,  rev:2.8, accel:2.4, turn:.95, draft:1.35,cargo:900,  crew:8, hp:400, special:'velas', sails:true, carriesAnimals:true },
};

export const CART_MAX_WEIGHT = 400;

export const LOCKS = {
  madera:    { n: 'Madera',    item: 'cerradura_madera',    hp: 120, repair: 'madera' },
  hierro:    { n: 'Hierro',    item: 'cerradura_hierro',    hp: 320, repair: 'lingote' },
  reforzada: { n: 'Reforzada', item: 'cerradura_reforzada', hp: 650, repair: 'lingote' },
};

export const REPAIR_MAT = { madera: 'madera', piedra: 'piedra', hierro: 'lingote' };

// 10 especies de peces con requisitos de caña, profundidad, horario, bioma y balance económico
export const FISH_TABLE = [
  { id: 'sardina',          minDepth: 0.05, minRod: 1, weight: 42, rarity: 1, diff: 0.65 },
  { id: 'carpa',            minDepth: 0.15, minRod: 1, weight: 32, rarity: 1, diff: 0.72, inlandBonus: 1.5 },
  { id: 'trucha',           minDepth: 0.35, minRod: 1, weight: 28, rarity: 1, diff: 0.85 },
  { id: 'lubina',           minDepth: 0.9,  minRod: 2, weight: 24, rarity: 2, diff: 1.00 },
  { id: 'salmon',           minDepth: 0.7,  minRod: 2, weight: 20, rarity: 2, diff: 1.08, coldBonus: 1.8 },
  { id: 'atun',             minDepth: 2.0,  minRod: 3, weight: 16, rarity: 3, diff: 1.25 },
  { id: 'bacalao',          minDepth: 1.8,  minRod: 3, weight: 14, rarity: 3, diff: 1.20, coldBonus: 2.0 },
  { id: 'pez_espada',       minDepth: 2.6,  minRod: 4, weight: 9,  rarity: 4, diff: 1.45 },
  { id: 'anguila_nocturna', minDepth: 0.5,  minRod: 4, weight: 7,  rarity: 4, diff: 1.38, nightBonus: 3.2, swampBonus: 2.4 },
  { id: 'pez_dorado',       minDepth: 2.4,  minRod: 5, weight: 5,  rarity: 5, diff: 1.58, pearlChance: 0.35 },
];

// station: estructura cercana requerida.
// prof/lvl: oficio principal exclusivo. reqProf/reqLvl: nivel de habilidad requerido (desbloqueo progresivo).
export const RECIPES = {
  madera: { in:{ rama:2 }, xp:'carpinteria' },
  // Cañas de pescar (5 niveles)
  cana:   { in:{ madera:3, cuerda:2 }, xp:'pesca' },
  cana_2: { in:{ tabla:3, cuerda:3, cuero:1 }, station:'taller', xp:'carpinteria', reqProf:'pesca', reqLvl:2 },
  cana_3: { in:{ tabla:4, lingote:2, cuerda:4, clavos:4 }, station:'taller', xp:'herreria', reqProf:'pesca', reqLvl:3 },
  cana_4: { in:{ tabla:5, acero:2, cuero:2, cuerda:5 }, station:'forja', xp:'herreria', reqProf:'pesca', reqLvl:4 },
  cana_5: { in:{ tabla:6, acero:3, perla:1, cuero:3, cuerda:6 }, station:'forja', xp:'herreria', reqProf:'pesca', reqLvl:5 },
  red:    { in:{ cuerda:4, fibra:6 }, xp:'pesca' },
  red_2:  { in:{ cuerda:8, fibra:6, tela:2 }, station:'taller', xp:'pesca', reqProf:'pesca', reqLvl:2 },
  red_3:  { in:{ cuerda:12, tela:4, cuero:2 }, station:'taller', xp:'pesca', reqProf:'pesca', reqLvl:3 },
  red_4:  { in:{ cuerda:18, tela:6, cuero:3, clavos:4 }, station:'taller', xp:'pesca', reqProf:'pesca', reqLvl:4 },
  red_5:  { in:{ cuerda:26, tela:10, cuero:5, lingote:3 }, station:'taller', xp:'pesca', reqProf:'pesca', reqLvl:5 },
  cebo:   { in:{ baya:2, hierba:2 }, out:4, xp:'pesca' },

  // Hachas (5 niveles)
  hacha:        { in:{ madera:3, piedra:2, fibra:2 }, xp:'carpinteria' },
  hacha_2:      { in:{ tabla:3, piedra:4, cuero:1, cuerda:2 }, station:'taller', xp:'carpinteria', reqProf:'carpinteria', reqLvl:2 },
  hacha_hierro: { in:{ lingote:3, tabla:2 }, station:'forja', prof:'herreria' },
  hacha_4:      { in:{ acero:2, tabla:3, cuero:2 }, station:'forja', xp:'herreria', reqProf:'carpinteria', reqLvl:4 },
  hacha_5:      { in:{ acero:4, tabla:4, perla:1, cuero:2 }, station:'forja', xp:'herreria', reqProf:'carpinteria', reqLvl:5 },

  // Picos (5 niveles)
  pico:        { in:{ madera:3, piedra:3, fibra:2 }, xp:'mineria' },
  pico_2:      { in:{ tabla:3, piedra:5, cuero:1, cuerda:2 }, station:'taller', xp:'mineria', reqProf:'mineria', reqLvl:2 },
  pico_hierro: { in:{ lingote:3, tabla:2 }, station:'forja', prof:'herreria' },
  pico_4:      { in:{ acero:2, tabla:3, cuero:2 }, station:'forja', xp:'herreria', reqProf:'mineria', reqLvl:4 },
  pico_5:      { in:{ acero:4, tabla:4, perla:1, cuero:2 }, station:'forja', xp:'herreria', reqProf:'mineria', reqLvl:5 },

  // Martillos (5 niveles)
  martillo:        { in:{ madera:4, piedra:4, cuerda:2 }, xp:'construccion' },
  martillo_2:      { in:{ tabla:4, piedra:5, clavos:4, cuero:1 }, station:'taller', xp:'construccion', reqProf:'construccion', reqLvl:2 },
  martillo_hierro: { in:{ lingote:4, tabla:3, cuero:2 }, station:'forja', xp:'herreria', reqProf:'construccion', reqLvl:3 },
  martillo_4:      { in:{ acero:3, tabla:4, cuero:2, clavos:6 }, station:'forja', xp:'herreria', reqProf:'construccion', reqLvl:4 },
  martillo_5:      { in:{ acero:5, tabla:4, perla:1, cuero:3 }, station:'forja', xp:'herreria', reqProf:'construccion', reqLvl:5 },

  // Azadas (5 niveles)
  azada:   { in:{ madera:3, piedra:2, fibra:2 }, xp:'agricultura' },
  azada_2: { in:{ tabla:3, piedra:3, cuerda:2 }, station:'taller', xp:'agricultura', reqProf:'agricultura', reqLvl:2 },
  azada_3: { in:{ lingote:2, tabla:3, clavos:2 }, station:'forja', xp:'herreria', reqProf:'agricultura', reqLvl:3 },
  azada_4: { in:{ acero:2, tabla:3, cuero:1 }, station:'forja', xp:'herreria', reqProf:'agricultura', reqLvl:4 },
  azada_5: { in:{ acero:3, tabla:4, perla:1, cuero:2 }, station:'forja', xp:'herreria', reqProf:'agricultura', reqLvl:5 },

  // Cuchillos (5 niveles)
  cuchillo:   { in:{ madera:2, piedra:2, fibra:2 }, xp:'caza' },
  cuchillo_2: { in:{ madera:2, piedra:3, cuero:1, cuerda:1 }, station:'taller', xp:'caza', reqProf:'caza', reqLvl:2 },
  cuchillo_3: { in:{ lingote:2, cuero:2 }, station:'forja', xp:'herreria', reqProf:'caza', reqLvl:3 },
  cuchillo_4: { in:{ acero:2, cuero:2, clavos:2 }, station:'forja', xp:'herreria', reqProf:'caza', reqLvl:4 },
  cuchillo_5: { in:{ acero:3, cuero:3, perla:1 }, station:'forja', xp:'herreria', reqProf:'caza', reqLvl:5 },

  // Materiales, seguridad, armas, barcos y cocina
  lanza:               { in:{ madera:4, piedra:1, fibra:2 }, xp:'caza' },
  cerradura_madera:    { in:{ madera:4, cuerda:2 }, xp:'carpinteria' },
  cerradura_hierro:    { in:{ lingote:2, clavos:4 }, station:'forja', xp:'herreria' },
  cerradura_reforzada: { in:{ lingote:4, clavos:8, cuero:2 }, station:'forja', xp:'herreria' },
  cuerda:              { in:{ fibra:3 }, out:2, xp:'carpinteria' },
  tela:                { in:{ fibra:4 }, out:1, xp:'carpinteria' },
  carreta:             { in:{ madera:12, cuerda:4, piedra:2 }, xp:'carpinteria' },
  balsa:               { in:{ madera:12, cuerda:4 }, xp:'carpinteria' },
  canoa:               { in:{ madera:10, fibra:6, cuerda:2 }, xp:'carpinteria' },
  bote:                { in:{ tabla:10, cuerda:4, madera:4 }, station:'taller', xp:'carpinteria' },
  pesquero:            { in:{ tabla:16, cuerda:8, tela:4, red:1 }, station:'taller', xp:'carpinteria' },
  velero_chico:        { in:{ tabla:16, cuerda:8, tela:8 }, station:'taller', xp:'carpinteria' },
  velero_grande:       { in:{ tabla:32, clavos:16, lingote:4, cuerda:12, tela:14 }, station:'taller', xp:'carpinteria' },
  mercante:            { in:{ tabla:40, clavos:20, lingote:6, cuerda:14, tela:16, cuero:4 }, station:'taller', xp:'carpinteria' },
  transporte:          { in:{ tabla:34, clavos:16, lingote:5, cuerda:12, tela:12, cuero:4 }, station:'taller', xp:'carpinteria' },
  cantimplora:         { in:{ fibra:6 } },
  venda:               { in:{ fibra:4, hierba:2 } },
  flecha:              { in:{ madera:1, piedra:1 }, out:4 },
  tabla:               { in:{ madera:2 }, out:2, station:'taller', xp:'carpinteria' },
  arco:                { in:{ tabla:4, fibra:8 }, station:'taller', prof:'carpinteria' },
  lingote:             { in:{ hierro:3, madera:2 }, station:'forja', prof:'herreria' },
  acero:               { in:{ lingote:2, hierro:2, madera:4 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
  clavos:              { in:{ lingote:1 }, out:8, station:'forja', prof:'herreria' },
  espada:              { in:{ lingote:5, cuero:2 }, station:'forja', prof:'herreria', lvl:2 },
  molde_monedas:       { in:{ lingote:3, lingote_cobre:2, piedra:2 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
  ganzua:              { in:{ clavos:2, lingote:1 }, out:2, station:'forja', xp:'sigilo' },
  cuero:               { in:{ piel:2 }, station:'taller', prof:'caza' },
  abrigo:              { in:{ piel:4, lana:2, fibra:4 }, station:'taller', prof:'caza' },
  casco_cuero:         { in:{ cuero:2, fibra:3 }, station:'taller', xp:'caza' },
  casco_hierro:        { in:{ lingote:3, cuero:1 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
  armadura_cuero:      { in:{ cuero:4, cuerda:3 }, station:'taller', xp:'caza' },
  armadura_hierro:     { in:{ lingote:6, cuero:2, clavos:4 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
  armadura_acero:      { in:{ acero:5, cuero:3, clavos:6 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:3 },
  pantalon_cuero:      { in:{ cuero:3, fibra:4 }, station:'taller', xp:'caza' },
  grebas_hierro:       { in:{ lingote:4, cuero:2 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
  botas_cuero:         { in:{ cuero:2, cuerda:2 }, station:'taller', xp:'caza' },
  botas_hierro:        { in:{ lingote:2, cuero:2, clavos:4 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
  guantes_cuero:       { in:{ cuero:2, fibra:2 }, station:'taller', xp:'caza' },
  brazales_hierro:     { in:{ lingote:2, cuero:2 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
  escudo_madera:       { in:{ tabla:4, cuero:2, clavos:4 }, station:'taller', xp:'carpinteria' },
  escudo_hierro:       { in:{ lingote:4, tabla:2, cuero:2 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
  mochila_cuero:       { in:{ cuero:4, tela:2, cuerda:4 }, station:'taller', xp:'carpinteria' },
  mochila_armazon:     { in:{ tabla:4, cuero:4, cuerda:6, clavos:4 }, station:'taller', xp:'carpinteria', reqProf:'carpinteria', reqLvl:2 },
  capa_lobo:           { in:{ piel:5, cuero:2, cuerda:2 }, station:'taller', xp:'caza' },
  anillo_vital:        { in:{ lingote:2, hierro:2 }, station:'forja', xp:'herreria' },
  amuleto_energia:     { in:{ perla:1, acero:1, cuerda:2 }, station:'forja', xp:'herreria' },
  carne_asada:         { in:{ carne:1 }, station:'fogata', xp:'cocina' },
  pescado_asado:       { in:{ sardina:2 }, station:'fogata', xp:'cocina' },
  sopa_pescado:        { in:{ trucha:1, zanahoria:1, agua:1 }, also:{ cantimplora:1 }, station:'fogata', xp:'cocina' },
  pan:                 { in:{ trigo:3 }, station:'fogata', xp:'cocina' },
  guiso:               { in:{ carne_asada:1, zanahoria:2, agua:1 }, also:{ cantimplora:1 }, station:'fogata', prof:'cocina' },
};

// Piezas de construcción (incluye sistema completo de muelles modulares)
export const PIECES = {
  piso:            { n:'Piso', cost:{ madera:4 }, hx:1, hz:1, h:.2, floor:true, mat:'madera', hp:180 },
  pared:           { n:'Pared de madera', cost:{ madera:5 }, hx:1, hz:.12, h:2.6, solid:true, mat:'madera', hp:220 },
  pared_piedra:    { n:'Pared de piedra', cost:{ piedra:10, madera:2 }, hx:1, hz:.16, h:2.6, solid:true, mat:'piedra', hp:560 },
  ventana:         { n:'Ventana', cost:{ madera:5 }, hx:1, hz:.12, h:2.6, solid:true, mat:'madera', hp:180 },
  puerta:          { n:'Puerta de madera', cost:{ madera:6 }, hx:1, hz:.12, h:2.6, solid:true, door:true, lockable:true, mat:'madera', hp:200 },
  puerta_reforzada:{ n:'Puerta reforzada', cost:{ tabla:8, lingote:3, clavos:6 }, hx:1, hz:.16, h:2.6, solid:true, door:true, lockable:true, mat:'hierro', hp:680 },
  techo:           { n:'Techo', cost:{ madera:4, hierba:4 }, hx:1, hz:1, h:.2, roof:true, mat:'madera', hp:160 },
  cerca:           { n:'Cerca (corral)', cost:{ madera:3 }, hx:1, hz:.1, h:1.1, solid:true, mat:'madera', hp:140 },
  portón:          { n:'Portón de corral', cost:{ madera:4 }, hx:1, hz:.1, h:1.1, solid:true, door:true, lockable:true, mat:'madera', hp:160 },
  cofre:           { n:'Almacén / Cofre', cost:{ madera:8 }, hx:.6, hz:.4, h:.7, solid:true, store:true, lockable:true, capacity:600, mat:'madera', hp:220 },
  granero:         { n:'Granero (almacén grande)', cost:{ madera:20, tabla:8, clavos:6 }, hx:1.3, hz:1.1, h:2.1, solid:true, store:true, lockable:true, capacity:1400, mat:'madera', hp:420 },
  taller:          { n:'Taller de carpintería', cost:{ madera:12, piedra:4 }, hx:.9, hz:.5, h:.9, solid:true, mat:'madera', hp:260 },
  forja:           { n:'Forja', cost:{ piedra:20, madera:6 }, hx:.8, hz:.8, h:1.2, solid:true, mat:'piedra', hp:480 },
  horno:           { n:'Horno de fundición', cost:{ piedra:14, lingote:4, madera:6 }, hx:.95, hz:.95, h:1.8, solid:true, mat:'piedra', hp:440, smelt:true },
  acunadora:       { n:'Prensa de acuñación', cost:{ tabla:8, lingote:6, piedra:4, clavos:4 }, hx:.85, hz:.85, h:1.3, solid:true, mat:'hierro', hp:380, mint:true },
  fogata:          { n:'Fogata (cocina)', cost:{ madera:4, piedra:3 }, hx:.4, hz:.4, h:.3, mat:'piedra', hp:120 },
  cultivo:         { n:'Parcela de cultivo', cost:{ madera:2, hierba:3 }, hx:1, hz:1, h:.15, mat:'madera', hp:100 },
  comedero:        { n:'Comedero', cost:{ madera:5 }, hx:.8, hz:.35, h:.5, solid:true, store:true, capacity:300, mat:'madera', hp:160 },
  puesto:          { n:'Puesto de venta', cost:{ madera:12, fibra:6 }, hx:1, hz:.6, h:1, solid:true, mat:'madera', hp:240 },
  cama:            { n:'Cama (reaparición)', cost:{ madera:6, fibra:10 }, hx:.6, hz:1, h:.5, mat:'madera', hp:140 },
  torre:           { n:'Torre de vigilancia', cost:{ madera:16, piedra:10 }, hx:1.1, hz:1.1, h:3.6, floor:true, mat:'piedra', hp:620 },
  trampa:          { n:'Trampa de pinchos', cost:{ madera:4, piedra:3, cuerda:2 }, hx:.6, hz:.6, h:.25, trap:true, mat:'madera', hp:90 },
  antorcha:        { n:'Antorcha defensiva', cost:{ madera:3, fibra:2 }, hx:.25, hz:.25, h:1.8, light:true, mat:'madera', hp:70 },

  // --- Sistema modular de muelles ---
  muelle:          { n:'Muelle · Plataforma inicial', cost:{ madera:8, cuerda:2 }, hx:1.2, hz:1.2, h:.25, floor:true, dock:true, mat:'madera', hp:260 },
  muelle_ext:      { n:'Muelle · Extensión recta', cost:{ madera:6, tabla:2, cuerda:2 }, hx:1.2, hz:1.2, h:.25, floor:true, dock:true, mat:'madera', hp:280 },
  muelle_lat:      { n:'Muelle · Extensión lateral ancha', cost:{ madera:10, tabla:4, clavos:4 }, hx:1.8, hz:1.2, h:.25, floor:true, dock:true, mat:'madera', hp:360 },
  muelle_esq:      { n:'Muelle · Esquina reforzada', cost:{ madera:8, tabla:3, cuerda:2 }, hx:1.2, hz:1.2, h:.25, floor:true, dock:true, mat:'madera', hp:300 },
  muelle_esc:      { n:'Muelle · Escaleras de acceso', cost:{ madera:6, fibra:4 }, hx:1.1, hz:1.2, h:.25, floor:true, dock:true, stairs:true, mat:'madera', hp:200 },
  muelle_bar:      { n:'Muelle · Baranda de madera', cost:{ madera:4, fibra:2 }, hx:1.1, hz:.12, h:1.0, solid:true, dockAcc:true, mat:'madera', hp:150 },
  muelle_poste:    { n:'Muelle · Poste estructural', cost:{ madera:4 }, hx:.25, hz:.25, h:1.9, solid:true, dockAcc:true, mat:'madera', hp:180 },
  muelle_farol:    { n:'Muelle · Farol portuario', cost:{ madera:4, fibra:3, piedra:2 }, hx:.25, hz:.25, h:2.6, light:true, dockAcc:true, mat:'madera', hp:140 },
  muelle_amarra:   { n:'Muelle · Amarra para barcos', cost:{ madera:4, cuerda:4 }, hx:.3, hz:.3, h:.85, moor:true, dockAcc:true, mat:'madera', hp:200 },
  muelle_deposito: { n:'Muelle · Depósito portuario', cost:{ madera:14, tabla:6, clavos:4 }, hx:.9, hz:.65, h:1.1, solid:true, store:true, lockable:true, capacity:900, dockAcc:true, mat:'madera', hp:380 },
};

export const CROPS = {
  semilla_trigo:{ out:'trigo', qty:4, secs:240 },
  semilla_zanahoria:{ out:'zanahoria', qty:3, secs:180 },
};

export const NODES = {
  piedrita:{ max:1, regen:300, give:{ piedra:1 }, tool:'mano', r:0, prof:'mineria' },
  rama_seca:{ max:1, regen:1800, give:{ rama:1 }, tool:'mano', r:0, prof:'carpinteria' },
  arbol:{ max:6, regen:600, give:{ madera:2 }, tool:'arbol', needTool:true, r:.45, prof:'carpinteria' },
  frutal:{ max:5, regen:300, give:{ fruta:1 }, tool:'agricultura', r:.45, prof:'agricultura' },
  roca:{ max:6, regen:900, give:{ piedra:2 }, tool:'roca', needTool:true, r:.9, prof:'mineria' },
  hierro:{ max:4, regen:1500, give:{ hierro:1, piedra:1 }, tool:'roca', needTool:true, r:.9, prof:'mineria' },
  cobre:{ max:4, regen:420, give:{ mineral_cobre:1, piedra:1 }, tool:'roca', needTool:true, r:.9, prof:'mineria' },
  plata:{ max:3, regen:900, give:{ mineral_plata:1, piedra:1 }, tool:'roca', needTool:true, minTier:2, r:.9, prof:'mineria' },
  oro:{ max:3, regen:259200, finite:true, give:{ mineral_oro_bajo:1 }, tool:'roca', needTool:true, r:.9, prof:'mineria', goldVein:true },
  arbusto:{ max:3, regen:240, give:{ baya:2, fibra:2 }, tool:'agricultura', seeds:true, r:0, prof:'agricultura' },
  hierba:{ max:2, regen:180, give:{ hierba:2, fibra:1 }, tool:'agricultura', seeds:true, r:0, prof:'agricultura' },
};

export const ANIMALS = {
  vaca:{ n:'Vaca', hp:90, spd:2, food:'hierba', tame:5, drop:{ carne:5, piel:2 }, product:{ leche:1, every:300 } },
  caballo:{ n:'Caballo', hp:100, spd:6, food:'zanahoria', tame:6, drop:{ carne:4, piel:2 } },
  mono:{ n:'Mono', hp:35, spd:4, food:'fruta', tame:6, drop:{ piel:1 }, shy:true },
  gallina:{ n:'Gallina', hp:15, spd:2, food:'trigo', tame:2, drop:{ carne:1 }, product:{ huevo:1, every:180 } },
  conejo:{ n:'Conejo', hp:20, spd:6.4, food:'zanahoria', tame:3, drop:{ carne:1, piel:1 }, shy:true },
  cerdo:{ n:'Cerdo', hp:60, spd:2.4, food:'baya', tame:4, drop:{ carne:4, piel:1 } },
  oveja:{ n:'Oveja', hp:55, spd:2.4, food:'hierba', tame:3, drop:{ carne:3, piel:1 }, product:{ lana:2, every:360 } },
  cabra:{ n:'Cabra', hp:60, spd:3.8, food:'hierba', tame:4, drop:{ carne:3, piel:1 }, product:{ leche:1, every:320 } },
  ciervo:{ n:'Ciervo', hp:50, spd:7, food:'fruta', tame:6, drop:{ carne:3, piel:2 }, shy:true },
  jabali:{ n:'Jabalí', hp:80, spd:4.5, food:'zanahoria', tame:8, drop:{ carne:4, piel:2 }, dmg:10 },
  lobo:{ n:'Lobo', hp:70, spd:6, food:'carne', tame:8, drop:{ carne:2, piel:2 }, dmg:9, hostile:14, hunts:['ciervo','oveja','gallina','conejo'] },
  oso:{ n:'Oso', hp:200, spd:5, food:'carne', tame:12, drop:{ carne:8, piel:5 }, dmg:22, hostile:12, hunts:['ciervo','cerdo','cabra'] },
};

export const HABITAT = {
  pradera:['vaca','caballo','oveja','gallina','conejo'], llanura:['vaca','caballo','oveja','cerdo','gallina','conejo'],
  bosque:['mono','ciervo','ciervo','cerdo','jabali','lobo','conejo'], montana:['oveja','cabra','ciervo','lobo','oso'],
  nieve:['lobo','oso','cabra'], cueva:['oso'], pantano:['jabali','lobo'], playa:['gallina'],
};

const _usedInCache = new Map();
export function recipesUsingItem(id) {
  if (_usedInCache.has(id)) return _usedInCache.get(id);
  const out = [];
  for (const [k, r] of Object.entries(RECIPES)) if (r.in?.[id]) out.push(ITEMS[k]?.n ?? k);
  for (const [, p] of Object.entries(PIECES)) if (p.cost?.[id]) out.push(p.n);
  _usedInCache.set(id, out);
  return out;
}

// Fogatas: tiempos en segundos reales
export const FIRE = { start: 180, max: 600, low: 60, dying: 20, fuel: { rama: 15, madera: 30, tabla: 60, fibra: 10 } };
export const SICK = { resfrio: 'Resfriado', indigestion: 'Indigestión' };

// Equipo de inspiración griega (guerra de Troya)
Object.assign(ITEMS, {
  daga_bronce: { n:'Daga de bronce', w:0.6, cat:'arma', rarity:'comun', tier:1, val:25, lvlUse:1, equip:'tool', dmg:16, range:2.0, structDmg:5, maxDur:60, like:'cuchillo', desc:'Hoja corta en forma de hoja de laurel.', use:'Nivel 1. Requiere nivel de personaje 1.' },
  espada_bronce: { n:'Espada corta de bronce (xiphos)', w:1.8, cat:'arma', rarity:'poco_comun', tier:2, val:50, lvlUse:2, equip:'tool', dmg:27, range:2.4, structDmg:9, maxDur:80, like:'espada', desc:'Hoja ensanchada de bronce.', use:'Nivel 2. Requiere nivel de personaje 2.' },
  lanza_infanteria: { n:'Lanza de infantería (dory)', w:2.5, cat:'arma', rarity:'poco_comun', tier:2, val:50, lvlUse:2, equip:'tool', dmg:28, range:3.4, structDmg:9, maxDur:75, like:'lanza', desc:'Asta de fresno con moharra de bronce.', use:'Nivel 2. Requiere nivel de personaje 2.' },
  lanza_larga: { n:'Lanza larga', w:4.2, cat:'arma', rarity:'raro', tier:3, val:75, lvlUse:4, equip:'tool', dmg:40, range:4.2, structDmg:13, twoHand:true, maxDur:80, like:'lanza', desc:'Pica a dos manos de gran alcance.', use:'Nivel 3. Requiere nivel de personaje 4.' },
  hacha_combate: { n:'Hacha de combate', w:3.2, cat:'arma', rarity:'raro', tier:3, val:75, lvlUse:4, equip:'tool', dmg:38, range:2.5, structDmg:12, maxDur:95,  desc:'Hacha de guerra de filo curvo.', use:'Nivel 3. Requiere nivel de personaje 4.' },
  maza_bronce: { n:'Maza de bronce', w:3.6, cat:'arma', rarity:'poco_comun', tier:2, val:50, lvlUse:2, equip:'tool', dmg:32, range:2.2, structDmg:10, maxDur:110, like:'martillo', desc:'Cabeza de bronce con aletas.', use:'Nivel 2. Requiere nivel de personaje 2.' },
  aspis: { n:'Aspis hoplita', w:6, cat:'armadura', rarity:'raro', tier:3, val:75, lvlUse:4, equip:'gear', equipSlot:'offHand', armor:0.18, blockBonus:.28, maxDur:120, like:'escudo_hierro', desc:'Gran escudo circular con lambda pintada.', use:'Nivel 3. Requiere nivel de personaje 4.' },
  escudo_ovalado: { n:'Escudo ovalado', w:4, cat:'armadura', rarity:'poco_comun', tier:2, val:50, lvlUse:2, equip:'gear', equipSlot:'offHand', armor:0.13, blockBonus:.2, maxDur:90, like:'escudo_madera', desc:'Escudo alargado de cuero sobre madera.', use:'Nivel 2. Requiere nivel de personaje 2.' },
  escudo_reforzado: { n:'Escudo reforzado con bronce', w:5, cat:'armadura', rarity:'raro', tier:3, val:75, lvlUse:4, equip:'gear', equipSlot:'offHand', armor:0.15, blockBonus:.24, maxDur:130, like:'escudo_hierro', desc:'Madera con bandas de bronce.', use:'Nivel 3. Requiere nivel de personaje 4.' },
  pelta: { n:'Escudo pequeño (pelta)', w:2, cat:'armadura', rarity:'comun', tier:1, val:25, lvlUse:1, equip:'gear', equipSlot:'offHand', armor:0.07, blockBonus:.12, maxDur:60, like:'escudo_madera', desc:'Escudo ligero en media luna.', use:'Nivel 1. Requiere nivel de personaje 1.' },
  escudo_torre: { n:'Escudo grande de infantería', w:8, cat:'armadura', rarity:'raro', tier:4, val:100, lvlUse:6, equip:'gear', equipSlot:'offHand', armor:0.22, blockBonus:.3, maxDur:160, like:'escudo_madera', desc:'Escudo de cuerpo entero.', use:'Nivel 4. Requiere nivel de personaje 6.' },
  casco_corintio: { n:'Casco corintio con cresta', w:2.6, cat:'armadura', rarity:'raro', tier:4, val:100, lvlUse:6, equip:'gear', equipSlot:'head', armor:0.16, warm:2, like:'casco_hierro', desc:'Bronce con nasal, carrilleras y crin roja.', use:'Nivel 4. Requiere nivel de personaje 6.' },
  casco_infanteria: { n:'Casco de infantería (pilos)', w:1.6, cat:'armadura', rarity:'poco_comun', tier:2, val:50, lvlUse:2, equip:'gear', equipSlot:'head', armor:0.09, warm:1, like:'casco_hierro', desc:'Casco cónico de bronce.', use:'Nivel 2. Requiere nivel de personaje 2.' },
  casco_calcidico: { n:'Casco calcídico', w:2, cat:'armadura', rarity:'raro', tier:3, val:75, lvlUse:4, equip:'gear', equipSlot:'head', armor:0.12, warm:2, like:'casco_hierro', desc:'Con nasal y mejillas, orejas libres.', use:'Nivel 3. Requiere nivel de personaje 4.' },
  coraza_anatomica: { n:'Coraza anatómica de bronce', w:7, cat:'armadura', rarity:'raro', tier:4, val:100, lvlUse:6, equip:'gear', equipSlot:'chest', armor:0.3, warm:2, like:'armadura_acero', desc:'Peto de bronce moldeado.', use:'Nivel 4. Requiere nivel de personaje 6.' },
  linothorax: { n:'Coraza de cuero endurecido', w:3.5, cat:'armadura', rarity:'poco_comun', tier:2, val:50, lvlUse:2, equip:'gear', equipSlot:'chest', armor:0.16, warm:5, like:'armadura_cuero', desc:'Peto con hombreras.', use:'Nivel 2. Requiere nivel de personaje 2.' },
  grebas_bronce: { n:'Grebas de bronce', w:2.8, cat:'armadura', rarity:'raro', tier:3, val:75, lvlUse:4, equip:'gear', equipSlot:'legs', armor:0.1, like:'grebas_hierro', desc:'Protegen las canillas.', use:'Nivel 3. Requiere nivel de personaje 4.' },
});
Object.assign(RECIPES, {
  daga_bronce: { in:{ lingote:1, cuero:1 }, station:'forja', xp:'herreria' },
  espada_bronce: { in:{ lingote:3, cuero:1 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:1 },
  lanza_infanteria: { in:{ tabla:3, lingote:1 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:1 },
  lanza_larga: { in:{ tabla:5, lingote:2, cuero:1 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
  hacha_combate: { in:{ lingote:4, tabla:2 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
  maza_bronce: { in:{ lingote:3, tabla:1 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:1 },
  aspis: { in:{ tabla:4, lingote:3, cuero:2 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
  escudo_ovalado: { in:{ tabla:4, cuero:3 }, station:'taller', xp:'carpinteria', reqProf:'carpinteria', reqLvl:1 },
  escudo_reforzado: { in:{ tabla:4, lingote:2, clavos:4 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
  pelta: { in:{ tabla:2, cuero:2 }, station:'taller', xp:'carpinteria' },
  escudo_torre: { in:{ tabla:6, cuero:4, lingote:2 }, station:'taller', xp:'carpinteria', reqProf:'carpinteria', reqLvl:3 },
  casco_corintio: { in:{ lingote:5, cuero:2 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:3 },
  casco_infanteria: { in:{ lingote:2, cuero:1 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:1 },
  casco_calcidico: { in:{ lingote:3, cuero:2 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
  coraza_anatomica: { in:{ lingote:8, cuero:3 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:3 },
  linothorax: { in:{ cuero:5, cuerda:2 }, station:'taller', xp:'caza', reqProf:'caza', reqLvl:1 },
  grebas_bronce: { in:{ lingote:3, cuero:1 }, station:'forja', xp:'herreria', reqProf:'herreria', reqLvl:2 },
});
