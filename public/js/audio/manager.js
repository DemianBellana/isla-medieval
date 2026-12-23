// Central Web Audio API manager: 5 volume buses, mute, 3D spatialization, polyphony & cooldown
// limiting, automatic music ducking, and hybrid real-asset + procedural fallback with zero 404 spam.
import { syncAudioListener, createSpatialPanner } from './positional.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const AUDIO_DEFAULTS = {
  volMaster: 0.85,
  volMusic: 0.45,
  volSfx: 0.80,
  volAmbient: 0.65,
  volCombat: 0.85,
  muted: 0,
};

export class AudioManager {
  constructor(cfg = {}) {
    this.ctx = null;
    this.unlocked = false;
    this.cfg = { ...AUDIO_DEFAULTS, ...cfg };
    this.buses = {};
    this.musicDuck = null;
    this.compressor = null;
    this.noiseBuffer = null;
    this.pinkBuffer = null;

    // Polyphony & anti-spam guards
    this.maxVoices = 24;
    this.activeVoices = 0;
    this.cooldowns = new Map();
    this.lastVariant = new Map();

    // Real audio asset manifest & decoded AudioBuffer cache
    this.manifest = { music: [], musicByMood: {}, ambient: {}, sfx: {} };
    this.buffers = new Map();
    this.loading = new Map();
    this.manifestLoaded = false;
    this.manifestReady = false;
    this.analyser = null;
    this._analyserBuf = null;
    this.playedLog = [];

    // Listener tracking (3D spatial audio)
    this.listenerPos = { x: 0, y: 0, z: 0 };
    this._duckUntil = 0;
    this._duckLevel = 1;
  }

  ensureContext() {
    if (this.ctx) return this.ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      this.ctx = ctx;

      // Master dynamics compressor prevents clipping during intense battles or storms
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.006;
      comp.release.value = 0.18;

      const master = ctx.createGain();
      const music = ctx.createGain();
      const musicDuck = ctx.createGain();
      const sfx = ctx.createGain();
      const ambient = ctx.createGain();
      const combat = ctx.createGain();

      music.connect(musicDuck);
      musicDuck.connect(master);
      sfx.connect(master);
      ambient.connect(master);
      combat.connect(master);
      master.connect(comp);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      comp.connect(analyser);
      analyser.connect(ctx.destination);

      this.compressor = comp;
      this.analyser = analyser;
      this._analyserBuf = new Uint8Array(analyser.fftSize);
      this.musicDuck = musicDuck;
      this.buses = { master, music, sfx, ambient, combat };

      this._buildNoiseBuffers(ctx);
      this.applyConfig(this.cfg);
      this._loadManifest();
      return ctx;
    } catch {
      return null;
    }
  }

  unlock() {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return false;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      this.unlocked = ctx.state === 'running';
      return true;
    } catch {
      return false;
    }
  }

  get ready() {
    return !!(this.ctx && this.ctx.state === 'running');
  }

  applyConfig(partial = {}) {
    Object.assign(this.cfg, partial);
    if (!this.ctx || !this.buses.master) return;
    try {
      const now = this.ctx.currentTime;
      const muted = !!this.cfg.muted;
      const setG = (node, val, instant = false) => {
        if (!node) return;
        const v = clamp(Number(val ?? 0), 0, 1);
        node.gain.cancelScheduledValues(now);
        if (instant || v === 0) node.gain.setValueAtTime(v, now);
        else node.gain.setTargetAtTime(v, now, 0.03);
      };
      setG(this.buses.master, muted ? 0 : this.cfg.volMaster, muted);
      setG(this.buses.music, this.cfg.volMusic);
      setG(this.buses.sfx, this.cfg.volSfx);
      setG(this.buses.ambient, this.cfg.volAmbient);
      setG(this.buses.combat, this.cfg.volCombat);
    } catch {}
  }

  // Smoothly lower music volume when important gameplay/combat/thunder events happen
  duckMusic(amount = 0.42, holdSec = 2.4) {
    if (!this.ctx || !this.musicDuck) return;
    try {
      const now = this.ctx.currentTime;
      const target = clamp(amount, 0.15, 1);
      this._duckLevel = Math.min(this._duckLevel, target);
      this._duckUntil = Math.max(this._duckUntil, now + holdSec);
      this.musicDuck.gain.setTargetAtTime(this._duckLevel, now, 0.08);
    } catch {}
  }

  updateListener(camera) {
    if (!this.ctx || !camera) return;
    try {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      // Release music ducking smoothly after hold window expires
      if (this._duckUntil > 0 && now >= this._duckUntil) {
        this._duckUntil = 0;
        this._duckLevel = 1;
        this.musicDuck?.gain.setTargetAtTime(1, now, 0.45);
      }
      syncAudioListener(ctx, camera, this.listenerPos);
    } catch {}
  }

  getAudioLevel() {
    if (!this.analyser || !this._analyserBuf) return 0;
    try {
      this.analyser.getByteTimeDomainData(this._analyserBuf);
      let sum = 0;
      for (let i = 0; i < this._analyserBuf.length; i++) {
        const v = (this._analyserBuf[i] - 128) / 128;
        sum += v * v;
      }
      return Math.sqrt(sum / this._analyserBuf.length);
    } catch { return 0; }
  }

  // Distance helper from current camera/listener
  distanceTo(pos) {
    if (!pos) return 0;
    const dx = (pos.x ?? 0) - this.listenerPos.x;
    const dy = (pos.y ?? this.listenerPos.y) - this.listenerPos.y;
    const dz = (pos.z ?? 0) - this.listenerPos.z;
    return Math.hypot(dx, dy, dz);
  }

  // Cooldown & polyphony guard (prevents sound flooding & protects FPS)
  canPlay(id, cooldownMs = 60, pos = null, maxDist = 42) {
    if (!this.ready || this.cfg.muted) return false;
    if (this.activeVoices >= this.maxVoices) return false;
    if (pos && this.distanceTo(pos) > maxDist) return false;
    const now = performance.now();
    const prev = this.cooldowns.get(id) ?? 0;
    if (now - prev < cooldownMs) return false;
    this.cooldowns.set(id, now);
    return true;
  }

  // Create a 3D spatial PannerNode (or direct bus connection for 2D local sounds)
  createTargetNode(busName = 'sfx', pos = null, opts = {}) {
    const bus = this.buses[busName] ?? this.buses.sfx;
    return createSpatialPanner(this.ctx, bus, pos, opts);
  }

  trackVoice(durationSec, onCleanup = null) {
    this.activeVoices++;
    const ms = Math.max(40, Math.min(12000, Math.ceil((durationSec + 0.08) * 1000)));
    setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      if (onCleanup) try { onCleanup(); } catch {}
    }, ms);
  }

  // Pick a random variant without repeating the exact previous one
  pickVariant(key, list) {
    if (!Array.isArray(list) || !list.length) return null;
    if (list.length === 1) return list[0];
    const prev = this.lastVariant.get(key);
    let idx = Math.floor(Math.random() * list.length);
    if (idx === prev) idx = (idx + 1) % list.length;
    this.lastVariant.set(key, idx);
    return list[idx];
  }

  async _loadManifest() {
    if (this.manifestLoaded) return;
    this.manifestLoaded = true;
    try {
      const res = await fetch('/assets/audio/manifest.json', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data && typeof data === 'object') {
        this.manifest = {
          music: Array.isArray(data.music) ? data.music : [],
          musicByMood: data.musicByMood && typeof data.musicByMood === 'object' ? data.musicByMood : {},
          ambient: data.ambient && typeof data.ambient === 'object' ? data.ambient : {},
          sfx: data.sfx && typeof data.sfx === 'object' ? data.sfx : {},
        };
        // Preload core high-frequency SFX variants lazily in background (never blocks startup)
        const warm = ['step_pasto', 'step_tierra', 'step_piedra', 'mine_rock', 'mine_ore', 'chop_wood', 'sword_swing', 'axe_swing', 'hit_flesh', 'hit_shield_metal', 'hit_shield_wood', 'hit_armor', 'chest_open'];
        for (const k of warm) {
          const e = this.manifest.sfx[k];
          for (const f of (Array.isArray(e) ? e : e ? [e] : [])) {
            this.loadBuffer(f.startsWith('/') ? f : `/assets/audio/${f}`);
          }
        }
      }
    } catch {} finally {
      this.manifestReady = true;
    }
  }

  async loadBuffer(url) {
    if (!url || !this.ctx) return null;
    if (this.buffers.has(url)) return this.buffers.get(url);
    if (this.loading.has(url)) return this.loading.get(url);
    const p = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const buf = await this.ctx.decodeAudioData(arr);
        this.buffers.set(url, buf);
        return buf;
      } catch {
        return null;
      } finally {
        this.loading.delete(url);
      }
    })();
    this.loading.set(url, p);
    return p;
  }

  // Try playing a registered real audio file from manifest.json; returns true if played.
  playAsset(id, { bus = 'sfx', pos = null, gain = 1, pitchJitter = 0.06, refDistance = 3.2, maxDistance = 42 } = {}) {
    const entry = this.manifest.sfx?.[id];
    if (!entry) return false;
    const files = Array.isArray(entry) ? entry : [entry];
    const chosen = this.pickVariant(id, files);
    if (!chosen) return false;
    const toUrl = f => (f.startsWith('/') ? f : `/assets/audio/${f}`);
    const url = toUrl(chosen);
    let buf = this.buffers.get(url);
    if (!buf) {
      this.loadBuffer(url);
      // If another variant of this same SFX is already decoded, play it immediately instead of waiting
      const readyAlt = files.map(toUrl).find(u => this.buffers.has(u));
      if (readyAlt) buf = this.buffers.get(readyAlt);
      else return false;
    }
    try {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitchJitter;

      const g = ctx.createGain();
      g.gain.value = clamp(gain, 0, 2);

      const { input, panner } = this.createTargetNode(bus, pos, { refDistance, maxDistance });
      src.connect(g);
      g.connect(input);
      src.start();
      this.playedLog.push(id);
      if (this.playedLog.length > 40) this.playedLog.shift();
      this.trackVoice(buf.duration / src.playbackRate.value, () => {
        try { src.disconnect(); g.disconnect(); panner?.disconnect(); } catch {}
      });
      return true;
    } catch {
      return false;
    }
  }

  _buildNoiseBuffers(ctx) {
    const len = ctx.sampleRate * 2;
    const white = ctx.createBuffer(1, len, ctx.sampleRate);
    const wData = white.getChannelData(0);
    for (let i = 0; i < len; i++) wData[i] = Math.random() * 2 - 1;
    this.noiseBuffer = white;

    // Pink noise (warmer natural texture for wind, rain, water & wood impacts)
    const pink = ctx.createBuffer(1, len, ctx.sampleRate);
    const pData = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pData[i] = clamp((b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.055, -1, 1);
      b6 = w * 0.115926;
    }
    this.pinkBuffer = pink;
  }
}
