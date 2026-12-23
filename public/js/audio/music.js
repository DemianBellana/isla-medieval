// Medieval ambient music engine:
// 1) Automatically plays & crossfades real tracks dropped into /assets/audio/music/ (via manifest.json)
// 2) Seamlessly synthesizes an alternating medieval ensemble (wooden flute/recorder, plucked lute,
//    bowed fiddle drone & soft frame drum) across 4 modal themes when no audio files are present yet.

const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);

// 4 authentic medieval themes in Dorian & Aeolian modes (never jarring, slow open-world pacing)
const THEMES = [
  {
    name: 'pradera',
    bpm: 74,
    drone: [50, 57], // D3 + A3 medieval fifth drone
    lute: [
      [50, 57, 62, 65], [48, 55, 60, 64], [53, 57, 60, 65], [50, 57, 62, 64],
      [48, 55, 60, 62], [50, 57, 62, 65], [55, 62, 65, 69], [50, 57, 62, 65],
    ],
    flute: [
      [0, 69, 2], [2, 72, 1.5], [3.5, 74, 2.5], [7, 72, 1],
      [8, 69, 2], [10, 67, 2], [12, 69, 3.5],
      [16, 74, 2], [18, 76, 1.5], [19.5, 74, 1.5], [21, 72, 2],
      [24, 69, 2], [26, 65, 2], [28, 62, 3.8],
    ],
    drum: [0, 3, 4, 6, 8, 11, 12, 14, 16, 19, 20, 22, 24, 27, 28, 30],
    bars: 32,
  },
  {
    name: 'bosque',
    bpm: 66,
    drone: [45, 52], // A2 + E3
    lute: [
      [45, 52, 57, 60], [43, 50, 55, 59], [48, 55, 60, 64], [45, 52, 57, 60],
      [50, 57, 62, 65], [48, 55, 60, 64], [43, 50, 55, 57], [45, 52, 57, 60],
    ],
    flute: [
      [0, 69, 3], [3, 71, 1], [4, 72, 2.5], [7, 69, 1],
      [8, 67, 2.5], [11, 64, 1.5], [12, 69, 3.5],
      [16, 72, 2], [18, 74, 2], [20, 76, 3], [23, 74, 1],
      [24, 72, 2], [26, 69, 2], [28, 69, 3.8],
    ],
    drum: [0, 4, 8, 12, 16, 20, 24, 28],
    bars: 32,
  },
  {
    name: 'aldea',
    bpm: 84,
    drone: [55, 62], // G3 + D4 lively tavern/village fifth
    lute: [
      [55, 62, 67, 71], [53, 60, 65, 69], [55, 62, 67, 70], [50, 57, 62, 65],
      [55, 62, 67, 71], [53, 60, 65, 69], [50, 57, 62, 66], [55, 62, 67, 71],
    ],
    flute: [
      [0, 74, 1.5], [1.5, 76, 0.5], [2, 79, 2], [4, 77, 1.5], [5.5, 74, 2],
      [8, 72, 1.5], [9.5, 74, 0.5], [10, 76, 2], [12, 74, 3.5],
      [16, 79, 1.5], [17.5, 77, 0.5], [18, 76, 1.5], [19.5, 74, 2],
      [22, 72, 2], [24, 74, 2], [26, 71, 1.5], [28, 67, 3.5],
    ],
    drum: [0, 2, 3, 4, 6, 8, 10, 11, 12, 14, 16, 18, 19, 20, 22, 24, 26, 28, 30],
    bars: 32,
  },
  {
    name: 'noche',
    bpm: 56,
    drone: [45, 52],
    lute: [
      [45, 52, 57, 60], [50, 57, 60, 64], [48, 55, 60, 62], [45, 52, 57, 60],
      [43, 50, 55, 57], [45, 52, 57, 60], [41, 48, 53, 57], [45, 52, 57, 60],
    ],
    flute: [
      [2, 64, 3.5], [6, 67, 2], [8, 69, 4],
      [14, 67, 2], [16, 64, 3], [20, 62, 3.5], [24, 60, 3], [28, 57, 3.8],
    ],
    drum: [],
    bars: 32,
  },
];

export class MedievalMusic {
  constructor(manager) {
    this.m = manager;
    this.active = false;
    this.mode = 'none'; // 'file' | 'synth'
    this.fileSource = null;
    this.fileGain = null;
    this.currentUrl = null;
    this.currentFileMood = null;
    this.trackIdx = -1;

    // Procedural medieval scheduler state
    this.themeIdx = 0;
    this.beat = 0;
    this.nextBeatTime = 0;
    this.phraseCount = 0;
    this.pauseUntil = 0;
    this.droneNodes = null;
    this.mood = 'pradera';
  }

  start() {
    this.active = true;
  }

  stop() {
    this.active = false;
    this._stopFile();
    this._stopDrone();
  }

  setMood({ inVillage, isNight, inForest, inMountain, inCombat, inDanger, inChurch }) {
    this.mood = inCombat ? 'combat' : inChurch ? 'church' : isNight ? 'night' : inMountain ? 'mountain' : (inForest || inDanger) ? 'forest' : inVillage ? 'exploration' : 'exploration';
  }

  update(dt) {
    if (!this.active || !this.m.ready || this.m.cfg.muted || this.m.cfg.volMusic <= 0.005) {
      if (this.droneNodes && (this.m.cfg.muted || this.m.cfg.volMusic <= 0.005)) this._stopDrone();
      return;
    }

    // Wait briefly until manifest.json resolves so real medieval tracks play immediately without a synth blip
    if (!this.m.manifestReady) return;

    // Prefer real audio tracks from manifest.json (seamless mood crossfade!)
    const byMood = this.m.manifest.musicByMood?.[this.mood];
    const tracks = (Array.isArray(byMood) && byMood.length) ? byMood : this.m.manifest.music;
    if (tracks && tracks.length > 0) {
      this._stopDrone();
      this.mode = 'file';
      const moodChanged = this.fileSource && this.currentFileMood !== this.mood && (
        this.mood === 'combat' || this.currentFileMood === 'combat' || this.mood === 'night' || this.currentFileMood === 'night' || this.mood === 'church' || this.currentFileMood === 'church'
      );
      if (!this.fileSource || moodChanged) this._playNextFile(tracks, this.mood);
      return;
    }

    // Procedural medieval music engine (gapless modal ensemble with smooth breath pauses)
    this.mode = 'synth';
    const ctx = this.m.ctx;
    const now = ctx.currentTime;

    if (this.pauseUntil > now) return;

    if (this.nextBeatTime < now - 0.5) {
      this._pickThemeForMood();
      this.beat = 0;
      this.nextBeatTime = now + 0.12;
      this._startDrone(THEMES[this.themeIdx]);
    }

    const theme = THEMES[this.themeIdx];
    const beatDur = 60 / theme.bpm;
    const lookAhead = 0.25;

    while (this.nextBeatTime < now + lookAhead) {
      this._scheduleBeat(theme, this.beat, this.nextBeatTime, beatDur);
      this.beat += 0.5; // half-beat grid for natural medieval ornament timing
      this.nextBeatTime += beatDur * 0.5;

      if (this.beat >= theme.bars) {
        this.beat = 0;
        this.phraseCount++;
        if (this.phraseCount >= 2) {
          this.phraseCount = 0;
          this._stopDrone();
          // Gentle 5–9 second atmospheric breath between themes so world ambience shines
          this.pauseUntil = this.nextBeatTime + 5 + Math.random() * 4;
          this._pickThemeForMood(true);
          this.nextBeatTime = this.pauseUntil;
          break;
        }
      }
    }
  }

  _pickThemeForMood(rotate = false) {
    const moodIdx = THEMES.findIndex(t => t.name === this.mood);
    if (!rotate && moodIdx >= 0) {
      this.themeIdx = moodIdx;
      return;
    }
    // Alternate between mood theme and a complementary theme to avoid monotony
    if (moodIdx >= 0 && this.themeIdx !== moodIdx) {
      this.themeIdx = moodIdx;
    } else {
      this.themeIdx = (this.themeIdx + 1 + Math.floor(Math.random() * (THEMES.length - 1))) % THEMES.length;
    }
  }

  async _playNextFile(tracks, mood = 'exploration') {
    if (this._loadingFile) return;
    this._loadingFile = true;
    try {
      let next = Math.floor(Math.random() * tracks.length);
      if (tracks.length > 1 && next === this.trackIdx) next = (next + 1) % tracks.length;
      this.trackIdx = next;
      const entry = tracks[next];
      const url = entry.startsWith('/') ? entry : `/assets/audio/${entry}`;
      if (url === this.currentUrl && this.fileSource) return;
      const buf = await this.m.loadBuffer(url);
      if (!buf || !this.active || !this.m.ready) return;

      const ctx = this.m.ctx;
      const now = ctx.currentTime;
      const fadeSec = mood === 'combat' ? 1.0 : 2.2;

      // Crossfade out previous track cleanly without abrupt cut
      if (this.fileSource && this.fileGain) {
        const oldSrc = this.fileSource, oldGain = this.fileGain;
        try {
          oldGain.gain.cancelScheduledValues(now);
          oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), now);
          oldGain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
          setTimeout(() => { try { oldSrc.stop(); oldSrc.disconnect(); oldGain.disconnect(); } catch {} }, (fadeSec + 0.15) * 1000);
        } catch {}
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = tracks.length === 1;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.85, now + fadeSec);
      if (!src.loop && buf.duration > 6) {
        gain.gain.setValueAtTime(0.85, now + buf.duration - 2.6);
        gain.gain.linearRampToValueAtTime(0.0001, now + buf.duration - 0.05);
      }
      src.connect(gain);
      gain.connect(this.m.buses.music);
      src.onended = () => {
        if (this.fileSource === src) {
          this.fileSource = null;
          this.fileGain = null;
          this.currentUrl = null;
        }
      };
      src.start(now);
      this.fileSource = src;
      this.fileGain = gain;
      this.currentUrl = url;
      this.currentFileMood = mood;
    } finally {
      this._loadingFile = false;
    }
  }

  _stopFile() {
    try {
      this.fileSource?.stop();
      this.fileSource?.disconnect();
      this.fileGain?.disconnect();
    } catch {}
    this.fileSource = null;
    this.fileGain = null;
  }

  // Bowed medieval fiddle / hurdy-gurdy soft fifth drone
  _startDrone(theme) {
    this._stopDrone();
    if (!this.m.ready || !theme.drone?.length) return;
    try {
      const ctx = this.m.ctx;
      const now = ctx.currentTime;
      const bus = this.m.buses.music;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.055, now + 3.2);
      filter.connect(g);
      g.connect(bus);

      const oscs = theme.drone.map((m, i) => {
        const o = ctx.createOscillator();
        o.type = i === 0 ? 'sawtooth' : 'triangle';
        o.frequency.value = midiHz(m);
        o.detune.value = i === 0 ? -4 : 5;
        o.connect(filter);
        o.start(now);
        return o;
      });
      this.droneNodes = { oscs, filter, g };
    } catch {}
  }

  _stopDrone() {
    if (!this.droneNodes) return;
    const { oscs, filter, g } = this.droneNodes;
    this.droneNodes = null;
    try {
      const now = this.m.ctx?.currentTime ?? 0;
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(0.0001, now, 0.4);
      setTimeout(() => {
        for (const o of oscs) try { o.stop(); o.disconnect(); } catch {}
        try { filter.disconnect(); g.disconnect(); } catch {}
      }, 1500);
    } catch {}
  }

  _scheduleBeat(theme, beat, time, beatDur) {
    // 1. Plucked medieval lute arpeggio (every full beat)
    if (Math.abs(beat - Math.round(beat)) < 0.01) {
      const bInt = Math.round(beat);
      const chord = theme.lute[Math.floor(bInt / 4) % theme.lute.length];
      const note = chord[bInt % chord.length];
      this._playLute(midiHz(note), time, beatDur * 1.45, bInt % 4 === 0 ? 0.13 : 0.085);
      // Warm harmonic fifth pluck on bar start
      if (bInt % 4 === 0) this._playLute(midiHz(chord[0] - 12), time, beatDur * 2.2, 0.10);
    }

    // 2. Wooden medieval flute / recorder melody (on second phrase or lightly on first)
    for (const [bPos, midi, lenBeats] of theme.flute) {
      if (Math.abs(beat - bPos) < 0.01) {
        if (this.phraseCount === 0 && Math.random() < 0.18) continue;
        this._playFlute(midiHz(midi), time, lenBeats * beatDur * 0.92, 0.095);
      }
    }

    // 3. Soft frame drum / bodhrán pulse (skipped in quiet night theme)
    if (theme.drum.length && this.phraseCount === 1) {
      for (const dPos of theme.drum) {
        if (Math.abs(beat - dPos) < 0.01) {
          this._playDrum(time, dPos % 4 === 0 ? 0.12 : 0.06, dPos % 4 === 0 ? 96 : 148);
        }
      }
    }
  }

  _playLute(freq, time, dur, vol) {
    try {
      const ctx = this.m.ctx;
      const o = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      const flt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = 'triangle';
      o2.type = 'sawtooth';
      o.frequency.setValueAtTime(freq, time);
      o2.frequency.setValueAtTime(freq * 2, time);
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(freq * 4.2, time);
      flt.frequency.exponentialRampToValueAtTime(Math.max(240, freq * 1.25), time + dur);
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(vol, time + 0.009);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      const g2 = ctx.createGain();
      g2.gain.value = 0.22;
      o.connect(flt);
      o2.connect(g2); g2.connect(flt);
      flt.connect(g);
      g.connect(this.m.buses.music);
      o.start(time); o2.start(time);
      o.stop(time + dur + 0.04); o2.stop(time + dur + 0.04);
    } catch {}
  }

  _playFlute(freq, time, dur, vol) {
    try {
      const ctx = this.m.ctx;
      const o = ctx.createOscillator();
      const vib = ctx.createOscillator();
      const vibG = ctx.createGain();
      const flt = ctx.createBiquadFilter();
      const g = ctx.createGain();

      o.type = 'sine';
      o.frequency.setValueAtTime(freq * 0.992, time);
      o.frequency.linearRampToValueAtTime(freq, time + 0.06);
      vib.frequency.value = 4.8;
      vibG.gain.value = freq * 0.0065;
      vib.connect(vibG); vibG.connect(o.frequency);

      // Gentle breathy air tone mixed into the wooden flute
      const air = ctx.createBufferSource();
      air.buffer = this.m.pinkBuffer;
      const airFlt = ctx.createBiquadFilter();
      airFlt.type = 'bandpass';
      airFlt.frequency.value = freq * 1.5;
      airFlt.Q.value = 4.5;
      const airG = ctx.createGain();
      airG.gain.value = vol * 0.28;
      air.connect(airFlt); airFlt.connect(airG); airG.connect(g);

      flt.type = 'lowpass';
      flt.frequency.value = freq * 2.8;
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(vol, time + 0.11);
      g.gain.setValueAtTime(vol * 0.88, Math.max(time + 0.12, time + dur - 0.16));
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      o.connect(flt); flt.connect(g); g.connect(this.m.buses.music);
      o.start(time); vib.start(time); air.start(time);
      o.stop(time + dur + 0.05); vib.stop(time + dur + 0.05); air.stop(time + dur + 0.05);
    } catch {}
  }

  _playDrum(time, vol, pitch) {
    try {
      const ctx = this.m.ctx;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(pitch * 1.35, time);
      o.frequency.exponentialRampToValueAtTime(pitch * 0.62, time + 0.16);
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(vol, time + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.26);
      o.connect(g); g.connect(this.m.buses.music);
      o.start(time); o.stop(time + 0.28);
    } catch {}
  }
}
