(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  const DEFAULT_COOLDOWNS_MS = {
    click: 55,
    prism: 85,
    periscope: 240,
    bump: 260,
    gravity: 350,
    splash: 380,
    overflow: 1100,
    alert: 500,
    complete: 800,
  };

  // Gentle D-major pentatonic frequencies for calm monsoon ambience
  const MONSOON_SCALE_HZ = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33];
  const MONSOON_PHRASE = [0, 3, 2, 4, 1, 3, 5, 2];

  function clamp01(value, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) {
      return fallback;
    }
    return Math.max(0, Math.min(1, num));
  }

  /**
   * Procedural Web Audio engine for calm monsoon music, continuous sluice water
   * flow, and cooldown-throttled game/UI sound effects (zero external files).
   */
  class SoundEffects {
    constructor() {
      this.enabled = true;
      this.musicVolume = 0.45;
      this.sfxVolume = 0.7;
      this.paused = false;

      this._ctx = null;
      this._masterGain = null;
      this._musicGain = null;
      this._sfxGain = null;
      this._rainGain = null;
      this._waterGain = null;
      this._waterFilter = null;
      this._noiseBuffer = null;

      this._musicActive = false;
      this._musicIntervalId = null;
      this._phraseStep = 0;
      this._waterRatio = 0;
      this._waterActive = false;
      this._documentHidden = false;
      this._lastCueMs = Object.create(null);
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      this._syncGains();
      if (!this.enabled) {
        this._stopMusicLoop();
      } else {
        this._syncMusicLoop();
      }
    }

    setMusicVolume(volume) {
      this.musicVolume = clamp01(volume, this.musicVolume);
      this._syncGains();
      this._syncMusicLoop();
    }

    setSfxVolume(volume) {
      this.sfxVolume = clamp01(volume, this.sfxVolume);
      this._syncGains();
    }

    setVolumes(options) {
      if (!options || typeof options !== 'object') {
        return;
      }
      if ('musicVolume' in options) {
        this.musicVolume = clamp01(options.musicVolume, this.musicVolume);
      }
      if ('sfxVolume' in options) {
        this.sfxVolume = clamp01(options.sfxVolume, this.sfxVolume);
      }
      this._syncGains();
      this._syncMusicLoop();
    }

    setPaused(paused) {
      this.paused = Boolean(paused);
      this._syncGains();
      if (this.paused) {
        this._stopMusicLoop();
      } else {
        this._syncMusicLoop();
      }
    }

    setDocumentHidden(hidden) {
      this._documentHidden = Boolean(hidden);
      this._syncGains();
      if (this._documentHidden) {
        this._stopMusicLoop();
      } else {
        this._syncMusicLoop();
      }
    }

    setMusicActive(active) {
      this._musicActive = Boolean(active);
      this._syncGains();
      if (this._musicActive) {
        this._syncMusicLoop();
      } else {
        this._stopMusicLoop();
      }
    }

    setWaterFlowLevel(ratio, active) {
      this._waterRatio = clamp01(ratio, 0);
      this._waterActive = Boolean(active);
      this._syncGains();
    }

    unlock() {
      const ctx = this._ensureContext();
      if (!ctx) {
        return;
      }
      if (ctx.state === 'suspended') {
        try {
          ctx.resume();
        } catch (_) {
          // Ignore autoplay restriction errors
        }
      }
      this._syncGains();
      this._syncMusicLoop();
    }

    playButtonClick() {
      if (!this._canPlaySfx('click')) {
        return;
      }
      const ctx = this._ensureContext();
      if (!ctx) {
        return;
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

      osc.connect(gain);
      gain.connect(this._sfxGain);
      osc.start(now);
      osc.stop(now + 0.06);
    }

    playPrismRotate() {
      if (!this._canPlaySfx('prism')) {
        return;
      }
      const ctx = this._ensureContext();
      if (!ctx) {
        return;
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(510, now + 0.09);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

      osc.connect(gain);
      gain.connect(this._sfxGain);
      osc.start(now);
      osc.stop(now + 0.12);
    }

    playPeriscopeActivate() {
      if (!this._canPlaySfx('periscope')) {
        return;
      }
      const ctx = this._ensureContext();
      if (!ctx) {
        return;
      }
      const now = ctx.currentTime;
      const notes = [523.25, 783.99];
      for (let i = 0; i < notes.length; i += 1) {
        const start = now + i * 0.055;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(notes[i], start);
        osc.frequency.exponentialRampToValueAtTime(notes[i] * 1.03, start + 0.16);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.09, start + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);

        osc.connect(gain);
        gain.connect(this._sfxGain);
        osc.start(start);
        osc.stop(start + 0.24);
      }
    }

    playSplash() {
      if (!this._canPlaySfx('splash') || this.paused) {
        return;
      }
      const ctx = this._ensureContext();
      if (!ctx || !this._noiseBuffer) {
        return;
      }
      const now = ctx.currentTime;

      const src = ctx.createBufferSource();
      src.buffer = this._noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(2.2, now);
      filter.frequency.setValueAtTime(950, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.18);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this._sfxGain);
      src.start(now, Math.random() * 1.2, 0.22);
    }

    playWaterOverflow() {
      if (!this._canPlaySfx('overflow') || this.paused) {
        return;
      }
      const ctx = this._ensureContext();
      if (!ctx || !this._noiseBuffer) {
        return;
      }
      const now = ctx.currentTime;

      const src = ctx.createBufferSource();
      src.buffer = this._noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(620, now);
      filter.frequency.exponentialRampToValueAtTime(280, now + 0.36);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.linearRampToValueAtTime(0.16, now + 0.04);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

      src.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this._sfxGain);
      src.start(now, 0.3, 0.44);

      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(145, now + 0.28);
      oscGain.gain.setValueAtTime(0.0001, now);
      oscGain.gain.linearRampToValueAtTime(0.08, now + 0.025);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

      osc.connect(oscGain);
      oscGain.connect(this._sfxGain);
      osc.start(now);
      osc.stop(now + 0.32);
    }

    playBlockedBump() {
      if (!this._canPlaySfx('bump')) {
        return;
      }
      const ctx = this._ensureContext();
      if (!ctx) {
        return;
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(78, now + 0.11);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.13, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

      osc.connect(gain);
      gain.connect(this._sfxGain);
      osc.start(now);
      osc.stop(now + 0.13);
    }

    playDetectionAlert() {
      if (!this._canPlaySfx('alert')) {
        return;
      }
      const ctx = this._ensureContext();
      if (!ctx) {
        return;
      }
      const now = ctx.currentTime;
      const notes = [440, 311.13];

      for (let i = 0; i < notes.length; i += 1) {
        const start = now + i * 0.11;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(notes[i], start);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1250, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.12, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this._sfxGain);
        osc.start(start);
        osc.stop(start + 0.24);
      }
    }

    playGravityShift() {
      if (!this._canPlaySfx('gravity')) {
        return;
      }
      const ctx = this._ensureContext();
      if (!ctx) {
        return;
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.16);
      osc.frequency.exponentialRampToValueAtTime(295, now + 0.34);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.045);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

      osc.connect(gain);
      gain.connect(this._sfxGain);
      osc.start(now);
      osc.stop(now + 0.38);
    }

    playLevelComplete() {
      if (!this._canPlaySfx('complete')) {
        return;
      }
      const ctx = this._ensureContext();
      if (!ctx) {
        return;
      }
      const now = ctx.currentTime;
      const notes = [392.0, 493.88, 587.33, 783.99];

      for (let i = 0; i < notes.length; i += 1) {
        const start = now + i * 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(notes[i], start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.12, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);

        osc.connect(gain);
        gain.connect(this._sfxGain);
        osc.start(start);
        osc.stop(start + 0.36);
      }
    }

    destroy() {
      this._stopMusicLoop();
      if (this._ctx) {
        try {
          this._ctx.close();
        } catch (_) {
          // Ignore close errors
        }
        this._ctx = null;
      }
    }

    _canPlaySfx(cueKey) {
      if (!this.enabled || this._documentHidden || this.sfxVolume <= 0.005) {
        return false;
      }
      const nowMs = global.performance ? global.performance.now() : Date.now();
      const cooldown = DEFAULT_COOLDOWNS_MS[cueKey] || 80;
      const last = this._lastCueMs[cueKey] || 0;
      if (nowMs - last < cooldown) {
        return false;
      }
      this._lastCueMs[cueKey] = nowMs;
      return true;
    }

    _syncGains() {
      if (!this._ctx || !this._masterGain || !this._musicGain || !this._sfxGain) {
        return;
      }
      const now = this._ctx.currentTime;
      const audible = this.enabled && !this._documentHidden;
      const activeMusic = audible && !this.paused && this._musicActive;
      const activeWater = audible && !this.paused && this._waterActive;

      const targetMaster = audible ? 1 : 0;
      const targetMusic = activeMusic ? this.musicVolume : 0;
      const targetSfx = audible ? this.sfxVolume : 0;
      const targetWater = activeWater ? 0.028 + this._waterRatio * 0.075 : 0;

      this._masterGain.gain.setTargetAtTime(targetMaster, now, 0.04);
      this._musicGain.gain.setTargetAtTime(targetMusic, now, 0.08);
      this._sfxGain.gain.setTargetAtTime(targetSfx, now, 0.03);
      if (this._waterGain) {
        this._waterGain.gain.setTargetAtTime(targetWater, now, 0.12);
      }
      if (this._waterFilter) {
        const cutoff = 320 + this._waterRatio * 340;
        this._waterFilter.frequency.setTargetAtTime(cutoff, now, 0.15);
      }
    }

    _syncMusicLoop() {
      const shouldRun =
        Boolean(this._ctx) &&
        this.enabled &&
        !this.paused &&
        !this._documentHidden &&
        this._musicActive &&
        this.musicVolume > 0.005;

      if (!shouldRun) {
        this._stopMusicLoop();
        return;
      }
      if (this._musicIntervalId !== null) {
        return;
      }
      this._playMonsoonPhraseNote();
      this._musicIntervalId = global.setInterval(() => {
        this._playMonsoonPhraseNote();
      }, 1150);
    }

    _stopMusicLoop() {
      if (this._musicIntervalId !== null) {
        global.clearInterval(this._musicIntervalId);
        this._musicIntervalId = null;
      }
    }

    _playMonsoonPhraseNote() {
      if (
        !this._ctx ||
        !this._musicGain ||
        this._ctx.state !== 'running' ||
        !this.enabled ||
        this.paused ||
        this._documentHidden ||
        !this._musicActive ||
        this.musicVolume <= 0.005
      ) {
        return;
      }

      const now = this._ctx.currentTime;
      const scaleIndex = MONSOON_PHRASE[this._phraseStep % MONSOON_PHRASE.length];
      const freq = MONSOON_SCALE_HZ[scaleIndex];

      // Warm bamboo-chime melody note
      const osc = this._ctx.createOscillator();
      const gain = this._ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.065, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);

      osc.connect(gain);
      gain.connect(this._musicGain);
      osc.start(now);
      osc.stop(now + 1.6);

      // Gentle low D3/A3 drone every 4 beats for calm monsoon warmth
      if (this._phraseStep % 4 === 0) {
        const pad = this._ctx.createOscillator();
        const padGain = this._ctx.createGain();
        const padFreq = this._phraseStep % 8 === 0 ? 146.83 : 220.0;
        pad.type = 'triangle';
        pad.frequency.setValueAtTime(padFreq, now);

        const filter = this._ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(420, now);

        padGain.gain.setValueAtTime(0.0001, now);
        padGain.gain.linearRampToValueAtTime(0.042, now + 0.55);
        padGain.gain.exponentialRampToValueAtTime(0.0001, now + 4.1);

        pad.connect(filter);
        filter.connect(padGain);
        padGain.connect(this._musicGain);
        pad.start(now);
        pad.stop(now + 4.2);
      }

      this._phraseStep += 1;
    }

    _ensureContext() {
      if (this._ctx) {
        return this._ctx;
      }
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) {
        return null;
      }
      try {
        const ctx = new AudioCtx();
        this._ctx = ctx;

        this._masterGain = ctx.createGain();
        this._masterGain.gain.setValueAtTime(this.enabled ? 1 : 0, ctx.currentTime);
        this._masterGain.connect(ctx.destination);

        this._musicGain = ctx.createGain();
        this._musicGain.gain.setValueAtTime(0, ctx.currentTime);
        this._musicGain.connect(this._masterGain);

        this._sfxGain = ctx.createGain();
        this._sfxGain.gain.setValueAtTime(this.sfxVolume, ctx.currentTime);
        this._sfxGain.connect(this._masterGain);

        this._setupNoiseBeds(ctx);
      } catch (_) {
        this._ctx = null;
      }
      return this._ctx;
    }

    _setupNoiseBeds(ctx) {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.floor(sampleRate * 3);
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);

      // Smooth pink-tinted noise so rain & water flow sound soft and never harsh
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.11;
      }
      this._noiseBuffer = buffer;

      // Soft monsoon rain loop routed into music bus
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = buffer;
      rainSrc.loop = true;

      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'lowpass';
      rainFilter.frequency.setValueAtTime(760, ctx.currentTime);

      this._rainGain = ctx.createGain();
      this._rainGain.gain.setValueAtTime(0.085, ctx.currentTime);

      rainSrc.connect(rainFilter);
      rainFilter.connect(this._rainGain);
      this._rainGain.connect(this._musicGain);
      rainSrc.start(0);

      // Gentle terrace sluice water stream routed into SFX bus
      const waterSrc = ctx.createBufferSource();
      waterSrc.buffer = buffer;
      waterSrc.loop = true;

      this._waterFilter = ctx.createBiquadFilter();
      this._waterFilter.type = 'bandpass';
      this._waterFilter.Q.setValueAtTime(1.25, ctx.currentTime);
      this._waterFilter.frequency.setValueAtTime(380, ctx.currentTime);

      this._waterGain = ctx.createGain();
      this._waterGain.gain.setValueAtTime(0, ctx.currentTime);

      waterSrc.connect(this._waterFilter);
      this._waterFilter.connect(this._waterGain);
      this._waterGain.connect(this._sfxGain);
      waterSrc.start(0);
    }
  }

  HillsidePaddy.SoundEffects = SoundEffects;
})(window);
