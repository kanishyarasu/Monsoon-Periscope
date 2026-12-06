(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  /**
   * Handles responsive DPR-aware canvas sizing, uniform logical board projection,
   * and clean 2D rendering of the hillside paddy terrace board.
   */
  class CanvasRenderer {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {HTMLElement} container
     */
    constructor(canvas, container) {
      this.canvas = canvas;
      this.container = container;
      this.ctx =
        canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d');

      this.viewportWidth = 0;
      this.viewportHeight = 0;
      this.dpr = 1;

      this._elapsed = 0;
      this._rainDrops = this._createRainDrops(64);
      this._backdropCanvas = null;
      this._backdropDirty = true;
      this._resizeObserver = null;
      this._onResizeCallback = null;
      this._onWindowResize = () => this.resize();
    }

    setOnResize(callback) {
      this._onResizeCallback = typeof callback === 'function' ? callback : null;
    }

    init() {
      this.resize();
      if (typeof global.ResizeObserver === 'function') {
        this._resizeObserver = new global.ResizeObserver(() => this.resize());
        this._resizeObserver.observe(this.container);
      }
      global.addEventListener('resize', this._onWindowResize);
      global.addEventListener('orientationchange', this._onWindowResize);
    }

    destroy() {
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }
      this._backdropCanvas = null;
      global.removeEventListener('resize', this._onWindowResize);
      global.removeEventListener('orientationchange', this._onWindowResize);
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
      this._backdropDirty = true;

      if (this._onResizeCallback) {
        this._onResizeCallback();
      }
    }

    /**
     * Computes uniform scale and centering offsets to fit 1280x720 logical space inside canvas.
     * @returns {{scale: number, offsetX: number, offsetY: number}}
     */
    getBoardTransform() {
      const { WIDTH, HEIGHT } = HillsidePaddy.LOGICAL_VIEW;
      const scale = Math.min(
        this.viewportWidth / WIDTH,
        this.viewportHeight / HEIGHT
      );
      const offsetX = (this.viewportWidth - WIDTH * scale) * 0.5;
      const offsetY = (this.viewportHeight - HEIGHT * scale) * 0.5;
      return { scale, offsetX, offsetY };
    }

    /**
     * Maps pointer client coordinates to the 1280x720 logical board space.
     * @param {number} clientX
     * @param {number} clientY
     * @returns {{x: number, y: number}}
     */
    screenToLogical(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      const { scale, offsetX, offsetY } = this.getBoardTransform();
      return {
        x: (localX - offsetX) / scale,
        y: (localY - offsetY) / scale,
      };
    }

    /**
     * Advances ambient monsoon rain animations when not paused.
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
     * Renders the monsoon backdrop and the full single-screen game board.
     * @param {string} gameState
     * @param {object} levelConfig
     * @param {HillsidePaddy.GameBoard} board
     */
    render(gameState, levelConfig, board) {
      if (!this.ctx || this.viewportWidth <= 0 || this.viewportHeight <= 0) {
        return;
      }

      const ctx = this.ctx;
      const w = this.viewportWidth;
      const h = this.viewportHeight;

      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // Cached full-bleed atmospheric sky & distant hill silhouettes + animated valley mist
      this._drawCachedBackdrop(ctx, w, h);
      this._drawValleyMist(ctx, w, h);

      // Logical 1280x720 board fitted cleanly inside the canvas
      if (board) {
        const { scale, offsetX, offsetY } = this.getBoardTransform();
        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.scale(scale, scale);

        this._drawWaterChannels(ctx, board);
        this._drawCorridors(ctx, board);
        this._drawBoardTerraces(ctx, board);
        this._drawStartAndExitMarkers(ctx, board);
        this._drawSluiceGates(ctx, board);
        this._drawWaterSplashes(ctx, board);
        this._drawObstacles(ctx, board);
        this._drawMovableObjects(ctx, board);
        this._drawPrismPeriscopeLinks(ctx, board);
        this._drawVisionRays(ctx, board);
        this._drawSentries(ctx, board);
        this._drawPeriscopes(ctx, board);
        this._drawPrismStalks(ctx, board);
        this._drawPlayer(ctx, board);
        this._drawInvalidMoveEffects(ctx, board);
        this._drawDetectionAlert(ctx, board);
        this._drawLevelCompleteFx(ctx, board);
        this._drawRotationEffects(ctx, board);
        this._drawGravityTransition(ctx, board);
        this._drawGravityWarning(ctx, gameState, board);
        this._drawWaterWarning(ctx, gameState, board);
        this._drawObjectiveBanner(ctx, gameState, board);

        ctx.restore();
      }

      // Foreground monsoon rain over the entire stage
      this._drawRain(ctx, w, h, levelConfig, board);

      ctx.restore();
    }

    _createRainDrops(count) {
      const drops = [];
      for (let i = 0; i < count; i += 1) {
        drops.push({
          x: Math.random() * 1.1,
          y: Math.random(),
          length: 12 + Math.random() * 16,
          vx: 0.08 + Math.random() * 0.05,
          vy: 0.55 + Math.random() * 0.35,
          alpha: 0.11 + Math.random() * 0.16,
        });
      }
      return drops;
    }

    _drawMonsoonSky(ctx, w, h) {
      const { PALETTE } = HillsidePaddy;
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, PALETTE.skyTop);
      skyGrad.addColorStop(0.5, PALETTE.skyMid);
      skyGrad.addColorStop(1, '#1a2f24');

      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      const mistGrad = ctx.createRadialGradient(
        w * 0.65,
        h * 0.18,
        w * 0.03,
        w * 0.65,
        h * 0.18,
        w * 0.48
      );
      mistGrad.addColorStop(0, PALETTE.mistGlow);
      mistGrad.addColorStop(1, 'rgba(195, 224, 219, 0)');
      ctx.fillStyle = mistGrad;
      ctx.fillRect(0, 0, w, h * 0.7);
    }

    _drawDistantHills(ctx, w, h) {
      const { PALETTE } = HillsidePaddy;

      ctx.fillStyle = PALETTE.ridgeFar;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.38);
      ctx.bezierCurveTo(w * 0.22, h * 0.21, w * 0.46, h * 0.35, w * 0.7, h * 0.24);
      ctx.bezierCurveTo(w * 0.85, h * 0.18, w * 0.94, h * 0.28, w, h * 0.32);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = PALETTE.ridgeMid;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.bezierCurveTo(w * 0.26, h * 0.4, w * 0.54, h * 0.34, w * 0.8, h * 0.46);
      ctx.bezierCurveTo(w * 0.91, h * 0.5, w * 0.96, h * 0.44, w, h * 0.48);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
    }

    _drawCachedBackdrop(ctx, w, h) {
      const targetW = Math.max(1, Math.floor(w * this.dpr));
      const targetH = Math.max(1, Math.floor(h * this.dpr));

      if (!this._backdropCanvas && typeof document !== 'undefined') {
        this._backdropCanvas = document.createElement('canvas');
      }

      if (!this._backdropCanvas) {
        this._drawMonsoonSky(ctx, w, h);
        this._drawDistantHills(ctx, w, h);
        return;
      }

      if (
        this._backdropDirty ||
        this._backdropCanvas.width !== targetW ||
        this._backdropCanvas.height !== targetH
      ) {
        this._backdropCanvas.width = targetW;
        this._backdropCanvas.height = targetH;
        const offCtx = this._backdropCanvas.getContext('2d');
        if (offCtx) {
          offCtx.save();
          offCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
          this._drawMonsoonSky(offCtx, w, h);
          this._drawDistantHills(offCtx, w, h);
          offCtx.restore();
          this._backdropDirty = false;
        }
      }

      ctx.drawImage(this._backdropCanvas, 0, 0, w, h);
    }

    _drawValleyMist(ctx, w, h) {
      // Subtle drifting monsoon valley mist bands
      const mistDrift = ((this._elapsed * 14) % (w + 360)) - 180;
      ctx.save();
      ctx.fillStyle = 'rgba(205, 232, 224, 0.055)';
      ctx.beginPath();
      ctx.ellipse(mistDrift, h * 0.42, 190, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      const mistDrift2 = ((this._elapsed * 9 + w * 0.55) % (w + 320)) - 160;
      ctx.beginPath();
      ctx.ellipse(w - mistDrift2, h * 0.3, 160, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawBoardTerraces(ctx, board) {
      const { PALETTE } = HillsidePaddy;

      for (let i = 0; i < board.terraces.length; i += 1) {
        const t = board.terraces[i];
        const tierColor =
          PALETTE.terraceTiers[Math.min(t.tier + 1, PALETTE.terraceTiers.length - 1)];

        // Drop shadow
        ctx.fillStyle = 'rgba(10, 14, 10, 0.32)';
        this._roundRect(ctx, t.x + 4, t.y + 16, t.width, t.height, 18);
        ctx.fill();

        // Earthy terraced embankment wall (2.5D thickness)
        ctx.fillStyle = '#4c3623';
        this._roundRect(ctx, t.x, t.y + 12, t.width, t.height, 18);
        ctx.fill();

        ctx.strokeStyle = '#332316';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Main lush paddy terrace surface
        ctx.fillStyle = tierColor;
        this._roundRect(ctx, t.x, t.y, t.width, t.height, 18);
        ctx.fill();

        // Flooded paddy water basin inner sheen
        ctx.fillStyle = 'rgba(107, 192, 214, 0.2)';
        this._roundRect(ctx, t.x + 12, t.y + 12, t.width - 24, t.height - 24, 12);
        ctx.fill();

        // Animated water waves inside flooded terrace basins along active gravity
        const gVec = board.gravityVec || { x: 0, y: 1 };
        const wavePhase = board.waterWavePhase || board.ambientTime * 2.5;
        const rippleShift = Math.sin(wavePhase + i) * 3.5;
        const driftX = ((board.flowOffset * 0.45 * gVec.x) % 36);
        const driftY = ((board.flowOffset * 0.45 * gVec.y) % 24);
        ctx.strokeStyle = 'rgba(191, 232, 242, 0.28)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        const waveY = t.y + 28 + rippleShift + driftY * 0.35;
        const waveX0 = t.x + 26 + driftX * 0.4;
        const waveX1 = t.x + Math.min(130, t.width * 0.45) + driftX * 0.4;
        ctx.moveTo(waveX0, waveY);
        ctx.quadraticCurveTo((waveX0 + waveX1) * 0.5, waveY - 5, waveX1, waveY);
        ctx.stroke();

        // Second subtle terrace water ripple & raindrop ring glint
        if (t.width > 160) {
          const wave2Y = t.y + t.height * 0.62 - rippleShift * 0.7 + driftY * 0.25;
          const wave2X0 = t.x + t.width * 0.45 + driftX * 0.3;
          const wave2X1 = t.x + t.width - 28 + driftX * 0.3;
          if (wave2X1 > wave2X0 + 24) {
            ctx.strokeStyle = 'rgba(191, 232, 242, 0.2)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(wave2X0, wave2Y);
            ctx.quadraticCurveTo((wave2X0 + wave2X1) * 0.5, wave2Y + 4, wave2X1, wave2Y);
            ctx.stroke();
          }
        }

        const ringPhase = (wavePhase * 0.22 + i * 0.37) % 1;
        if (ringPhase < 0.75) {
          const rt = ringPhase / 0.75;
          ctx.strokeStyle = `rgba(205, 240, 248, ${(1 - rt) * 0.22})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(
            t.x + t.width * (0.3 + ((i * 0.23) % 0.45)),
            t.y + t.height * (0.38 + ((i * 0.19) % 0.3)),
            3 + rt * 11,
            0,
            Math.PI * 2
          );
          ctx.stroke();
        }

        // Raised earthen bund border
        ctx.strokeStyle = '#8b6847';
        ctx.lineWidth = 3;
        this._roundRect(ctx, t.x, t.y, t.width, t.height, 18);
        ctx.stroke();

        // Subtle swaying rice reed clusters on corners
        this._drawReedCluster(ctx, t.x + 22, t.y + 22, board.ambientTime + i);
        this._drawReedCluster(
          ctx,
          t.x + t.width - 24,
          t.y + t.height - 16,
          board.ambientTime + i * 1.4
        );

        // Clean, low-key terrace label
        ctx.fillStyle = 'rgba(245, 240, 225, 0.62)';
        ctx.font = '600 11px "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(t.label, t.x + 16, t.y + t.height - 20);
      }
    }

    _drawReedCluster(ctx, x, y, phase) {
      const sway = Math.sin(phase * 2.2) * 3;
      ctx.strokeStyle = '#8cc275';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';

      for (let b = -1; b <= 1; b += 1) {
        ctx.beginPath();
        ctx.moveTo(x + b * 4, y);
        ctx.quadraticCurveTo(x + b * 5 + sway * 0.5, y - 9, x + b * 7 + sway, y - 16);
        ctx.stroke();
      }
    }

    _drawWaterChannels(ctx, board) {
      const gVec = board.gravityVec || { x: 0, y: 1 };

      for (let i = 0; i < board.waterChannels.length; i += 1) {
        const ch = board.waterChannels[i];
        if (!ch.points || ch.points.length < 2) {
          continue;
        }

        const fill = typeof ch.fill === 'number' ? ch.fill : 0.25;
        const overflowing = Boolean(ch.overflowing);

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Overflow spill halo when channel exceeds safe capacity
        if (overflowing) {
          const pulse = 0.55 + Math.sin(board.ambientTime * 7 + i) * 0.35;
          ctx.strokeStyle = `rgba(92, 198, 232, ${0.32 + pulse * 0.25})`;
          ctx.lineWidth = ch.width + 22;
          this._tracePolyline(ctx, ch.points);
          ctx.stroke();
        }

        // Stone/earth channel casing
        ctx.strokeStyle = overflowing ? '#6e342b' : '#473322';
        ctx.lineWidth = ch.width + 10;
        this._tracePolyline(ctx, ch.points);
        ctx.stroke();

        // Water channel body (widens slightly as fill rises)
        ctx.strokeStyle = overflowing ? '#2f8fae' : '#2d768b';
        ctx.lineWidth = ch.width + fill * 4;
        this._tracePolyline(ctx, ch.points);
        ctx.stroke();

        // Bright water surface core
        ctx.strokeStyle = overflowing ? '#7ce2fa' : '#4ea6bf';
        ctx.lineWidth = ch.width * (0.5 + fill * 0.28);
        this._tracePolyline(ctx, ch.points);
        ctx.stroke();

        // Animated monsoon runoff streaks aligned with active gravity flow
        ctx.strokeStyle = overflowing
          ? 'rgba(235, 252, 255, 0.9)'
          : 'rgba(205, 242, 250, 0.72)';
        ctx.lineWidth = overflowing ? 3.8 : 3;
        ctx.setLineDash([14, 18]);

        for (let s = 0; s < ch.points.length - 1; s += 1) {
          const p0 = ch.points[s];
          const p1 = ch.points[s + 1];
          const segLen = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
          const dot = ((p1.x - p0.x) / segLen) * gVec.x + ((p1.y - p0.y) / segLen) * gVec.y;
          const flowSign = dot >= -0.15 ? 1 : -1;
          const flowBoost = 0.65 + Math.abs(dot) * 0.75 + (overflowing ? 0.45 : 0);
          ctx.lineDashOffset = -board.flowOffset * ch.flowSpeed * flowBoost * flowSign;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
        ctx.setLineDash([]);

        // Animated water crest shimmer & droplets flowing along the channel
        ctx.strokeStyle = overflowing
          ? 'rgba(255, 255, 255, 0.48)'
          : 'rgba(220, 248, 255, 0.34)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([8, 24]);
        for (let s = 0; s < ch.points.length - 1; s += 1) {
          const p0 = ch.points[s];
          const p1 = ch.points[s + 1];
          const segLen = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
          const dot = ((p1.x - p0.x) / segLen) * gVec.x + ((p1.y - p0.y) / segLen) * gVec.y;
          const flowSign = dot >= -0.15 ? 1 : -1;
          ctx.lineDashOffset = -board.flowOffset * ch.flowSpeed * 1.35 * flowSign + 12;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
        ctx.setLineDash([]);

        if (ch.particles && ch.particles.length > 0) {
          ctx.fillStyle = overflowing ? '#ffffff' : '#c9f2fc';
          for (let p = 0; p < ch.particles.length; p += 1) {
            const pt = ch.particles[p];
            const pos = this._samplePolyline(ch.points, pt.t);
            const nx = -Math.sin(pos.angle) * pt.offset;
            const ny = Math.cos(pos.angle) * pt.offset;
            ctx.beginPath();
            ctx.ellipse(
              pos.x + nx,
              pos.y + ny,
              pt.size * 1.35,
              pt.size * 0.78,
              pos.angle,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
        }

        ctx.restore();
      }

      // Upper spring source spout marker & outlet ripple
      const spoutT = (board.ambientTime * 1.1) % 1;
      ctx.save();
      ctx.strokeStyle = `rgba(191, 232, 242, ${(1 - spoutT) * 0.45})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(165, 93, 14 + spoutT * 18, 5 + spoutT * 7, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#4e3927';
      ctx.strokeStyle = '#9b7752';
      ctx.lineWidth = 2;
      this._roundRect(ctx, 138, 66, 54, 24, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#bfe8f2';
      ctx.font = '700 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SPRING', 165, 78);
      ctx.restore();
    }

    _drawSluiceGates(ctx, board) {
      for (let i = 0; i < board.sluiceGates.length; i += 1) {
        const gate = board.sluiceGates[i];
        const aligned = Boolean(gate.aligned);

        ctx.save();
        ctx.translate(gate.x, gate.y);

        // Hover / alignment status ring
        ctx.strokeStyle = gate.hovered
          ? '#f5f0e1'
          : aligned
          ? 'rgba(116, 232, 155, 0.72)'
          : 'rgba(255, 160, 102, 0.72)';
        ctx.lineWidth = gate.hovered ? 2.8 : 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 22 + (gate.hovered ? 3 : 0), 0, Math.PI * 2);
        ctx.stroke();

        ctx.rotate(gate.angle || 0);

        // Wooden sluice gate frame
        ctx.fillStyle = aligned ? '#3b6647' : '#6c4832';
        ctx.strokeStyle = aligned ? '#8cf0ae' : '#f0b27a';
        ctx.lineWidth = 1.8;
        this._roundRect(ctx, -18, -11, 36, 22, 5);
        ctx.fill();
        ctx.stroke();

        // Directional flow chevron pointing along +X (gate's orientation)
        ctx.strokeStyle = aligned ? '#d9ffea' : '#ffe1bd';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-6, -5);
        ctx.lineTo(4, 0);
        ctx.lineTo(-6, 5);
        ctx.moveTo(2, -5);
        ctx.lineTo(10, 0);
        ctx.lineTo(2, 5);
        ctx.stroke();

        ctx.restore();
      }
    }

    _drawWaterSplashes(ctx, board) {
      const splashes = board.waterSplashes || [];
      if (splashes.length === 0) {
        return;
      }

      ctx.save();
      for (let i = 0; i < splashes.length; i += 1) {
        const sp = splashes[i];
        const t = sp.life / sp.maxLife;
        const alpha = Math.max(0, 1 - t);
        const angle = Math.atan2(sp.vy || 0, sp.vx || 1);
        const r = sp.size * (1 - t * 0.35);

        ctx.fillStyle = sp.overflow
          ? `rgba(220, 248, 255, ${alpha * 0.92})`
          : `rgba(148, 224, 244, ${alpha * 0.78})`;
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, r * 1.45, r * 0.75, angle, 0, Math.PI * 2);
        ctx.fill();

        if (t < 0.45 && sp.overflow) {
          const ringAlpha = (1 - t / 0.45) * 0.45;
          ctx.strokeStyle = `rgba(191, 240, 252, ${ringAlpha})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, r + t * 14, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawCorridors(ctx, board) {
      for (let i = 0; i < board.corridors.length; i += 1) {
        const corridor = board.corridors[i];
        if (!corridor.points || corridor.points.length < 2) {
          continue;
        }

        if (corridor.type === 'safe') {
          this._drawSafeCorridor(ctx, corridor, board);
        } else if (corridor.type === 'blocked') {
          this._drawBlockedPath(ctx, corridor);
        } else if (corridor.type === 'hidden') {
          this._drawHiddenCorridor(ctx, corridor, board);
        }
      }
    }

    _drawSafeCorridor(ctx, corridor, board) {
      if (corridor.floodBlocked) {
        this._drawFloodedCorridor(ctx, corridor, board);
        return;
      }

      const alpha = corridor.revealAlpha || 0;
      const isUnlocked = Boolean(corridor.revealed || corridor.detected);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (!isUnlocked) {
        // Locked/unrevealed safe corridor: dimmed dashed silhouette until scanned by periscope
        ctx.strokeStyle = 'rgba(111, 80, 51, 0.45)';
        ctx.lineWidth = corridor.width + 2;
        ctx.setLineDash([7, 7]);
        this._tracePolyline(ctx, corridor.points);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(203, 185, 148, 0.35)';
        ctx.lineWidth = corridor.width - 8;
        this._tracePolyline(ctx, corridor.points);
        ctx.stroke();
        ctx.setLineDash([]);

        const mid = this._getPolylineMidpoint(corridor.points);
        ctx.fillStyle = 'rgba(34, 29, 22, 0.72)';
        ctx.strokeStyle = 'rgba(214, 206, 184, 0.45)';
        ctx.lineWidth = 1.2;
        this._roundRect(ctx, mid.x - 10, mid.y - 8, 20, 16, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(245, 240, 225, 0.65)';
        ctx.font = '700 9px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', mid.x, mid.y + 0.5);

        ctx.restore();
        return;
      }

      // Green highlight aura when scanned & verified safe by periscope vision
      if (alpha > 0.02) {
        const glowPulse = 0.78 + Math.sin(board.ambientTime * 3.4) * 0.22;
        const burst = corridor.revealPulse || 0;
        ctx.strokeStyle = `rgba(118, 236, 146, ${(0.34 * glowPulse + burst * 0.34) * alpha})`;
        ctx.lineWidth = corridor.width + 15 + burst * 10;
        this._tracePolyline(ctx, corridor.points);
        ctx.stroke();
      }

      // Bamboo rails
      ctx.strokeStyle = alpha > 0.25 ? '#2f6e3a' : '#4a6b48';
      ctx.lineWidth = corridor.width + 6;
      this._tracePolyline(ctx, corridor.points);
      ctx.stroke();

      // Walkway deck: unlocked safe green/bamboo vs bright active scan green
      ctx.strokeStyle = alpha > 0.25 ? '#59c76b' : '#85b87b';
      ctx.lineWidth = corridor.width - 2;
      this._tracePolyline(ctx, corridor.points);
      ctx.stroke();

      // Traveling soft safe-corridor bioluminescent shimmer
      if (alpha > 0.25) {
        ctx.strokeStyle = `rgba(216, 255, 224, ${0.42 * alpha})`;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([12, 26]);
        ctx.lineDashOffset = -board.ambientTime * 34;
        this._tracePolyline(ctx, corridor.points);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Plank seams
      ctx.strokeStyle =
        alpha > 0.25 ? 'rgba(24, 64, 32, 0.45)' : 'rgba(36, 68, 38, 0.42)';
      ctx.lineWidth = 2;
      ctx.setLineDash([2, 12]);
      this._tracePolyline(ctx, corridor.points);
      ctx.stroke();
      ctx.setLineDash([]);

      // Safe green marker pips at corridor ends
      const start = corridor.points[0];
      const end = corridor.points[corridor.points.length - 1];
      ctx.fillStyle = alpha > 0.25 ? '#b6f7bf' : '#a8e3a1';
      ctx.beginPath();
      ctx.arc(start.x, start.y, alpha > 0.25 ? 5.5 : 4.5, 0, Math.PI * 2);
      ctx.arc(end.x, end.y, alpha > 0.25 ? 5.5 : 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawFloodedCorridor(ctx, corridor, board) {
      const t = board ? board.ambientTime : 0;
      const pulse = 0.55 + Math.sin(t * 6) * 0.35;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Red-cyan overflow warning aura
      ctx.strokeStyle = `rgba(235, 92, 74, ${0.32 + pulse * 0.25})`;
      ctx.lineWidth = corridor.width + 14;
      this._tracePolyline(ctx, corridor.points);
      ctx.stroke();

      // Flooded water body
      ctx.strokeStyle = '#287594';
      ctx.lineWidth = corridor.width + 2;
      this._tracePolyline(ctx, corridor.points);
      ctx.stroke();

      // Swirling turbulent flood waves
      ctx.strokeStyle = '#bceeff';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 10]);
      ctx.lineDashOffset = -(board ? board.flowOffset * 1.4 : 0);
      this._tracePolyline(ctx, corridor.points);
      ctx.stroke();
      ctx.setLineDash([]);

      const mid = this._getPolylineMidpoint(corridor.points);
      ctx.fillStyle = 'rgba(42, 22, 20, 0.88)';
      ctx.strokeStyle = '#ff8b7d';
      ctx.lineWidth = 1.4;
      this._roundRect(ctx, mid.x - 32, mid.y - 10, 64, 20, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffd5cf';
      ctx.font = '700 9px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FLOODED', mid.x, mid.y);

      ctx.restore();
    }

    _drawBlockedPath(ctx, corridor) {
      const alpha = corridor.revealAlpha || 0;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Red warning glow when detected by vision
      if (alpha > 0.02) {
        ctx.strokeStyle = `rgba(235, 86, 74, ${0.42 * alpha})`;
        ctx.lineWidth = corridor.width + 14;
        this._tracePolyline(ctx, corridor.points);
        ctx.stroke();
      }

      // Dark red-tinted earth bed
      ctx.strokeStyle = alpha > 0.25 ? '#612520' : '#4a2924';
      ctx.lineWidth = corridor.width;
      this._tracePolyline(ctx, corridor.points);
      ctx.stroke();

      // Red danger dashed track
      ctx.strokeStyle = alpha > 0.25 ? '#ff7466' : 'rgba(224, 94, 82, 0.72)';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([7, 7]);
      this._tracePolyline(ctx, corridor.points);
      ctx.stroke();
      ctx.setLineDash([]);

      // Central boulder & red crossed timber barricade
      const mid = this._getPolylineMidpoint(corridor.points);
      ctx.translate(mid.x, mid.y);

      ctx.fillStyle = '#5c4d49';
      ctx.strokeStyle = alpha > 0.25 ? '#ff7466' : '#2d241c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-6, 2, 10, 0, Math.PI * 2);
      ctx.arc(7, -2, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Prominent red X barricade
      ctx.strokeStyle = alpha > 0.25 ? '#ff877a' : '#e05a4d';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-13, -10);
      ctx.lineTo(13, 10);
      ctx.moveTo(13, -10);
      ctx.lineTo(-13, 10);
      ctx.stroke();

      ctx.restore();
    }

    _drawHiddenCorridor(ctx, corridor, board) {
      const alpha = corridor.revealAlpha || 0;
      // Keep hidden areas concealed until detected by aligned periscope vision
      if (alpha <= 0.01) {
        return;
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Soft glowing water-cyan & safe-green reveal halo
      const hiddenPulse = 0.8 + Math.sin(board.ambientTime * 3.8) * 0.2;
      const hiddenBurst = corridor.revealPulse || 0;
      ctx.strokeStyle = `rgba(116, 236, 186, ${0.36 * hiddenPulse + hiddenBurst * 0.3})`;
      ctx.lineWidth = corridor.width + 14 + hiddenBurst * 10;
      this._tracePolyline(ctx, corridor.points);
      ctx.stroke();

      // Revealed stepping-stone bridge
      ctx.strokeStyle = '#6fe3b4';
      ctx.lineWidth = corridor.width - 4;
      this._tracePolyline(ctx, corridor.points);
      ctx.stroke();

      ctx.strokeStyle = '#d9fff0';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 10]);
      ctx.lineDashOffset = -(board ? board.ambientTime * 28 : 0);
      this._tracePolyline(ctx, corridor.points);
      ctx.stroke();

      ctx.restore();
    }

    _drawObstacles(ctx, board) {
      if (!board.obstacles) {
        return;
      }

      for (let i = 0; i < board.obstacles.length; i += 1) {
        const obs = board.obstacles[i];
        // Corridor barricades already draw boulders on blocked corridors; draw standalone obstacles here
        if (obs.corridorId) {
          continue;
        }

        ctx.save();
        ctx.translate(obs.x, obs.y);

        if (obs.blockingVision) {
          ctx.strokeStyle = 'rgba(255, 115, 102, 0.75)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, obs.radius + 5, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = '#5c4e48';
        ctx.strokeStyle = obs.blockingVision ? '#ff7466' : '#2d241c';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(-3, 2, obs.radius * 0.72, 0, Math.PI * 2);
        ctx.arc(5, -2, obs.radius * 0.58, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#e05a4d';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-8, -7);
        ctx.lineTo(8, 7);
        ctx.moveTo(8, -7);
        ctx.lineTo(-8, 7);
        ctx.stroke();

        ctx.restore();
      }
    }

    _drawVisionRays(ctx, board) {
      const rays = board.visionRays || [];
      const impacts = board.visionImpacts || [];

      if (rays.length === 0) {
        return;
      }

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Outer optical vision glow
      ctx.strokeStyle = 'rgba(107, 192, 214, 0.24)';
      ctx.lineWidth = 14;
      for (let i = 0; i < rays.length; i += 1) {
        const seg = rays[i];
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();
      }

      // Inner focused beam
      ctx.strokeStyle = 'rgba(191, 240, 250, 0.75)';
      ctx.lineWidth = 3.5;
      for (let i = 0; i < rays.length; i += 1) {
        const seg = rays[i];
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();
      }

      // Animated directional shimmer pulses along the vision rays
      ctx.strokeStyle = 'rgba(245, 252, 255, 0.92)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([10, 18]);
      ctx.lineDashOffset = -board.ambientTime * 72;
      for (let i = 0; i < rays.length; i += 1) {
        const seg = rays[i];
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Draw obstruction impact flares where sentries or obstacles block vision
      for (let i = 0; i < impacts.length; i += 1) {
        const hit = impacts[i];
        if (hit.kind === 'sentry' || hit.kind === 'obstacle') {
          ctx.fillStyle = 'rgba(255, 115, 102, 0.35)';
          ctx.beginPath();
          ctx.arc(hit.x, hit.y, 12, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#ff7466';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(hit.x, hit.y, 7, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    _drawSentries(ctx, board) {
      for (let i = 0; i < board.sentries.length; i += 1) {
        const s = board.sentries[i];

        // Visible patrol path track
        if (s.path && s.path.length >= 2) {
          ctx.save();
          ctx.strokeStyle = 'rgba(245, 240, 225, 0.36)';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([7, 7]);
          this._tracePolyline(ctx, s.path);
          ctx.stroke();
          ctx.setLineDash([]);

          // Patrol endpoints
          ctx.fillStyle = 'rgba(224, 148, 96, 0.72)';
          for (let p = 0; p < s.path.length; p += 1) {
            ctx.beginPath();
            ctx.arc(s.path[p].x, s.path[p].y, 4, 0, Math.PI * 2);
            ctx.fill();
          }

          // Highlight currently occupied patrol path span that player cannot cross
          if (HillsidePaddy.CollisionSystem) {
            const span = HillsidePaddy.CollisionSystem.getSentryOccupiedSpan(s);
            if (span) {
              ctx.strokeStyle = 'rgba(235, 110, 88, 0.55)';
              ctx.lineWidth = 6;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(span.x1, span.y1);
              ctx.lineTo(span.x2, span.y2);
              ctx.stroke();
            }
          }
          ctx.restore();
        }

        // Sentry character (clean 2D terraced warden with smooth patrol stride)
        const strideBob = s.turning
          ? 0
          : Math.abs(Math.sin(board.ambientTime * 6.5 + i * 1.7)) * -2.2;
        ctx.save();
        ctx.translate(s.x, s.y);

        // Clear detection danger cone matching CollisionSystem visionRange & visionHalfAngle
        const range = s.visionRange || 86;
        const halfAngle = s.visionHalfAngle || 0.48;
        const conePulse = 0.92 + Math.sin(board.ambientTime * 4 + i * 1.3) * 0.08;
        ctx.save();
        ctx.rotate(s.facing);
        const coneGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, range);
        coneGrad.addColorStop(0, `rgba(240, 96, 78, ${0.44 * conePulse})`);
        coneGrad.addColorStop(0.7, `rgba(235, 130, 82, ${0.24 * conePulse})`);
        coneGrad.addColorStop(1, 'rgba(235, 130, 82, 0.04)');
        ctx.fillStyle = coneGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, range, -halfAngle, halfAngle);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 138, 118, 0.8)';
        ctx.lineWidth = 1.9;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Central sightline axis tick inside danger cone for clear facing readability
        ctx.strokeStyle = `rgba(255, 168, 146, ${0.42 * conePulse})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(range * 0.92, 0);
        ctx.stroke();
        ctx.restore();

        // Subtle danger proximity ring around sentry body
        ctx.strokeStyle = 'rgba(255, 118, 98, 0.58)';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.arc(0, 0, s.radius + 2, 0, Math.PI * 2);
        ctx.stroke();

        // Shadow & walking bobbing body
        ctx.fillStyle = 'rgba(10, 12, 9, 0.35)';
        ctx.beginPath();
        ctx.ellipse(0, 11, 14, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.translate(0, strideBob);

        if (s.blockingVision) {
          ctx.strokeStyle = 'rgba(255, 115, 102, 0.85)';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(0, 0, s.radius + 3, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = '#3c3128';
        ctx.strokeStyle = s.blockingVision ? '#ff8b7d' : '#f5f0e1';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, s.radius - 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Conical straw-hat rim accent & glowing lantern eye
        ctx.fillStyle = '#c98e5b';
        ctx.beginPath();
        ctx.arc(0, -3, 8, Math.PI, 0);
        ctx.fill();

        const eyeX = Math.cos(s.facing) * 7;
        const eyeY = Math.sin(s.facing) * 7;
        ctx.fillStyle = 'rgba(255, 191, 122, 0.35)';
        ctx.beginPath();
        ctx.arc(eyeX, eyeY, 6.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffd59a';
        ctx.beginPath();
        ctx.arc(eyeX, eyeY, 3.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    _drawPrismPeriscopeLinks(ctx, board) {
      const selected = board.getSelectedPrism();
      if (!selected || !selected.linkedPeriscopeId) {
        return;
      }
      const scope = board.periscopes.find(
        (item) => item.id === selected.linkedPeriscopeId
      );
      if (!scope) {
        return;
      }

      ctx.save();
      ctx.strokeStyle = 'rgba(191, 232, 242, 0.34)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 8]);
      ctx.lineDashOffset = -board.ambientTime * 24;
      ctx.beginPath();
      ctx.moveTo(selected.x, selected.y);
      ctx.lineTo(scope.x, scope.y);
      ctx.stroke();
      ctx.restore();
    }

    _drawPeriscopes(ctx, board) {
      for (let i = 0; i < board.periscopes.length; i += 1) {
        const scope = board.periscopes[i];
        const pulse = 0.6 + Math.sin(board.ambientTime * 3 + i) * 0.25;

        ctx.save();
        ctx.translate(scope.x, scope.y);

        // Directional sight cone rotated to current periscope aimAngle
        ctx.save();
        ctx.rotate(scope.aimAngle);
        const coneGrad = ctx.createLinearGradient(0, 0, 74, 0);
        coneGrad.addColorStop(
          0,
          scope.active ? 'rgba(140, 232, 255, 0.42)' : 'rgba(107, 192, 214, 0.28)'
        );
        coneGrad.addColorStop(1, 'rgba(107, 192, 214, 0)');
        ctx.fillStyle = coneGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(74, -22);
        ctx.lineTo(74, 22);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Outer status ring
        ctx.strokeStyle = scope.active
          ? '#8ce8ff'
          : `rgba(107, 192, 214, ${pulse * 0.7})`;
        ctx.lineWidth = scope.active ? 2.6 : 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, scope.radius + 2, 0, Math.PI * 2);
        ctx.stroke();

        // Base plinth
        ctx.fillStyle = '#25444d';
        ctx.strokeStyle = '#b58d63';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Rotating brass/bamboo periscope head & lens aligned to aimAngle
        ctx.rotate(scope.aimAngle);

        ctx.fillStyle = '#c9a66b';
        ctx.strokeStyle = '#332316';
        ctx.lineWidth = 1.6;
        this._roundRect(ctx, -6, -6, 20, 12, 4);
        ctx.fill();
        ctx.stroke();

        // Glowing glass lens pointing along aimAngle
        ctx.fillStyle = scope.active ? '#a8f0ff' : '#6bc0d6';
        ctx.beginPath();
        ctx.arc(12, 0, 4, 0, Math.PI * 2);
        ctx.fill();

        // Center cap
        ctx.fillStyle = '#3c3128';
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    _drawPrismStalks(ctx, board) {
      const cardinalLabels = ['E', 'S', 'W', 'N'];

      for (let i = 0; i < board.prismStalks.length; i += 1) {
        const prism = board.prismStalks[i];
        const pulse = 0.65 + Math.sin(board.ambientTime * 3 + i * 1.1) * 0.28;
        const isSelected = Boolean(prism.selected);

        ctx.save();
        ctx.translate(prism.x, prism.y);

        // Selected prism highlight: bright golden-cream halo & corner bracket ticks
        if (isSelected) {
          ctx.fillStyle = 'rgba(245, 240, 225, 0.14)';
          ctx.beginPath();
          ctx.arc(0, 0, prism.radius + 11, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = `rgba(245, 240, 225, ${0.75 + pulse * 0.25})`;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(0, 0, prism.radius + 7, 0, Math.PI * 2);
          ctx.stroke();

          // 4 crisp selection ticks
          const rIn = prism.radius + 10;
          const rOut = prism.radius + 15;
          ctx.strokeStyle = '#ffd98a';
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          for (let t = 0; t < 4; t += 1) {
            const a = t * (Math.PI * 0.5) + Math.PI * 0.25;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
            ctx.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
            ctx.stroke();
          }
        } else {
          // Subtle interactive ring for non-selected prisms
          ctx.strokeStyle = prism.hovered
            ? '#f5f0e1'
            : `rgba(245, 240, 225, ${pulse * 0.5})`;
          ctx.lineWidth = prism.hovered ? 2.8 : 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, prism.radius + (prism.hovered ? 4 : 2), 0, Math.PI * 2);
          ctx.stroke();
        }

        // Stalk base node
        ctx.fillStyle = isSelected ? '#3e7b47' : '#335938';
        ctx.strokeStyle = isSelected ? '#f5f0e1' : '#8cc275';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Smooth rotation sweep arc trail while prism turns toward targetAngle
        const rotDelta = (prism.targetAngle || 0) - (prism.angle || 0);
        if (Math.abs(rotDelta) > 0.015) {
          ctx.strokeStyle = 'rgba(156, 238, 255, 0.68)';
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(
            0,
            0,
            prism.radius + 4,
            prism.angle,
            prism.targetAngle,
            rotDelta < 0
          );
          ctx.stroke();
        }

        // Rotatable crystal prism & directional indicator ray
        ctx.save();
        ctx.rotate(prism.angle);

        const rayGrad = ctx.createLinearGradient(0, 0, 38, 0);
        rayGrad.addColorStop(0, 'rgba(191, 232, 242, 0.85)');
        rayGrad.addColorStop(1, 'rgba(191, 232, 242, 0)');
        ctx.strokeStyle = rayGrad;
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(38, 0);
        ctx.stroke();

        ctx.fillStyle = isSelected || prism.hovered ? '#d4f5fc' : '#96dce8';
        ctx.strokeStyle = '#f5f0e1';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(15, 0);
        ctx.lineTo(-9, -11);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-9, 11);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#5a402a';
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Compact badge below selected prism showing index & cardinal orientation
        if (isSelected) {
          const dirLabel = cardinalLabels[prism.orientationIndex] || 'E';
          const badgeText = `#${prism.index} \u00b7 ${dirLabel}`;
          ctx.fillStyle = 'rgba(28, 22, 16, 0.88)';
          ctx.strokeStyle = '#ffd98a';
          ctx.lineWidth = 1.2;
          this._roundRect(ctx, -26, prism.radius + 12, 52, 18, 6);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#f5f0e1';
          ctx.font = '700 10px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, 0, prism.radius + 21);
        }

        ctx.restore();
      }
    }

    _drawPlayer(ctx, board) {
      const p = board.player;
      if (!p) {
        return;
      }

      // Draw click/tap destination marker when moving to target
      if (p.targetPos) {
        const pulse = 0.55 + Math.sin(board.ambientTime * 6) * 0.25;
        ctx.save();
        ctx.strokeStyle = `rgba(140, 224, 154, ${pulse})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.targetPos.x, p.targetPos.y, 8 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * -3.2 : 0;
      const stride = p.moving ? Math.sin(p.walkPhase) * 4.5 : 0;

      ctx.save();
      ctx.translate(p.x, p.y);

      // Ground shadow
      ctx.fillStyle = 'rgba(10, 12, 9, 0.36)';
      ctx.beginPath();
      ctx.ellipse(0, 10, 11, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Alternating walking stride pips when moving
      if (p.moving) {
        const perpX = -Math.sin(p.facing) * 5;
        const perpY = Math.cos(p.facing) * 5;
        const fwdX = Math.cos(p.facing) * stride;
        const fwdY = Math.sin(p.facing) * stride;

        ctx.fillStyle = '#36271a';
        ctx.beginPath();
        ctx.arc(perpX + fwdX, 7 + perpY + fwdY * 0.4, 3.2, 0, Math.PI * 2);
        ctx.arc(-perpX - fwdX, 7 - perpY - fwdY * 0.4, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.translate(0, bob);

      // Paddy-green cloak body
      ctx.fillStyle = '#4e9658';
      ctx.strokeStyle = '#f5f0e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bamboo sun/rain hat & direction indicator pip
      ctx.fillStyle = '#d4b47d';
      ctx.strokeStyle = '#5a402a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -1, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const dirX = Math.cos(p.facing) * 8;
      const dirY = Math.sin(p.facing) * 8;
      ctx.fillStyle = '#f5f0e1';
      ctx.beginPath();
      ctx.arc(dirX, dirY, 2.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawInvalidMoveEffects(ctx, board) {
      const effects = board.invalidMoveEffects || [];
      if (effects.length === 0) {
        return;
      }

      for (let i = 0; i < effects.length; i += 1) {
        const fx = effects[i];
        const t = fx.progress;
        const easeOut = 1 - Math.pow(1 - t, 3);
        const alpha = Math.max(0, 1 - t);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(fx.x, fx.y);

        ctx.strokeStyle = '#ff786b';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 10 + easeOut * 16, 0, Math.PI * 2);
        ctx.stroke();

        // Crisp red X icon
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-6, -6);
        ctx.lineTo(6, 6);
        ctx.moveTo(6, -6);
        ctx.lineTo(-6, 6);
        ctx.stroke();

        if (fx.label) {
          ctx.fillStyle = 'rgba(42, 20, 18, 0.9)';
          ctx.strokeStyle = '#ff8b7d';
          ctx.lineWidth = 1.2;
          const pillW = Math.max(78, fx.label.length * 6.8 + 18);
          const yOff = -24 - easeOut * 10;
          this._roundRect(ctx, -pillW * 0.5, yOff - 9, pillW, 18, 6);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#ffd5cf';
          ctx.font = '700 10px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(fx.label, 0, yOff);
        }

        ctx.restore();
      }
    }

    _drawDetectionAlert(ctx, board) {
      const alert = board.detectionAlert;
      if (!alert) {
        return;
      }

      const pulse = 0.65 + Math.sin(alert.timer * 10) * 0.35;

      ctx.save();
      // Alert spotlight line between spotting sentry and player
      ctx.strokeStyle = `rgba(255, 96, 82, ${0.55 + pulse * 0.35})`;
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(alert.sentryX, alert.sentryY);
      ctx.lineTo(alert.x, alert.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Alert rings around both sentry and player
      const points = [
        { x: alert.x, y: alert.y },
        { x: alert.sentryX, y: alert.sentryY },
      ];
      for (let i = 0; i < points.length; i += 1) {
        ctx.fillStyle = 'rgba(255, 82, 68, 0.25)';
        ctx.beginPath();
        ctx.arc(points[i].x, points[i].y, 24 + pulse * 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#ff6b5c';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(points[i].x, points[i].y, 20 + pulse * 5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Floating "SPOTTED!" tag
      ctx.fillStyle = '#ff8b7d';
      ctx.font = '700 13px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SPOTTED!', alert.x, alert.y - 30);

      ctx.restore();
    }

    _drawMovableObjects(ctx, board) {
      const movables = board.movableObjects || [];
      if (movables.length === 0) {
        return;
      }

      const nextVec =
        HillsidePaddy.GRAVITY_VECTORS[board.nextGravityDirection] || { x: 0, y: 1 };

      for (let i = 0; i < movables.length; i += 1) {
        const obj = movables[i];
        const r = obj.radius || 14;

        ctx.save();
        ctx.translate(obj.x, obj.y);

        // Water wake ring when sliding under gravity
        if (obj.sliding) {
          ctx.strokeStyle = 'rgba(140, 232, 255, 0.6)';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Shadow & floating bamboo drift crate
        ctx.fillStyle = 'rgba(10, 12, 9, 0.34)';
        this._roundRect(ctx, -r + 2, -r + 4, r * 2, r * 2, 6);
        ctx.fill();

        ctx.fillStyle = obj.sliding ? '#b8905e' : '#9c7448';
        ctx.strokeStyle = obj.sliding ? '#bfe8f2' : '#f5f0e1';
        ctx.lineWidth = 1.8;
        this._roundRect(ctx, -r, -r, r * 2, r * 2, 6);
        ctx.fill();
        ctx.stroke();

        // Bamboo slat cross details
        ctx.strokeStyle = '#5a402a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-r + 4, -4);
        ctx.lineTo(r - 4, -4);
        ctx.moveTo(-r + 4, 4);
        ctx.lineTo(r - 4, 4);
        ctx.stroke();

        // Pre-shift directional hint arrow on each crate when 1 action remains
        if (board.gravityWarning) {
          const hintDist = r + 9;
          const hx = nextVec.x * hintDist;
          const hy = nextVec.y * hintDist;
          const angle = Math.atan2(nextVec.y, nextVec.x);

          ctx.save();
          ctx.translate(hx, hy);
          ctx.rotate(angle);
          ctx.fillStyle = '#ffd089';
          ctx.beginPath();
          ctx.moveTo(6, 0);
          ctx.lineTo(-4, -4.5);
          ctx.lineTo(-4, 4.5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        ctx.restore();
      }
    }

    _drawGravityTransition(ctx, board) {
      if (!board.gravityShiftTimer || board.gravityShiftTimer <= 0) {
        return;
      }

      const duration = board.gravityShiftDuration || 0.45;
      const t = Math.max(0, Math.min(1, board.gravityShiftTimer / duration));
      const alpha = Math.sin(t * Math.PI);
      const angle = board.gravityAngle || 0;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      ctx.save();

      // Smooth peripheral gravity sweep glow around board edges
      ctx.strokeStyle = `rgba(140, 232, 255, ${alpha * 0.45})`;
      ctx.lineWidth = 6;
      this._roundRect(ctx, 14, 14, 1252, 692, 20);
      ctx.stroke();

      // Subtle directional flow chevrons along top & bottom margins aligned to gravityAngle
      ctx.strokeStyle = `rgba(182, 244, 255, ${alpha * 0.65})`;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const anchors = [
        { x: 220, y: 42 },
        { x: 1060, y: 42 },
        { x: 220, y: 678 },
        { x: 1060, y: 678 },
      ];
      const slide = (1 - t) * 26;
      for (let i = 0; i < anchors.length; i += 1) {
        const a = anchors[i];
        ctx.save();
        ctx.translate(a.x + cos * slide, a.y + sin * slide);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(-7, -6);
        ctx.lineTo(3, 0);
        ctx.lineTo(-7, 6);
        ctx.moveTo(1, -6);
        ctx.lineTo(11, 0);
        ctx.lineTo(1, 6);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }

    _drawGravityWarning(ctx, gameState, board) {
      if (
        gameState !== HillsidePaddy.GAME_STATES.PLAYING ||
        !board.gravityWarning
      ) {
        return;
      }

      const nextLabel =
        (HillsidePaddy.GRAVITY_LABELS &&
          HillsidePaddy.GRAVITY_LABELS[board.nextGravityDirection]) ||
        board.nextGravityDirection;
      const pulse = 0.55 + Math.sin(board.ambientTime * 6.5) * 0.35;

      ctx.save();

      // Subtle warm amber border glow warning
      ctx.strokeStyle = `rgba(255, 196, 108, ${pulse * 0.42})`;
      ctx.lineWidth = 4;
      this._roundRect(ctx, 18, 18, 1244, 684, 18);
      ctx.stroke();

      // Clean top-center warning pill
      const boxW = 310;
      const boxH = 30;
      const boxX = (1280 - boxW) * 0.5;
      const boxY = 24;

      ctx.fillStyle = 'rgba(42, 30, 18, 0.9)';
      ctx.strokeStyle = `rgba(255, 208, 137, ${0.65 + pulse * 0.3})`;
      ctx.lineWidth = 1.6;
      this._roundRect(ctx, boxX, boxY, boxW, boxH, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffd089';
      ctx.font = '700 12px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `GRAVITY SHIFT NEXT ACTION \u2192 ${nextLabel.toUpperCase()}`,
        640,
        boxY + boxH * 0.5
      );

      ctx.restore();
    }

    _drawWaterWarning(ctx, gameState, board) {
      if (
        gameState !== HillsidePaddy.GAME_STATES.PLAYING ||
        (board.waterLevel || 0) < 70
      ) {
        return;
      }

      const pct = Math.min(100, Math.round(board.waterLevel));
      const isCritical = pct >= 85;
      const pulse = 0.55 + Math.sin(board.ambientTime * (isCritical ? 8 : 5)) * 0.35;

      ctx.save();

      if (isCritical) {
        ctx.strokeStyle = `rgba(240, 96, 80, ${0.35 + pulse * 0.35})`;
        ctx.lineWidth = 5;
        this._roundRect(ctx, 12, 12, 1256, 696, 20);
        ctx.stroke();
      }

      const boxW = 340;
      const boxH = 28;
      const boxX = (1280 - boxW) * 0.5;
      const boxY = board.gravityWarning ? 60 : 24;

      ctx.fillStyle = isCritical
        ? 'rgba(58, 22, 20, 0.92)'
        : 'rgba(46, 34, 18, 0.9)';
      ctx.strokeStyle = isCritical
        ? `rgba(255, 126, 110, ${0.7 + pulse * 0.3})`
        : `rgba(242, 184, 92, ${0.65 + pulse * 0.25})`;
      ctx.lineWidth = 1.6;
      this._roundRect(ctx, boxX, boxY, boxW, boxH, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isCritical ? '#ffb2a6' : '#ffd58f';
      ctx.font = '700 11.5px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        isCritical
          ? `DANGER: CRITICAL WATER OVERFLOW (${pct}%)`
          : `HIGH WATER RUNOFF (${pct}%) \u00b7 ALIGN SLUICES`,
        640,
        boxY + boxH * 0.5
      );

      ctx.restore();
    }

    _drawStartAndExitMarkers(ctx, board) {
      if (board.startPoint) {
        const s = board.startPoint;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.strokeStyle = 'rgba(245, 240, 225, 0.35)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = 'rgba(245, 240, 225, 0.52)';
        ctx.font = '700 9px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('START', 0, 26);
        ctx.restore();
      }

      if (board.exitPoint) {
        const ex = board.exitPoint;
        const r = ex.radius || 22;
        const open = Boolean(board.objectiveSatisfied);
        const pulse = 0.65 + Math.sin(board.ambientTime * 4) * 0.25;

        ctx.save();
        ctx.translate(ex.x, ex.y);

        // Outer sanctuary beacon ring
        ctx.fillStyle = open
          ? `rgba(116, 232, 155, ${0.18 + pulse * 0.12})`
          : 'rgba(242, 184, 92, 0.14)';
        ctx.beginPath();
        ctx.arc(0, 0, r + 9, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = open
          ? `rgba(140, 240, 174, ${0.7 + pulse * 0.25})`
          : 'rgba(242, 184, 92, 0.65)';
        ctx.lineWidth = open ? 2.8 : 2;
        if (!open) {
          ctx.setLineDash([5, 5]);
        }
        ctx.beginPath();
        ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Sanctuary shrine pad
        ctx.fillStyle = open ? '#2d6b42' : '#5a432b';
        ctx.strokeStyle = open ? '#b9ffd0' : '#ffd089';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r - 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Inner lotus/diamond emblem
        ctx.fillStyle = open ? '#d9ffea' : '#ffd089';
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(7, 0);
        ctx.lineTo(0, 8);
        ctx.lineTo(-7, 0);
        ctx.closePath();
        ctx.fill();

        // Exit label badge
        ctx.fillStyle = open ? 'rgba(22, 50, 30, 0.9)' : 'rgba(46, 32, 18, 0.9)';
        ctx.strokeStyle = open ? '#8cf0ae' : '#ffd089';
        ctx.lineWidth = 1.2;
        this._roundRect(ctx, -26, r + 6, 52, 16, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = open ? '#c8ffdc' : '#ffd089';
        ctx.font = '700 9px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(open ? 'EXIT OPEN' : 'LOCKED', 0, r + 14);

        ctx.restore();
      }
    }

    _drawLevelCompleteFx(ctx, board) {
      const fx = board.levelCompleteFx;
      if (!fx) {
        return;
      }

      const t = fx.timer;
      ctx.save();

      const particles = fx.particles || [];
      for (let i = 0; i < particles.length; i += 1) {
        const pt = particles[i];
        const lifeT = pt.life / pt.maxLife;
        const pAlpha = Math.max(0, 1 - lifeT);
        ctx.globalAlpha = pAlpha;
        ctx.fillStyle = pt.color || '#8cf0ae';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (1 - lifeT * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.translate(fx.x, fx.y);

      for (let ring = 0; ring < 3; ring += 1) {
        const localT = (t * 0.9 + ring * 0.3) % 1;
        const alpha = (1 - localT) * 0.85;
        const radius = 20 + localT * 75;
        ctx.strokeStyle = `rgba(140, 240, 174, ${alpha})`;
        ctx.lineWidth = 3 * (1 - localT * 0.5);
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    _drawObjectiveBanner(ctx, gameState, board) {
      if (
        gameState !== HillsidePaddy.GAME_STATES.PLAYING ||
        !board.objective ||
        !board.objective.summary
      ) {
        return;
      }

      const open = Boolean(board.objectiveSatisfied);
      const statusText = open ? 'Exit Open' : 'Reveal & cross safe path';
      const label = `${board.objective.summary}`;

      ctx.save();
      ctx.font = '600 11.5px "Segoe UI", sans-serif';
      const textWidth = ctx.measureText(label).width;
      const statusWidth = ctx.measureText(statusText).width;
      const boxW = Math.min(1160, textWidth + statusWidth + 62);
      const boxH = 26;
      const boxX = (1280 - boxW) * 0.5;
      const boxY = 684;

      ctx.fillStyle = 'rgba(22, 27, 21, 0.84)';
      ctx.strokeStyle = open
        ? 'rgba(140, 240, 174, 0.55)'
        : 'rgba(181, 141, 99, 0.48)';
      ctx.lineWidth = 1.3;
      this._roundRect(ctx, boxX, boxY, boxW, boxH, 999);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e4dcc6';
      ctx.fillText(label, boxX + 14, boxY + boxH * 0.5);

      ctx.textAlign = 'right';
      ctx.fillStyle = open ? '#8cf0ae' : '#ffd089';
      ctx.font = '700 11px "Segoe UI", sans-serif';
      ctx.fillText(statusText, boxX + boxW - 14, boxY + boxH * 0.5);

      ctx.restore();
    }

    _drawRotationEffects(ctx, board) {
      for (let i = 0; i < board.rotationEffects.length; i += 1) {
        const fx = board.rotationEffects[i];
        const t = fx.progress;
        const easeOut = 1 - Math.pow(1 - t, 3);
        const alpha = 1 - t;
        const radius = 22 + easeOut * 30;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = fx.color || '#f5f0e1';
        ctx.lineWidth = 2.5 * (1 - t * 0.5);
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, radius, 0, Math.PI * 2);
        ctx.stroke();

        if (fx.label) {
          ctx.fillStyle = fx.color || '#f5f0e1';
          ctx.font = '700 12px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(fx.label, fx.x, fx.y - 26 - easeOut * 16);
        }

        ctx.restore();
      }
    }

    _drawRain(ctx, w, h, levelConfig, board) {
      const intensity = levelConfig ? levelConfig.rainIntensity : 0.35;
      const mobileFactor = w < 720 ? 0.68 : 1;
      const activeDrops = Math.max(
        14,
        Math.floor(this._rainDrops.length * (0.4 + intensity * 0.6) * mobileFactor)
      );
      const gVec = board && board.gravityVec ? board.gravityVec : { x: 0, y: 1 };

      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';

      for (let i = 0; i < activeDrops; i += 1) {
        const drop = this._rainDrops[i];
        const x = drop.x * w;
        const y = drop.y * h;
        const dx = gVec.x * drop.length * 0.55 - drop.length * 0.16;
        const dy = gVec.y * drop.length * 0.7 + drop.length * 0.3;

        ctx.strokeStyle = `rgba(218, 238, 234, ${drop.alpha})`;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + dx, y + dy);
        ctx.stroke();
      }
    }

    _tracePolyline(ctx, points) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i += 1) {
        ctx.lineTo(points[i].x, points[i].y);
      }
    }

    _getPolylineMidpoint(points) {
      if (points.length === 2) {
        return {
          x: (points[0].x + points[1].x) * 0.5,
          y: (points[0].y + points[1].y) * 0.5,
        };
      }
      const midIndex = Math.floor(points.length / 2);
      return points[midIndex];
    }

    _samplePolyline(points, t) {
      if (points.length < 2) {
        return { x: 0, y: 0, angle: 0 };
      }
      let totalLen = 0;
      const segLens = [];
      for (let i = 0; i < points.length - 1; i += 1) {
        const len = Math.hypot(
          points[i + 1].x - points[i].x,
          points[i + 1].y - points[i].y
        );
        segLens.push(len);
        totalLen += len;
      }
      const targetDist = Math.max(0, Math.min(1, t)) * totalLen;
      let acc = 0;
      for (let i = 0; i < segLens.length; i += 1) {
        const segLen = segLens[i];
        if (acc + segLen >= targetDist || i === segLens.length - 1) {
          const localT = segLen > 0 ? (targetDist - acc) / segLen : 0;
          const a = points[i];
          const b = points[i + 1];
          return {
            x: a.x + (b.x - a.x) * localT,
            y: a.y + (b.y - a.y) * localT,
            angle: Math.atan2(b.y - a.y, b.x - a.x),
          };
        }
        acc += segLen;
      }
      return { x: points[0].x, y: points[0].y, angle: 0 };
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
