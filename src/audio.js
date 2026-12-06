(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  /**
   * Lightweight procedural Web Audio cues (no external asset files required).
   * Respects the HUD sound toggle and fails silently if AudioContext is unavailable.
   */
  class SoundEffects {
    constructor() {
      this.enabled = true;
      this._ctx = null;
      this._lastBumpTime = 0;
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
    }

    unlock() {
      if (!this.enabled) {
        return;
      }
      const ctx = this._ensureContext();
      if (ctx && ctx.state === 'suspended') {
        try {
          ctx.resume();
        } catch (_) {
          // Ignore autoplay restriction errors
        }
      }
    }

    playPrismRotate() {
      if (!this.enabled) {
        return;
      }
      const ctx = this._ensureContext();
      if (!ctx) {
        return;
      }

      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);

        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.12);
      } catch (_) {
        // Ignore audio errors
      }
    }

    playBlockedBump() {
      if (!this.enabled) {
        return;
      }
      const nowMs = global.performance ? global.performance.now() : Date.now();
      if (nowMs - this._lastBumpTime < 260) {
        return;
      }
      this._lastBumpTime = nowMs;

      const ctx = this._ensureContext();
      if (!ctx) {
        return;
      }

      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);

        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.11);
      } catch (_) {
        // Ignore audio errors
      }
    }

    playDetectionAlert() {
      if (!this.enabled) {
        return;
      }
      const ctx = this._ensureContext();
      if (!ctx) {
        return;
      }

      try {
        const now = ctx.currentTime;
        const notes = [620, 440, 310];

        notes.forEach((freq, idx) => {
          const start = now + idx * 0.09;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, start);
          osc.frequency.exponentialRampToValueAtTime(freq * 0.86, start + 0.11);

          gain.gain.setValueAtTime(0.001, start);
          gain.gain.linearRampToValueAtTime(0.11, start + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);

          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(start + 0.17);
        });
      } catch (_) {
        // Ignore audio errors
      }
    }

    playGravityShift() {
      if (!this.enabled) {
        return;
      }
      const ctx = this._ensureContext();
      if (!ctx) {
        return;
      }

      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.exponentialRampToValueAtTime(340, now + 0.16);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.34);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.1, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.38);
      } catch (_) {
        // Ignore audio errors
      }
    }

    playLevelComplete() {
      if (!this.enabled) {
        return;
      }
      const ctx = this._ensureContext();
      if (!ctx) {
        return;
      }

      try {
        const now = ctx.currentTime;
        const notes = [523.25, 659.25, 783.99, 1046.5];

        notes.forEach((freq, idx) => {
          const start = now + idx * 0.085;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, start);

          gain.gain.setValueAtTime(0.001, start);
          gain.gain.linearRampToValueAtTime(0.11, start + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);

          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(start + 0.25);
        });
      } catch (_) {
        // Ignore audio errors
      }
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
        this._ctx = new AudioCtx();
      } catch (_) {
        this._ctx = null;
      }
      return this._ctx;
    }
  }

  HillsidePaddy.SoundEffects = SoundEffects;
})(window);
