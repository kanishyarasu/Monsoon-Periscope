(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  const CARDINAL_LABELS = ['E', 'S', 'W', 'N'];

  /**
   * Builds and updates the 2D hillside paddy game board entities in 1280x720 logical space.
   * Supports prism stalk selection, 90-degree clockwise rotation, periscope direction sync,
   * and visual feedback animations without full gameplay/gravity shifting rules.
   */
  class GameBoard {
    constructor() {
      this.levelId = 1;
      this.terraces = [];
      this.waterChannels = [];
      this.sluiceGates = [];
      this.corridors = [];
      this.prismStalks = [];
      this.periscopes = [];
      this.sentries = [];

      this.selectedPrismId = null;
      this.rotationEffects = [];

      this.flowOffset = 0;
      this.ambientTime = 0;
    }

    /**
     * Populates the board layout for the given level configuration.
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
      this.prismStalks = layout.prismStalks;
      this.periscopes = layout.periscopes;
      this.sentries = layout.sentries;
      this.rotationEffects = [];

      this.selectedPrismId =
        this.prismStalks.length > 0 ? this.prismStalks[0].id : null;
      this._syncSelectionFlags();
      this._syncAllPeriscopeReveals(true);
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
     * Advances smooth board animations (water runoff, sentries, prism easing,
     * periscope aim/reveal, and rotation feedback ripples).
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

      // Smoothly ease periscope aim angles and hidden corridor reveals
      for (let i = 0; i < this.periscopes.length; i += 1) {
        const scope = this.periscopes[i];

        const aimDiff = scope.targetAimAngle - scope.aimAngle;
        if (Math.abs(aimDiff) > 0.001) {
          scope.aimAngle += aimDiff * Math.min(1, dtSeconds * 11);
        } else {
          scope.aimAngle = scope.targetAimAngle;
        }

        const target = scope.active ? 1 : 0;
        const delta = target - scope.revealProgress;
        if (Math.abs(delta) > 0.002) {
          scope.revealProgress += delta * Math.min(1, dtSeconds * 7);
        } else {
          scope.revealProgress = target;
        }

        const linked = this.corridors.find(
          (corridor) => corridor.id === scope.targetCorridorId
        );
        if (linked) {
          linked.revealAlpha = scope.revealProgress;
        }
      }

      // Advance and prune rotation visual feedback ripples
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

      scope.active = scope.orientationIndex === scope.revealDirectionIndex;

      this.rotationEffects.push({
        x: scope.x,
        y: scope.y,
        progress: 0,
        duration: 0.5,
        label: scope.active ? 'REVEAL' : CARDINAL_LABELS[scope.orientationIndex],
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

    _syncAllPeriscopeReveals(snapAngles) {
      for (let i = 0; i < this.periscopes.length; i += 1) {
        const scope = this.periscopes[i];
        scope.active = scope.orientationIndex === scope.revealDirectionIndex;
        if (snapAngles) {
          scope.revealProgress = scope.active ? 1 : 0;
        }
        const linked = this.corridors.find(
          (corridor) => corridor.id === scope.targetCorridorId
        );
        if (linked && snapAngles) {
          linked.revealAlpha = scope.revealProgress;
        }
      }
    }

    _dist(x1, y1, x2, y2) {
      return Math.hypot(x2 - x1, y2 - y1);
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
     * Generates a structured hillside terrace board within 1280x720 bounds.
     * Supports all 9 levels with distinct terrace arrangements and entity placements.
     */
    _createLayoutForLevel(levelConfig) {
      const id = levelConfig ? levelConfig.id : 1;
      const variant = (id - 1) % 3;

      const terraces = [
        {
          id: 'terrace-source',
          label: 'Upper Spring',
          x: variant === 1 ? 150 : 110,
          y: 120,
          width: 310,
          height: 112,
          tier: 0,
        },
        {
          id: 'terrace-ridge-east',
          label: 'East Crest',
          x: variant === 2 ? 770 : 810,
          y: 136,
          width: 340,
          height: 112,
          tier: 0,
        },
        {
          id: 'terrace-mid-west',
          label: 'West Paddy',
          x: 120,
          y: 316,
          width: 360,
          height: 124,
          tier: 1,
        },
        {
          id: 'terrace-mid-east',
          label: 'Sluice Terrace',
          x: 690,
          y: 304,
          width: 450,
          height: 128,
          tier: 1,
        },
        {
          id: 'terrace-lower-west',
          label: 'Valley Basin',
          x: 150,
          y: 520,
          width: 420,
          height: 126,
          tier: 2,
        },
        {
          id: 'terrace-lower-east',
          label: 'Outflow Pool',
          x: 720,
          y: 516,
          width: 410,
          height: 126,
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
            { x: 165, y: 172 },
            { x: 375, y: 172 },
            { x: 375, y: 316 },
          ],
        },
        {
          id: 'channel-top-cross',
          width: 22,
          flowSpeed: 0.9,
          points: [
            { x: 420, y: 176 },
            { x: 810, y: 186 },
            { x: 960, y: 186 },
            { x: 960, y: 304 },
          ],
        },
        {
          id: 'channel-mid-cascade',
          width: 24,
          flowSpeed: 1.15,
          points: [
            { x: 295, y: 440 },
            { x: 295, y: 570 },
            { x: 570, y: 570 },
          ],
        },
        {
          id: 'channel-east-drop',
          width: 22,
          flowSpeed: 1.05,
          points: [
            { x: 930, y: 432 },
            { x: 930, y: 575 },
            { x: 1110, y: 575 },
          ],
        },
      ];

      const sluiceGates = [
        { id: 'sluice-1', x: 375, y: 248, orientation: 'horizontal' },
        { id: 'sluice-2', x: 615, y: 181, orientation: 'vertical' },
        { id: 'sluice-3', x: 295, y: 482, orientation: 'horizontal' },
        { id: 'sluice-4', x: 930, y: 474, orientation: 'horizontal' },
      ];

      const corridors = [
        {
          id: 'corridor-safe-mid',
          type: 'safe',
          width: 28,
          revealAlpha: 1,
          points: [
            { x: 480, y: 374 },
            { x: 690, y: 374 },
          ],
        },
        {
          id: 'corridor-safe-low',
          type: 'safe',
          width: 28,
          revealAlpha: 1,
          points: [
            { x: 570, y: 582 },
            { x: 720, y: 582 },
          ],
        },
        {
          id: 'corridor-blocked-west',
          type: 'blocked',
          width: 26,
          revealAlpha: 1,
          points: [
            { x: 210, y: 232 },
            { x: 210, y: 316 },
          ],
        },
        {
          id: 'corridor-blocked-east',
          type: 'blocked',
          width: 26,
          revealAlpha: 1,
          points: [
            { x: 1055, y: 432 },
            { x: 1055, y: 516 },
          ],
        },
        {
          id: 'corridor-hidden-upper',
          type: 'hidden',
          width: 26,
          revealAlpha: 0,
          points: [
            { x: 760, y: 248 },
            { x: 760, y: 304 },
          ],
        },
        {
          id: 'corridor-hidden-bridge',
          type: 'hidden',
          width: 26,
          revealAlpha: 0,
          points: [
            { x: 480, y: 420 },
            { x: 590, y: 468 },
            { x: 720, y: 536 },
          ],
        },
      ];

      // Orientation indices: 0 = East, 1 = South, 2 = West, 3 = North (clockwise)
      const prismStalks = [
        {
          id: 'prism-1',
          index: 1,
          x: 270,
          y: 174,
          orientationIndex: 0,
          angle: 0,
          targetAngle: 0,
          linkedPeriscopeId: 'periscope-1',
          radius: 24,
          hovered: false,
          selected: false,
        },
        {
          id: 'prism-2',
          index: 2,
          x: 880,
          y: 192,
          orientationIndex: 1,
          angle: Math.PI * 0.5,
          targetAngle: Math.PI * 0.5,
          linkedPeriscopeId: 'periscope-1',
          radius: 24,
          hovered: false,
          selected: false,
        },
        {
          id: 'prism-3',
          index: 3,
          x: 370,
          y: 378,
          orientationIndex: 2,
          angle: Math.PI,
          targetAngle: Math.PI,
          linkedPeriscopeId: 'periscope-2',
          radius: 24,
          hovered: false,
          selected: false,
        },
        {
          id: 'prism-4',
          index: 4,
          x: 840,
          y: 578,
          orientationIndex: 3,
          angle: Math.PI * 1.5,
          targetAngle: Math.PI * 1.5,
          linkedPeriscopeId: 'periscope-2',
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
          y: 254,
          orientationIndex: 1,
          angle: Math.PI * 0.5,
          targetAngle: Math.PI * 0.5,
          linkedPeriscopeId: 'periscope-1',
          radius: 22,
          hovered: false,
          selected: false,
        });
      }

      // Periscopes: direction updates clockwise from linked prism orientation.
      // Revealing hidden corridor occurs when aligned with revealDirectionIndex.
      const periscopes = [
        {
          id: 'periscope-1',
          x: 1055,
          y: 190,
          orientationIndex: 0,
          aimAngle: 0,
          targetAimAngle: 0,
          revealDirectionIndex: 2, // West toward corridor-hidden-upper
          active: false,
          revealProgress: 0,
          targetCorridorId: 'corridor-hidden-upper',
          targetPoint: { x: 760, y: 276 },
          radius: 24,
          hovered: false,
        },
        {
          id: 'periscope-2',
          x: 215,
          y: 584,
          orientationIndex: 2,
          aimAngle: Math.PI,
          targetAimAngle: Math.PI,
          revealDirectionIndex: 0, // East toward corridor-hidden-bridge
          active: false,
          revealProgress: 0,
          targetCorridorId: 'corridor-hidden-bridge',
          targetPoint: { x: 590, y: 468 },
          radius: 24,
          hovered: false,
        },
      ];

      const sentrySpeedScale = 0.16 + Math.min(id, 9) * 0.015;
      const sentries = [
        {
          id: 'sentry-1',
          path: [
            { x: 740, y: 368 },
            { x: 1085, y: 368 },
          ],
          progress: 0.2,
          direction: 1,
          speed: sentrySpeedScale,
          x: 740,
          y: 368,
          facing: 0,
          radius: 17,
        },
        {
          id: 'sentry-2',
          path: [
            { x: 170, y: 378 },
            { x: 315, y: 378 },
          ],
          progress: 0.75,
          direction: -1,
          speed: sentrySpeedScale * 1.15,
          x: 280,
          y: 378,
          facing: Math.PI,
          radius: 17,
        },
      ];

      if (id >= 3) {
        sentries.push({
          id: 'sentry-3',
          path: [
            { x: 350, y: 582 },
            { x: 530, y: 582 },
          ],
          progress: 0.45,
          direction: 1,
          speed: sentrySpeedScale * 0.95,
          x: 430,
          y: 582,
          facing: 0,
          radius: 17,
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
        prismStalks,
        periscopes,
        sentries,
      };
    }
  }

  HillsidePaddy.GameBoard = GameBoard;
})(window);
