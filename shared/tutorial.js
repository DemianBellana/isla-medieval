// Definición compartida del sistema de introducción opcional de 10 misiones para Isla Primitiva.
// Todos los objetivos usan exclusivamente ítems, recetas, animales, estructuras, comercio, banco y parcelas reales.

export const GUIDE_DIALOGUE = {
  welcome: 'Bienvenido, viajero. Este mundo puede ofrecerte muchas oportunidades, pero tendrás que aprender a sobrevivir por tu cuenta. Si lo deseas, puedo enseñarte los primeros pasos para construir tu futuro. Además, el banco puede ofrecerte un préstamo inicial de 100 monedas de oro (con 15% de interés inicial, deuda de 115,00 oro y 5% compuesto por semana del mundo) para comenzar tu camino.',
  acceptedLoanOk: 'Excelente decisión. El Banco Real te acreditó el préstamo inicial de 100 monedas de oro (deuda inicial: 115,00 oro; interés adicional del 5% compuesto por cada semana completa del mundo). Podés devolverlo parcial o totalmente cuando quieras en el Banco Real.',
  acceptedNoFunds: 'Aceptaste el entrenamiento. Por ahora el Banco Real no dispone de 100 oro prestables en su fondo común —nunca creamos dinero ficticio—, pero podés comenzar igual y reclamar tu préstamo inicial en cuanto haya liquidez.',
  acceptedAlreadyLoaned: 'Retomamos tu entrenamiento. Tu cuenta ya recibió anteriormente su único préstamo inicial de 100 monedas de oro.',
  declined: 'Como prefieras, viajero. Este mundo es libre: explorá la ciudad y los caminos a tu ritmo. Si más adelante querés comenzar el entrenamiento, volveré a estar aquí en la plaza.',
  farewell: 'Ya conocés los primeros pasos para sobrevivir. Ahora este mundo es tuyo. Podés construir, comerciar, explorar, trabajar, formar una familia, crear tu negocio o emprender tu propio camino. Nadie decidirá por vos.',
};

// 10 misiones progresivas conectadas con los sistemas reales existentes
export const TUTORIAL_MISSIONS = [
  {
    id: 1,
    key: 'm1_naturaleza',
    title: 'Sobrevivir en la naturaleza',
    guideNpc: 'npc_guia',
    desc: 'Salí de la Plaza Central hacia los alrededores, recolectá ramas/madera y piedras, y abrí tu inventario para familiarizarte con tus recursos.',
    objectives: [
      { id: 'leave_town', label: 'Salir de la plaza hacia las afueras', target: 1 },
      { id: 'gather_wood', label: 'Recoger madera / ramas', target: 10 },
      { id: 'gather_stone', label: 'Recoger piedras', target: 10 },
      { id: 'open_inv', label: 'Abrir el inventario [TAB]', target: 1 },
    ],
    reward: { xp: 45, items: { fibra: 6, cuerda: 2 } },
  },
  {
    id: 2,
    key: 'm2_herramientas',
    title: 'Tus primeras herramientas',
    guideNpc: 'npc_carpintero',
    desc: 'Abrí el menú de Fabricación [K] y construí un Hacha de piedra y un Pico de piedra para trabajar más rápido.',
    objectives: [
      { id: 'craft_hacha', label: 'Fabricar Hacha de piedra', target: 1 },
      { id: 'craft_pico', label: 'Fabricar Pico de piedra', target: 1 },
    ],
    reward: { xp: 55, items: { fruta: 4, madera: 4 } },
  },
  {
    id: 3,
    key: 'm3_alimento',
    title: 'Conseguir alimento',
    guideNpc: 'npc_agricultor',
    desc: 'Conseguí alimentos (frutas, verduras o carne), aprendé a consumir comida desde tu inventario o barra rápida y mantené controlada tu hambre.',
    objectives: [
      { id: 'get_food', label: 'Conseguir alimentos o carne', target: 3 },
      { id: 'eat_food', label: 'Consumir un alimento', target: 1 },
    ],
    reward: { xp: 55, items: { pan: 2, fruta: 3 } },
  },
  {
    id: 4,
    key: 'm4_materiales',
    title: 'Preparar materiales',
    guideNpc: 'npc_carnicero',
    desc: 'Reuní madera, fibras vegetales y pieles (cazando o comprando a Tomás) y prepará cuero o cuerda para confeccionar equipo.',
    objectives: [
      { id: 'have_wood', label: 'Recolectar o reunir madera', target: 8 },
      { id: 'have_fiber', label: 'Conseguir fibras vegetales', target: 8 },
      { id: 'get_hide', label: 'Conseguir pieles o cuero', target: 4 },
    ],
    reward: { xp: 65, items: { cuero: 4, cuerda: 3 } },
  },
  {
    id: 5,
    key: 'm5_ropa',
    title: 'Tu primera ropa',
    guideNpc: 'npc_carnicero',
    desc: 'Fabricá una prenda para el torso (Coraza de cuero) y Pantalones de cuero, y equipalos en sus ranuras del inventario [TAB].',
    objectives: [
      { id: 'craft_chest', label: 'Fabricar prenda de torso (Coraza de cuero)', target: 1 },
      { id: 'craft_legs', label: 'Fabricar Pantalones de cuero', target: 1 },
      { id: 'equip_clothes', label: 'Equipar torso y pantalones', target: 1 },
    ],
    reward: { xp: 75, items: { cuero: 4, fibra: 4, cuerda: 2 } },
  },
  {
    id: 6,
    key: 'm6_pies_cabeza',
    title: 'Proteger tus pies y cabeza',
    guideNpc: 'npc_herrero',
    desc: 'Fabricá o conseguí Botas de cuero y un Gorro de cuero (o casco) y equipá ambas piezas para mejorar tu protección y carga.',
    objectives: [
      { id: 'have_boots', label: 'Fabricar o conseguir Botas', target: 1 },
      { id: 'have_helm', label: 'Fabricar o conseguir Casco / Gorro', target: 1 },
      { id: 'equip_boots_helm', label: 'Equipar botas y casco', target: 1 },
    ],
    reward: { xp: 80, items: { tabla: 4, cuero: 2, clavos: 4 } },
  },
  {
    id: 7,
    key: 'm7_defensa',
    title: 'Preparar tu defensa',
    guideNpc: 'npc_herrero',
    desc: 'Fabricá un Escudo de madera redondo y conseguí un arma básica (Lanza, Cuchillo o Espada). Equipá ambos y probá cubrirte con clic derecho.',
    objectives: [
      { id: 'have_shield', label: 'Fabricar o conseguir Escudo de madera', target: 1 },
      { id: 'have_weapon', label: 'Conseguir un arma básica', target: 1 },
      { id: 'equip_combat', label: 'Equipar arma y escudo', target: 1 },
      { id: 'use_block', label: 'Defenderte con el escudo (clic derecho)', target: 1 },
    ],
    reward: { xp: 90, items: { venda: 3 } },
  },
  {
    id: 8,
    key: 'm8_caza',
    title: 'Demostrar tus habilidades',
    guideNpc: 'npc_carnicero',
    desc: 'Salí a las tierras salvajes y cazá un animal silvestre (ciervo, conejo, jabalí o lobo — nunca animales domesticados) para obtener carne y piel.',
    objectives: [
      { id: 'hunt_wild', label: 'Cazar un animal silvestre', target: 1 },
    ],
    reward: { xp: 100, items: { madera: 12, piedra: 8 } },
  },
  {
    id: 9,
    key: 'm9_refugio',
    title: 'Construir tu primer refugio',
    guideNpc: 'npc_carpintero',
    desc: 'Abrí el menú de Construcción [B] fuera de la plaza y levantá las piezas de tu primer refugio (piso, paredes, puerta o cama/fogata).',
    objectives: [
      { id: 'build_shelter', label: 'Colocar piezas de tu refugio', target: 3 },
    ],
    reward: { xp: 110, items: { madera: 10, piedra: 6, pan: 2 } },
  },
  {
    id: 10,
    key: 'm10_nueva_vida',
    title: 'Tu nueva vida',
    guideNpc: 'npc_guia',
    desc: 'Realizá una venta y una compra comercial reales, consultá tu oro y tu préstamo inicial en el Banco Real, y explorá el catálogo de Terrenos [J] (comprar parcela es opcional).',
    objectives: [
      { id: 'trade_sell', label: 'Vender un recurso a un comerciante o mercado', target: 1 },
      { id: 'trade_buy', label: 'Comprar un objeto con tu oro', target: 1 },
      { id: 'check_bank', label: 'Consultar el Banco Real y tu deuda inicial', target: 1 },
      { id: 'check_land', label: 'Abrir el catálogo de Terrenos [J]', target: 1 },
    ],
    reward: { xp: 160, items: { guiso: 2, venda: 4, tabla: 8 } },
  },
];

export const TUTORIAL_BY_ID = Object.fromEntries(TUTORIAL_MISSIONS.map(m => [m.id, m]));
