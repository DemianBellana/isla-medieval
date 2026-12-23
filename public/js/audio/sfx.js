// Material-aware, randomized 3D/2D Sound Effects library for Isla Primitiva.
// Every sound checks manifest.json for real audio files first (zero 404s) and seamlessly falls back
// to multi-layered Web Audio synthesis with natural pitch/timbre variation.

const jit = (amt = 0.08) => 1 + (Math.random() * 2 - 1) * amt;

export class SoundEffects {
  constructor(manager) {
    this.m = manager;
  }

  // ---------- Low-level synthesis primitives ----------
  _noiseBurst({ bus = 'sfx', pos = null, dur = 0.12, gain = 0.3, filterType = 'bandpass', freq = 1000, freqEnd = null, Q = 1.5, pink = false, attack = 0.004, refDistance = 3.2, maxDistance = 38 } = {}) {
    try {
      const ctx = this.m.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = pink ? this.m.pinkBuffer : this.m.noiseBuffer;
      const flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.setValueAtTime(freq * jit(0.08), now);
      if (freqEnd != null) flt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd * jit(0.08)), now + dur);
      flt.Q.value = Q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gain, now + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      const { input, panner } = this.m.createTargetNode(bus, pos, { refDistance, maxDistance });
      src.connect(flt); flt.connect(g); g.connect(input);
      src.start(now, Math.random() * 0.8);
      src.stop(now + dur + 0.03);
      this.m.trackVoice(dur, () => { try { panner?.disconnect(); } catch {} });
    } catch {}
  }

  _tone({ bus = 'sfx', pos = null, type = 'sine', f0 = 300, f1 = null, dur = 0.16, gain = 0.22, attack = 0.005, delay = 0, refDistance = 3.2, maxDistance = 38 } = {}) {
    try {
      const ctx = this.m.ctx;
      const t = ctx.currentTime + delay;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      const s0 = f0 * jit(0.05);
      o.frequency.setValueAtTime(s0, t);
      if (f1 != null) o.frequency.exponentialRampToValueAtTime(Math.max(25, f1 * jit(0.05)), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const { input, panner } = this.m.createTargetNode(bus, pos, { refDistance, maxDistance });
      o.connect(g); g.connect(input);
      o.start(t); o.stop(t + dur + 0.03);
      this.m.trackVoice(dur + delay, () => { try { panner?.disconnect(); } catch {} });
    } catch {}
  }

  _metalClang({ bus = 'combat', pos = null, base = 820, dur = 0.34, gain = 0.24, modes = [1, 1.54, 2.31, 3.42] } = {}) {
    const j = jit(0.06);
    modes.forEach((m, i) => {
      this._tone({
        bus, pos, type: i === 0 ? 'triangle' : 'sine',
        f0: base * m * j, f1: base * m * j * 0.96,
        dur: dur * (1 - i * 0.14), gain: gain / (i + 1.15), attack: 0.002,
      });
    });
    this._noiseBurst({ bus, pos, dur: 0.045, gain: gain * 0.85, filterType: 'highpass', freq: 2600, Q: 1.2, attack: 0.002 });
  }

  // ================= 1. WEAPONS & COMBAT =================
  swordDraw(pos = null) {
    if (!this.m.canPlay('sword_draw', 120, pos)) return;
    if (this.m.playAsset('sword_draw', { bus: 'combat', pos, gain: 0.85 })) return;
    this._noiseBurst({ bus: 'combat', pos, dur: 0.28, gain: 0.22, filterType: 'bandpass', freq: 1800, freqEnd: 4600, Q: 5.5, attack: 0.02 });
    this._tone({ bus: 'combat', pos, type: 'sine', f0: 2150, f1: 3100, dur: 0.26, gain: 0.075, attack: 0.025 });
  }

  swordSheathe(pos = null) {
    if (!this.m.canPlay('sword_sheathe', 120, pos)) return;
    if (this.m.playAsset('sword_sheathe', { bus: 'combat', pos, gain: 0.8 })) return;
    this._noiseBurst({ bus: 'combat', pos, dur: 0.20, gain: 0.18, filterType: 'bandpass', freq: 3400, freqEnd: 1100, Q: 4.5, attack: 0.01 });
    this._tone({ bus: 'combat', pos, type: 'triangle', f0: 240, f1: 110, dur: 0.08, gain: 0.15, delay: 0.15 });
  }

  weaponSwing(weapon = 'unarmed', pos = null) {
    if (!this.m.canPlay('swing_' + weapon, 110, pos)) return;
    const isSword = weapon?.includes('espada');
    const isAxe = weapon?.startsWith('hacha');
    const isSpear = weapon?.includes('lanza');
    const isHammer = weapon?.startsWith('martillo') || weapon?.includes('maza');
    const isKnife = weapon?.startsWith('cuchillo');
    const assetId = isSword ? 'sword_swing' : isAxe ? 'axe_swing' : isSpear ? 'spear_thrust' : isHammer ? 'hammer_swing' : isKnife ? 'knife_slash' : 'punch_whoosh';
    if (this.m.playAsset(assetId, { bus: 'combat', pos, gain: 0.85 })) return;

    if (isSword) {
      this._noiseBurst({ bus: 'combat', pos, dur: 0.20, gain: 0.28, filterType: 'bandpass', freq: 1900, freqEnd: 520, Q: 2.2, attack: 0.02 });
      this._tone({ bus: 'combat', pos, type: 'sine', f0: 980, f1: 340, dur: 0.16, gain: 0.06, attack: 0.015 });
    } else if (isAxe || isHammer) {
      this._noiseBurst({ bus: 'combat', pos, dur: 0.26, gain: 0.34, filterType: 'bandpass', freq: 680, freqEnd: 220, Q: 1.6, pink: true, attack: 0.03 });
      this._tone({ bus: 'combat', pos, type: 'sine', f0: 190, f1: 75, dur: 0.22, gain: 0.14, attack: 0.02 });
    } else if (isSpear) {
      this._noiseBurst({ bus: 'combat', pos, dur: 0.16, gain: 0.26, filterType: 'bandpass', freq: 2400, freqEnd: 880, Q: 2.8, attack: 0.012 });
    } else if (isKnife) {
      this._noiseBurst({ bus: 'combat', pos, dur: 0.11, gain: 0.22, filterType: 'bandpass', freq: 3200, freqEnd: 1400, Q: 2.6, attack: 0.008 });
    } else {
      this._noiseBurst({ bus: 'combat', pos, dur: 0.13, gain: 0.20, filterType: 'bandpass', freq: 520, freqEnd: 180, Q: 1.4, pink: true, attack: 0.015 });
    }
  }

  combatImpact(material = 'flesh', pos = null) {
    if (!this.m.canPlay('impact_' + material, 75, pos)) return;
    this.m.duckMusic(0.55, 1.8);
    if (this.m.playAsset('hit_' + material, { bus: 'combat', pos, gain: 0.9 })) return;

    if (material === 'sword_clash') {
      this._metalClang({ bus: 'combat', pos, base: 1120, dur: 0.44, gain: 0.30, modes: [1, 1.47, 2.26, 3.18] });
    } else if (material === 'armor' || material === 'shield_metal') {
      this._metalClang({ bus: 'combat', pos, base: material === 'shield_metal' ? 680 : 540, dur: 0.36, gain: 0.32, modes: [1, 1.62, 2.41, 3.05] });
      this._tone({ bus: 'combat', pos, type: 'sine', f0: 150, f1: 58, dur: 0.14, gain: 0.24 });
    } else if (material === 'shield_wood' || material === 'wood') {
      this._tone({ bus: 'combat', pos, type: 'triangle', f0: 210, f1: 72, dur: 0.15, gain: 0.34, attack: 0.002 });
      this._noiseBurst({ bus: 'combat', pos, dur: 0.11, gain: 0.28, filterType: 'bandpass', freq: 820, freqEnd: 280, Q: 1.8, pink: true });
    } else if (material === 'stone') {
      this._noiseBurst({ bus: 'combat', pos, dur: 0.09, gain: 0.30, filterType: 'highpass', freq: 1700, Q: 1.4 });
      this._tone({ bus: 'combat', pos, type: 'triangle', f0: 360, f1: 120, dur: 0.11, gain: 0.24 });
    } else {
      // Flesh / body hit
      this._tone({ bus: 'combat', pos, type: 'sine', f0: 145, f1: 52, dur: 0.13, gain: 0.30, attack: 0.002 });
      this._noiseBurst({ bus: 'combat', pos, dur: 0.09, gain: 0.22, filterType: 'lowpass', freq: 950, pink: true });
    }
  }

  shieldBlock(shieldItem = '', pos = null) {
    const isMetal = shieldItem && (shieldItem.includes('hierro') || shieldItem.includes('aspis') || shieldItem.includes('bronce'));
    this.combatImpact(isMetal ? 'shield_metal' : 'shield_wood', pos);
  }

  bowDraw(pos = null) {
    if (!this.m.canPlay('bow_draw_sfx', 240, pos)) return;
    if (!this.m.playAsset('bow_draw', { bus: 'combat', pos, gain: 0.65 })) {
      // Tensión progresiva de madera y cuerda trenzada
      this._noiseBurst({ bus: 'combat', pos, dur: 0.24, gain: 0.11, filterType: 'bandpass', freq: 620, freqEnd: 1180, Q: 4.0, pink: true });
      this._tone({ bus: 'combat', pos, type: 'triangle', f0: 120, f1: 185, dur: 0.22, gain: 0.10 });
    }
  }

  bowRelease(pos = null) {
    if (!this.m.canPlay('bow_release_sfx', 140, pos)) return;
    if (!this.m.playAsset('bow_release', { bus: 'combat', pos, gain: 0.8 })) {
      // Chasquido seco de cuerda soltada + silbido de flecha cortando el aire
      this._tone({ bus: 'combat', pos, type: 'triangle', f0: 245, f1: 108, dur: 0.16, gain: 0.26 });
      this._noiseBurst({ bus: 'combat', pos, dur: 0.18, gain: 0.21, filterType: 'bandpass', freq: 3000, freqEnd: 920, Q: 3.2, attack: 0.01 });
    }
  }

  bowShot(pos = null, hitMat = null) {
    this.bowRelease(pos);
    if (hitMat) {
      setTimeout(() => this.combatImpact(hitMat, pos), 210);
    }
  }

  // ================= 2. TOOLS, GATHERING & CRAFTING =================
  mineHit(nodeType = 'roca', pos = null) {
    if (!this.m.canPlay('mine_' + nodeType, 120, pos)) return;
    const isOre = ['hierro', 'cobre', 'plata', 'oro'].includes(nodeType);
    if (this.m.playAsset(isOre ? 'mine_ore' : 'mine_rock', { bus: 'sfx', pos, gain: 0.9 })) return;
    this._noiseBurst({ bus: 'sfx', pos, dur: 0.11, gain: 0.30, filterType: 'bandpass', freq: 2100, freqEnd: 650, Q: 1.5 });
    this._tone({ bus: 'sfx', pos, type: 'triangle', f0: isOre ? 1480 : 420, f1: isOre ? 1320 : 140, dur: isOre ? 0.32 : 0.12, gain: isOre ? 0.22 : 0.24 });
    if (isOre) {
      const pitch = nodeType === 'oro' ? 1980 : nodeType === 'plata' ? 2250 : 1580;
      this._metalClang({ bus: 'sfx', pos, base: pitch, dur: 0.36, gain: 0.18, modes: [1, 1.58, 2.38] });
    }
  }

  chopTree(pos = null) {
    if (!this.m.canPlay('chop_tree', 120, pos)) return;
    if (this.m.playAsset('chop_wood', { bus: 'sfx', pos, gain: 0.9 })) return;
    this._tone({ bus: 'sfx', pos, type: 'triangle', f0: 210, f1: 74, dur: 0.14, gain: 0.35, attack: 0.002 });
    this._noiseBurst({ bus: 'sfx', pos, dur: 0.12, gain: 0.30, filterType: 'bandpass', freq: 920, freqEnd: 320, Q: 1.7, pink: true });
    this._noiseBurst({ bus: 'sfx', pos, dur: 0.20, gain: 0.08, filterType: 'bandpass', freq: 1850, Q: 1.4, pink: true, attack: 0.04 });
  }

  buildPlace(mat = 'madera', pos = null) {
    if (!this.m.canPlay('build_place', 120, pos)) return;
    if (this.m.playAsset('build_' + mat, { bus: 'sfx', pos, gain: 0.85 })) return;
    if (mat === 'piedra' || mat === 'hierro') {
      this._tone({ bus: 'sfx', pos, type: 'triangle', f0: 150, f1: 58, dur: 0.18, gain: 0.32 });
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.14, gain: 0.26, filterType: 'bandpass', freq: 1100, freqEnd: 340, Q: 1.4 });
    } else {
      // Heavy timber thump + double hammer tap
      this._tone({ bus: 'sfx', pos, type: 'triangle', f0: 195, f1: 75, dur: 0.14, gain: 0.30 });
      this._tone({ bus: 'sfx', pos, type: 'triangle', f0: 340, f1: 120, dur: 0.09, gain: 0.22, delay: 0.12 });
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.09, gain: 0.20, filterType: 'bandpass', freq: 1200, pink: true });
    }
  }

  craftSound(kind = 'wood', pos = null) {
    if (!this.m.canPlay('craft_' + kind, 140, pos)) return;
    if (this.m.playAsset('craft_' + kind, { bus: 'sfx', pos, gain: 0.85 })) return;
    if (kind === 'forge' || kind === 'anvil') {
      this._metalClang({ bus: 'sfx', pos, base: 1080, dur: 0.45, gain: 0.26, modes: [1, 1.52, 2.46, 3.6] });
      setTimeout(() => this._metalClang({ bus: 'sfx', pos, base: 1140, dur: 0.38, gain: 0.20, modes: [1, 1.52, 2.46] }), 170);
    } else if (kind === 'smelt') {
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.45, gain: 0.24, filterType: 'bandpass', freq: 620, freqEnd: 1450, Q: 1.5, pink: true, attack: 0.06 });
    } else {
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.16, gain: 0.20, filterType: 'bandpass', freq: 1350, freqEnd: 780, Q: 2.0, pink: true });
      this._tone({ bus: 'sfx', pos, type: 'triangle', f0: 290, f1: 140, dur: 0.11, gain: 0.18, delay: 0.07 });
    }
  }

  farmSound(op = 'plant', pos = null) {
    if (!this.m.canPlay('farm_' + op, 140, pos)) return;
    if (this.m.playAsset('farm_' + op, { bus: 'sfx', pos, gain: 0.8 })) return;
    if (op === 'water') {
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.34, gain: 0.20, filterType: 'bandpass', freq: 1100, freqEnd: 2200, Q: 2.2, pink: true, attack: 0.04 });
    } else {
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.18, gain: 0.22, filterType: 'bandpass', freq: 760, freqEnd: 320, Q: 1.5, pink: true });
    }
  }

  fishingSound(phase = 'cast', pos = null) {
    if (!this.m.canPlay('fish_' + phase, 120, pos)) return;
    if (this.m.playAsset('fish_' + phase, { bus: 'sfx', pos, gain: 0.85 })) return;
    if (phase === 'cast') {
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.18, gain: 0.18, filterType: 'bandpass', freq: 2400, freqEnd: 950, Q: 3.0 });
      setTimeout(() => this._noiseBurst({ bus: 'sfx', pos, dur: 0.22, gain: 0.22, filterType: 'bandpass', freq: 950, freqEnd: 380, Q: 1.4, pink: true }), 180);
    } else if (phase === 'bite') {
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.26, gain: 0.28, filterType: 'bandpass', freq: 1200, freqEnd: 460, Q: 1.6, pink: true });
      this._tone({ bus: 'sfx', pos, type: 'sine', f0: 540, f1: 860, dur: 0.14, gain: 0.14 });
    } else if (phase === 'reel') {
      this._tone({ bus: 'sfx', pos, type: 'square', f0: 820, f1: 620, dur: 0.04, gain: 0.08 });
    } else if (phase === 'catch') {
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.24, gain: 0.26, filterType: 'bandpass', freq: 1400, freqEnd: 480, Q: 1.3, pink: true });
      this._tone({ bus: 'sfx', pos, type: 'sine', f0: 523, f1: 784, dur: 0.22, gain: 0.14, delay: 0.06 });
    }
  }

  chestOpen(pos = null) {
    if (!this.m.canPlay('chest_open', 180, pos)) return;
    if (this.m.playAsset('chest_open', { bus: 'sfx', pos, gain: 0.85 })) return;
    this._tone({ bus: 'sfx', pos, type: 'sawtooth', f0: 170, f1: 310, dur: 0.22, gain: 0.14 });
    this._noiseBurst({ bus: 'sfx', pos, dur: 0.14, gain: 0.16, filterType: 'bandpass', freq: 720, Q: 1.6, pink: true });
  }

  doorOpen(pos = null) {
    if (!this.m.canPlay('door_open', 180, pos)) return;
    if (this.m.playAsset('door_open', { bus: 'sfx', pos, gain: 0.85 })) return;
    this._tone({ bus: 'sfx', pos, type: 'sawtooth', f0: 145, f1: 235, dur: 0.28, gain: 0.15 });
  }

  // ================= 3. CHARACTERS =================
  footstep(surface = 'pasto', running = false, pos = null) {
    if (!this.m.canPlay('step_' + (pos ? 'r' : 'me'), running ? 190 : 280, pos, 22)) return;
    if (this.m.playAsset('step_' + surface, { bus: 'sfx', pos, gain: running ? 0.52 : 0.36, pitchJitter: 0.12 })) return;
    const g = (running ? 0.18 : 0.11) * (pos ? 0.85 : 1);
    if (surface === 'madera') {
      this._tone({ bus: 'sfx', pos, type: 'triangle', f0: 165, f1: 82, dur: 0.085, gain: g * 1.15, attack: 0.002 });
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.06, gain: g * 0.7, filterType: 'bandpass', freq: 720, Q: 2.2, pink: true });
    } else if (surface === 'piedra') {
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.055, gain: g * 1.1, filterType: 'highpass', freq: 1850, Q: 1.3 });
      this._tone({ bus: 'sfx', pos, type: 'triangle', f0: 290, f1: 110, dur: 0.06, gain: g * 0.7 });
    } else if (surface === 'nieve') {
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.12, gain: g * 1.15, filterType: 'bandpass', freq: 2400, freqEnd: 1150, Q: 1.5 });
    } else if (surface === 'agua') {
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.18, gain: g * 1.35, filterType: 'bandpass', freq: 1050, freqEnd: 420, Q: 1.3, pink: true });
    } else if (surface === 'tierra') {
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.085, gain: g * 1.0, filterType: 'bandpass', freq: 620, freqEnd: 280, Q: 1.4, pink: true });
    } else {
      // Pasto
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.095, gain: g * 0.9, filterType: 'bandpass', freq: 1250, freqEnd: 520, Q: 1.5, pink: true });
    }
  }

  jump(pos = null) {
    if (!this.m.canPlay('jump', 220, pos)) return;
    if (this.m.playAsset('jump', { bus: 'sfx', pos, gain: 0.65 })) return;
    this._noiseBurst({ bus: 'sfx', pos, dur: 0.10, gain: 0.13, filterType: 'bandpass', freq: 480, freqEnd: 920, Q: 1.4, pink: true });
  }

  land(surface = 'pasto', hard = false, pos = null) {
    if (!this.m.canPlay('land', 180, pos)) return;
    this.footstep(surface, true, pos);
    this._tone({ bus: 'sfx', pos, type: 'sine', f0: hard ? 115 : 95, f1: 42, dur: hard ? 0.16 : 0.10, gain: hard ? 0.24 : 0.13 });
  }

  breath(exhausted = false) {
    if (!this.m.canPlay('breath', exhausted ? 1500 : 3200)) return;
    this._noiseBurst({ bus: 'sfx', dur: exhausted ? 0.42 : 0.55, gain: exhausted ? 0.09 : 0.035, filterType: 'bandpass', freq: exhausted ? 880 : 620, freqEnd: 420, Q: 2.4, pink: true, attack: 0.10 });
  }

  eat() {
    if (!this.m.canPlay('eat', 260)) return;
    if (this.m.playAsset('eat', { bus: 'sfx', gain: 0.8 })) return;
    for (let i = 0; i < 3; i++) {
      setTimeout(() => this._noiseBurst({ bus: 'sfx', dur: 0.08, gain: 0.16, filterType: 'bandpass', freq: 1400 + i * 240, Q: 2.0 }), i * 115);
    }
  }

  drink() {
    if (!this.m.canPlay('drink', 260)) return;
    if (this.m.playAsset('drink', { bus: 'sfx', gain: 0.8 })) return;
    for (let i = 0; i < 3; i++) {
      this._tone({ bus: 'sfx', type: 'sine', f0: 280 + i * 45, f1: 460 + i * 50, dur: 0.085, gain: 0.13, delay: i * 0.12 });
    }
  }

  hurt(pos = null) {
    if (!this.m.canPlay('hurt', 160, pos)) return;
    this.m.duckMusic(0.45, 2.2);
    if (this.m.playAsset('hurt', { bus: 'combat', pos, gain: 0.9 })) return;
    this._tone({ bus: 'combat', pos, type: 'sawtooth', f0: 175, f1: 95, dur: 0.18, gain: 0.16 });
    this._noiseBurst({ bus: 'combat', pos, dur: 0.12, gain: 0.24, filterType: 'lowpass', freq: 720, pink: true });
  }

  death() {
    if (!this.m.canPlay('death', 600)) return;
    this.m.duckMusic(0.22, 4.5);
    if (this.m.playAsset('death', { bus: 'combat', gain: 0.95 })) return;
    this._tone({ bus: 'combat', type: 'triangle', f0: 160, f1: 54, dur: 0.65, gain: 0.26 });
    this._tone({ bus: 'combat', type: 'sine', f0: 120, f1: 42, dur: 0.85, gain: 0.22, delay: 0.12 });
  }

  equipSound(slot = 'chest', itemId = '', unequip = false) {
    if (!this.m.canPlay('equip_' + slot, 90)) return;
    if (slot === 'mainHand' && itemId?.includes('espada')) return unequip ? this.swordSheathe() : this.swordDraw();
    if (slot === 'offHand' || itemId?.includes('escudo') || itemId === 'aspis' || itemId === 'pelta') {
      if (this.m.playAsset('shield_equip', { bus: 'sfx', gain: 0.8 })) return;
      const metal = itemId?.includes('hierro') || itemId === 'aspis';
      return metal
        ? this._metalClang({ bus: 'sfx', base: 560, dur: 0.24, gain: 0.18, modes: [1, 1.55, 2.3] })
        : this._tone({ bus: 'sfx', type: 'triangle', f0: 210, f1: 115, dur: 0.13, gain: 0.22 });
    }
    const isMetal = itemId?.includes('hierro') || itemId?.includes('bronce') || itemId?.includes('corintio') || itemId?.includes('coraza') || itemId?.includes('acero');
    if (this.m.playAsset(isMetal ? 'equip_metal' : 'equip_cloth', { bus: 'sfx', gain: 0.8 })) return;
    if (isMetal) {
      this._metalClang({ bus: 'sfx', base: unequip ? 620 : 760, dur: 0.26, gain: 0.17, modes: [1, 1.48, 2.15] });
    } else {
      this._noiseBurst({ bus: 'sfx', dur: 0.17, gain: 0.16, filterType: 'bandpass', freq: unequip ? 900 : 1250, freqEnd: 520, Q: 1.5, pink: true });
    }
  }

  // ================= 4. ANIMALS (3D SPATIAL) =================
  animalVoice(species, pos, reaction = 'idle') {
    if (!this.m.canPlay('ani_' + species, 1400, pos, 32)) return;
    const assetKey = reaction === 'hurt' ? `animal_${species}_hurt` : `animal_${species}`;
    if (this.m.playAsset(assetKey, { bus: 'sfx', pos, gain: 0.78, refDistance: 3.5, maxDistance: 32 })) return;

    const g = reaction === 'alert' || reaction === 'hurt' ? 0.22 : 0.14;
    if (species === 'vaca') {
      this._tone({ bus: 'sfx', pos, type: 'sawtooth', f0: 128, f1: 96, dur: 0.75, gain: g * 0.75, attack: 0.08 });
      this._tone({ bus: 'sfx', pos, type: 'triangle', f0: 192, f1: 144, dur: 0.72, gain: g * 0.5, attack: 0.09 });
    } else if (species === 'caballo') {
      this._tone({ bus: 'sfx', pos, type: 'sawtooth', f0: 520, f1: 290, dur: 0.48, gain: g * 0.75, attack: 0.03 });
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.28, gain: g * 0.5, filterType: 'bandpass', freq: 1400, freqEnd: 650, Q: 3.2, pink: true });
    } else if (species === 'gallina') {
      for (let i = 0; i < 3; i++) {
        this._tone({ bus: 'sfx', pos, type: 'triangle', f0: 660 + i * 75, f1: 420, dur: 0.09, gain: g * 0.85, delay: i * 0.11 });
      }
    } else if (species === 'mono') {
      for (let i = 0; i < 4; i++) this._tone({ bus: 'sfx', pos, type: 'triangle', f0: 430 + i * 90, f1: 720 + i * 90, dur: 0.1, gain: g * 0.7, delay: i * 0.13 });
    } else if (species === 'oveja' || species === 'cabra') {
      const f = species === 'cabra' ? 320 : 245;
      for (let i = 0; i < 4; i++) {
        this._tone({ bus: 'sfx', pos, type: 'sawtooth', f0: f * (i % 2 ? 1.07 : 0.96), f1: f * 0.9, dur: 0.11, gain: g * 0.55, delay: i * 0.095 });
      }
    } else if (species === 'cerdo' || species === 'jabali') {
      for (let i = 0; i < 2; i++) {
        this._tone({ bus: 'sfx', pos, type: 'sawtooth', f0: species === 'jabali' ? 115 : 155, f1: 88, dur: 0.16, gain: g * 0.75, delay: i * 0.18 });
      }
    } else if (species === 'lobo' || species === 'perro') {
      const howl = species === 'lobo' && reaction === 'idle';
      this._tone({ bus: 'sfx', pos, type: 'triangle', f0: howl ? 340 : 210, f1: howl ? 490 : 120, dur: howl ? 1.15 : 0.22, gain: g * 0.85, attack: howl ? 0.14 : 0.01 });
    } else if (species === 'oso') {
      this._tone({ bus: 'sfx', pos, type: 'sawtooth', f0: 88, f1: 58, dur: 0.65, gain: g * 0.95, attack: 0.05 });
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.45, gain: g * 0.65, filterType: 'lowpass', freq: 340, pink: true });
    } else {
      // Ciervo / conejo soft rustle or squeak
      this._noiseBurst({ bus: 'sfx', pos, dur: 0.14, gain: g * 0.6, filterType: 'bandpass', freq: 1650, Q: 2.0, pink: true });
    }
  }

  hoofStep(pos = null, gallop = false) {
    if (!this.m.canPlay('hoof_' + (pos ? 'r' : 'me'), gallop ? 140 : 230, pos, 28)) return;
    this._tone({ bus: 'sfx', pos, type: 'triangle', f0: 210, f1: 88, dur: 0.07, gain: gallop ? 0.20 : 0.13, attack: 0.002 });
    this._noiseBurst({ bus: 'sfx', pos, dur: 0.055, gain: gallop ? 0.15 : 0.09, filterType: 'bandpass', freq: 950, Q: 2.0, pink: true });
  }

  animalStep(species, pos) {
    if (!this.m.canPlay('astep_' + species, 420, pos, 18)) return;
    if (species === 'caballo' || species === 'vaca' || species === 'ciervo') return this.hoofStep(pos, false);
    this._noiseBurst({ bus: 'sfx', pos, dur: 0.08, gain: 0.09, filterType: 'bandpass', freq: 900, Q: 1.4, pink: true, refDistance: 2.2, maxDistance: 18 });
  }

  animalBreath(species, pos) {
    if (!this.m.canPlay('abreath_' + species, 2400, pos, 10)) return;
    const deep = species === 'oso' || species === 'vaca' || species === 'caballo';
    this._noiseBurst({ bus: 'sfx', pos, dur: deep ? 0.55 : 0.32, gain: deep ? 0.08 : 0.05, filterType: 'bandpass', freq: deep ? 340 : 620, freqEnd: 240, Q: 2.0, pink: true, attack: 0.10, refDistance: 2.0, maxDistance: 10 });
  }

  animalDeath(species, pos) {
    if (!this.m.canPlay('adeath_' + species, 400, pos, 32)) return;
    this.animalVoice(species, pos, 'hurt');
    this._tone({ bus: 'sfx', pos, type: 'triangle', f0: 150, f1: 58, dur: 0.42, gain: 0.18, delay: 0.08 });
  }

  // ================= 5. UI & PROGRESSION =================
  goldChime(positive = true) {
    if (!this.m.canPlay('gold_chime', 140)) return;
    if (this.m.playAsset('ui_gold', { bus: 'sfx', gain: 0.75 })) return;
    this._tone({ bus: 'sfx', type: 'sine', f0: positive ? 1318 : 880, f1: positive ? 1568 : 660, dur: 0.14, gain: 0.11 });
    this._tone({ bus: 'sfx', type: 'sine', f0: positive ? 1975 : 740, dur: 0.18, gain: 0.09, delay: 0.065 });
  }

  levelUpFanfare() {
    if (!this.m.canPlay('level_up', 800)) return;
    this.m.duckMusic(0.32, 3.2);
    if (this.m.playAsset('ui_levelup', { bus: 'sfx', gain: 0.9 })) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._tone({ bus: 'sfx', type: 'triangle', f0: f, dur: 0.35 + i * 0.08, gain: 0.16, delay: i * 0.11 });
    });
  }
}
