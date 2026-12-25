// Carga por sectores con LOD: cerca = detalle + recursos instanciados; lejos = terreno simple.
import * as THREE from 'three';
import { SECTOR, WATER, SPAWN, CAVES, CAVE_ROCKS, hash, height, biome, sectorNodes, sectorOf, waveHeight, inChurch, inBank, inCityRoadOrPlaza, underFootprint } from '/shared/world.js';
import { buildTown } from './town.js';
import { HD, mat, mesh, texture, nodeParts, branchParts, caveRock, tuft, boxG, cylG } from './models.js';

const HD_COLORS = { agua: '#7d7558', playa: '#cbb487', llanura: '#8a8f4a', pradera: '#6f8a3c', bosque: '#4a6030', montana: '#7a7064', nieve: '#e4e6e8', pantano: '#4f5238', cueva: '#47403a' };
const PS1_COLORS = { agua: '#8a8660', playa: '#d9c88a', llanura: '#8fa84a', pradera: '#6fa83e', bosque: '#3f6e32', montana: '#7d7468', nieve: '#e8ecf0', pantano: '#566040', cueva: '#4a4440' };
const COLORS = HD ? HD_COLORS : PS1_COLORS;
export const biomeColor = b => COLORS[b];

const GREEN = ['llanura', 'pradera', 'bosque', 'pantano'];
const FLOWERS = ['#e9e4d0', '#d9b84a', '#9a86b8', '#c4665a'];
const BRANCH_TONES = [[1, 1, 1], [.7, .62, .54], [1.18, 1.12, 1.02], [.95, .76, .62]];
const RES_BY_LOD = { near: 24, mid: 16, far: 6 };

export function meshHeight(x, z, res) {
  const step = SECTOR / res, i = Math.floor(x / step), j = Math.floor(z / step), u = x / step - i, v = z / step - j;
  const h = (di, dj) => height((i + di) * step, (j + dj) * step);
  if (u + v <= 1) { const a = h(0, 0); return a + (h(1, 0) - a) * u + (h(0, 1) - a) * v; }
  const c = h(1, 1);
  return c + (h(0, 1) - c) * (1 - u) + (h(1, 0) - c) * (1 - v);
}
// Ruido suave determinista para manchas orgÃ¡nicas
const noise = (x, z) => {
  const i = Math.floor(x), j = Math.floor(z), u = (x - i) ** 2 * (3 - 2 * (x - i)), v = (z - j) ** 2 * (3 - 2 * (z - j));
  const h = (a, b) => hash(a, b, 91), mix = THREE.MathUtils.lerp;
  return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v);
};
const sway = { time: { value: 0 }, amp: { value: .035 } };
function patchShader(material, key, patch) {
  const prev = material.onBeforeCompile;                       // conserva el efecto PS1
  material.onBeforeCompile = (sh, r) => { prev.call(material, sh, r); patch(sh); };
  material.customProgramCacheKey = () => key + HD;
}
// El viento solo mueve las puntas; cada mata tiene su fase y las rÃ¡fagas recorren el campo
const addSway = sh => {
  sh.uniforms.uT = sway.time; sh.uniforms.uAmp = sway.amp;
  sh.vertexShader = 'uniform float uT;\nuniform float uAmp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    #ifdef USE_INSTANCING
      vec2 wp = instanceMatrix[3].xz;
      float gust = .55 + .45 * sin(uT * .6 - wp.x * .07 - wp.y * .05);
      transformed.x += sin(uT * 2.1 + wp.x * .6 + wp.y * .45) * uAmp * gust * max(position.y, 0.);
    #endif`);
};
// Grano de color en coordenadas del mundo: rompe la repeticiÃ³n de la textura, solo en suelo verde
const addGroundGrain = sh => {
  sh.vertexShader = 'varying vec2 vGw;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGw = position.xz;');
  sh.fragmentShader = `varying vec2 vGw;
    float gh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float gn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + 1.), f.x), f.y); }
    ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    float green = smoothstep(0., .03, vColor.g - vColor.r * .95);
    float broad = gn(vGw * .23), fine = gn(vGw * 1.7);
    diffuseColor.rgb *= mix(vec3(1.), mix(vec3(1.1, 1.02, .85), vec3(.86, .98, .92), broad) * (.88 + .24 * fine), green);`);
};
let flowerGeometry;
function flowerGeo() {
  if (flowerGeometry) return flowerGeometry;
  const parts = [[new THREE.CylinderGeometry(.008, .012, .34, 3).translate(0, .17, 0).toNonIndexed(), .12, .3, .08],
    [new THREE.OctahedronGeometry(.065).scale(1, .5, 1).translate(0, .36, 0), 1, 1, 1]];
  const pos = [], nor = [], col = [];
  for (const [g, ...rgb] of parts) {
    pos.push(...g.attributes.position.array);
    for (let i = 0; i < g.attributes.position.count; i++) { nor.push(0, 1, 0); col.push(...rgb); }
  }
  flowerGeometry = new THREE.BufferGeometry();
  for (const [k, a] of [['position', pos], ['normal', nor], ['color', col]]) flowerGeometry.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
  return flowerGeometry;
}

export class WorldView {
  constructor(scene) {
    this.scene = scene;
    this.sectors = new Map();
    this.gone = new Set();
    this.radius = 3;
    this.mobileVegetationScale = null;
    this.obstacles = new Map();
    this.dirty = new Set();
    this.grassJobs = new Map();
    this.flowerMat = mat('#ffffff', { vertexColors: true, name: 'flor' });
    patchShader(this.flowerMat, 'flor', addSway);
    patchShader(tuft().mat, 'pasto', addSway);
    this.ground = mat('#ffffff', { vertexColors: true, map: texture('ground', [225, 225, 225], 55) });
    patchShader(this.ground, 'suelo', addGroundGrain);
    const water = new THREE.PlaneGeometry(420, 420, 36, 36).rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(water, HD ? mat('#31555c', { transparent: true, opacity: .86, roughness: .18, metalness: .35 }) : mat('#3a78b8', { transparent: true, opacity: .72, map: texture('water', [200, 210, 225], 70) }));
    this.water.material.map?.repeat.set(70, 70);
    this._lastWaterT = -1;
    scene.add(this.water);
    this.landmarks();
  }
  landmarks() {
    // Ciudad medieval (plaza central + fuente esculpida, iglesia, banco real, mercado de 6 sectores, calles y vida urbana)
    const townParts = buildTown(this.scene);
    this.town = townParts ?? null;
    this.plaza = townParts?.plaza ?? null;
    this.church = townParts?.church ?? null;
    this.bank = townParts?.bank ?? null;
    this.market = townParts?.market ?? null;
    const { geo, mat: m } = caveRock();
    if (CAVE_ROCKS.length) {
      const caveInst = new THREE.InstancedMesh(geo, m, CAVE_ROCKS.length);
      const dummy = new THREE.Object3D();
      CAVE_ROCKS.forEach((r, i) => {
        dummy.position.set(r.x, height(r.x, r.z) + 1.4, r.z);
        dummy.updateMatrix();
        caveInst.setMatrixAt(i, dummy.matrix);
      });
      caveInst.computeBoundingSphere();
      caveInst.castShadow = caveInst.receiveShadow = HD;
      this.scene.add(caveInst);
    }
    for (const c of CAVES) {
      const roof = mesh(new THREE.SphereGeometry(16, 10, 4, Math.PI / 2 + .45, Math.PI * 2 - .9, 0, Math.PI / 2.6), mat('#57504a', { side: THREE.DoubleSide }), c.x, height(c.x, c.z) - 5, c.z, this.scene);
      roof.scale.y = .9;
    }
  }
  terrain(sx, sz, res) {
    const geo = new THREE.PlaneGeometry(SECTOR, SECTOR, res, res).rotateX(-Math.PI / 2);
    const p = geo.attributes.position, colors = [], uv = geo.attributes.uv, c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + (sx + .5) * SECTOR, z = p.getZ(i) + (sz + .5) * SECTOR, h = height(x, z);
      p.setXYZ(i, x, h, z);
      c.set(COLORS[biome(x, z)]);
      colors.push(c.r, c.g, c.b);
      uv.setXY(i, x / 4, z / 4);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const tile = new THREE.Mesh(geo, this.ground); tile.receiveShadow = HD;
    return tile;
  }
  hidden(n) {
    if (n.type !== 'rama_seca') return false;
    for (const [ox, oz, hx, hz] of this.obstacles.values()) if (underFootprint(n, ox, oz, hx, hz)) return true;
    return false;
  }
  branches(group, list, res) {
    const { geos, material } = branchParts();
    const byShape = geos.map(() => []);
    for (const n of list) byShape[Math.floor(hash(Math.floor(n.x * 10), Math.floor(n.z * 10), 31) * geos.length) % geos.length].push(n);
    const m = new THREE.Matrix4(), c = new THREE.Color(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
    const along = new THREE.Vector3(), normal = new THREE.Vector3(), side = new THREE.Vector3();
    byShape.forEach((nodes, shape) => {
      if (!nodes.length) return;
      const inst = new THREE.InstancedMesh(geos[shape], material, nodes.length);
      nodes.forEach((n, i) => {
        const yaw = hash(Math.floor(n.z * 10), Math.floor(n.x * 10), 32) * Math.PI * 2;
        const half = .5 * n.s, dx = Math.cos(yaw), dz = Math.sin(yaw);
        const h0 = meshHeight(n.x - dx * half, n.z - dz * half, res), h1 = meshHeight(n.x + dx * half, n.z + dz * half, res);
        along.set(dx * 2 * half, h1 - h0, dz * 2 * half).normalize();
        const e = .35;
        normal.set(meshHeight(n.x - e, n.z, res) - meshHeight(n.x + e, n.z, res), 2 * e,
          meshHeight(n.x, n.z - e, res) - meshHeight(n.x, n.z + e, res)).normalize();
        side.crossVectors(along, normal).normalize();
        normal.crossVectors(side, along);
        pos.set(n.x, Math.max(meshHeight(n.x, n.z, res), (h0 + h1) / 2) + .042 * n.s, n.z);
        inst.setMatrixAt(i, m.makeBasis(along, normal, side).scale(sc.setScalar(n.s)).setPosition(pos));
        inst.setColorAt(i, c.setRGB(...BRANCH_TONES[Math.floor(hash(i + shape, Math.floor(n.x), 33) * 4) % 4]));
      });
      inst.computeBoundingSphere();
      inst.castShadow = false;
      inst.receiveShadow = HD;
      inst.userData.branches = nodes.map(n => n.id);
      group.add(inst);
    });
  }
  resources(sx, sz, res = 24, lod = 'near') {
    const group = new THREE.Group(), byType = {};
    for (const n of sectorNodes(sx, sz)) if (!this.gone.has(n.id) && !this.hidden(n)) (byType[n.type] ??= []).push(n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), sc = new THREE.Vector3();
    if (byType.rama_seca) { this.branches(group, byType.rama_seca, res); delete byType.rama_seca; }
    const NO_SHADOW_RES = new Set(['piedrita', 'hierba', 'rama_seca']);
    const allowShadow = HD && lod === 'near';
    for (const [type, list] of Object.entries(byType)) {
      const parts = nodeParts(type);
      parts.forEach(([geo, material, x, y, z], partIdx) => {
        const inst = new THREE.InstancedMesh(geo, material, list.length);
        list.forEach((n, i) => {
          q.setFromAxisAngle(up, n.x * 7 % 6.28);
          pos.set(x, y, z).multiplyScalar(n.s).applyQuaternion(q);
          pos.x += n.x; pos.y += height(n.x, n.z) - .05; pos.z += n.z;
          inst.setMatrixAt(i, m.compose(pos, q, sc.setScalar(n.s)));
        });
        inst.computeBoundingSphere();
        const isSmallBerry = (type === 'arbusto' || type === 'frutal') && partIdx >= 2;
        inst.castShadow = allowShadow && !NO_SHADOW_RES.has(type) && !isSmallBerry;
        inst.receiveShadow = HD;
        group.add(inst);
      });
    }
    return group;
  }
  // Generador incremental de pasto y flores con presupuesto de tiempo por frame (evita picos de frametime)
  createGrassJob(key, s) {
    const { sx, sz } = s, x0 = sx * SECTOR, z0 = sz * SECTOR;
    const blocked = [...this.obstacles.values()].filter(([x, z]) => x > x0 - 4 && x < x0 + SECTOR + 4 && z > z0 - 4 && z < z0 + SECTOR + 4);
    const nodes = sectorNodes(sx, sz);
    const branches = nodes.filter(n => n.type === 'rama_seca' && !this.gone.has(n.id));
    const trees = nodes.filter(n => (n.type === 'arbol' || n.type === 'frutal') && !this.gone.has(n.id));
    const free = (x, z) => !branches.some(n => (x - n.x) ** 2 + (z - n.z) ** 2 < .8) && !inCityRoadOrPlaza(x, z) && !inChurch(x, z, 1.1) && !inBank(x, z, 1.1) && height(x, z) > WATER + .15
      && GREEN.includes(biome(x, z)) && !blocked.some(([ox, oz]) => (x - ox) ** 2 + (z - oz) ** 2 < 9);
    const spots = [], flowers = [];
    const add = (x, z, i, boost = 1) => {
      if (!free(x, z)) return;
      const b = biome(x, z), wet = b === 'pantano' || height(x, z) < WATER + 1.2;
      const patch = noise(x / 9, z / 9), tall = hash(i, sx, 74) > .94;          // matas altas sueltas (plantas silvestres)
      const sc = (.45 + hash(i, sx, 73) * .5 + patch * .35) * boost * (wet ? 1.2 : 1) * (b === 'llanura' ? .85 : 1);
      spots.push([x, z, sc, tall ? sc * 1.5 : sc * (.8 + hash(i, sz, 75) * .4), .8 + noise(x / 4, z / 4) * .35, hash(i, sz, 76)]);
    };
    const grassCount = HD ? 2400 : 760;
    const treeTufts = HD ? 7 : 3;
    const flowerCount = HD ? 320 : 110;
    return {
      key, sector: s, sx, sz, trees, free, add, spots, flowers,
      grassTarget: this.mobileVegetationScale === null ? grassCount : Math.round(grassCount * this.mobileVegetationScale),
      tuftCount: this.mobileVegetationScale === null ? treeTufts : Math.max(1, Math.round(treeTufts * this.mobileVegetationScale)),
      flowerTarget: this.mobileVegetationScale === null ? flowerCount : Math.round(flowerCount * this.mobileVegetationScale),
      stage: 0, idx: 0,
    };
  }
  stepGrassJob(job, deadlineMs) {
    const { sx, sz, trees, free, add, spots, flowers } = job;
    const CHUNK = 120;
    if (job.stage === 0) {
      while (job.idx < job.grassTarget) {
        const end = Math.min(job.grassTarget, job.idx + CHUNK);
        for (let i = job.idx; i < end; i++) {
          const x = (sx + hash(i, sz * 31 + sx, 71)) * SECTOR, z = (sz + hash(sx * 17 + i, sz, 72)) * SECTOR;
          if (noise(x / 9, z / 9) + hash(i, sx + sz, 77) * .5 > .5) add(x, z, i);
        }
        job.idx = end;
        if (performance.now() >= deadlineMs) return null;
      }
      job.stage = 1; job.idx = 0;
    }
    if (job.stage === 1) {
      while (job.idx < trees.length) {
        const end = Math.min(trees.length, job.idx + 12);
        for (let k = job.idx; k < end; k++) {
          const n = trees[k];
          for (let j = 0; j < job.tuftCount; j++) {
            const a = hash(k, j, 78) * 6.28, r = .5 + hash(j, k, 79) * 2;
            add(n.x + Math.cos(a) * r, n.z + Math.sin(a) * r, k * 9 + j, 1.15);
          }
        }
        job.idx = end;
        if (performance.now() >= deadlineMs) return null;
      }
      job.stage = 2; job.idx = 0;
    }
    if (job.stage === 2) {
      while (job.idx < job.flowerTarget) {
        const end = Math.min(job.flowerTarget, job.idx + CHUNK);
        for (let i = job.idx; i < end; i++) {
          const x = (sx + hash(i, sx * 13 + sz, 81)) * SECTOR, z = (sz + hash(sz * 19 + i, sx, 82)) * SECTOR;
          if (noise(x / 6 + 40, z / 6) > .64 && biome(x, z) !== 'pantano' && free(x, z)) flowers.push([x, z, i]);
        }
        job.idx = end;
        if (performance.now() >= deadlineMs) return null;
      }
      job.stage = 3;
    }
    const group = new THREE.Group(), o = new THREE.Object3D(), c = new THREE.Color();
    const fill = (geo, material, list, place) => {
      if (!list.length) return;
      const inst = new THREE.InstancedMesh(geo, material, list.length);
      list.forEach((v, i) => { place(v); o.updateMatrix(); inst.setMatrixAt(i, o.matrix); inst.setColorAt(i, c); });
      inst.computeBoundingSphere(); inst.receiveShadow = HD; group.add(inst);
    };
    const t = tuft();
    fill(t.geo, t.mat, spots, ([x, z, w, h, light, warm]) => {
      o.position.set(x, height(x, z) - .07, z); o.rotation.y = x * 3; o.scale.set(w, h, w);
      c.setRGB(light * (.92 + warm * .2), light, light * (.85 + (1 - warm) * .2));
    });
    fill(flowerGeo(), this.flowerMat, flowers, ([x, z, i]) => {
      o.position.set(x, height(x, z) - .05, z); o.rotation.y = i; o.scale.setScalar(.7 + hash(i, sz, 83) * .6);
      c.set(FLOWERS[Math.floor(noise(x / 14, z / 14 + 9) * 9) % FLOWERS.length]);   // cada manchón, un color dominante
    });
    return group;
  }
  grass(sx, sz) {
    return this.stepGrassJob(this.createGrassJob(`${sx},${sz}`, { sx, sz }), Infinity);
  }
  setMobileVegetation(scale) {
    const next = Math.max(.25, Math.min(1, scale));
    if (this.mobileVegetationScale === next) return;
    this.mobileVegetationScale = next;
    for (const [key, sector] of this.sectors) if (sector.lod === 'near') this.grassJobs.set(key, this.createGrassJob(key, sector));
  }
  addObstacle(id, x, z, hx = 0, hz = 0) {
    if (this.obstacles.has(id)) return;
    this.obstacles.set(id, [x, z, hx, hz]); this.dirty.add(`${sectorOf(x)},${sectorOf(z)}`);
    this.refreshBranchesAt(x, z, hx, hz);
  }
  removeObstacle(id) {
    const p = this.obstacles.get(id);
    if (p) { this.obstacles.delete(id); this.dirty.add(`${sectorOf(p[0])},${sectorOf(p[1])}`); this.refreshBranchesAt(...p); }
  }
  refreshBranchesAt(x, z, hx, hz) {
    for (const sx of new Set([sectorOf(x - hx - 1), sectorOf(x + hx + 1)])) for (const sz of new Set([sectorOf(z - hz - 1), sectorOf(z + hz + 1)])) {
      if (sectorNodes(sx, sz).some(n => n.type === 'rama_seca' && underFootprint(n, x, z, hx, hz))) this.refreshResources(`${sx},${sz}`);
    }
  }
  refreshResources(key) {
    const s = this.sectors.get(key);
    if (!s?.res) return;
    this.scene.remove(s.res); s.res.children.forEach(c => c.dispose());
    s.res = this.resources(s.sx, s.sz, RES_BY_LOD[s.lod], s.lod); this.scene.add(s.res);
  }
  refreshGrass(key) {
    const s = this.sectors.get(key);
    if (!s || s.lod !== 'near') return;
    this.grassJobs.set(key, this.createGrassJob(key, s));
  }
  setClimate(cl) {
    sway.amp.value = .035 + .13 * Math.min(1, Math.max(cl.weather.storm ?? 0, (cl.weather.rain ?? 0) * .6));
    this.flowerMat.visible = (cl.seasonInfo.frost ?? 0) < .4 && (cl.weather.snow ?? 0) < .1;
  }
  disposeSector(s) {
    this.scene.remove(s.ground); s.ground.geometry.dispose();
    if (s.grass) { this.scene.remove(s.grass); s.grass.children.forEach(c => c.dispose()); s.grass = null; }
    if (s.res) { this.scene.remove(s.res); s.res.children.forEach(c => c.dispose()); s.res = null; }
  }
  // Crea como máximo 1 sector por cuadro y reparte la generación de pasto en chunks con presupuesto de tiempo
  update(x, z, t) {
    const cx = sectorOf(x), cz = sectorOf(z), want = new Set();
    let budget = 1;
    const R = this.radius;
    const order = [];
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) order.push([i, j]);
    order.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
    for (const [i, j] of order) {
      const sx = cx + i, sz = cz + j, key = `${sx},${sz}`, near = Math.max(Math.abs(i), Math.abs(j)) <= 1 || R < 2;
      const lod = near ? 'near' : Math.max(Math.abs(i), Math.abs(j)) <= 2 ? 'mid' : 'far';
      want.add(key);
      const cur = this.sectors.get(key);
      if (cur?.lod === lod || budget <= 0) continue;
      budget--;
      if (cur) this.disposeSector(cur);
      this.grassJobs.delete(key);
      const s = { lod, sx, sz, ground: this.terrain(sx, sz, RES_BY_LOD[lod]) };
      this.scene.add(s.ground);
      if (lod !== 'far') { s.res = this.resources(sx, sz, RES_BY_LOD[lod], lod); this.scene.add(s.res); }
      if (lod === 'near') this.grassJobs.set(key, this.createGrassJob(key, s));
      this.sectors.set(key, s);
    }
    for (const key of this.dirty) this.refreshGrass(key);
    this.dirty.clear();
    for (const [key, s] of this.sectors) if (!want.has(key)) { this.grassJobs.delete(key); this.disposeSector(s); this.sectors.delete(key); }
    // Avanzar la cola incremental de pasto dentro de un presupuesto estricto de tiempo por cuadro
    if (this.grassJobs.size) {
      const deadline = performance.now() + (budget > 0 ? 3.5 : 1.5);
      while (this.grassJobs.size && performance.now() < deadline) {
        const [nextKey, job] = this.grassJobs.entries().next().value;
        const cur = this.sectors.get(nextKey);
        if (!cur || cur !== job.sector || cur.lod !== 'near') {
          this.grassJobs.delete(nextKey);
          continue;
        }
        const group = this.stepGrassJob(job, deadline);
        if (!group) break;
        this.grassJobs.delete(nextKey);
        if (this.sectors.get(nextKey) === job.sector && cur.lod === 'near') {
          if (cur.grass) { this.scene.remove(cur.grass); cur.grass.children.forEach(c => c.dispose()); }
          cur.grass = group;
          this.scene.add(group);
        } else {
          group.children.forEach(c => c.dispose());
        }
      }
    }
    sway.time.value = t;
    this.water.position.set(Math.round(x / 6) * 6, 0, Math.round(z / 6) * 6);
    if (height(x, z) < 12 && t - this._lastWaterT >= 0.05) {
      this._lastWaterT = t;
      const p = this.water.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        p.setY(i, waveHeight(p.getX(i) + this.water.position.x, p.getZ(i) + this.water.position.z, t));
      }
      p.needsUpdate = true;
    }
    this.water.material.map?.offset.set((this.water.position.x / 6 + t * .04) % 1, (-this.water.position.z / 6) % 1);
  }
  setGone(id, gone) {
    if (gone === this.gone.has(id)) return;
    gone ? this.gone.add(id) : this.gone.delete(id);
    const [sx, sz] = id.split(',');
    this.refreshResources(`${sx},${sz}`);
    this.dirty.add(`${sx},${sz}`);
  }
}
