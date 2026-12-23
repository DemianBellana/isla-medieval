// Conducta de gallinas y monos (solo actúa sobre estas dos especies)
import { TOWN_R, biome, sectorNodes, sectorOf } from '../../shared/world.js';

const R = { arbol: .45, frutal: .4, roca: 1 };
const rnd = (a, b) => a + Math.random() * (b - a);

export const faunaSystem = {
  faunaNodes(x, z) {
    return sectorNodes(sectorOf(x), sectorOf(z)).filter(n => R[n.type] && !this.gone.has(n.id));
  },
  thinkFauna(a, dt, players) {
    if (a.type !== 'gallina' && a.type !== 'mono') return false;
    const mono = a.type === 'mono';
    a.home ??= { x: a.x, z: a.z };
    const near = !mono && players.find(p => Math.hypot(p.x - a.x, p.z - a.z) < 2.5);
    a.wait = (a.wait ?? 0) - dt;
    if (near) { a.goal = { x: a.x * 2 - near.x, z: a.z * 2 - near.z, run: true }; a.wait = 2; }
    if (a.wait <= 0) {
      const r = Math.random();
      a.goal = null; a.idle = '';
      if (r < .2) { a.idle = 'rest'; a.wait = rnd(5, 10); }
      else if (r < .35) { a.idle = 'look'; a.wait = rnd(2, 4); }
      else if (r < .6) { a.idle = 'peck'; a.wait = rnd(3, 6); }
      else {
        const tree = mono && Math.random() < .35 && this.faunaNodes(a.x, a.z).filter(n => n.type !== 'roca')
          .sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0];
        const mate = !mono && [...this.store.animals.values()].find(o => o !== a && o.type === a.type && Math.hypot(o.x - a.x, o.z - a.z) < 14);
        const base = mate && Math.random() < .5 ? mate : Math.hypot(a.x - a.home.x, a.z - a.home.z) > 14 ? a.home : a;
        a.goal = tree ? { x: tree.x, z: tree.z, tree: true } : { x: base.x + rnd(-6, 6), z: base.z + rnd(-6, 6), run: mono && Math.random() < .25 };
        a.wait = rnd(6, 10);
      }
    }
    let moved = false;
    const g = a.goal;
    if (g?.tree && Math.hypot(g.x - a.x, g.z - a.z) < .75) {
      a.yaw = Math.atan2(a.x - g.x, a.z - g.z);
      a.idle = 'climb'; a.goal = null; a.wait = rnd(8, 16);
    } else if (g) {
      const d = Math.hypot(g.x - a.x, g.z - a.z) || 1;
      const nx = a.x + (g.x - a.x) / d * .7, nz = a.z + (g.z - a.z) / d * .7;
      const blocked = (mono && !a.owner && biome(nx, nz) !== 'bosque' && biome(a.x, a.z) === 'bosque')
        || this.faunaNodes(nx, nz).some(n => Math.hypot(nx - n.x, nz - n.z) < R[n.type] * n.s && !(g.tree && n.x === g.x && n.z === g.z));
      moved = !blocked && this.moveAnimal(a, g.x, g.z, g.run ? (mono ? 4 : 2) : (mono ? 1.5 : .7), dt);
      if (!moved) { a.goal = null; a.wait = Math.min(a.wait, 1); }
    }
    a.act = moved ? (g.run ? 'run' : '') : a.idle ?? '';
    a.moved = moved;
    return true;
  },
  // Siembra inicial (también en mundos ya guardados)
  seedFauna() {
    const all = [...this.store.animals.values()];
    const flock = (type, x, z, n) => { for (let i = 0; i < n; i++) { let px = x + rnd(-2, 2), pz = z + rnd(-2, 2); if (type === 'mono' && biome(px, pz) !== 'bosque') { px = x; pz = z; } this.spawnAnimal(type, px, pz); } };
    if (all.filter(a => a.type === 'gallina' && Math.hypot(a.x, a.z) < TOWN_R + 25).length < 8)
      for (let i = 0; i < 5; i++) { const an = i * 1.256 + .4; flock('gallina', Math.cos(an) * (TOWN_R + 8), Math.sin(an) * (TOWN_R + 8), 4); }
    if (all.filter(a => a.type === 'mono').length < 30)
      for (let i = 0, troops = 0; i < 4000 && troops < 10; i++) {
        const x = rnd(-600, 600), z = rnd(-600, 600);
        if (Math.hypot(x, z) > TOWN_R + 20 && biome(x, z) === 'bosque') { flock('mono', x, z, 3); troops++; }
      }
  },
};
