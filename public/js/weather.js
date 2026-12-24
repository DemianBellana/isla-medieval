import * as THREE from 'three';
import { climate } from '/shared/season.js';
import { inCave } from '/shared/world.js';
import { applySeasonalVegetation } from './models.js';

const N = 1400, N_LEAVES = 320, BOX = 32, H = 18;

export function createWeather(scene) {
  const base = new Float32Array(N * 3).map(() => Math.random());
  const leafBase = new Float32Array(N_LEAVES * 3).map(() => Math.random());

  const flakes = new THREE.BufferGeometry(), drops = new THREE.BufferGeometry(), leaves = new THREE.BufferGeometry();
  flakes.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  drops.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
  leaves.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_LEAVES * 3), 3));

  const snowMat = new THREE.PointsMaterial({ color: '#ffffff', size: 0.13, transparent: true, opacity: 0.9, depthWrite: false });
  const rainMat = new THREE.LineBasicMaterial({ color: '#a9c4e0', transparent: true, opacity: 0.55, depthWrite: false });
  const leafMat = new THREE.PointsMaterial({ color: '#e69b38', size: 0.18, transparent: true, opacity: 0.85, depthWrite: false });

  const snow = new THREE.Points(flakes, snowMat);
  const rain = new THREE.LineSegments(drops, rainMat);
  const autumnLeaves = new THREE.Points(leaves, leafMat);
  snow.frustumCulled = rain.frustumCulled = autumnLeaves.frustumCulled = false;
  scene.add(snow, rain, autumnLeaves);

  const cTintCur = new THREE.Color(), cTintPrev = new THREE.Color(), cTintMix = new THREE.Color();
  const cSeasonCur = new THREE.Color(), cSeasonNxt = new THREE.Color();
  const cHemiCur = new THREE.Color(), cHemiNxt = new THREE.Color();
  let t = 0, flash = 0, nextLightning = 8, vegTick = 0;
  let particleScale = 1, maxParticleCount = N, maxLeafCount = N_LEAVES;

  const update = function update(dt, time, day, weatherState, p, sun, hemi, fog, background, sky, baseFogFar, groundMat, starsMat) {
    t += dt;
    const cl = climate(time, day, weatherState);
    const sInfo = cl.seasonInfo;
    const w = cl.weather;
    const cave = inCave(p.x, p.z);

    // 1. Vegetación y suelo progresivos según estación (actualizado suavemente cada 12 cuadros)
    if (++vegTick % 12 === 1) applySeasonalVegetation(sInfo, groundMat);

    // 2. Color de luz de rebote según estación (transición gradual)
    cHemiCur.set(sInfo.season.groundHemi).lerp(cHemiNxt.set(sInfo.nextSeason.groundHemi), sInfo.blend);
    hemi.groundColor.copy(cHemiCur);

    // 3. Relámpagos ocasionales durante tormentas
    if (w.storm > 0.35 && !cave) {
      nextLightning -= dt;
      if (nextLightning <= 0) {
        flash = 0.7 + Math.random() * 0.4;
        nextLightning = 7 + Math.random() * 14;
      }
    }
    if (flash > 0) flash = Math.max(0, flash - dt * 3.8);

    // 4. Atenuación solar y tintado atmosférico gradual (sin saltos bruscos)
    const sunBefore = sun.intensity;
    sun.intensity *= w.sunMult * sInfo.sunBoost;
    if (flash > 0) sun.intensity += flash * 2.2;

    const lightFactor = Math.min(1, Math.max(0.08, sunBefore / 2.2));
    // Tinte de clima (mezcla suave entre estado previo y actual)
    const hasPrevTint = !!w.prev.tint, hasCurTint = !!w.cur.tint;
    if (hasPrevTint || hasCurTint) {
      cTintPrev.set(w.prev.tint ?? '#9db6d0');
      cTintCur.set(w.cur.tint ?? '#9db6d0');
      cTintMix.copy(cTintPrev).lerp(cTintCur, w.transition);
      const k = (w.prev.tintK * (1 - w.transition) + w.cur.tintK * w.transition);
      if (k > 0.01) {
        const col = cTintMix.clone().multiplyScalar(0.14 + 0.86 * lightFactor);
        if (flash > 0) col.lerp(cSeasonCur.set('#dce8ff'), Math.min(0.65, flash * 0.6));
        for (const x of [fog.color, background, sky?.horizon.value, sky?.top.value]) x?.lerp(col, k);
      }
    }
    // Matiz sutil de estación en cielos despejados
    const clearFactor = Math.max(0, 1 - w.rain - w.snow - w.fogBoost);
    if (clearFactor > 0.05) {
      const sCol = sInfo.frost > 0.1 ? cSeasonCur.set('#dbe6f2')
        : sInfo.leafFall > 0.1 ? cSeasonCur.set('#d8a66e')
        : null;
      if (sCol) {
        const k = clearFactor * 0.22 * Math.max(sInfo.frost, sInfo.leafFall);
        const col = sCol.clone().multiplyScalar(0.16 + 0.84 * lightFactor);
        for (const x of [fog.color, background, sky?.horizon.value]) x?.lerp(col, k);
      }
    }

    // 5. Distancia de niebla dinámica (Niebla densa, lluvia, tormenta, nevada)
    if (baseFogFar) {
      const far = Math.max(24, baseFogFar * w.fogMult);
      fog.far = far;
      fog.near = Math.max(2.5, far * (0.14 - w.fogBoost * 0.10));
    }
    // Atenuar estrellas con nubes/tormenta/niebla
    if (starsMat) {
      const skyClear = Math.max(0.05, 1 - (w.cur.tintK * w.transition + w.prev.tintK * (1 - w.transition)) * 1.15);
      starsMat.opacity *= skyClear;
    }

    // 6. Partículas de lluvia/tormenta, nieve, y hojas de otoño / pétalos de primavera
    const showSnow = !cave && (w.snow > 0.04 || (w.storm > 0.2 && sInfo.frost > 0.6));
    const showRain = !cave && !showSnow && (w.rain > 0.04 || w.storm > 0.04);
    const showLeaves = !cave && !showRain && !showSnow && (sInfo.leafFall > 0.15 || sInfo.blossoms > 0.35);

    snow.visible = showSnow;
    rain.visible = showRain;
    autumnLeaves.visible = showLeaves;

    const wrap = (v, size) => ((v % size) + size) % size;
    if (showSnow) {
      const amt = Math.min(1, Math.max(w.snow, w.storm));
      snowMat.opacity = 0.2 + 0.72 * amt;
      const a = flakes.attributes.position.array;
      const count = Math.max(120, Math.floor(maxParticleCount * amt));
      const windX = w.storm > 0.2 ? 3.2 : 0.7;
      for (let i = 0; i < maxParticleCount; i++) {
        if (i >= count) { a[i * 3 + 1] = -999; continue; }
        const x = p.x + wrap(base[i * 3] * BOX - p.x + t * windX, BOX) - BOX / 2 + Math.sin(t * 1.4 + i) * 0.45;
        const y = p.y - 3 + wrap(base[i * 3 + 1] * H - t * (1.5 + w.storm * 1.8), H);
        const z = p.z + wrap(base[i * 3 + 2] * BOX - p.z, BOX) - BOX / 2;
        a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z;
      }
      flakes.attributes.position.needsUpdate = true;
    }
    if (showRain) {
      const amt = Math.min(1, Math.max(w.rain, w.storm));
      rainMat.opacity = 0.18 + 0.45 * amt;
      const a = drops.attributes.position.array;
      const count = Math.max(180, Math.floor(maxParticleCount * amt));
      const slant = 0.08 + w.storm * 0.28;
      const speed = 15 + w.storm * 6;
      for (let i = 0; i < maxParticleCount; i++) {
        if (i >= count) { a[i * 6 + 1] = a[i * 6 + 4] = -999; continue; }
        const x = p.x + wrap(base[i * 3] * BOX - p.x + t * slant * 8, BOX) - BOX / 2;
        const y = p.y - 3 + wrap(base[i * 3 + 1] * H - t * speed, H);
        const z = p.z + wrap(base[i * 3 + 2] * BOX - p.z, BOX) - BOX / 2;
        a[i * 6] = x; a[i * 6 + 1] = y; a[i * 6 + 2] = z;
        a[i * 6 + 3] = x - slant; a[i * 6 + 4] = y + 0.55; a[i * 6 + 5] = z;
      }
      drops.attributes.position.needsUpdate = true;
    }
    if (showLeaves) {
      const isAutumn = sInfo.leafFall >= sInfo.blossoms;
      leafMat.color.set(isAutumn ? '#e0892c' : '#ffd8e8');
      leafMat.size = isAutumn ? 0.19 : 0.12;
      leafMat.opacity = (isAutumn ? sInfo.leafFall : sInfo.blossoms * 0.55) * 0.85;
      const a = leaves.attributes.position.array;
      const count = Math.floor(maxLeafCount * (isAutumn ? sInfo.leafFall : sInfo.blossoms * 0.45));
      for (let i = 0; i < maxLeafCount; i++) {
        if (i >= count) { a[i * 3 + 1] = -999; continue; }
        const x = p.x + wrap(leafBase[i * 3] * BOX - p.x + t * 1.1, BOX) - BOX / 2 + Math.sin(t * 1.7 + i) * 0.9;
        const y = p.y - 2 + wrap(leafBase[i * 3 + 1] * H - t * 0.85, H);
        const z = p.z + wrap(leafBase[i * 3 + 2] * BOX - p.z + Math.cos(t + i) * 0.6, BOX) - BOX / 2;
        a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z;
      }
      leaves.attributes.position.needsUpdate = true;
    }

    return cl;
  };
  update.setMobileParticleScale = scale => {
    particleScale = Math.max(.25, Math.min(1, scale));
    maxParticleCount = Math.floor(N * particleScale);
    maxLeafCount = Math.floor(N_LEAVES * particleScale);
    flakes.setDrawRange(0, maxParticleCount);
    drops.setDrawRange(0, maxParticleCount * 2);
    leaves.setDrawRange(0, maxLeafCount);
  };
  return update;
}
