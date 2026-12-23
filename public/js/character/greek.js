// Siluetas propias para escudos, armas y cascos griegos. Empuñadura en el origen, hoja hacia -z; escudos miran a +z.
import * as THREE from 'three';

const kit = (g, mk, woodMat) => {
  const m = (c, metal) => mk(c, metal ? { roughness: .42, metalness: .7 } : {});
  return {
    wood: woodMat, bronze: m('#a8793a', 1), dark: m('#6e4c22', 1), iron: m('#7d838b', 1), leather: m('#6a4128'), red: m('#8e2a20'),
    add(geo, mat, x = 0, y = 0, z = 0, rx = 0) { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o; },
  };
};
const disc = (r, d, n = 20) => new THREE.CylinderGeometry(r, r, d, n).rotateX(Math.PI / 2);
const flat = (pts, d) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: d, bevelEnabled: false });
const ring = (r, t, n = 24) => new THREE.TorusGeometry(r, t, 5, n);
const box = (...a) => new THREE.BoxGeometry(...a);

export function greekShield(g, item, mk, woodMat) {
  const k = kit(g, mk, woodMat);
  if (item === 'aspis') {
    k.add(new THREE.SphereGeometry(.5, 20, 6, 0, Math.PI * 2, 0, .72).rotateX(Math.PI / 2), k.bronze, 0, 0, -.375);
    k.add(ring(.33, .024), k.dark);
    for (const s of [-1, 1]) k.add(box(.04, .3, .012), k.red, s * .065, -.02, .128).rotation.z = s * .42; // lambda
  } else if (item === 'escudo_ovalado') {
    k.add(disc(.25, .035), k.leather).scale.set(.85, 1.45, 1);
    k.add(ring(.25, .018), k.wood).scale.set(.85, 1.45, 1);
    k.add(box(.045, .66, .03), k.wood, 0, 0, .025);
  } else if (item === 'escudo_reforzado') {
    k.add(disc(.29, .035, 10), k.wood);
    k.add(ring(.29, .024, 10), k.bronze);
    for (let i = 0; i < 4; i++) k.add(box(.05, .56, .012), k.bronze, 0, 0, .024).rotation.z = i * Math.PI / 4;
    k.add(disc(.075, .05), k.dark, 0, 0, .045);
  } else if (item === 'pelta') {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const a = Math.PI + i / 12 * Math.PI; pts.push([Math.cos(a) * .24, Math.sin(a) * .24 + .08]); }
    for (let i = 12; i >= 0; i--) { const a = Math.PI + i / 12 * Math.PI; pts.push([Math.cos(a) * .24, Math.sin(a) * .09 + .08]); }
    k.add(flat(pts, .03), k.leather);
    k.add(disc(.045, .05), k.bronze, 0, -.07, .02);
  } else if (item === 'escudo_torre') {
    const m = k.leather.clone(); m.side = THREE.DoubleSide;
    k.add(new THREE.CylinderGeometry(.34, .34, .82, 14, 1, true, -.7, 1.4), m, 0, 0, -.3);
    for (const y of [-.4, 0, .4]) k.add(box(.42, .04, .03), k.bronze, 0, y, .03);
  } else return false;
  return true;
}

export function greekWeapon(g, item, mk, woodMat) {
  const k = kit(g, mk, woodMat);
  const grip = () => k.add(new THREE.CylinderGeometry(.021, .023, .18, 7), k.leather, 0, 0, .01, Math.PI / 2);
  const leaf = (len, wid, z, mat) => k.add(flat([[0, -wid * .5], [len * .35, -wid * .42], [len * .65, -wid], [len, 0], [len * .65, wid], [len * .35, wid * .42], [0, wid * .5]], .012).translate(0, 0, -.006).rotateY(Math.PI / 2), mat, 0, 0, z);
  if (item === 'espada_bronce' || item === 'daga_bronce') {
    const d = item === 'daga_bronce';
    grip(); k.add(box(.04, d ? .08 : .13, .035), k.dark, 0, 0, -.095);
    k.add(disc(.036, .03, 8), k.bronze, 0, 0, .115);
    leaf(d ? .24 : .48, d ? .036 : .052, -.11, k.bronze);
  } else if (item === 'lanza_infanteria' || item === 'lanza_larga') {
    const L = item === 'lanza_larga' ? 2.3 : 1.55, tip = -L * .66;
    k.add(new THREE.CylinderGeometry(.018, .02, L, 7), k.wood, 0, 0, tip + L / 2, Math.PI / 2);
    k.add(new THREE.CylinderGeometry(.027, .027, .14, 7), k.leather, 0, 0, 0, Math.PI / 2);
    leaf(L > 2 ? .32 : .24, .045, tip, k.bronze);
    k.add(new THREE.ConeGeometry(.025, .12, 6), k.dark, 0, 0, tip + L + .06, Math.PI / 2); // regatón
  } else if (item === 'hacha_combate') {
    k.add(new THREE.CylinderGeometry(.019, .023, .72, 7), k.wood, 0, 0, -.22, Math.PI / 2);
    k.add(flat([[-.05, 0], [-.11, .2], [0, .23], [.11, .2], [.05, 0]], .024).translate(0, 0, -.012).rotateY(Math.PI / 2), k.iron, 0, 0, -.52);
    k.add(box(.05, .09, .07), k.dark, 0, -.02, -.52);
  } else if (item === 'maza_bronce') {
    k.add(new THREE.CylinderGeometry(.02, .025, .6, 7), k.wood, 0, 0, -.17, Math.PI / 2);
    k.add(new THREE.SphereGeometry(.07, 8, 6), k.bronze, 0, 0, -.48);
    for (let i = 0; i < 3; i++) k.add(box(.19, .025, .06), k.dark, 0, 0, -.48).rotation.z = i * Math.PI / 3;
  } else return false;
  return true;
}

// Coordenadas del hueso de la cabeza: el rostro mira a -z
export function greekHelmet(item, mk) {
  const g = new THREE.Group(), k = kit(g, mk);
  const dome = (r, th, y) => { k.add(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, th), k.bronze, 0, y, .008).scale.z = 1.12; };
  if (item === 'casco_infanteria') {
    k.add(new THREE.ConeGeometry(.116, .17, 14), k.bronze, 0, .265, .008);
    k.add(ring(.108, .012), k.dark, 0, .182, .008, Math.PI / 2);
  } else if (item === 'casco_corintio' || item === 'casco_calcidico') {
    dome(.12, Math.PI * .5, .165);
    k.add(box(.022, .08, .012), k.bronze, 0, .132, -.128); // nasal
    for (const s of [-1, 1]) k.add(box(.014, .1, .07), k.bronze, s * .1, .1, -.05);
    const nape = k.bronze.clone(); nape.side = THREE.DoubleSide;
    k.add(new THREE.CylinderGeometry(.113, .12, .12, 14, 1, true, -1.75, 3.5), nape, 0, .11, .012);
    if (item === 'casco_corintio') {
      for (let i = 0; i <= 10; i++) { const a = -1 + i * .26; k.add(box(.035, .085, .05), k.red, 0, .175 + Math.cos(a) * .15, .008 + Math.sin(a) * .155, a); }
    } else dome(.05, Math.PI * .5, .275);
  } else return null;
  return g;
}
