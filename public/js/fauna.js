// Modelos y animaciones de gallina y mono
import * as THREE from 'three';
import { sculpt } from './character/body.js';

const C = (a, ra, b = a, rb = ra) => ({ bone: 0, a, b, ra, rb, sz: 1 });
const cache = {};
const geo = (key, prims, tint, cell = .024, grain = .18) => (cache[key] ??= sculpt(prims, { tint, cell, grain, k: cell * 2.5 }));

export function buildFauna(type, { mat, mesh }) {
  const skin = mat('#ffffff', { vertexColors: true });
  const g = new THREE.Group(), rig = new THREE.Group(); g.add(rig);
  const part = (key, prims, tint, pos, parent = rig, cell, m = skin) => {
    const p = new THREE.Group(); p.position.set(...pos); parent.add(p);
    mesh(geo(type + key, prims, tint, cell), m, 0, 0, 0, p); return p;
  };
  const eyes = (head, x, y, z, r) => { for (const s of [-1, 1]) mesh(cache.eye ??= new THREE.SphereGeometry(1, 8, 6), mat('#140e0a', { roughness: .15 }), s * x, y, z, head).scale.setScalar(r); };
  let u;
  if (type === 'gallina') {
    const col = ['#eee8da', '#a4552a', '#3b332e'][cache.n = ((cache.n ?? 0) + 1) % 3];
    part('body' + col, [C([0, 0, -.07], .125, [0, .01, .08], .105), C([0, .03, .09], .07, [0, .2, .21], .018), C([0, .02, .1], .06, [0, .12, .25], .015)], col, [0, .33, 0]);
    const head = part('head' + col, [C([0, -.04, .03], .065, [0, .13, -.04], .042), C([0, .15, -.055], .053)], col, [0, .37, -.12], rig, .018);
    part('comb', [C([0, 0, -.02], .016, [0, .012, .015], .02), C([0, -.075, -.035], .014, [0, -.11, -.03], .01)], '#c4302a', [0, .205, -.055], head, .012);
    part('beak', [C([0, 0, 0], .022, [0, -.012, -.055], .004)], '#e6a024', [0, .145, -.1], head, .011);
    eyes(head, .046, .165, -.078, .01);
    const wings = [-1, 1].map(s => part('wing' + s + col, [C([s * .012, 0, 0], .045, [s * .004, -.01, .17], .014), C([0, -.03, .02], .035, [0, -.035, .12], .012)], col, [s * .115, .36, -.05], rig, .022));
    const legs = [-1, 1].map(s => part('leg', [C([0, 0, 0], .017, [0, -.22, 0], .012), ...[-.6, 0, .6].map(a => C([0, -.22, 0], .011, [Math.sin(a) * .07, -.228, -Math.cos(a) * .07], .006))], '#dc9a2c', [s * .06, .235, .01], g, .013));
    u = { legs, head, wings, height: .75 };
  } else {
    const fur = '#6b4a2f', face = '#d9b48c', dark = '#3a281c';
    const torso = part('torso', [C([0, .02, .14], .13, [0, .08, -.13], .15)], fur, [0, .42, 0]);
    const head = part('head', [C([0, 0, 0], .11)], fur, [0, .6, -.25], rig, .022);
    part('face', [C([-.03, .015, 0], .048), C([.03, .015, 0], .048), C([0, -.04, -.02], .05)], face, [0, 0, -.075], head, .016);
    part('ears', [C([-.115, 0, 0], .035), C([.115, 0, 0], .035)], face, [0, .02, 0], head, .016);
    eyes(head, .033, .025, -.125, .013);
    const limb = (x, z, key) => part(key, [C([0, 0, 0], .065, [0, -.18, z > 0 ? -.07 : .05], .035), C([0, -.18, z > 0 ? -.07 : .05], .035, [0, -.37, 0], .025), C([0, -.38, 0], .03, [0, -.39, -.07], .022)], fur, [x, .4, z], g);
    const legs = [limb(-.12, -.14, 'arm'), limb(.12, -.14, 'arm'), limb(-.11, .15, 'leg'), limb(.11, .15, 'leg')];
    const tail = part('tail', [C([0, 0, 0], .038, [0, .08, .2], .028), C([0, .08, .2], .028, [0, .26, .27], .022), C([0, .26, .27], .022, [0, .34, .18], .016)], dark, [0, .45, .2], rig);
    u = { legs, head, tail, torso, height: 1 };
  }
  u.rig = rig; u.phase = Math.random() * 9; u.anim = animate; g.userData = u;
  return g;
}

function animate(u, a, t, dt) {
  const safeDt = Math.min(0.1, Math.max(0.001, dt || 0.016));
  const p = t + u.phase, bird = !!u.wings, act = a.act ?? '', k = Math.min(1, safeDt * 8);
  const ease = (o, key, v) => { o[key] += (v - o[key]) * k; };
  // Anticipación de cabeza al girar
  const dy = u.prevYaw != null ? Math.atan2(Math.sin((a.yaw ?? 0) - u.prevYaw), Math.cos((a.yaw ?? 0) - u.prevYaw)) / safeDt : 0;
  u.prevYaw = a.yaw ?? 0;
  u.turnSmooth = (u.turnSmooth ?? 0) + (Math.max(-3, Math.min(3, Math.abs(dy) > 15 ? 0 : dy)) - (u.turnSmooth ?? 0)) * k;

  const climb = act === 'climb', rest = act === 'rest' && !a.moving, peck = (act === 'peck' || act === 'graze') && !a.moving;
  const fleeing = act === 'run' || act === 'flee';
  const f = fleeing ? 14 : 8.5;
  u.legs.forEach((l, i) => ease(l.rotation, 'x', a.moving ? Math.sin(p * f + (i === 1 || i === 2 ? Math.PI : 0)) * (fleeing ? .85 : .55)
    : climb ? (i < 2 ? 2.2 : .5) + Math.sin(p * 2 + i * 2) * .25 : rest && !bird ? (i < 2 ? .2 : 1.3) : 0));
  ease(u.rig.rotation, 'x', climb ? 1.25 : rest && !bird ? .5 : (bird && a.moving ? -.06 : 0));
  ease(u.rig.rotation, 'z', (bird && a.moving ? Math.sin(p * f) * .08 : 0) - (u.turnSmooth ?? 0) * .05);
  ease(u.rig.position, 'y', rest ? (bird ? -.13 : -.17) : a.moving ? Math.abs(Math.sin(p * f)) * (bird ? .032 : .025) : Math.sin(p * 2.2) * .006);
  u.legs.forEach(l => { l.visible = !(rest && bird); });
  // Gallina: cabeceo característico sincronizado con cada paso y picoteo natural
  ease(u.head.rotation, 'x', peck ? (bird ? -1.42 - Math.max(0, Math.sin(p * 9.5)) * .65 : -.42 + Math.sin(p * 6) * .22)
    : climb ? -.9 : bird && a.moving ? Math.sin(p * f * 2) * .22 : Math.sin(p * 2.1) * .04);
  ease(u.head.rotation, 'y', (act === 'look' || act === 'alert' || rest ? Math.sin(p * 1.4) * .85 : 0) + (u.turnSmooth ?? 0) * .2);
  if (bird) u.wings.forEach((w, i) => ease(w.rotation, 'z', fleeing ? (i ? 1 : -1) * (.55 + Math.sin(p * 26) * .52) : a.moving ? (i ? 1 : -1) * .08 : 0));
  else { u.tail.rotation.z = Math.sin(p * 1.8) * .32; if (peck) u.legs[1].rotation.x = 1.3 + Math.sin(p * 6) * .4; }
}
