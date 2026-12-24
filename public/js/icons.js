import { ITEMS } from '/shared/data.js';
// Generador de iconos únicos pintados por código (48x48) para TODOS los objetos del juego.
// Cada objeto tiene un ícono propio y reconocible, cacheado como DataURL para máximo rendimiento.

const cache = new Map();

function makeIcon(draw) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 48;
  const g = cv.getContext('2d');
  g.lineJoin = 'round';
  g.lineCap = 'round';
  draw(g);
  return cv.toDataURL();
}

const circle = (g, x, y, r, fill, stroke) => {
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); }
};
const rrect = (g, x, y, w, h, r, fill, stroke) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); }
};
const poly = (g, pts, fill, stroke, lw = 2) => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
};
const line = (g, x1, y1, x2, y2, color, lw = 3) => {
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2);
  g.strokeStyle = color; g.lineWidth = lw; g.stroke();
};

const TIER_PAL = [
  null,
  { head: '#96989b', edge: '#2b2d30', hi: '#c5c7ca', wood: '#8b5a2b', trim: '#7a6850', badge: '#cfd4dc', roman: 'I' },
  { head: '#b09a68', edge: '#3d2f18', hi: '#e2cb92', wood: '#9e6834', trim: '#b88346', badge: '#98e6a2', roman: 'II' },
  { head: '#cfd8e3', edge: '#2e3742', hi: '#ffffff', wood: '#7a4b24', trim: '#8fa4ba', badge: '#8ecbff', roman: 'III' },
  { head: '#7ca2c9', edge: '#1d2d40', hi: '#d6ecff', wood: '#57341a', trim: '#5da6e8', badge: '#a6c8ff', roman: 'IV' },
  { head: '#e6c562', edge: '#4d3508', hi: '#fff6be', wood: '#4a2614', trim: '#ffd64d', badge: '#ffe27a', roman: 'V' },
];

function drawTierBadge(g, tier) {
  const p = TIER_PAL[tier];
  if (!p) return;
  rrect(g, 30, 2, 16, 12, 3, '#100e0ce6', p.badge);
  g.fillStyle = p.badge;
  g.font = 'bold 9px Georgia,serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(p.roman, 38, 8.5);
}

function drawAxeTier(g, tier) {
  const p = TIER_PAL[tier];
  line(g, 11, 39, 34, 14, p.wood, 4.5);
  if (tier >= 2) line(g, 14, 36, 20, 30, '#593318', 5);
  poly(g, [[23, 11], [39 + (tier >= 4 ? 2 : 0), 9], [41, 23], [28, 24]], p.head, p.edge);
  line(g, 38, 11, 39, 22, p.hi, 2);
  if (tier >= 4) line(g, 26, 15, 34, 15, p.trim, 2);
  if (tier === 5) circle(g, 30, 18, 2.5, '#fff4b8', '#7a520a');
  drawTierBadge(g, tier);
}

function drawPickTier(g, tier) {
  const p = TIER_PAL[tier];
  line(g, 11, 39, 34, 16, p.wood, 4.5);
  if (tier >= 2) line(g, 14, 36, 20, 30, '#593318', 5);
  poly(g, [[15, 12], [35, 9], [41, 25], [34, 22], [30, 16], [18, 17]], p.head, p.edge);
  line(g, 20, 13, 33, 12, p.hi, 1.5);
  if (tier === 5) circle(g, 30, 14, 2.4, '#fff4b8', '#7a520a');
  drawTierBadge(g, tier);
}

function drawHammerTier(g, tier) {
  const p = TIER_PAL[tier];
  line(g, 11, 39, 32, 18, p.wood, 5);
  g.save(); g.translate(31, 17); g.rotate(Math.PI / 4);
  const w = 21 + tier, h = 13 + Math.floor(tier * 0.8);
  rrect(g, -w / 2, -h / 2, w, h, 2, p.head, p.edge);
  if (tier >= 3) line(g, 0, -h / 2, 0, h / 2, p.trim, 3);
  if (tier === 5) circle(g, 0, 0, 2.8, '#fff4b8', '#7a520a');
  g.restore();
  drawTierBadge(g, tier);
}

function drawRodTier(g, tier) {
  const p = TIER_PAL[tier];
  g.beginPath(); g.moveTo(10, 40); g.quadraticCurveTo(22, 18, 37, 9);
  g.strokeStyle = tier >= 4 ? p.head : p.wood; g.lineWidth = 3.5; g.stroke();
  if (tier >= 2) circle(g, 17, 30, 3.8, p.head, p.edge);
  if (tier >= 3) { circle(g, 26, 18, 1.8, p.trim); circle(g, 33, 12, 1.8, p.trim); }
  line(g, 37, 9, 37, 30, tier >= 4 ? '#d8f4ff' : '#e8e4d8', 1.6);
  circle(g, 37, 33, 4.2, tier === 5 ? '#ffd64d' : tier === 4 ? '#4da8ff' : '#d93c2e', '#2a120a');
  if (tier === 5) circle(g, 17, 30, 1.8, '#fff6cc');
  drawTierBadge(g, tier);
}

function drawHoeTier(g, tier) {
  const p = TIER_PAL[tier];
  line(g, 11, 39, 35, 15, p.wood, 4);
  poly(g, [[28, 11], [37, 14], [41, 26], [33, 25], [31, 17]], p.head, p.edge);
  line(g, 38, 17, 40, 25, p.hi, 1.6);
  if (tier === 5) circle(g, 34, 16, 2.2, '#fff4b8', '#7a520a');
  drawTierBadge(g, tier);
}

function drawKnifeTier(g, tier) {
  const p = TIER_PAL[tier];
  line(g, 11, 38, 20, 29, p.wood, 5);
  line(g, 17, 25, 24, 32, p.trim, 3);
  poly(g, [[20, 26], [39, 9], [36, 20], [23, 30]], p.head, p.edge);
  line(g, 24, 24, 37, 11, p.hi, 1.5);
  if (tier === 5) circle(g, 12, 37, 2.6, '#fff4b8', '#7a520a');
  drawTierBadge(g, tier);
}

function drawDockIcon(g, variant) {
  // Agua debajo
  rrect(g, 3, 27, 42, 16, 4, '#295d8c', '#14314d');
  g.strokeStyle = '#6db8e6'; g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(6, 36); g.quadraticCurveTo(16, 33, 24, 36); g.quadraticCurveTo(32, 39, 42, 36); g.stroke();
  // Pilotes
  line(g, 11, 22, 11, 38, '#54351c', 4);
  line(g, 37, 22, 37, 38, '#54351c', 4);
  if (variant === 'esq') {
    poly(g, [[7, 16], [28, 16], [28, 25], [41, 25], [41, 32], [7, 32]], '#b57f48', '#422810');
  } else if (variant === 'esc') {
    for (let i = 0; i < 4; i++) rrect(g, 9 + i * 3, 14 + i * 5, 28 - i * 3, 5, 1, '#b57f48', '#422810');
  } else if (variant === 'lat') {
    rrect(g, 4, 17, 40, 12, 2, '#be874e', '#422810');
    line(g, 10, 23, 38, 23, '#7d5025', 2);
  } else {
    rrect(g, 7, 19, 34, 9, 2, '#b57f48', '#422810');
    line(g, 14, 19, 14, 28, '#6e451e', 1.5);
    line(g, 24, 19, 24, 28, '#6e451e', 1.5);
    line(g, 34, 19, 34, 28, '#6e451e', 1.5);
  }
  if (variant === 'ext') {
    poly(g, [[20, 8], [32, 8], [32, 5], [40, 11], [32, 17], [32, 14], [20, 14]], '#ffe082', '#5c3c0a', 1.5);
  } else if (variant === 'bar') {
    line(g, 10, 10, 10, 22, '#7d4f25', 3);
    line(g, 24, 10, 24, 22, '#7d4f25', 3);
    line(g, 38, 10, 38, 22, '#7d4f25', 3);
    line(g, 8, 11, 40, 11, '#c48f56', 3.5);
  } else if (variant === 'poste') {
    rrect(g, 19, 5, 10, 26, 2, '#7d4f25', '#321c0a');
    line(g, 18, 11, 30, 11, '#c9a66b', 3);
  } else if (variant === 'farol') {
    line(g, 20, 7, 20, 24, '#6e451e', 3.5);
    line(g, 20, 9, 32, 9, '#6e451e', 3);
    rrect(g, 28, 11, 8, 10, 2, '#ffd659', '#6e451e');
    circle(g, 32, 16, 3, '#fff6c2');
  } else if (variant === 'amarra') {
    rrect(g, 19, 10, 10, 14, 2, '#69401d', '#2b1608');
    rrect(g, 17, 8, 14, 4, 1, '#585c62', '#222');
    for (const y of [14, 17, 20]) line(g, 17, y, 31, y, '#d4b274', 2.4);
  } else if (variant === 'deposito') {
    rrect(g, 11, 8, 26, 16, 2, '#966334', '#38220e');
    line(g, 11, 14, 37, 14, '#593618', 2);
    rrect(g, 21, 12, 6, 5, 1, '#d4af37', '#4d3a10');
  }
}

function drawFish(g, body, belly, fin, scale = 1, pattern = null) {
  g.save();
  g.translate(24, 24);
  g.scale(scale, scale);
  poly(g, [[-17, 0], [-23, -8], [-21, 0], [-23, 8]], fin, '#1d1a16', 1.5);
  poly(g, [[-2, -9], [4, -14], [7, -7]], fin, '#1d1a16', 1.5);
  g.beginPath(); g.ellipse(0, 0, 17, 8.5, 0, 0, Math.PI * 2);
  g.fillStyle = body; g.fill(); g.strokeStyle = '#1b1a18'; g.lineWidth = 2; g.stroke();
  g.beginPath(); g.ellipse(1, 3.2, 13.5, 4.2, 0, 0, Math.PI);
  g.fillStyle = belly; g.fill();
  // Textura de escamas y branquias
  g.strokeStyle = 'rgba(18,24,30,0.35)'; g.lineWidth = 1;
  for (const [sx, sy] of [[-7, -2], [-2, -3], [3, -2], [-5, 2], [0, 1], [5, 2]]) {
    g.beginPath(); g.arc(sx, sy, 2.3, -0.7, 0.8); g.stroke();
  }
  if (pattern === 'spots') {
    for (const [sx, sy] of [[-8, -3], [-3, -4], [2, -3], [-6, 0], [0, -1]]) circle(g, sx, sy, 1.3, '#253822');
  } else if (pattern === 'bars') {
    for (const bx of [-8, -3, 2, 6]) line(g, bx, -6, bx, 1, 'rgba(16,32,42,0.45)', 2);
  } else if (pattern === 'tuna') {
    line(g, -11, -1, 7, -1, '#e6c858', 1.8);
  } else if (pattern === 'gold') {
    line(g, -6, -15, -6, -10, '#fff4a0', 1.6);
    line(g, -8.5, -12.5, -3.5, -12.5, '#fff4a0', 1.6);
  }
  g.beginPath(); g.arc(7, 0, 4.5, 2.2, 4.1); g.strokeStyle = '#1b1a18'; g.lineWidth = 1.4; g.stroke();
  circle(g, 11, -1.8, 2.3, '#f5efe0', '#111');
  circle(g, 11.4, -1.8, 1.2, '#111');
  circle(g, 11.8, -2.3, 0.5, '#fff');
  g.restore();
}

function drawPadlock(g, bodyCol, shackleCol, trimCol) {
  g.beginPath(); g.arc(24, 18, 9, Math.PI, 0);
  g.strokeStyle = shackleCol; g.lineWidth = 4.5; g.stroke();
  rrect(g, 11, 19, 26, 22, 4, bodyCol, '#1d1610');
  if (trimCol) {
    line(g, 12, 23, 36, 23, trimCol, 2.5);
    line(g, 12, 37, 36, 37, trimCol, 2.5);
  }
  circle(g, 24, 28, 3, '#1a1410');
  rrect(g, 22.5, 29, 3, 6, 1, '#1a1410');
}

function drawBoat(g, hull, trim, sails = 0, extra = null) {
  if (sails >= 1) {
    line(g, 24, 8, 24, 30, '#6a4424', 3);
    poly(g, [[25, 10], [39, 25], [25, 27]], '#efe7d2', '#7a6f5a', 1.5);
    if (sails >= 2) poly(g, [[22, 13], [11, 26], [22, 27]], '#e5dcc4', '#7a6f5a', 1.5);
  }
  if (extra === 'cargo') {
    rrect(g, 13, 21, 9, 8, 1, '#a97742', '#3d2712');
    rrect(g, 24, 20, 10, 9, 1, '#8d6236', '#3d2712');
  }
  if (extra === 'net') {
    line(g, 28, 13, 41, 25, '#6a4424', 2.5);
    poly(g, [[31, 22], [43, 25], [38, 34], [29, 31]], '#d4c6a188', '#8d7d5e', 1.5);
  }
  if (extra === 'animal') {
    rrect(g, 15, 20, 16, 8, 1, '#c89b63', '#4d3318');
    line(g, 19, 20, 19, 28, '#4d3318', 1.5);
    line(g, 27, 20, 27, 28, '#4d3318', 1.5);
  }
  poly(g, [[6, 28], [42, 28], [36, 38], [12, 38]], hull, '#23160c', 2);
  line(g, 8, 30, 40, 30, trim, 2.5);
  if (extra === 'oars') {
    line(g, 17, 29, 10, 41, '#a06e3a', 2.5);
    line(g, 31, 29, 38, 41, '#a06e3a', 2.5);
  }
  // Agua sutil debajo
  g.strokeStyle = '#5ba8d8'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(6, 42); g.quadraticCurveTo(15, 39, 24, 42); g.quadraticCurveTo(33, 45, 42, 42); g.stroke();
}

const DRAWERS = {
  rama: g => {
    for (const [color, extra] of [['#3a2210', 2.5], ['#96693c', 0]]) {
      line(g, 7, 39, 25, 25, color, 5 + extra);
      line(g, 25, 25, 41, 9, color, 3.5 + extra);
      line(g, 21, 28, 18, 13, color, 2.5 + extra);
      line(g, 29, 21, 41, 25, color, 2.5 + extra);
    }
    circle(g, 7, 39, 2.6, '#d5a874', '#4d2e16');
  },
  madera: g => {
    for (const [x, y] of [[10, 26], [22, 26], [16, 16]]) {
      rrect(g, x, y, 18, 11, 4, '#8b5a2f', '#3a2210');
      circle(g, x + 4, y + 5.5, 4.5, '#d5a874', '#4d2e16');
      circle(g, x + 4, y + 5.5, 1.8, '#8b5a2f');
    }
  },
  piedra: g => {
    poly(g, [[8, 36], [14, 18], [28, 14], [40, 24], [38, 37]], '#8b8d90', '#2b2d30');
    poly(g, [[14, 18], [28, 14], [24, 26], [11, 28]], '#aeb1b5');
    poly(g, [[28, 14], [40, 24], [32, 30], [24, 26]], '#6b6d72');
  },
  hierba: g => {
    for (const [dx, h, c] of [[-10, 24, '#4e8a2e'], [-4, 30, '#69aa3a'], [3, 28, '#5a9a32'], [10, 22, '#78b842']]) {
      g.beginPath(); g.moveTo(24 + dx * 0.4, 40); g.quadraticCurveTo(24 + dx * 0.7, 26, 24 + dx, 40 - h);
      g.strokeStyle = c; g.lineWidth = 4; g.stroke();
    }
    line(g, 16, 35, 32, 35, '#b89448', 3);
  },
  fibra: g => {
    for (let i = -3; i <= 3; i++) {
      g.beginPath(); g.moveTo(10, 34 + i * 1.6); g.bezierCurveTo(20, 24 + i * 2, 28, 22 - i * 2, 38, 14 + i * 1.6);
      g.strokeStyle = i % 2 ? '#b7a05e' : '#8e7a3d'; g.lineWidth = 2.4; g.stroke();
    }
    rrect(g, 20, 21, 8, 10, 2, '#6d4b26', '#2e1d0c');
  },
  cuerda: g => {
    for (const r of [14, 10, 6]) {
      g.beginPath(); g.arc(24, 24, r, 0, Math.PI * 2);
      g.strokeStyle = r === 10 ? '#c9a66b' : '#a8834a'; g.lineWidth = 3.5; g.stroke();
    }
    line(g, 33, 33, 41, 41, '#a8834a', 3.5);
  },
  tela: g => {
    poly(g, [[10, 14], [34, 10], [39, 33], [14, 38]], '#dfd6be', '#5e5544');
    line(g, 15, 22, 34, 19, '#b8ad94', 2);
    line(g, 16, 29, 36, 26, '#b8ad94', 2);
  },
  hierro: g => {
    poly(g, [[9, 35], [14, 15], [30, 12], [40, 25], [35, 38]], '#5b5e66', '#222428');
    poly(g, [[16, 22], [23, 18], [26, 24], [19, 28]], '#c89b6e');
    poly(g, [[27, 27], [34, 24], [35, 31], [28, 33]], '#b5c2d1');
  },
  lingote: g => {
    poly(g, [[8, 32], [17, 17], [39, 17], [31, 32]], '#c5cfd9', '#323840');
    poly(g, [[8, 32], [31, 32], [31, 38], [8, 38]], '#7b8590', '#323840');
    poly(g, [[31, 32], [39, 17], [39, 24], [31, 38]], '#59616b', '#323840');
    line(g, 18, 21, 33, 21, '#eef5fc', 2);
  },
  acero: g => {
    poly(g, [[8, 32], [17, 16], [40, 16], [31, 32]], '#89b4db', '#1c2b3d');
    poly(g, [[8, 32], [31, 32], [31, 38], [8, 38]], '#4e6f91', '#1c2b3d');
    poly(g, [[31, 32], [40, 16], [40, 23], [31, 38]], '#334a63', '#1c2b3d');
    line(g, 18, 20, 35, 20, '#e3f4ff', 2.4);
  },
  perla: g => {
    poly(g, [[8, 30], [16, 18], [32, 18], [40, 30], [34, 39], [14, 39]], '#8e748c', '#362436');
    circle(g, 24, 24, 10, '#f5eff8', '#756682');
    circle(g, 20, 20, 3.5, '#ffffff');
    circle(g, 28, 27, 2.2, '#b8e8ff');
  },
  cebo: g => {
    rrect(g, 13, 18, 22, 20, 4, '#9e6b3b', '#3b220e');
    rrect(g, 15, 13, 18, 6, 2, '#c89b63', '#3b220e');
    g.beginPath(); g.moveTo(20, 15); g.quadraticCurveTo(26, 6, 33, 13);
    g.strokeStyle = '#e07a68'; g.lineWidth = 3.5; g.stroke();
    circle(g, 19, 28, 3, '#a82c78'); circle(g, 27, 29, 3, '#69aa3a');
  },
  tabla: g => {
    rrect(g, 8, 12, 32, 10, 2, '#be874e', '#4d3014');
    rrect(g, 8, 26, 32, 10, 2, '#a8723d', '#4d3014');
    line(g, 12, 17, 36, 17, '#8d5b2d', 1.5);
    line(g, 12, 31, 36, 31, '#7a4d24', 1.5);
  },
  clavos: g => {
    for (const [x, y, a] of [[16, 14, .2], [24, 12, 0], [32, 15, -.2]]) {
      g.save(); g.translate(x, y); g.rotate(a);
      line(g, -4, 0, 4, 0, '#cfd6de', 3.5);
      line(g, 0, 1, 0, 22, '#9aa3ad', 2.5);
      g.restore();
    }
  },
  cuero: g => {
    rrect(g, 11, 14, 26, 22, 6, '#8c5328', '#3a1f0c');
    circle(g, 16, 25, 6, '#b37442', '#3a1f0c');
    circle(g, 16, 25, 2.5, '#593216');
    line(g, 24, 16, 24, 34, '#593216', 2);
  },
  piel: g => {
    poly(g, [[12, 10], [20, 14], [28, 14], [36, 10], [39, 24], [34, 38], [24, 34], [14, 38], [9, 24]], '#a67b4f', '#3d2814');
    poly(g, [[16, 18], [32, 18], [30, 30], [18, 30]], '#c2996d');
  },
  lana: g => {
    for (const [x, y, r] of [[18, 22, 9], [28, 20, 9], [24, 28, 10], [15, 29, 7], [32, 29, 7]]) circle(g, x, y, r, '#ede7d8');
    circle(g, 24, 25, 12, null, '#8f8776');
  },
  fruta: g => {
    circle(g, 24, 27, 12, '#d43c2c', '#5a1610');
    circle(g, 20, 23, 3.5, '#f27c68');
    line(g, 24, 15, 26, 9, '#5e3b1b', 3);
    poly(g, [[26, 11], [35, 9], [31, 16]], '#5ca834', '#264d14', 1.5);
  },
  baya: g => {
    poly(g, [[18, 14], [24, 8], [30, 14]], '#4d942e', '#1f4410', 1.5);
    for (const [x, y, c] of [[18, 25, '#8b2668'], [29, 24, '#a82c78'], [23, 32, '#731d56'], [24, 21, '#b83b8c']]) {
      circle(g, x, y, 6.5, c, '#2e0b22');
      circle(g, x - 2, y - 2, 1.5, '#f2a2d4');
    }
  },
  carne: g => {
    g.beginPath(); g.ellipse(24, 25, 16, 11, -.25, 0, Math.PI * 2);
    g.fillStyle = '#c43e3e'; g.fill(); g.strokeStyle = '#521515'; g.lineWidth = 2; g.stroke();
    circle(g, 19, 25, 4.5, '#f2e8d8', '#8a7a64');
    line(g, 26, 20, 33, 25, '#f0c4c4', 2);
  },
  carne_asada: g => {
    g.beginPath(); g.ellipse(24, 27, 16, 11, -.2, 0, Math.PI * 2);
    g.fillStyle = '#8a441e'; g.fill(); g.strokeStyle = '#331608'; g.lineWidth = 2; g.stroke();
    line(g, 15, 23, 23, 33, '#421d0b', 2.5);
    line(g, 24, 20, 32, 30, '#421d0b', 2.5);
    line(g, 18, 13, 18, 7, '#ffffffaa', 2);
    line(g, 28, 12, 28, 6, '#ffffffaa', 2);
  },
  sardina: g => drawFish(g, '#8aa5be', '#e2ecf5', '#617a91', 0.82),
  carpa: g => drawFish(g, '#b57b42', '#edd5ab', '#8c5324', 0.90, 'spots'),
  trucha: g => drawFish(g, '#5f8a62', '#dfd6c0', '#4b6845', 0.92, 'spots'),
  lubina: g => drawFish(g, '#45788c', '#cde0e8', '#2f5868', 0.98, 'bars'),
  salmon: g => drawFish(g, '#6a8e9c', '#f2b8a8', '#486878', 1.00, 'tuna'),
  atun: g => drawFish(g, '#294878', '#bdd0e6', '#d4b84a', 1.06, 'tuna'),
  bacalao: g => drawFish(g, '#738275', '#e4e8dc', '#526155', 1.02, 'spots'),
  pez_espada: g => {
    drawFish(g, '#24588a', '#d8e8f5', '#1a3d61', 0.92);
    line(g, 36, 23, 46, 22, '#dce8f2', 2.8);
    line(g, 36, 23, 46, 22, '#1c2d3d', 1);
  },
  anguila_nocturna: g => {
    g.beginPath(); g.moveTo(8, 32); g.bezierCurveTo(16, 12, 28, 38, 40, 18);
    g.strokeStyle = '#362c6e'; g.lineWidth = 8.5; g.stroke();
    g.beginPath(); g.moveTo(8, 32); g.bezierCurveTo(16, 12, 28, 38, 40, 18);
    g.strokeStyle = '#6c72e0'; g.lineWidth = 4.2; g.stroke();
    circle(g, 39, 17, 2.2, '#78ffe8', '#14122b');
    circle(g, 20, 22, 1.5, '#78ffe8'); circle(g, 30, 26, 1.5, '#78ffe8');
  },
  pez_dorado: g => drawFish(g, '#f0b830', '#fff0a6', '#d48618', 1.0, 'gold'),
  pescado_asado: g => {
    drawFish(g, '#b56c2c', '#e6b87a', '#7a4218', 0.96);
    line(g, 19, 19, 22, 29, '#4a240c', 2);
    line(g, 26, 19, 29, 29, '#4a240c', 2);
  },
  sopa_pescado: g => {
    poly(g, [[8, 24], [40, 24], [34, 38], [14, 38]], '#5b7285', '#1d2833');
    g.beginPath(); g.ellipse(24, 24, 15, 5, 0, 0, Math.PI * 2);
    g.fillStyle = '#d98a38'; g.fill(); g.strokeStyle = '#3b2410'; g.lineWidth = 1.5; g.stroke();
    circle(g, 20, 24, 3, '#f2d8b4'); circle(g, 28, 24, 2.5, '#5ca834');
    line(g, 19, 15, 19, 8, '#ffffffbb', 2); line(g, 28, 14, 28, 7, '#ffffffbb', 2);
  },
  huevo: g => {
    g.beginPath(); g.ellipse(24, 25, 11, 14, 0, 0, Math.PI * 2);
    g.fillStyle = '#efe6d0'; g.fill(); g.strokeStyle = '#7a6c54'; g.lineWidth = 2; g.stroke();
    circle(g, 20, 20, 2.5, '#ffffffaa');
  },
  leche: g => {
    rrect(g, 15, 17, 18, 22, 4, '#f0efe9', '#5a5a58');
    rrect(g, 18, 10, 12, 8, 2, '#d8d5cc', '#5a5a58');
    rrect(g, 16, 24, 16, 7, 1, '#5d93c4');
  },
  trigo: g => {
    line(g, 14, 39, 32, 11, '#b88d2c', 2.5);
    for (let i = 0; i < 5; i++) {
      const x = 20 + i * 3, y = 30 - i * 4.2;
      circle(g, x - 3, y - 1, 2.6, '#e5bf4c', '#7a5c16');
      circle(g, x + 3, y + 1, 2.6, '#e5bf4c', '#7a5c16');
    }
  },
  zanahoria: g => {
    poly(g, [[12, 37], [28, 15], [35, 22]], '#e67822', '#70340a');
    line(g, 31, 17, 38, 10, '#4e9c32', 3);
    line(g, 30, 16, 33, 8, '#66b842', 2.5);
  },
  pan: g => {
    g.beginPath(); g.ellipse(24, 26, 16, 10, 0, 0, Math.PI * 2);
    g.fillStyle = '#cf9344'; g.fill(); g.strokeStyle = '#5c3812'; g.lineWidth = 2; g.stroke();
    line(g, 16, 21, 20, 29, '#8c581c', 2);
    line(g, 24, 19, 28, 29, '#8c581c', 2);
  },
  guiso: g => {
    poly(g, [[8, 24], [40, 24], [34, 38], [14, 38]], '#7a4b2e', '#2d1a0e');
    g.beginPath(); g.ellipse(24, 24, 15, 5, 0, 0, Math.PI * 2);
    g.fillStyle = '#c46c2a'; g.fill(); g.strokeStyle = '#3b1e0c'; g.lineWidth = 1.5; g.stroke();
    circle(g, 20, 24, 3, '#7d2f18'); circle(g, 28, 24, 2.5, '#eb8928');
    line(g, 19, 15, 19, 8, '#ffffffbb', 2); line(g, 28, 14, 28, 7, '#ffffffbb', 2);
  },
  semilla_trigo: g => {
    rrect(g, 13, 15, 22, 24, 5, '#b8965c', '#4d3a1c');
    rrect(g, 17, 10, 14, 6, 2, '#967642', '#4d3a1c');
    circle(g, 21, 26, 2.5, '#f0ca54'); circle(g, 27, 29, 2.5, '#f0ca54'); circle(g, 25, 23, 2.2, '#f0ca54');
  },
  semilla_zanahoria: g => {
    rrect(g, 13, 15, 22, 24, 5, '#a88454', '#4d3a1c');
    rrect(g, 17, 10, 14, 6, 2, '#8a693e', '#4d3a1c');
    poly(g, [[20, 31], [27, 22], [30, 25]], '#eb7a24', '#6e3208', 1.2);
  },
  agua: g => {
    circle(g, 24, 27, 13, '#3c7eb8', '#153452');
    rrect(g, 20, 9, 8, 7, 2, '#8c6239', '#382410');
    poly(g, [[24, 20], [29, 28], [24, 33], [19, 28]], '#8ad4ff');
  },
  cantimplora: g => {
    circle(g, 24, 27, 13, '#8b623c', '#382410');
    rrect(g, 20, 9, 8, 7, 2, '#694626', '#382410');
    circle(g, 24, 27, 6, null, '#593a1f');
  },
  venda: g => {
    rrect(g, 10, 14, 28, 20, 4, '#edeae2', '#6a665e');
    line(g, 24, 18, 24, 30, '#cc3333', 4);
    line(g, 18, 24, 30, 24, '#cc3333', 4);
  },
  hacha: g => drawAxeTier(g, 1),
  hacha_2: g => drawAxeTier(g, 2),
  hacha_hierro: g => drawAxeTier(g, 3),
  hacha_4: g => drawAxeTier(g, 4),
  hacha_5: g => drawAxeTier(g, 5),
  pico: g => drawPickTier(g, 1),
  pico_2: g => drawPickTier(g, 2),
  pico_hierro: g => drawPickTier(g, 3),
  pico_4: g => drawPickTier(g, 4),
  pico_5: g => drawPickTier(g, 5),
  martillo: g => drawHammerTier(g, 1),
  martillo_2: g => drawHammerTier(g, 2),
  martillo_hierro: g => drawHammerTier(g, 3),
  martillo_4: g => drawHammerTier(g, 4),
  martillo_5: g => drawHammerTier(g, 5),
  cana: g => drawRodTier(g, 1),
  cana_2: g => drawRodTier(g, 2),
  cana_3: g => drawRodTier(g, 3),
  cana_4: g => drawRodTier(g, 4),
  cana_5: g => drawRodTier(g, 5),
  azada: g => drawHoeTier(g, 1),
  azada_2: g => drawHoeTier(g, 2),
  azada_3: g => drawHoeTier(g, 3),
  azada_4: g => drawHoeTier(g, 4),
  azada_5: g => drawHoeTier(g, 5),
  cuchillo: g => drawKnifeTier(g, 1),
  cuchillo_2: g => drawKnifeTier(g, 2),
  cuchillo_3: g => drawKnifeTier(g, 3),
  cuchillo_4: g => drawKnifeTier(g, 4),
  cuchillo_5: g => drawKnifeTier(g, 5),
  red: g => {
    line(g, 10, 39, 25, 24, '#8b5a2b', 4);
    circle(g, 31, 18, 10, '#d6ccb044', '#704926');
    line(g, 24, 15, 38, 21, '#d6ccb0', 1.5);
    line(g, 28, 9, 34, 27, '#d6ccb0', 1.5);
  },
  lanza: g => {
    line(g, 9, 39, 33, 15, '#8b5a2b', 3.5);
    poly(g, [[30, 12], [41, 7], [36, 18]], '#d6dee8', '#2e3540');
  },
  espada: g => {
    poly(g, [[18, 26], [38, 8], [40, 10], [22, 30]], '#dbe4ee', '#313a45');
    line(g, 15, 22, 26, 33, '#8f7230', 4);
    line(g, 11, 37, 19, 29, '#694020', 4.5);
    circle(g, 10, 38, 3, '#d4af37', '#4d3a10');
  },
  arco: g => {
    g.beginPath(); g.arc(27, 24, 15, Math.PI * 0.65, Math.PI * 1.35);
    g.strokeStyle = '#8b5a2b'; g.lineWidth = 4; g.stroke();
    line(g, 19, 10, 19, 38, '#e6dec8', 1.5);
    line(g, 12, 24, 37, 24, '#c4965a', 2);
    poly(g, [[35, 21], [41, 24], [35, 27]], '#cfd6de', '#333', 1);
  },
  flecha: g => {
    line(g, 10, 38, 35, 13, '#9c6e3b', 2.5);
    poly(g, [[32, 10], [40, 8], [37, 16]], '#cfd6de', '#333', 1.2);
    poly(g, [[9, 34], [15, 33], [14, 39], [8, 40]], '#d9483b');
  },
  abrigo: g => {
    poly(g, [[12, 14], [19, 10], [29, 10], [36, 14], [40, 24], [34, 27], [33, 39], [15, 39], [14, 27], [8, 24]], '#6e492c', '#291a0e');
    rrect(g, 17, 10, 14, 6, 3, '#c8b698', '#524432');
    line(g, 24, 16, 24, 38, '#3d2614', 2.5);
  },
  cerradura_madera: g => drawPadlock(g, '#9c6838', '#6b4724', '#593618'),
  cerradura_hierro: g => drawPadlock(g, '#7c8691', '#b4bec9', '#454c54'),
  cerradura_reforzada: g => drawPadlock(g, '#4b5563', '#e2ebf5', '#d4af37'),
  llave: g => {
    circle(g, 16, 24, 7, null, '#e0b84c');
    line(g, 23, 24, 40, 24, '#e0b84c', 4);
    line(g, 33, 24, 33, 31, '#e0b84c', 3);
    line(g, 38, 24, 38, 30, '#e0b84c', 3);
  },
  moneda: g => {
    circle(g, 24, 24, 14, '#e5b83b', '#755612');
    circle(g, 24, 24, 9, null, '#fff0a0');
  },
  carreta: g => {
    rrect(g, 11, 16, 26, 13, 2, '#966334', '#38220e');
    line(g, 37, 25, 44, 22, '#7a4d24', 3);
    circle(g, 18, 33, 7, '#6b4420', '#2b1808');
    circle(g, 32, 33, 7, '#6b4420', '#2b1808');
    circle(g, 18, 33, 2, '#d4b46a');
    circle(g, 32, 33, 2, '#d4b46a');
  },
  balsa: g => drawBoat(g, '#9b6a38', '#6e4722', 0),
  canoa: g => drawBoat(g, '#b87a42', '#7a4b24', 0, 'oars'),
  bote: g => drawBoat(g, '#8a582d', '#d4a66a', 0, 'oars'),
  pesquero: g => drawBoat(g, '#6a4b32', '#c88c4b', 0, 'net'),
  velero_chico: g => drawBoat(g, '#8a562e', '#d6b680', 1),
  velero_grande: g => drawBoat(g, '#6e4020', '#e0c078', 2),
  mercante: g => drawBoat(g, '#5e381c', '#d4a254', 1, 'cargo'),
  transporte: g => drawBoat(g, '#6b4828', '#c8aa74', 1, 'animal'),
  // Piezas modulares del muelle
  muelle: g => drawDockIcon(g, 'base'),
  muelle_ext: g => drawDockIcon(g, 'ext'),
  muelle_lat: g => drawDockIcon(g, 'lat'),
  muelle_esq: g => drawDockIcon(g, 'esq'),
  muelle_esc: g => drawDockIcon(g, 'esc'),
  muelle_bar: g => drawDockIcon(g, 'bar'),
  muelle_poste: g => drawDockIcon(g, 'poste'),
  muelle_farol: g => drawDockIcon(g, 'farol'),
  muelle_amarra: g => drawDockIcon(g, 'amarra'),
  muelle_deposito: g => drawDockIcon(g, 'deposito'),
  // Equipamiento medieval por ranura (Diablo paper-doll)
  casco_cuero: g => {
    g.fillStyle = '#8b5a2b'; g.strokeStyle = '#3a2210'; g.lineWidth = 2;
    g.beginPath(); g.arc(24, 24, 13, Math.PI, 0); g.lineTo(37, 33); g.lineTo(31, 35); g.lineTo(30, 26); g.lineTo(18, 26); g.lineTo(17, 35); g.lineTo(11, 33); g.closePath(); g.fill(); g.stroke();
    line(g, 13, 24, 35, 24, '#c89b62', 2);
  },
  casco_hierro: g => {
    g.fillStyle = '#aeb8c6'; g.strokeStyle = '#2d333c'; g.lineWidth = 2;
    g.beginPath(); g.arc(24, 23, 13, Math.PI, 0); g.lineTo(37, 32); g.lineTo(11, 32); g.closePath(); g.fill(); g.stroke();
    rrect(g, 22, 23, 4, 14, 1, '#cfd8e4', '#2d333c');
    line(g, 12, 24, 36, 24, '#e0b84c', 2);
  },
  armadura_cuero: g => {
    g.fillStyle = '#7e4e26'; g.strokeStyle = '#2e1a0b'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(12, 11); g.lineTo(19, 11); g.lineTo(24, 16); g.lineTo(29, 11); g.lineTo(36, 11); g.lineTo(38, 22); g.lineTo(34, 39); g.lineTo(14, 39); g.lineTo(10, 22); g.closePath(); g.fill(); g.stroke();
    line(g, 14, 26, 34, 26, '#c89852', 2.5);
    line(g, 24, 16, 24, 38, '#5a3618', 2);
  },
  armadura_hierro: g => {
    g.fillStyle = '#96a2b2'; g.strokeStyle = '#2a3038'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(11, 10); g.lineTo(19, 10); g.lineTo(24, 15); g.lineTo(29, 10); g.lineTo(37, 10); g.lineTo(39, 23); g.lineTo(35, 40); g.lineTo(13, 40); g.lineTo(9, 23); g.closePath(); g.fill(); g.stroke();
    for (let y = 18; y <= 34; y += 5) line(g, 14, y, 34, y, '#646e7c', 1.4);
    line(g, 13, 28, 35, 28, '#6b4220', 3);
  },
  armadura_acero: g => {
    g.fillStyle = '#7fa2c6'; g.strokeStyle = '#1f2b38'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(10, 10); g.lineTo(19, 10); g.lineTo(24, 15); g.lineTo(29, 10); g.lineTo(38, 10); g.lineTo(40, 23); g.lineTo(35, 40); g.lineTo(13, 40); g.lineTo(8, 23); g.closePath(); g.fill(); g.stroke();
    for (let y = 19; y <= 35; y += 6) for (let x = 15; x <= 33; x += 6) circle(g, x, y, 2.4, '#b8d4ee', '#384e66');
    line(g, 12, 12, 36, 12, '#e6c25a', 2);
  },
  pantalon_cuero: g => {
    g.fillStyle = '#7a4d28'; g.strokeStyle = '#2d1a0a'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(13, 9); g.lineTo(35, 9); g.lineTo(36, 40); g.lineTo(27, 40); g.lineTo(24, 22); g.lineTo(21, 40); g.lineTo(12, 40); g.closePath(); g.fill(); g.stroke();
    line(g, 13, 12, 35, 12, '#c89a54', 2.5);
  },
  grebas_hierro: g => {
    g.fillStyle = '#8b96a6'; g.strokeStyle = '#282e38'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(13, 9); g.lineTo(35, 9); g.lineTo(36, 40); g.lineTo(27, 40); g.lineTo(24, 22); g.lineTo(21, 40); g.lineTo(12, 40); g.closePath(); g.fill(); g.stroke();
    rrect(g, 13, 21, 8, 7, 2, '#c4cedc', '#282e38');
    rrect(g, 27, 21, 8, 7, 2, '#c4cedc', '#282e38');
  },
  botas_cuero: g => {
    for (const dx of [0, 14]) {
      g.fillStyle = '#784824'; g.strokeStyle = '#2b180a'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(11 + dx, 12); g.lineTo(20 + dx, 12); g.lineTo(20 + dx, 31); g.lineTo(24 + dx, 34); g.lineTo(24 + dx, 38); g.lineTo(10 + dx, 38); g.closePath(); g.fill(); g.stroke();
      line(g, 11 + dx, 16, 20 + dx, 16, '#c89b62', 2);
    }
  },
  botas_hierro: g => {
    for (const dx of [0, 14]) {
      g.fillStyle = '#6c7684'; g.strokeStyle = '#242a32'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(11 + dx, 10); g.lineTo(20 + dx, 10); g.lineTo(20 + dx, 31); g.lineTo(24 + dx, 34); g.lineTo(24 + dx, 38); g.lineTo(10 + dx, 38); g.closePath(); g.fill(); g.stroke();
      rrect(g, 18 + dx, 32, 6, 5, 2, '#c8d2e0', '#242a32');
    }
  },
  guantes_cuero: g => {
    for (const [dx, flip] of [[0, 1], [15, -1]]) {
      rrect(g, 11 + dx, 17, 11, 18, 4, '#8b572c', '#2e1a0b');
      rrect(g, 11 + dx, 29, 11, 7, 2, '#6b3f1e', '#2e1a0b');
      rrect(g, (flip > 0 ? 19 : 9) + dx, 22, 4, 7, 2, '#8b572c', '#2e1a0b');
    }
  },
  brazales_hierro: g => {
    for (const dx of [0, 15]) {
      rrect(g, 11 + dx, 14, 11, 22, 4, '#98a4b4', '#262d36');
      line(g, 12 + dx, 21, 21 + dx, 21, '#e0b84c', 2);
      line(g, 12 + dx, 29, 21 + dx, 29, '#5e6875', 2);
    }
  },
  escudo_madera: g => {
    circle(g, 24, 24, 15, '#8c5a2c', '#5e6670');
    for (const x of [16, 24, 32]) line(g, x, 11, x, 37, '#5c3818', 1.6);
    circle(g, 24, 24, 5, '#b8c2ce', '#2c323a');
  },
  escudo_hierro: g => {
    g.fillStyle = '#5a6474'; g.strokeStyle = '#d4dce6'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(11, 10); g.lineTo(37, 10); g.lineTo(36, 26); g.quadraticCurveTo(24, 41, 24, 41); g.quadraticCurveTo(12, 26, 12, 26); g.closePath(); g.fill(); g.stroke();
    line(g, 24, 11, 24, 38, '#e6c25a', 2.5);
    line(g, 13, 21, 35, 21, '#e6c25a', 2.5);
    circle(g, 24, 21, 4, '#f2d06b', '#4d3a12');
  },
  mochila_cuero: g => {
    rrect(g, 11, 14, 26, 25, 6, '#7a4d24', '#2e1a0a');
    rrect(g, 11, 11, 26, 9, 4, '#a26a34', '#2e1a0a');
    rrect(g, 15, 23, 18, 11, 3, '#613c1b', '#2e1a0a');
    rrect(g, 21, 18, 6, 5, 1, '#e0b84c', '#3d2c0d');
  },
  mochila_armazon: g => {
    rrect(g, 9, 10, 30, 30, 4, '#5e3d1e', '#261608');
    rrect(g, 12, 16, 24, 21, 4, '#8b5c2e', '#2b190a');
    rrect(g, 12, 9, 24, 7, 3, '#c8b896', '#3d3424');
    for (const x of [17, 31]) line(g, x, 15, x, 37, '#d8aa4a', 2.2);
  },
  capa_lobo: g => {
    g.fillStyle = '#5c544b'; g.strokeStyle = '#24201c'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(14, 11); g.lineTo(34, 11); g.lineTo(39, 40); g.lineTo(9, 40); g.closePath(); g.fill(); g.stroke();
    rrect(g, 10, 9, 28, 9, 4, '#9a9084', '#2c2824');
    circle(g, 24, 15, 3, '#e0b84c', '#3d2c0d');
  },
  anillo_vital: g => {
    g.strokeStyle = '#cfd8e4'; g.lineWidth = 4.5;
    g.beginPath(); g.arc(24, 27, 10, 0, Math.PI * 2); g.stroke();
    circle(g, 24, 16, 5, '#e04238', '#4d1410');
    circle(g, 22.5, 14.5, 1.5, '#ffb8b0');
  },
  amuleto_energia: g => {
    g.strokeStyle = '#d4aa48'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(13, 10); g.quadraticCurveTo(24, 24, 35, 10); g.stroke();
    circle(g, 24, 28, 9, '#d4aa48', '#4d3a12');
    circle(g, 24, 28, 6, '#e8f4fa', '#5c8aa8');
    circle(g, 22, 26, 2, '#ffffff');
  },
  // Economía del oro: minerales, lingotes, molde y ganzúa
  mineral_cobre: g => {
    g.fillStyle = '#686e66'; g.strokeStyle = '#252924'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(11, 33); g.lineTo(14, 15); g.lineTo(26, 11); g.lineTo(37, 19); g.lineTo(35, 35); g.closePath(); g.fill(); g.stroke();
    circle(g, 21, 21, 5, '#d6743a', '#5c2d10');
    circle(g, 30, 27, 4, '#62a886', '#214734');
  },
  mineral_plata: g => {
    g.fillStyle = '#505662'; g.strokeStyle = '#1e2228'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(11, 34); g.lineTo(13, 16); g.lineTo(25, 10); g.lineTo(37, 18); g.lineTo(35, 35); g.closePath(); g.fill(); g.stroke();
    circle(g, 21, 20, 5, '#e8f2fc', '#6a7c92');
    circle(g, 30, 27, 4, '#cfdce8', '#526070');
  },
  mineral_oro_bajo: g => {
    g.fillStyle = '#5c5448'; g.strokeStyle = '#24201a'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(10, 34); g.lineTo(14, 16); g.lineTo(25, 11); g.lineTo(38, 19); g.lineTo(35, 35); g.closePath(); g.fill(); g.stroke();
    circle(g, 22, 23, 3.2, '#e6b83c', '#5e4308');
    circle(g, 29, 27, 2.4, '#f0c850', '#5e4308');
  },
  mineral_oro_medio: g => {
    g.fillStyle = '#524a3e'; g.strokeStyle = '#24201a'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(10, 34); g.lineTo(14, 15); g.lineTo(25, 10); g.lineTo(38, 19); g.lineTo(35, 35); g.closePath(); g.fill(); g.stroke();
    circle(g, 19, 22, 4.5, '#f2c238', '#664808');
    circle(g, 29, 20, 4, '#ffd95e', '#664808');
    circle(g, 26, 29, 3.6, '#e6b22c', '#664808');
  },
  mineral_oro_alto: g => {
    g.fillStyle = '#474036'; g.strokeStyle = '#201c16'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(10, 34); g.lineTo(14, 14); g.lineTo(25, 10); g.lineTo(38, 19); g.lineTo(35, 35); g.closePath(); g.fill(); g.stroke();
    circle(g, 20, 21, 6, '#ffd84d', '#735008');
    circle(g, 30, 23, 5.2, '#ffe678', '#735008');
    circle(g, 23, 30, 4.5, '#f2be2e', '#735008');
    circle(g, 19, 19, 2, '#fff8cc');
  },
  lingote_cobre: g => {
    g.fillStyle = '#c96d38'; g.strokeStyle = '#4a240e'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(8, 30); g.lineTo(16, 17); g.lineTo(39, 17); g.lineTo(33, 30); g.closePath(); g.fill(); g.stroke();
    line(g, 16, 21, 35, 21, '#f0a26c', 2.5);
  },
  lingote_plata: g => {
    g.fillStyle = '#cfdbe8'; g.strokeStyle = '#44505e'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(8, 30); g.lineTo(16, 17); g.lineTo(39, 17); g.lineTo(33, 30); g.closePath(); g.fill(); g.stroke();
    line(g, 16, 21, 35, 21, '#ffffff', 2.5);
  },
  lingote_oro: g => {
    g.fillStyle = '#f0bc2e'; g.strokeStyle = '#6b4806'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(8, 31); g.lineTo(16, 16); g.lineTo(40, 16); g.lineTo(33, 31); g.closePath(); g.fill(); g.stroke();
    line(g, 16, 20, 36, 20, '#fff2a6', 3);
  },
  molde_monedas: g => {
    rrect(g, 9, 12, 30, 24, 4, '#6a727e', '#242930');
    circle(g, 18, 24, 5.5, '#3b4048', '#d4a63a');
    circle(g, 30, 24, 5.5, '#3b4048', '#d4a63a');
    circle(g, 18, 24, 2, '#f0c446');
    circle(g, 30, 24, 2, '#f0c446');
  },
  ganzua: g => {
    line(g, 12, 36, 31, 16, '#cfd8e4', 3);
    line(g, 31, 16, 36, 19, '#cfd8e4', 2.6);
    line(g, 36, 19, 34, 23, '#cfd8e4', 2.2);
    circle(g, 12, 36, 4, '#5a626e', '#20242a');
  },
};

const SLOT_PLACEHOLDERS = {
  head: 'casco_hierro', chest: 'armadura_hierro', legs: 'grebas_hierro', feet: 'botas_cuero',
  hands: 'guantes_cuero', mainHand: 'espada', offHand: 'escudo_hierro', back: 'mochila_cuero', accessory: 'anillo_vital',
};
export const slotPlaceholderIcon = slotId => iconOf(SLOT_PLACEHOLDERS[slotId] || 'espada');

// Niveles 2-5 de red: el mismo dibujo con el número de nivel
for (const tier of [2, 3, 4, 5]) DRAWERS[`red_${tier}`] = g => {
  DRAWERS.red(g);
  circle(g, 37, 37, 8, '#2b1d0e', '#e0b84c');
  g.fillStyle = '#ffe08a'; g.font = 'bold 11px Georgia,serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(tier), 37, 38);
};

export function iconOf(id) {
  if (cache.has(id)) return cache.get(id);
  const fn = DRAWERS[id] ?? DRAWERS[ITEMS[id]?.like] ?? (g => {
    // Fallback único determinista por hash si algún ítem futuro aún no tiene dibujo manual
    let h = 0;
    for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) & 0xffff;
    const hue = h % 360;
    rrect(g, 10, 10, 28, 28, 6, `hsl(${hue},45%,42%)`, '#222');
    g.fillStyle = '#fff'; g.font = 'bold 18px Georgia,serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(id).slice(0, 2).toUpperCase(), 24, 25);
  });
  const url = makeIcon(fn);
  cache.set(id, url);
  return url;
}
