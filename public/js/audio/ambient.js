// Dynamic environmental soundscape:
// Adapts continuously to biome, village proximity, shoreline/river water, rain, thunderstorm + thunder,
// cold snow wind, daytime birdsong, night insects/owls, rustling foliage, and 3D campfires/furnaces.

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export class AmbientEngine {
  constructor(manager) {
    this.m = manager;
    this.beds = null;
    this.birdTimer = 1.8;
    this.cricketTimer = 1.0;
    this.thunderTimer = 6.0;
    this.rustleTimer = 2.5;
    this.fireTimer = 0.4;
    this.villageTimer = 3.5;
    this.t = 0;
  }

  _ensureBeds() {
    if (this.beds || !this.m.ready) return;
    try {
      const ctx = this.m.ctx;
      const bus = this.m.buses.ambient;
      const makeLoop = (buf, filterType, freq, Q = 1) => {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const flt = ctx.createBiquadFilter();
        flt.type = filterType;
        flt.frequency.value = freq;
        flt.Q.value = Q;
        const gain = ctx.createGain();
        gain.gain.value = 0.0001;
        src.connect(flt);
        flt.connect(gain);
        gain.connect(bus);
        src.start();
        return { src, flt, gain };
      };

      this.beds = {
        wind: makeLoop(this.m.pinkBuffer, 'bandpass', 320, 1.4),
        rain: makeLoop(this.m.noiseBuffer, 'bandpass', 1800, 0.65),
        water: makeLoop(this.m.pinkBuffer, 'lowpass', 620, 0.9),
        cold: makeLoop(this.m.pinkBuffer, 'bandpass', 720, 2.8),
        village: makeLoop(this.m.pinkBuffer, 'lowpass', 380, 0.7),
      };
    } catch {}
  }

  update(dt, env) {
    if (!this.m.ready || this.m.cfg.muted || this.m.cfg.volAmbient <= 0.005) return;
    this._ensureBeds();
    if (!this.beds) return;

    this.t += dt;
    const ctx = this.m.ctx;
    const now = ctx.currentTime;
    const {
      biome = 'llanura',
      weather = 'soleado',
      season = 'primavera',
      dayPhase = 'dia',   // 'dia' | 'atardecer' | 'noche' | 'madrugada'
      isNight = false,
      inVillage = false,
      waterProximity = 0, // 0..1
      firePos = null,     // nearest lit campfire / active furnace {x,y,z}
      inWater = false,
      inChurch = false,
    } = env;

    const outdoorScale = inChurch ? 0.22 : 1;
    if (inChurch) {
      this._churchIntTimer = (this._churchIntTimer ?? 0) - dt;
      if (this._churchIntTimer <= 0) {
        this._churchIntTimer = 5.4;
        this.m.playAsset('church_interior', { bus: 'ambient', gain: 0.36, pitchJitter: 0.01 });
      }
    }

    const isRain = weather === 'lluvia' || weather === 'tormenta';
    const isStorm = weather === 'tormenta';
    const isSnow = weather === 'nevada' || biome === 'nieve' || season === 'invierno';
    const isAutumn = season === 'otono';
    const isSpring = season === 'primavera';
    const isSummer = season === 'verano';
    const isForest = biome === 'bosque' || biome === 'pantano';
    const isHigh = biome === 'montana' || biome === 'nieve';

    // 1. Continuous wind bed with seasonal character (stronger in autumn/winter/storms)
    const gust = 0.78 + Math.sin(this.t * 0.42) * 0.22 + Math.sin(this.t * 1.17) * 0.10;
    const seasonWind = isAutumn ? 1.35 : isSnow ? 1.25 : isSummer ? 0.9 : 1.0;
    const windAmt = (isStorm ? 0.30 : isForest ? 0.16 : isHigh ? 0.22 : 0.11) * gust * seasonWind * outdoorScale;
    this.beds.wind.flt.frequency.setTargetAtTime((isForest ? 360 : 280) + gust * 180, now, 0.35);
    this.beds.wind.gain.gain.setTargetAtTime(clamp(windAmt, 0.0001, 0.45), now, 0.4);

    // 2. Rain & storm sheet
    const rainAmt = (isStorm ? 0.32 : isRain ? 0.18 : 0.0001) * outdoorScale;
    this.beds.rain.flt.frequency.setTargetAtTime(isStorm ? 2300 : 1650, now, 0.5);
    this.beds.rain.gain.gain.setTargetAtTime(rainAmt, now, 0.6);

    // 3. River / ocean shoreline lapping water
    const waterAmt = inWater ? 0.28 : waterProximity * 0.24;
    const wave = 0.8 + Math.sin(this.t * 0.9) * 0.2;
    this.beds.water.flt.frequency.setTargetAtTime((inWater ? 340 : 540) + wave * 180, now, 0.3);
    this.beds.water.gain.gain.setTargetAtTime(Math.max(0.0001, waterAmt * wave), now, 0.4);

    // 4. Cold whistling mountain / winter snow wind
    const coldAmt = (weather === 'nevada' ? 0.22 : isSnow ? 0.12 : 0.0001) * gust;
    this.beds.cold.flt.frequency.setTargetAtTime(620 + Math.sin(this.t * 0.55) * 260, now, 0.4);
    this.beds.cold.gain.gain.setTargetAtTime(Math.max(0.0001, coldAmt), now, 0.5);

    // 5. Soft medieval village warm ambience near Plaza
    this.beds.village.gain.gain.setTargetAtTime(inVillage && !isNight ? 0.09 : 0.0001, now, 0.7);

    // 6. Daytime birdsong (most active in spring/summer mornings, calmer at dusk & quiet in winter/night)
    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      const seasonRate = isSpring ? 0.8 : isSummer ? 0.95 : isAutumn ? 1.4 : 2.2;
      const duskSlow = dayPhase === 'atardecer' ? 1.6 : 1.0;
      this.birdTimer = ((isForest ? 2.4 : 4.0) + Math.random() * 4.0) * seasonRate * duskSlow;
      if (!isNight && dayPhase !== 'madrugada' && !isStorm && weather !== 'nevada' && biome !== 'cueva' && biome !== 'nieve') {
        this._chirpBird(isForest);
      }
    }

    // 7. Rustling tree leaves (especially lively in autumn wind & forests)
    this.rustleTimer -= dt;
    if (this.rustleTimer <= 0) {
      this.rustleTimer = (isAutumn ? 2.0 : 3.0) + Math.random() * 4.0;
      if ((isForest || biome === 'pradera' || isAutumn) && !isRain) this._rustleLeaves();
    }

    // 8. Night crickets, summer insects & owls
    this.cricketTimer -= dt;
    if (this.cricketTimer <= 0) {
      this.cricketTimer = (dayPhase === 'madrugada' ? 3.2 : 1.5) + Math.random() * 2.6;
      const activeInsects = (isNight || dayPhase === 'atardecer' || (isSummer && isForest)) && !isRain && !isSnow && biome !== 'cueva';
      if (activeInsects) {
        if ((isNight || dayPhase === 'madrugada') && Math.random() < 0.16 && isForest) this._owlHoot();
        else this._cricketChirp();
      }
    }

    // 9. Rolling storm thunder with automatic music ducking
    this.thunderTimer -= dt;
    if (this.thunderTimer <= 0) {
      this.thunderTimer = 9 + Math.random() * 14;
      if (isStorm) this._thunderCrack();
    }

    // 10. 3D crackling campfire / active smelting furnace nearby
    this.fireTimer -= dt;
    if (this.fireTimer <= 0) {
      this.fireTimer = 0.22 + Math.random() * 0.35;
      if (firePos && this.m.distanceTo(firePos) < 16) {
        this._fireCrackle(firePos);
      }
    }

    // 11. Subtle distant village wooden cart/bell/hearth ambiance
    this.villageTimer -= dt;
    if (this.villageTimer <= 0) {
      this.villageTimer = 9 + Math.random() * 12;
      if (inVillage && !isNight && Math.random() < 0.35) this._distantBell();
    }
  }

  _chirpBird(forest) {
    if (!this.m.canPlay('amb_bird', 700)) return;
    if (this.m.playAsset('ambient_bird', { bus: 'ambient', gain: 0.45 })) return;
    try {
      const ctx = this.m.ctx;
      const now = ctx.currentTime;
      const base = (forest ? 2400 : 2900) + Math.random() * 1300;
      const notes = 2 + Math.floor(Math.random() * 3);
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pan) { pan.pan.value = (Math.random() * 2 - 1) * 0.75; pan.connect(this.m.buses.ambient); }
      const out = pan ?? this.m.buses.ambient;
      for (let i = 0; i < notes; i++) {
        const t = now + i * (0.11 + Math.random() * 0.05);
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(base * (0.92 + Math.random() * 0.2), t);
        o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.25), t + 0.045);
        o.frequency.exponentialRampToValueAtTime(base * 0.88, t + 0.095);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.035, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.10);
        o.connect(g); g.connect(out);
        o.start(t); o.stop(t + 0.11);
      }
      this.m.trackVoice(0.6, () => { try { pan?.disconnect(); } catch {} });
    } catch {}
  }

  _rustleLeaves() {
    if (!this.m.canPlay('amb_leaves', 1200)) return;
    try {
      const ctx = this.m.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.m.pinkBuffer;
      const flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.value = 1400 + Math.random() * 700;
      flt.Q.value = 1.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.045, now + 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
      src.connect(flt); flt.connect(g); g.connect(this.m.buses.ambient);
      src.start(now); src.stop(now + 1.2);
      this.m.trackVoice(1.2);
    } catch {}
  }

  _cricketChirp() {
    if (!this.m.canPlay('amb_cricket', 600)) return;
    try {
      const ctx = this.m.ctx;
      const now = ctx.currentTime;
      const freq = 4100 + Math.random() * 650;
      for (let i = 0; i < 3; i++) {
        const t = now + i * 0.065;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.016, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
        o.connect(g); g.connect(this.m.buses.ambient);
        o.start(t); o.stop(t + 0.05);
      }
      this.m.trackVoice(0.3);
    } catch {}
  }

  _owlHoot() {
    if (!this.m.canPlay('amb_owl', 5000)) return;
    try {
      const ctx = this.m.ctx;
      const now = ctx.currentTime;
      for (const [off, dur, f0, f1] of [[0, 0.35, 390, 355], [0.55, 0.55, 370, 320]]) {
        const t = now + off;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(f0, t);
        o.frequency.linearRampToValueAtTime(f1, t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.045, t + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(this.m.buses.ambient);
        o.start(t); o.stop(t + dur + 0.03);
      }
      this.m.trackVoice(1.2);
    } catch {}
  }

  _thunderCrack() {
    if (!this.m.canPlay('amb_thunder', 4000)) return;
    this.m.duckMusic(0.35, 3.0);
    if (this.m.playAsset('ambient_thunder', { bus: 'ambient', gain: 0.9 })) return;
    try {
      const ctx = this.m.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.m.pinkBuffer;
      src.loop = true;
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(480, now);
      flt.frequency.exponentialRampToValueAtTime(75, now + 2.8);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.55, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.18, now + 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);
      src.connect(flt); flt.connect(g); g.connect(this.m.buses.ambient);
      src.start(now); src.stop(now + 3.3);
      this.m.trackVoice(3.3);
    } catch {}
  }

  _fireCrackle(pos) {
    if (!this.m.canPlay('amb_fire', 180, pos, 16)) return;
    try {
      const ctx = this.m.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.m.noiseBuffer;
      const flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.value = 1800 + Math.random() * 2400;
      flt.Q.value = 3.0;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.09 + Math.random() * 0.06, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.04 + Math.random() * 0.05);
      const { input, panner } = this.m.createTargetNode('ambient', pos, { refDistance: 2.2, maxDistance: 16 });
      src.connect(flt); flt.connect(g); g.connect(input);
      src.start(now); src.stop(now + 0.11);
      this.m.trackVoice(0.12, () => { try { panner?.disconnect(); } catch {} });
    } catch {}
  }

  _distantBell() {
    if (!this.m.canPlay('amb_bell', 7000)) return;
    try {
      const ctx = this.m.ctx;
      const now = ctx.currentTime;
      for (const [mult, vol] of [[1, 0.022], [2.01, 0.012], [2.98, 0.007]]) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = 262 * mult;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(vol, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
        o.connect(g); g.connect(this.m.buses.ambient);
        o.start(now); o.stop(now + 2.5);
      }
      this.m.trackVoice(2.5);
    } catch {}
  }
}
