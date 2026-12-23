// Fauna esculpida: cuello y cuerpo continuos, cabeza por especie, patas articuladas en la cadera
import * as THREE from 'three';
import { sculpt } from './character/body.js';

const C = (a, ra, b = a, rb = ra) => ({ bone: 0, a, b, ra, rb, sz: 1 });
// cuerpo [ancho, alto, largo], pata, color, cara, hocico [largo, radio, caída], orejas [largo, apertura]
const SPEC = {
  vaca:    { s: [.8, .85, 1.5], leg: .65, col: '#e6dfd2', face: '#3d3230', nose: '#c99a8e', mz: [.24, .12, .12], ear: [.13, .9] },
  caballo: { s: [.6, .72, 1.45], leg: .95, col: '#8a5530', face: '#6e4224', nose: '#3a2a22', mz: [.34, .085, .2], ear: [.16, .25] },
  cerdo:   { s: [.62, .58, 1], leg: .28, col: '#e0a09a', face: '#dc9a94', nose: '#c87f7d', mz: [.17, .09, .05], ear: [.14, .6] },
  oveja:   { s: [.72, .68, 1.05], leg: .42, col: '#e8e2d2', face: '#3f3836', nose: '#2a2422', mz: [.17, .08, .08], ear: [.12, 1.1] },
  cabra:   { s: [.52, .6, 1.0], leg: .52, col: '#d8d0be', face: '#5c4e3e', nose: '#3a3028', mz: [.2, .07, .1], ear: [.13, .85] },
  ciervo:  { s: [.46, .58, 1.1], leg: .85, col: '#a8703c', face: '#97632f', nose: '#2b1d16', mz: [.23, .065, .1], ear: [.18, .7] },
  jabali:  { s: [.6, .65, 1.05], leg: .33, col: '#4e3d30', face: '#3b2d24', nose: '#8a6a60', mz: [.3, .085, .12], ear: [.13, .5] },
  lobo:    { s: [.4, .48, 1.05], leg: .52, col: '#7b7c83', face: '#8b8c92', nose: '#1c1a1a', mz: [.22, .06, .06], ear: [.15, .4] },
  oso:     { s: [.92, .95, 1.5], leg: .52, col: '#553a27', face: '#553a27', nose: '#9a7652', mz: [.2, .11, .08], ear: [.09, .7] },
  conejo:  { s: [.28, .28, .44], leg: .14, col: '#cbbda8', face: '#d8cbb8', nose: '#d89a9e', mz: [.09, .045, .03], ear: [.22, .22] },
  gallina: { s: [.28, .28, .38], leg: .2, col: '#efe9da', face: '#efe9da' },
};
const cache = {};

function shapes(type) {
  const { s: [w, h, l], leg, col, face, nose, mz, ear } = SPEC[type] ?? SPEC.oveja;
  const r = Math.min(w, h) / 2, cy = leg + h / 2, hy = leg + h * .9, hz = -l / 2 - .05;
  const cell = Math.max(.011, r / 11), k = r * .4;
  if (type === 'gallina') return {
    head: [0, leg + h * 1.15, -l * .42],
    body: sculpt([C([0, cy, -.05], .13, [0, cy + .01, .09], .1), C([0, cy + .05, -.1], .08, [0, leg + h * 1.15, -l * .42], .05),
      C([0, cy + .05, .1], .07, [0, cy + .2, .22], .02), ...[-1, 1].map(s => C([s * .12, cy + .03, -.03], .055, [s * .11, cy, .14], .02))],
      { tint: col, grain: .16, cell, k: .04 }),
    skull: sculpt([C([0, .02, -.02], .065)], { tint: col, cell: .009 }),
    extras: sculpt([C([0, .085, -.05], .022, [0, .075, .02], .016), C([0, -.02, -.08], .017, [0, -.07, -.07], .012)], { tint: '#c9382c', cell: .006, k: .012 }),
    beak: [.028, .08, '#e8a030'], eyes: [.052, .035, -.055],
  };
  const hs = Math.min(w, .6), sk = hs * (type === 'oso' ? .36 : type === 'conejo' ? .38 : .31);
  const tip = [0, .07 - mz[2], -.09 - mz[0]];
  // cuerpo: pecho, vientre y grupa; el ancho o el alto extra se arma con dos volúmenes
  const dx = Math.max(0, w - h) / 2, dy = Math.max(0, h - w) / 2;
  const trunk = (dx + dy > .03 ? [-1, 1] : [0]).flatMap(s => [
    C([s * dx, cy + s * dy * .6, -l * .27], r * 1.02, [s * dx, cy - .03 + s * dy * .6, l * .05], r * .9),
    C([s * dx, cy - .03 + s * dy * .5, l * .05], r * .9, [s * dx, cy + s * dy * .5, l * .3], r * .96)]);
  trunk.push(C([0, cy + h * .12, -l * .32], r * .75, [0, hy + .04, hz - .06], sk * .75));
  const tail = {
    caballo: [[.07, .16], .5], lobo: [[.07, .11], .42], vaca: [[.035, .06], .6],
    ciervo: [[.06, .03], .12], oveja: [[.09, .06], .12], cabra: [[.05, .03], .05], conejo: [[.065, .065], -.02],
  }[type] ?? [[.035, .02], .22];
  trunk.push(C([0, cy + h * .25, l * .42], tail[0][0], [0, cy + h * .25 - tail[1], l * .5 + (type === 'conejo' ? .02 : .12)], tail[0][1]));
  if (type === 'caballo') trunk.push(C([0, cy + h * .52, -l * .3], .07, [0, hy + .18, hz], .04));
  if (type === 'jabali') trunk.push(C([0, cy + h * .45, -l * .3], .09, [0, cy + h * .5, l * .15], .03));
  if (type === 'oso') trunk.push(C([0, cy + h * .3, -l * .2], r * .65));
  const wool = type === 'oveja' ? (d, x, y, z) => d - .022 * Math.abs(Math.sin(x * 29 + z * 11) * Math.sin(y * 31 + x * 13) + Math.sin(z * 23 + y * 17) * .6) + .012 : undefined;
  const spots = type === 'vaca' ? (x, y, z) => Math.sin(x * 5 + 1) + Math.sin(y * 6 + z * 3) + Math.sin(z * 5.5) > .9 ? '#2f2826' : null
    : type === 'caballo' ? (x, y, z) => (Math.abs(x) < .06 && y > cy + h * .5 && z < -l * .25) || z > l * .48 ? '#2a1a10' : null
      : type === 'conejo' ? (x, y, z) => z > l * .36 || y < cy - h * .25 ? '#efe9df' : null
        : (x, y) => y < cy - h * .28 && /lobo|ciervo|cabra/.test(type) ? '#cfc4b2' : null;
  const skull = [C([0, .08, -.07], sk, [0, .06, -.11], sk * .85), C([0, .06, -.12], sk * .6, tip, mz[1]),
    ...[-1, 1].map(s => C([s * sk * .7, .08 + sk * .6, -.04], ear[0] * (type === 'conejo' ? .18 : .3), [s * (sk * .7 + ear[0] * ear[1]), .08 + sk * .6 + ear[0] * (1.15 - ear[1] * .7), -.02], type === 'conejo' ? .022 : .012))];
  if (type === 'cabra') skull.push(C([0, .0, -.16], .032, [0, -.09, -.15], .012)); // barbillita de cabra
  const bone = [];
  for (const s of [-1, 1]) {
    if (type === 'vaca') bone.push(C([s * .1, .24, -.07], .032, [s * .26, .34, -.1], .01));
    if (type === 'cabra') bone.push(C([s * .06, .19, -.05], .024, [s * .14, .34, .06], .012));
    if (type === 'jabali') bone.push(C([s * .08, tip[1] - .03, tip[2] + .07], .02, [s * .13, tip[1] + .07, tip[2] + .04], .006));
    if (type === 'ciervo') bone.push(C([s * .07, .2, -.04], .028, [s * .2, .45, .04], .018), C([s * .2, .45, .04], .018, [s * .25, .66, -.04], .008),
      C([s * .13, .32, -.01], .016, [s * .14, .46, -.14], .007), C([s * .2, .45, .04], .014, [s * .36, .55, .08], .007));
  }
  return {
    head: [0, hy, hz],
    body: sculpt(trunk, { tint: col, grain: type === 'oveja' ? .12 : .22, cell, k, carve: wool, paint: spots }),
    skull: sculpt(skull, { tint: face, grain: .16, cell: Math.max(.008, cell * .65), k: Math.min(.04, r * .35), paint: (x, y, z) => z < tip[2] + mz[1] * .5 ? nose : null }),
    extras: bone.length ? sculpt(bone, { tint: '#ddd0b0', grain: .2, cell: .011, k: .015 }) : null,
    eyes: [sk * .72, .11, -.07 - sk * .72],
  };
}

export function buildAnimal(type, { mat, mesh, foot, coneG, cylG, kind }) {
  const P = SPEC[type] ?? SPEC.oveja, [w, h, l] = P.s, bird = type === 'gallina';
  const a = (cache[type] ??= shapes(type));
  const skin = mat('#ffffff', { vertexColors: true });
  const g = new THREE.Group(), head = new THREE.Group();
  mesh(a.body, skin, 0, 0, 0, g);
  head.position.set(...a.head); g.add(head);
  mesh(a.skull, skin, 0, 0, 0, head);
  if (a.extras) mesh(a.extras, skin, 0, 0, 0, head);
  if (a.beak) mesh(coneG(a.beak[0], a.beak[1], 6), mat(a.beak[2]), 0, .012, -.11, head).rotation.x = -Math.PI / 2;
  const eye = (cache.eye ??= new THREE.SphereGeometry(1, 10, 8));
  const eyeScale = bird || type === 'conejo' ? .012 : .022;
  const glintScale = bird || type === 'conejo' ? .003 : .005;
  for (const s of [-1, 1]) {
    mesh(eye, mat('#120d0b', { roughness: .2 }), s * a.eyes[0], a.eyes[1], a.eyes[2], head).scale.setScalar(eyeScale);
    mesh(eye, mat('#ffffff'), s * a.eyes[0] * 1.08, a.eyes[1] + eyeScale * .36, a.eyes[2] - eyeScale * .8, head).scale.setScalar(glintScale);
  }
  const t = bird ? .045 : w * .2, len = P.leg + .05, up = h * .28, legs = [];
  const legGeo = (hind) => (cache[type + hind] ??= bird
    ? cylG(.018, .014, len, 8)
    : sculpt([C([0, up, hind * .02], t * .95, [0, -len * .42, hind * t * .45], t * .55),
      C([0, -len * .42, hind * t * .45], t * .55, [0, -len + .03, 0], t * .45)], { tint: P.col, grain: .2, cell: Math.max(.011, t / 7), k: t * .4 }));
  for (const z of bird ? [0] : [-l * .3, l * .32]) for (const x of [-w * .28, w * .28]) {
    const p = new THREE.Group(); p.position.set(x, len, z); g.add(p);
    mesh(legGeo(z > 0 ? 1 : -1), bird ? mat('#e8a030') : skin, 0, bird ? -len / 2 : 0, 0, p);
    foot(p, kind, len, t, bird ? mat('#e8a030') : mat(P.col));
    legs.push(p);
  }
  g.userData = { legs, head, height: P.leg + h + .4 };
  return g;
}
