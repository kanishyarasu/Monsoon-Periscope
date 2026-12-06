(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  const CARDINAL_LABELS = ['E', 'S', 'W', 'N'];

  /**
   * Builds and updates the 2D hillside paddy game board entities in 1280x720 logical space.
   * Integrates with VisionSystem so prism rotations redirect periscope sightlines,
   * reveal hidden corridors smoothly, highlight safe/blocked paths, and respect obstructions.
   */
  class GameBoard {
    constructor() {
      this.levelId = 1;
      this.terraces = [];
      this.waterChannels = [];
      this.sluiceGates = [];
      this.corridors = [];
      this.obstacles = [];
      this.prismStalks = [];
      this.periscopes = [];
      this.sentries = [];

      this.visionRays = [];
      this.visionImpacts = [];
      this.visionSummary = null;

      this.selectedPrismId = null;
      this.rotationEffects = [];

      this.flowOffset = 0;
      this.ambientTime = 0;
    }

    /**
     * Populates the board layout for the given level configuration and computes initial vision.
     * @param {object} levelConfig
     */
    loadLevel(levelConfig) {
      const id = levelConfig ? levelConfig.id : 1;
      this.levelId = id;

      const layout = this._createLayoutForLevel(levelConfig);
      this.terraces = layout.terraces;
      this.waterChannels = layout.waterChannels;
      this.sluiceGates = layout.sluiceGates;
      this.corridors = layout.corridors;
      this.obstacles = layout.obstacles;
      this.prismStalks = layout.prismStalks;
      this.periscopes = layout.periscopes;
      this.sentries = layout.sentries;
      this.rotationEffects = [];

      this.selectedPrismId =
        this.prismStalks.length > 0 ? this.prismStalks[0].id : null;
      this._syncSelectionFlags();
      this.recomputeVision(true);
    }

    /**
     * Returns the latest vision detection summary for GameStateManager.
     * @returns {object | null}
     */
    getDetectionSummary() {
      return this.visionSummary;
    }

    /**
     * Returns the currently selected prism stalk, if any.
     * @returns {object | null}
     */
    getSelectedPrism() {
      if (!this.selectedPrismId) {
        return null;
      }
      return (
        this.prismStalks.find((prism) => prism.id === this.selectedPrismId) || null
      );
    }

    /**
     * Selects a prism stalk by 0-based index.
     * @param {number} index
     * @returns {object | null}
     */
    selectPrismByIndex(index) {
      if (this.prismStalks.length === 0) {
        return null;
      }
      const normalized =
        ((index % this.prismStalks.length) + this.prismStalks.length) %
        this.prismStalks.length;
      const target = this.prismStalks[normalized];
      this.selectedPrismId = target.id;
      this._syncSelectionFlags();
      return target;
    }

    /**
     * Cycles selection to the previous (-1) or next (+1) prism stalk.
     * @param {number} delta
     * @returns {object | null}
     */
    cycleSelectedPrism(delta) {
      if (this.prismStalks.length === 0) {
        return null;
      }
      const currentIdx = this.prismStalks.findIndex(
        (prism) => prism.id === this.selectedPrismId
      );
      const baseIdx = currentIdx >= 0 ? currentIdx : 0;
      return this.selectPrismByIndex(baseIdx + delta);
    }

    /**
     * Rotates the currently selected prism stalk 90 degrees clockwise.
     * @returns {{rotated: boolean, prismId: string, periscopeId: string | null} | null}
     */
    rotateSelectedPrism() {
      const prism = this.getSelectedPrism() || this.selectPrismByIndex(0);
      if (!prism) {
        return null;
      }
      return this._rotatePrism(prism);
    }

    /**
     * Recomputes periscope vision rays and corridor detection immediately.
     * @param {boolean} snapVisuals
     */
    recomputeVision(snapVisuals = false) {
      if (!HillsidePaddy.VisionSystem) {
        return;
      }

      const prevDetected = new Set();
      for (let i = 0; i < this.corridors.length; i += 1) {
        if (this.corridors[i].detected) {
          prevDetected.add(this.corridors[i].id);
        }
      }

      const result = HillsidePaddy.VisionSystem.compute(this);
      this.visionRays = result.segments;
      this.visionImpacts = result.impacts;
      this.visionSummary = result.summary;

      for (let i = 0; i < this.periscopes.length; i += 1) {
        const scope = this.periscopes[i];
        scope.active = result.summary.hiddenCorridorsRevealed > 0;
      }

      for (let i = 0; i < this.corridors.length; i += 1) {
        const c = this.corridors[i];
        if (snapVisuals) {
          c.revealAlpha = c.detected ? 1 : 0;
        } else if (c.detected && !prevDetected.has(c.id)) {
          const mid = this._getPolylineMidpoint(c.points);
          const fxColor =
            c.type === 'blocked'
              ? '#ff7a6b'
              : c.type === 'hidden'
              ? '#9ceeff'
              : '#8ce696';
          const fxLabel =
            c.type === 'blocked'
              ? 'BLOCKED'
              : c.type === 'hidden'
              ? 'PATH REVEALED'
              : 'SAFE PATH';
          this.rotationEffects.push({
            x: mid.x,
            y: mid.y,
            progress: 0,
            duration: 0.72,
            label: fxLabel,
            color: fxColor,
          });
        }
      }
    }

    /**
     * Advances smooth board animations and updates dynamic sentry vision occlusion.
     * @param {number} dtSeconds
     * @param {string} gameState
     */
    update(dtSeconds, gameState) {
      if (gameState === HillsidePaddy.GAME_STATES.PAUSED) {
        return;
      }

      this.ambientTime += dtSeconds;
      this.flowOffset = (this.flowOffset + dtSeconds * 68) % 1000;

      // Smoothly ease prism stalk clockwise rotations
      for (let i = 0; i < this.prismStalks.length; i += 1) {
        const prism = this.prismStalks[i];
        const diff = prism.targetAngle - prism.angle;
        if (Math.abs(diff) > 0.001) {
          prism.angle += diff * Math.min(1, dtSeconds * 13);
        } else {
          prism.angle = prism.targetAngle;
        }
      }

      // Smoothly ease periscope aim angles
      for (let i = 0; i < this.periscopes.length; i += 1) {
        const scope = this.periscopes[i];
        const aimDiff = scope.targetAimAngle - scope.aimAngle;
        if (Math.abs(aimDiff) > 0.001) {
          scope.aimAngle += aimDiff * Math.min(1, dtSeconds * 11);
        } else {
          scope.aimAngle = scope.targetAimAngle;
        }
      }

      // Smoothly animate corridor reveal / detection highlight transitions
      for (let i = 0; i < this.corridors.length; i += 1) {
        const corridor = this.corridors[i];
        const target = corridor.detected ? 1 : 0;
        const delta = target - corridor.revealAlpha;
        if (Math.abs(delta) > 0.002) {
          corridor.revealAlpha += delta * Math.min(1, dtSeconds * 7.5);
        } else {
          corridor.revealAlpha = target;
        }
      }

      // Advance and prune visual feedback ripples
      for (let i = this.rotationEffects.length - 1; i >= 0; i -= 1) {
        const fx = this.rotationEffects[i];
        fx.progress += dtSeconds / fx.duration;
        if (fx.progress >= 1) {
          this.rotationEffects.splice(i, 1);
        }
      }

      // Move sentries along their visible patrol paths
      for (let i = 0; i < this.sentries.length; i += 1) {
        const sentry = this.sentries[i];
        if (!sentry.path || sentry.path.length < 2) {
          continue;
        }

        sentry.progress += sentry.direction * sentry.speed * dtSeconds;
        if (sentry.progress >= 1) {
          sentry.progress = 1;
          sentry.direction = -1;
        } else if (sentry.progress <= 0) {
          sentry.progress = 0;
          sentry.direction = 1;
        }

        const pos = this._samplePath(sentry.path, sentry.progress);
        sentry.x = pos.x;
        sentry.y = pos.y;
        sentry.facing = sentry.direction >= 0 ? pos.angle : pos.angle + Math.PI;
      }

      // Recompute vision continuously so patrolling sentries dynamically block/unblock rays
      this.recomputeVision(false);
    }

    /**
     * Updates hover state for prism stalks.
     * @param {number} logicalX
     * @param {number} logicalY
     * @returns {boolean} true if pointer is over a rotatable prism stalk
     */
    handlePointerMove(logicalX, logicalY) {
      let hoveringPrism = false;

      for (let i = 0; i < this.prismStalks.length; i += 1) {
        const prism = this.prismStalks[i];
        const hit =
          this._dist(logicalX, logicalY, prism.x, prism.y) <= prism.radius + 12;
        prism.hovered = hit;
        if (hit) {
          hoveringPrism = true;
        }
      }

      return hoveringPrism;
    }

    clearHover() {
      for (let i = 0; i < this.prismStalks.length; i += 1) {
        this.prismStalks[i].hovered = false;
      }
    }

    /**
     * Selects the clicked/tapped prism stalk and rotates it 90 degrees clockwise.
     * @param {number} logicalX
     * @param {number} logicalY
     * @returns {{rotated: boolean, prismId: string, periscopeId: string | null} | null}
     */
    handlePointerDown(logicalX, logicalY) {
      for (let i = 0; i < this.prismStalks.length; i += 1) {
        const prism = this.prismStalks[i];
        if (
          this._dist(logicalX, logicalY, prism.x, prism.y) <= prism.radius + 14
        ) {
          this.selectedPrismId = prism.id;
          this._syncSelectionFlags();
          return this._rotatePrism(prism);
        }
      }
      return null;
    }

    _rotatePrism(prism) {
      prism.orientationIndex = (prism.orientationIndex + 1) % 4;
      prism.targetAngle += Math.PI / 2;

      const cardinal = CARDINAL_LABELS[prism.orientationIndex];
      this.rotationEffects.push({
        x: prism.x,
        y: prism.y,
        progress: 0,
        duration: 0.55,
        label: `+90\u00b0 ${cardinal}`,
        color: '#f5f0e1',
      });

      const scope = this._updatePeriscopeFromPrism(prism);
      this.recomputeVision(false);

      return {
        rotated: true,
        prismId: prism.id,
        periscopeId: scope ? scope.id : null,
      };
    }

    _updatePeriscopeFromPrism(prism) {
      const scope = this.periscopes.find(
        (item) => item.id === prism.linkedPeriscopeId
      );
      if (!scope) {
        return null;
      }

      const deltaSteps = (prism.orientationIndex - scope.orientationIndex + 4) % 4;
      scope.orientationIndex = prism.orientationIndex;
      if (deltaSteps > 0) {
        scope.targetAimAngle += deltaSteps * (Math.PI / 2);
      }

      this.rotationEffects.push({
        x: scope.x,
        y: scope.y,
        progress: 0,
        duration: 0.48,
        label: CARDINAL_LABELS[scope.orientationIndex],
        color: '#8ce8ff',
      });

      return scope;
    }

    _syncSelectionFlags() {
      for (let i = 0; i < this.prismStalks.length; i += 1) {
        const prism = this.prismStalks[i];
        prism.selected = prism.id === this.selectedPrismId;
      }
    }

    _dist(x1, y1, x2, y2) {
      return Math.hypot(x2 - x1, y2 - y1);
    }

    _getPolylineMidpoint(points) {
      if (points.length === 2) {
        return {
          x: (points[0].x + points[1].x) * 0.5,
          y: (points[0].y + points[1].y) * 0.5,
        };
      }
      return points[Math.floor(points.length / 2)];
    }

    _samplePath(points, t) {
      if (points.length === 2) {
        const a = points[0];
        const b = points[1];
        return {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          angle: Math.atan2(b.y - a.y, b.x - a.x),
        };
      }

      let totalLen = 0;
      const segLens = [];
      for (let i = 0; i < points.length - 1; i += 1) {
        const len = this._dist(
          points[i].x,
          points[i].y,
          points[i + 1].x,
          points[i + 1].y
        );
        segLens.push(len);
        totalLen += len;
      }

      const targetDist = t * totalLen;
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

    /**
     * Generates an orthogonal sightline-aligned hillside terrace board within 1280x720.
     * Sightline axes: Y = 180, 376, 580 and X = 215, 375, 880, 1060.
     */
    _createLayoutForLevel(levelConfig) {
      const id = levelConfig ? levelConfig.id : 1;

      const terraces = [
        {
          id: 'terrace-source',
          label: 'Upper Spring',
          x: 110,
          y: 124,
          width: 330,
          height: 112,
          tier: 0,
        },
        {
          id: 'terrace-ridge-east',
          label: 'East Crest',
          x: 760,
          y: 124,
          width: 390,
          height: 112,
          tier: 0,
        },
        {
          id: 'terrace-mid-west',
          label: 'West Paddy',
          x: 120,
          y: 316,
          width: 360,
          height: 120,
          tier: 1,
        },
        {
          id: 'terrace-mid-east',
          label: 'Sluice Terrace',
          x: 690,
          y: 316,
          width: 450,
          height: 120,
          tier: 1,
        },
        {
          id: 'terrace-lower-west',
          label: 'Valley Basin',
          x: 150,
          y: 520,
          width: 420,
          height: 124,
          tier: 2,
        },
        {
          id: 'terrace-lower-east',
          label: 'Outflow Pool',
          x: 720,
          y: 520,
          width: 410,
          height: 124,
          tier: 2,
        },
      ];

      if (id >= 4) {
        terraces.push({
          id: 'terrace-center-step',
          label: 'Center Weir',
          x: 500,
          y: 214,
          width: 220,
          height: 82,
          tier: 0,
        });
      }

      const waterChannels = [
        {
          id: 'channel-top-west',
          width: 24,
          flowSpeed: 1.0,
          points: [
            { x: 165, y: 84 },
            { x: 165, y: 180 },
            { x: 375, y: 180 },
            { x: 375, y: 316 },
          ],
        },
        {
          id: 'channel-top-cross',
          width: 22,
          flowSpeed: 0.9,
          points: [
            { x: 440, y: 180 },
            { x: 760, y: 180 },
            { x: 960, y: 180 },
            { x: 960, y: 316 },
          ],
        },
        {
          id: 'channel-mid-cascade',
          width: 24,
          flowSpeed: 1.15,
          points: [
            { x: 295, y: 436 },
            { x: 295, y: 580 },
            { x: 570, y: 580 },
          ],
        },
        {
          id: 'channel-east-drop',
          width: 22,
          flowSpeed: 1.05,
          points: [
            { x: 960, y: 436 },
            { x: 960, y: 580 },
            { x: 1110, y: 580 },
          ],
        },
      ];

      const sluiceGates = [
        { id: 'sluice-1', x: 375, y: 276, orientation: 'horizontal' },
        { id: 'sluice-2', x: 600, y: 180, orientation: 'vertical' },
        { id: 'sluice-3', x: 295, y: 478, orientation: 'horizontal' },
        { id: 'sluice-4', x: 960, y: 478, orientation: 'horizontal' },
      ];

      const corridors = [
        {
          id: 'corridor-safe-mid',
          type: 'safe',
          width: 28,
          detected: false,
          revealAlpha: 0,
          points: [
            { x: 480, y: 376 },
            { x: 690, y: 376 },
          ],
        },
        {
          id: 'corridor-safe-east',
          type: 'safe',
          width: 28,
          detected: false,
          revealAlpha: 0,
          points: [
            { x: 880, y: 436 },
            { x: 880, y: 520 },
          ],
        },
        {
          id: 'corridor-safe-low',
          type: 'safe',
          width: 28,
          detected: false,
          revealAlpha: 0,
          points: [
            { x: 570, y: 580 },
            { x: 720, y: 580 },
          ],
        },
        {
          id: 'corridor-blocked-west',
          type: 'blocked',
          width: 26,
          detected: false,
          revealAlpha: 0,
          points: [
            { x: 215, y: 236 },
            { x: 215, y: 316 },
          ],
        },
        {
          id: 'corridor-blocked-east',
          type: 'blocked',
          width: 26,
          detected: false,
          revealAlpha: 0,
          points: [
            { x: 1060, y: 436 },
            { x: 1060, y: 520 },
          ],
        },
        {
          id: 'corridor-hidden-upper',
          type: 'hidden',
          width: 26,
          detected: false,
          revealAlpha: 0,
          points: [
            { x: 880, y: 236 },
            { x: 880, y: 316 },
          ],
        },
        {
          id: 'corridor-hidden-west',
          type: 'hidden',
          width: 26,
          detected: false,
          revealAlpha: 0,
          points: [
            { x: 375, y: 436 },
            { x: 375, y: 520 },
          ],
        },
      ];

      // Static obstacles that block vision beams (boulder barricades on blocked paths + optional rock)
      const obstacles = [
        {
          id: 'obstacle-west',
          x: 215,
          y: 276,
          radius: 18,
          corridorId: 'corridor-blocked-west',
          blockingVision: false,
        },
        {
          id: 'obstacle-east',
          x: 1060,
          y: 478,
          radius: 18,
          corridorId: 'corridor-blocked-east',
          blockingVision: false,
        },
      ];

      if (id >= 2) {
        obstacles.push({
          id: 'obstacle-outflow-rock',
          x: 1045,
          y: 580,
          radius: 16,
          corridorId: null,
          blockingVision: false,
        });
      }

      // Orientation indices: 0 = East, 1 = South, 2 = West, 3 = North (clockwise)
      const prismStalks = [
        {
          id: 'prism-1',
          index: 1,
          x: 375,
          y: 180,
          orientationIndex: 1,
          angle: Math.PI * 0.5,
          targetAngle: Math.PI * 0.5,
          linkedPeriscopeId: 'periscope-2',
          radius: 24,
          hovered: false,
          selected: false,
        },
        {
          id: 'prism-2',
          index: 2,
          x: 880,
          y: 180,
          orientationIndex: 3,
          angle: Math.PI * 1.5,
          targetAngle: Math.PI * 1.5,
          linkedPeriscopeId: null,
          radius: 24,
          hovered: false,
          selected: false,
        },
        {
          id: 'prism-3',
          index: 3,
          x: 375,
          y: 376,
          orientationIndex: 2,
          angle: Math.PI,
          targetAngle: Math.PI,
          linkedPeriscopeId: 'periscope-1',
          radius: 24,
          hovered: false,
          selected: false,
        },
        {
          id: 'prism-4',
          index: 4,
          x: 880,
          y: 580,
          orientationIndex: 3,
          angle: Math.PI * 1.5,
          targetAngle: Math.PI * 1.5,
          linkedPeriscopeId: null,
          radius: 24,
          hovered: false,
          selected: false,
        },
      ];

      if (id >= 5) {
        prismStalks.push({
          id: 'prism-5',
          index: 5,
          x: 610,
          y: 255,
          orientationIndex: 1,
          angle: Math.PI * 0.5,
          targetAngle: Math.PI * 0.5,
          linkedPeriscopeId: null,
          radius: 22,
          hovered: false,
          selected: false,
        });
      }

      // Periscope-1 starts West (2) into prism-2; Periscope-2 starts South (1).
      const periscopes = [
        {
          id: 'periscope-1',
          x: 1060,
          y: 180,
          orientationIndex: 2,
          aimAngle: Math.PI,
          targetAimAngle: Math.PI,
          active: false,
          radius: 24,
        },
        {
          id: 'periscope-2',
          x: 215,
          y: 580,
          orientationIndex: 1,
          aimAngle: Math.PI * 0.5,
          targetAimAngle: Math.PI * 0.5,
          active: false,
          radius: 24,
        },
      ];

      const sentrySpeedScale = 0.16 + Math.min(id, 9) * 0.015;
      const sentries = [
        {
          id: 'sentry-1',
          path: [
            { x: 735, y: 376 },
            { x: 1090, y: 376 },
          ],
          progress: 0.25,
          direction: 1,
          speed: sentrySpeedScale,
          x: 820,
          y: 376,
          facing: 0,
          radius: 17,
          blockingVision: false,
        },
        {
          id: 'sentry-2',
          path: [
            { x: 170, y: 376 },
            { x: 310, y: 376 },
          ],
          progress: 0.75,
          direction: -1,
          speed: sentrySpeedScale * 1.15,
          x: 275,
          y: 376,
          facing: Math.PI,
          radius: 17,
          blockingVision: false,
        },
      ];

      if (id >= 3) {
        sentries.push({
          id: 'sentry-3',
          path: [
            { x: 475, y: 536 },
            { x: 475, y: 626 },
          ],
          progress: 0.35,
          direction: 1,
          speed: sentrySpeedScale * 0.95,
          x: 475,
          y: 568,
          facing: Math.PI * 0.5,
          radius: 17,
          blockingVision: false,
        });
      }

      for (let i = 0; i < sentries.length; i += 1) {
        const s = sentries[i];
        const pos = this._samplePath(s.path, s.progress);
        s.x = pos.x;
        s.y = pos.y;
        s.facing = s.direction >= 0 ? pos.angle : pos.angle + Math.PI;
      }

      return {
        terraces,
        waterChannels,
        sluiceGates,
        corridors,
        obstacles,
        prismStalks,
        periscopes,
        sentries,
      };
    }
  }

  HillsidePaddy.GameBoard = GameBoard;
})(window);
