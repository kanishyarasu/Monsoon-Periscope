(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  /**
   * Handles responsive DPR-aware canvas sizing and atmospheric paddy-field rendering.
   */
  class CanvasRenderer {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {HTMLElement} container
     */
    constructor(canvas, container) {
      this.canvas = canvas;
      this.container = container;
      this.ctx = canvas.getContext('2d');

      this.viewportWidth = 0;
      this.viewportHeight = 0;
      this.dpr = 1;

      this._elapsed = 0;
      this._rainDrops = this._createRainDrops(64);
      this._resizeObserver = null;
      this._onWindowResize = () => this.resize();
    }

    init() {
      this.resize();
      if (typeof global.ResizeObserver === 'function') {
        this._resizeObserver = new global.ResizeObserver(() => this.resize());
        this._resizeObserver.observe(this.container);
      }
      global.addEventListener('resize', this._onWindowResize);
    }

    destroy() {
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }
      global.removeEventListener('resize', this._onWindowResize);
    }

    /**
     * Synchronizes backing canvas dimensions with the CSS container and devicePixelRatio.
     */
    resize() {
      const rect = this.container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(global.devicePixelRatio || 1, 2);

      if (
        width === this.viewportWidth &&
        height === this.viewportHeight &&
        dpr === this.dpr
      ) {
        return;
      }

      this.viewportWidth = width;
      this.viewportHeight = height;
      this.dpr = dpr;

      this.canvas.width = Math.floor(width * dpr);
      this.canvas.height = Math.floor(height * dpr);
    }

    /**
     * Advances ambient monsoon animations when not paused.
     * @param {number} dtSeconds
     * @param {string} gameState
     * @param {object} levelConfig
     */
    update(dtSeconds, gameState, levelConfig) {
      if (gameState === HillsidePaddy.GAME_STATES.PAUSED) {
        return;
      }

      this._elapsed += dtSeconds;
      const intensity = levelConfig ? levelConfig.rainIntensity : 0.35;
      const speedScale = 0.75 + intensity * 0.65;

      for (let i = 0; i < this._rainDrops.length; i += 1) {
        const drop = this._rainDrops[i];
        drop.x -= drop.vx * dtSeconds * speedScale;
        drop.y += drop.vy * dtSeconds * speedScale;

        if (drop.y > 1.05 || drop.x < -0.05) {
          drop.x = Math.random() * 1.15;
          drop.y = -0.08 - Math.random() * 0.15;
        }
      }
    }

    /**
     * Renders the responsive hillside paddy & monsoon backdrop.
     * @param {string} gameState
     * @param {object} levelConfig
     */
    render(gameState, levelConfig) {
      if (!this.ctx || this.viewportWidth <= 0 || this.viewportHeight <= 0) {
        return;
      }

      const ctx = this.ctx;
      const w = this.viewportWidth;
      const h = this.viewportHeight;

      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      this._drawMonsoonSky(ctx, w, h);
      this._drawDistantHills(ctx, w, h);
      this._drawTerracedPaddies(ctx, w, h, levelConfig);
      this._drawRain(ctx, w, h, levelConfig);

      if (gameState === HillsidePaddy.GAME_STATES.PLAYING) {
        this._drawStagePlaceholder(ctx, w, h, levelConfig);
      }

      ctx.restore();
    }

    _createRainDrops(count) {
      const drops = [];
      for (let i = 0; i < count; i += 1) {
        drops.push({
          x: Math.random() * 1.1,
          y: Math.random(),
          length: 12 + Math.random() * 18,
          vx: 0.08 + Math.random() * 0.05,
          vy: 0.55 + Math.random() * 0.35,
          alpha: 0.12 + Math.random() * 0.2,
        });
      }
      return drops;
    }

    _drawMonsoonSky(ctx, w, h) {
      const { PALETTE } = HillsidePaddy;
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.62);
      skyGrad.addColorStop(0, PALETTE.skyTop);
      skyGrad.addColorStop(0.55, PALETTE.skyMid);
      skyGrad.addColorStop(1, PALETTE.skyHorizon);

      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      // Soft monsoon cloud glow
      const mistGrad = ctx.createRadialGradient(
        w * 0.68,
        h * 0.22,
        w * 0.03,
        w * 0.68,
        h * 0.22,
        w * 0.45
      );
      mistGrad.addColorStop(0, PALETTE.mistGlow);
      mistGrad.addColorStop(1, 'rgba(195, 224, 219, 0)');
      ctx.fillStyle = mistGrad;
      ctx.fillRect(0, 0, w, h * 0.65);
    }

    _drawDistantHills(ctx, w, h) {
      const { PALETTE } = HillsidePaddy;

      // Far ridge
      ctx.fillStyle = PALETTE.ridgeFar;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.44);
      ctx.bezierCurveTo(w * 0.22, h * 0.27, w * 0.45, h * 0.42, w * 0.68, h * 0.31);
      ctx.bezierCurveTo(w * 0.84, h * 0.24, w * 0.94, h * 0.34, w, h * 0.38);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      // Mid ridge
      ctx.fillStyle = PALETTE.ridgeMid;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.52);
      ctx.bezierCurveTo(w * 0.28, h * 0.43, w * 0.52, h * 0.36, w * 0.78, h * 0.47);
      ctx.bezierCurveTo(w * 0.9, h * 0.52, w * 0.96, h * 0.45, w, h * 0.49);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
    }

    _drawTerracedPaddies(ctx, w, h, levelConfig) {
      const { PALETTE } = HillsidePaddy;
      const tierColors = PALETTE.terraceTiers;
      const tierCount = tierColors.length;
      const startY = h * 0.48;
      const bandHeight = (h - startY) / tierCount;

      for (let i = 0; i < tierCount; i += 1) {
        const topY = startY + i * bandHeight;
        const waveAmp = 10 + i * 3;
        const phase = i * 1.15;

        ctx.fillStyle = tierColors[i];
        ctx.beginPath();
        ctx.moveTo(0, topY + Math.sin(phase) * waveAmp);
        ctx.bezierCurveTo(
          w * 0.3,
          topY - waveAmp,
          w * 0.65,
          topY + waveAmp * 1.2,
          w,
          topY - waveAmp * 0.4
        );
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fill();

        // Subtle water surface reflection band
        ctx.fillStyle = PALETTE.waterSurface;
        ctx.beginPath();
        ctx.moveTo(0, topY + 6 + Math.sin(phase) * waveAmp);
        ctx.bezierCurveTo(
          w * 0.3,
          topY + 6 - waveAmp,
          w * 0.65,
          topY + 6 + waveAmp * 1.2,
          w,
          topY + 6 - waveAmp * 0.4
        );
        ctx.lineTo(w, topY + 20 - waveAmp * 0.4);
        ctx.bezierCurveTo(
          w * 0.65,
          topY + 20 + waveAmp * 1.2,
          w * 0.3,
          topY + 20 - waveAmp,
          0,
          topY + 20 + Math.sin(phase) * waveAmp
        );
        ctx.closePath();
        ctx.fill();

        // Earthen bund lip along terrace ridge
        ctx.strokeStyle = PALETTE.bundEarth;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, topY + Math.sin(phase) * waveAmp);
        ctx.bezierCurveTo(
          w * 0.3,
          topY - waveAmp,
          w * 0.65,
          topY + waveAmp * 1.2,
          w,
          topY - waveAmp * 0.4
        );
        ctx.stroke();
      }

      // Subtle terraced sluice indicator notches (purely atmospheric foundation)
      const notchCount = levelConfig ? Math.min(levelConfig.sluiceCount, 6) : 2;
      ctx.fillStyle = 'rgba(199, 169, 101, 0.45)';
      for (let j = 0; j < notchCount; j += 1) {
        const nx = w * (0.2 + (j + 0.5) * (0.6 / notchCount));
        const ny = startY + ((j % (tierCount - 1)) + 0.65) * bandHeight;
        ctx.fillRect(nx - 6, ny - 4, 12, 8);
      }
    }

    _drawRain(ctx, w, h, levelConfig) {
      const intensity = levelConfig ? levelConfig.rainIntensity : 0.35;
      const activeDrops = Math.max(
        18,
        Math.floor(this._rainDrops.length * (0.4 + intensity * 0.6))
      );

      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';

      for (let i = 0; i < activeDrops; i += 1) {
        const drop = this._rainDrops[i];
        const x = drop.x * w;
        const y = drop.y * h;
        const dx = -drop.length * 0.22;
        const dy = drop.length;

        ctx.strokeStyle = `rgba(218, 238, 234, ${drop.alpha})`;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + dx, y + dy);
        ctx.stroke();
      }
    }

    _drawStagePlaceholder(ctx, w, h, levelConfig) {
      const pulse = 0.72 + Math.sin(this._elapsed * 2) * 0.08;
      const boxW = Math.min(440, w * 0.82);
      const boxH = 88;
      const boxX = (w - boxW) * 0.5;
      const boxY = h * 0.5 - boxH * 0.5;

      ctx.save();
      ctx.fillStyle = 'rgba(16, 29, 31, 0.72)';
      ctx.strokeStyle = `rgba(199, 169, 101, ${pulse * 0.55})`;
      ctx.lineWidth = 1.5;

      this._roundRect(ctx, boxX, boxY, boxW, boxH, 14);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f2f5eb';
      ctx.font = '600 17px Georgia, serif';
      ctx.fillText(
        `Terrace ${levelConfig.id}: ${levelConfig.name}`,
        w * 0.5,
        boxY + 32
      );

      ctx.fillStyle = '#b7cbc7';
      ctx.font = '13px "Segoe UI", sans-serif';
      ctx.fillText(
        `${levelConfig.terraceCount} terraces \u2022 ${levelConfig.sluiceCount} sluices \u2022 Canvas ready for gameplay`,
        w * 0.5,
        boxY + 58
      );
      ctx.restore();
    }

    _roundRect(ctx, x, y, width, height, radius) {
      const r = Math.min(radius, width * 0.5, height * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + width - r, y);
      ctx.quadraticCurveTo(x + width, y, x + width, y + r);
      ctx.lineTo(x + width, y + height - r);
      ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
      ctx.lineTo(x + r, y + height);
      ctx.quadraticCurveTo(x, y + height, x, y + height - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }
  }

  HillsidePaddy.CanvasRenderer = CanvasRenderer;
})(window);
