(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  const CARDINAL_LABELS = ['E', 'S', 'W', 'N'];

  /**
   * Builds and updates the 2D hillside paddy game board entities in 1280x720 logical space.
   * Coordinates player movement, smooth sentry patrolling & turning, collision detection,
   * prism rotation, and periscope vision raycasting.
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
      this.movableObjects = [];
      this.player = null;
      this._levelConfig = null;

      this.waterLevel = 12;
      this.waterSplashes = [];
      this.waterWavePhase = 0;

      this.gravityDirection = HillsidePaddy.GRAVITY_DIRECTIONS.DOWN;
      this.gravityShiftCount = 0;
      this.gravityAngle = Math.PI * 0.5;
      this.targetGravityAngle = Math.PI * 0.5;
      this.gravityVec = { x: 0, y: 1 };
      this.gravityShiftTimer = 0;
      this.gravityShiftDuration = 0.55;
      this.gravityWarning = false;
      this.nextGravityDirection = HillsidePaddy.GRAVITY_DIRECTIONS.LEFT;

      this.visionRays = [];
      this.visionImpacts = [];
      this.visionSummary = null;
      this.detectionAlert = null;

      this.selectedPrismId = null;
      this.rotationEffects = [];
      this.invalidMoveEffects = [];

      this.flowOffset = 0;
      this.ambientTime = 0;
      this._lastBlockedFxTime = -10;
    }

    /**
     * Populates the board layout for the given level configuration and computes initial vision.
     * @param {object} levelConfig
     */
    loadLevel(levelConfig) {
      const id = levelConfig ? levelConfig.id : 1;
      this.levelId = id;
      this._levelConfig = levelConfig;

      const layout = this._createLayoutForLevel(levelConfig);
      this.terraces = layout.terraces;
      this.waterChannels = layout.waterChannels;
      this.sluiceGates = layout.sluiceGates;
      this.corridors = layout.corridors;
      this.obstacles = layout.obstacles;
      this.prismStalks = layout.prismStalks;
      this.periscopes = layout.periscopes;
      this.sentries = layout.sentries;
      this.movableObjects = layout.movableObjects;
      this.player = layout.player;

      this.gravityDirection = HillsidePaddy.GRAVITY_DIRECTIONS.DOWN;
      this.gravityShiftCount = 0;
      this.gravityAngle = Math.PI * 0.5;
      this.targetGravityAngle = Math.PI * 0.5;
      this.gravityVec = { x: 0, y: 1 };
      this.gravityShiftTimer = 0;
      this.gravityWarning = false;
      this.nextGravityDirection = HillsidePaddy.GRAVITY_DIRECTIONS.LEFT;

      this.rotationEffects = [];
      this.invalidMoveEffects = [];
      this.detectionAlert = null;
      this._lastBlockedFxTime = -10;

      this.selectedPrismId =
        this.prismStalks.length > 0 ? this.prismStalks[0].id : null;
      this._syncSelectionFlags();
      if (HillsidePaddy.WaterSystem) {
        HillsidePaddy.WaterSystem.initBoard(this);
      }
      this.recomputeVision(true);
    }

    /**
     * Returns the latest vision detection summary for GameStateManager.
     * @returns {object | null}
     */
    getDetectionSummary() {
      return this.visionSummary;
    }

    getSelectedPrism() {
      if (!this.selectedPrismId) {
        return null;
      }
      return (
        this.prismStalks.find((prism) => prism.id === this.selectedPrismId) || null
      );
    }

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

    rotateSelectedPrism() {
      const prism = this.getSelectedPrism() || this.selectPrismByIndex(0);
      if (!prism) {
        return null;
      }
      return this._rotatePrism(prism);
    }

    /**
     * Sets continuous directional movement vector from keyboard controls.
     */
    setPlayerInput(vx, vy) {
      if (!this.player) {
        return;
      }
      this.player.inputVx = vx;
      this.player.inputVy = vy;
      if (vx !== 0 || vy !== 0) {
        this.player.targetPos = null;
      }
    }

    /**
     * Updates the pre-shift warning indicator state.
     */
    setGravityWarning(isWarning, nextDirection) {
      this.gravityWarning = Boolean(isWarning);
      if (nextDirection) {
        this.nextGravityDirection = nextDirection;
      }
    }

    /**
     * Triggers a 90-degree clockwise gravity shift with smooth visual and physics transitions.
     * @param {string} nextDirection
     * @param {number} shiftCount
     * @param {string} upcomingDirection
     */
    applyGravityShift(nextDirection, shiftCount, upcomingDirection) {
      this.gravityDirection = nextDirection;
      this.gravityShiftCount = shiftCount;
      this.targetGravityAngle = Math.PI * 0.5 + shiftCount * (Math.PI * 0.5);
      this.gravityShiftTimer = this.gravityShiftDuration;
      this.gravityWarning = false;
      if (upcomingDirection) {
        this.nextGravityDirection = upcomingDirection;
      }

      const dirLabel =
        HillsidePaddy.GRAVITY_LABELS[nextDirection] || nextDirection;
      this.rotationEffects.push({
        x: HillsidePaddy.LOGICAL_VIEW.WIDTH * 0.5,
        y: 92,
        progress: 0,
        duration: 0.78,
        label: `GRAVITY SHIFT \u2192 ${dirLabel.toUpperCase()}`,
        color: '#8ce8ff',
      });

      if (HillsidePaddy.WaterSystem) {
        HillsidePaddy.WaterSystem.syncOnGravityOrGateChange(this);
      }
    }

    /**
     * Sets a target point on the board for click/tap-to-move.
     */
    setPlayerMoveTarget(x, y) {
      if (!this.player) {
        return;
      }
      this.player.targetPos = { x, y };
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
     * Advances board animations, sentry patrols, player movement, vision, and collision checks.
     * @param {number} dtSeconds
     * @param {string} gameState
     * @returns {{detected: boolean, blockedBump: boolean, reason: string}}
     */
    update(dtSeconds, gameState) {
      const { GAME_STATES } = HillsidePaddy;

      if (this.detectionAlert) {
        this.detectionAlert.timer += dtSeconds;
      }

      if (
        gameState === GAME_STATES.PAUSED ||
        gameState === GAME_STATES.GAME_OVER ||
        gameState === GAME_STATES.LEVEL_COMPLETE
      ) {
        return { detected: false, blockedBump: false, reason: '' };
      }

      this.ambientTime += dtSeconds;
      this.flowOffset = (this.flowOffset + dtSeconds * 68) % 1000;

      // Smoothly rotate continuous gravity angle & vector
      const gravAngleDiff = this.targetGravityAngle - this.gravityAngle;
      if (Math.abs(gravAngleDiff) > 0.001) {
        this.gravityAngle += gravAngleDiff * Math.min(1, dtSeconds * 9.5);
      } else {
        this.gravityAngle = this.targetGravityAngle;
      }
      this.gravityVec.x = Math.cos(this.gravityAngle);
      this.gravityVec.y = Math.sin(this.gravityAngle);

      if (this.gravityShiftTimer > 0) {
        this.gravityShiftTimer = Math.max(0, this.gravityShiftTimer - dtSeconds);
      }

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

      // Advance and prune visual feedback ripples & invalid move markers
      for (let i = this.rotationEffects.length - 1; i >= 0; i -= 1) {
        const fx = this.rotationEffects[i];
        fx.progress += dtSeconds / fx.duration;
        if (fx.progress >= 1) {
          this.rotationEffects.splice(i, 1);
        }
      }

      for (let i = this.invalidMoveEffects.length - 1; i >= 0; i -= 1) {
        const fx = this.invalidMoveEffects[i];
        fx.progress += dtSeconds / fx.duration;
        if (fx.progress >= 1) {
          this.invalidMoveEffects.splice(i, 1);
        }
      }

      // Update sentry patrols and smooth endpoint turning animations
      this._updateSentries(dtSeconds);

      let playerMoveResult = {
        movedDist: 0,
        blockedBump: false,
        zoneId: null,
        zoneLabel: '',
      };
      let detectionResult = { detected: false, reason: '' };

      if (gameState === GAME_STATES.PLAYING) {
        this._updateMovableObjects(dtSeconds);
        if (this.player) {
          playerMoveResult = this._updatePlayer(dtSeconds);
        }
      }

      // Update water runoff, sluice alignment, and overflow detection
      let waterOutcome = { overflowCritical: false, newlyOverflowed: false };
      if (HillsidePaddy.WaterSystem) {
        waterOutcome = HillsidePaddy.WaterSystem.update(
          this,
          dtSeconds,
          gameState,
          this._levelConfig
        );
      }

      if (waterOutcome.overflowCritical) {
        return {
          detected: false,
          overflowCritical: true,
          blockedBump: playerMoveResult.blockedBump,
          playerMoved: playerMoveResult,
          reason: 'Monsoon runoff reached critical overflow limit (100%).',
        };
      }

      // Recompute vision continuously so patrolling sentries dynamically block/unblock rays
      this.recomputeVision(false);

      if (
        gameState === GAME_STATES.PLAYING &&
        this.player &&
        HillsidePaddy.CollisionSystem
      ) {
        const hit = HillsidePaddy.CollisionSystem.checkSentryDetection(
          this,
          this.player
        );
        if (hit.detected) {
          this.detectionAlert = {
            x: hit.hitX,
            y: hit.hitY,
            sentryX: hit.sentry.x,
            sentryY: hit.sentry.y,
            reason: hit.reason,
            timer: 0,
          };
          detectionResult = { detected: true, reason: hit.reason };
        }
      }

      return {
        detected: detectionResult.detected,
        overflowCritical: false,
        blockedBump: playerMoveResult.blockedBump,
        playerMoved: playerMoveResult,
        reason: detectionResult.reason,
      };
    }

    _updateSentries(dtSeconds) {
      for (let i = 0; i < this.sentries.length; i += 1) {
        const sentry = this.sentries[i];
        if (!sentry.path || sentry.path.length < 2) {
          continue;
        }

        if (sentry.turning) {
          sentry.turnTimer -= dtSeconds;
          const t =
            1 -
            Math.max(
              0,
              Math.min(1, sentry.turnTimer / (sentry.turnDuration || 0.45))
            );
          const ease = t * t * (3 - 2 * t);
          const delta = this._normalizeAngle(
            sentry.targetFacing - sentry.startFacing
          );
          sentry.facing = sentry.startFacing + delta * ease;

          if (sentry.turnTimer <= 0) {
            sentry.turning = false;
            sentry.facing = sentry.targetFacing;
          }
          continue;
        }

        sentry.progress += sentry.direction * sentry.speed * dtSeconds;
        if (sentry.progress >= 1 || sentry.progress <= 0) {
          sentry.progress = sentry.progress >= 1 ? 1 : 0;
          sentry.direction *= -1;

          const endPos = this._samplePath(sentry.path, sentry.progress);
          sentry.x = endPos.x;
          sentry.y = endPos.y;

          sentry.turning = true;
          sentry.turnTimer = sentry.turnDuration || 0.45;
          sentry.startFacing = sentry.facing;
          sentry.targetFacing =
            sentry.direction >= 0 ? endPos.angle : endPos.angle + Math.PI;
          continue;
        }

        const pos = this._samplePath(sentry.path, sentry.progress);
        sentry.x = pos.x;
        sentry.y = pos.y;
        const desiredFacing =
          sentry.direction >= 0 ? pos.angle : pos.angle + Math.PI;
        const angleStep = this._normalizeAngle(desiredFacing - sentry.facing);
        sentry.facing += angleStep * Math.min(1, dtSeconds * 12);
      }
    }

    _updateMovableObjects(dtSeconds) {
      if (!this.movableObjects || this.movableObjects.length === 0) {
        return;
      }

      const vec =
        HillsidePaddy.GRAVITY_VECTORS[this.gravityDirection] || { x: 0, y: 1 };
      const isShifting = this.gravityShiftTimer > 0;

      // During a gravity shift surge, crates glide smoothly; afterward a gentle settling drift prevents floating
      const tNorm = isShifting
        ? this.gravityShiftTimer / this.gravityShiftDuration
        : 0;
      const slideSpeed = isShifting ? 340 * Math.sin(tNorm * Math.PI * 0.5) : 0;

      for (let i = 0; i < this.movableObjects.length; i += 1) {
        const obj = this.movableObjects[i];
        obj.sliding = false;

        if (slideSpeed <= 0.5) {
          continue;
        }

        const totalStep = slideSpeed * dtSeconds;
        const substeps = Math.max(1, Math.ceil(totalStep / 4));
        const subDx = (vec.x * totalStep) / substeps;
        const subDy = (vec.y * totalStep) / substeps;

        for (let s = 0; s < substeps; s += 1) {
          if (!HillsidePaddy.CollisionSystem) {
            obj.x += subDx;
            obj.y += subDy;
            obj.sliding = true;
            continue;
          }

          const res = HillsidePaddy.CollisionSystem.resolveObjectMovement(
            this,
            obj,
            obj.x + subDx,
            obj.y + subDy
          );
          if (res.x !== obj.x || res.y !== obj.y) {
            obj.x = res.x;
            obj.y = res.y;
            obj.sliding = true;
          }
          if (res.blocked) {
            break;
          }
        }
      }
    }

    _updatePlayer(dtSeconds) {
      const p = this.player;
      const gVec =
        HillsidePaddy.GRAVITY_VECTORS[this.gravityDirection] || { x: 0, y: 1 };

      let moveDx = p.inputVx;
      let moveDy = p.inputVy;
      let hasManualInput = false;

      if (moveDx !== 0 || moveDy !== 0) {
        const len = Math.hypot(moveDx, moveDy);
        moveDx /= len;
        moveDy /= len;
        hasManualInput = true;
      } else if (p.targetPos) {
        const dx = p.targetPos.x - p.x;
        const dy = p.targetPos.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 6) {
          p.targetPos = null;
          p.moving = false;
        } else {
          moveDx = dx / dist;
          moveDy = dy / dist;
          hasManualInput = true;
        }
      }

      // Gravity surge gently nudges the player during a gravity shift without trapping
      const surgeScale =
        this.gravityShiftTimer > 0
          ? 64 * (this.gravityShiftTimer / this.gravityShiftDuration)
          : 0;

      if (!hasManualInput && surgeScale <= 0.5) {
        p.moving = false;
        return { movedDist: 0, blockedBump: false, zoneId: null, zoneLabel: '' };
      }

      // Moving with gravity is slightly faster; moving against gravity has gentle resistance
      let speedMultiplier = 1;
      if (hasManualInput) {
        const dot = moveDx * gVec.x + moveDy * gVec.y;
        speedMultiplier = 1 + dot * 0.22;
      }

      const vx =
        (hasManualInput ? moveDx * p.moveSpeed * speedMultiplier : 0) +
        gVec.x * surgeScale;
      const vy =
        (hasManualInput ? moveDy * p.moveSpeed * speedMultiplier : 0) +
        gVec.y * surgeScale;

      const desiredX = p.x + vx * dtSeconds;
      const desiredY = p.y + vy * dtSeconds;

      let resolved = {
        x: desiredX,
        y: desiredY,
        blockedByPatrol: false,
        blockedByObstacle: false,
        blockedByBoundary: false,
        blockedReason: '',
      };
      if (HillsidePaddy.CollisionSystem) {
        resolved = HillsidePaddy.CollisionSystem.resolvePlayerMovement(
          this,
          p,
          desiredX,
          desiredY
        );
      }

      const movedDist = Math.hypot(resolved.x - p.x, resolved.y - p.y);
      p.x = resolved.x;
      p.y = resolved.y;

      let zoneInfo = { zoneId: null, zoneLabel: '' };
      if (movedDist > 0.15) {
        p.moving = true;
        p.walkPhase += dtSeconds * 11;
        if (hasManualInput) {
          const targetAngle = Math.atan2(moveDy, moveDx);
          const angleDelta = this._normalizeAngle(targetAngle - p.facing);
          p.facing += angleDelta * Math.min(1, dtSeconds * 14);
        }
        if (HillsidePaddy.CollisionSystem) {
          zoneInfo = HillsidePaddy.CollisionSystem.getPlayerZone(this, p.x, p.y);
        }
      } else {
        p.moving = false;
        if (p.targetPos) {
          p.targetPos = null;
        }
      }

      let blockedBump = false;
      const hitInvalidBoundary =
        resolved.blockedByPatrol ||
        resolved.blockedByObstacle ||
        (resolved.blockedByBoundary && movedDist < 0.25 && hasManualInput);

      if (
        hitInvalidBoundary &&
        this.ambientTime - this._lastBlockedFxTime > 0.48
      ) {
        this._lastBlockedFxTime = this.ambientTime;
        this.invalidMoveEffects.push({
          x: p.x + moveDx * 16,
          y: p.y + moveDy * 16,
          progress: 0,
          duration: 0.58,
          label: resolved.blockedReason || 'BLOCKED',
        });
        blockedBump = true;
      }

      return {
        movedDist,
        blockedBump,
        zoneId: zoneInfo.zoneId,
        zoneLabel: zoneInfo.zoneLabel,
      };
    }

    /**
     * Updates hover state for prism stalks.
     * @param {number} logicalX
     * @param {number} logicalY
     * @returns {boolean} true if pointer is over a rotatable prism stalk
     */
    handlePointerMove(logicalX, logicalY) {
      let hoveringInteractive = false;

      for (let i = 0; i < this.prismStalks.length; i += 1) {
        const prism = this.prismStalks[i];
        const hit =
          this._dist(logicalX, logicalY, prism.x, prism.y) <= prism.radius + 12;
        prism.hovered = hit;
        if (hit) {
          hoveringInteractive = true;
        }
      }

      for (let i = 0; i < this.sluiceGates.length; i += 1) {
        const gate = this.sluiceGates[i];
        const hit = this._dist(logicalX, logicalY, gate.x, gate.y) <= 28;
        gate.hovered = hit;
        if (hit) {
          hoveringInteractive = true;
        }
      }

      return hoveringInteractive;
    }

    clearHover() {
      for (let i = 0; i < this.prismStalks.length; i += 1) {
        this.prismStalks[i].hovered = false;
      }
      for (let i = 0; i < this.sluiceGates.length; i += 1) {
        this.sluiceGates[i].hovered = false;
      }
    }

    /**
     * Handles click/tap on prism stalks, sluice gates, or walkable terrain.
     * @param {number} logicalX
     * @param {number} logicalY
     * @returns {{rotated: boolean, moved: boolean, prismId: string | null, periscopeId: string | null, sluiceId: string | null} | null}
     */
    handlePointerDown(logicalX, logicalY) {
      for (let i = 0; i < this.prismStalks.length; i += 1) {
        const prism = this.prismStalks[i];
        if (
          this._dist(logicalX, logicalY, prism.x, prism.y) <= prism.radius + 14
        ) {
          this.selectedPrismId = prism.id;
          this._syncSelectionFlags();
          const res = this._rotatePrism(prism);
          return {
            rotated: res.rotated,
            moved: false,
            prismId: res.prismId,
            periscopeId: res.periscopeId,
            sluiceId: null,
          };
        }
      }

      for (let i = 0; i < this.sluiceGates.length; i += 1) {
        const gate = this.sluiceGates[i];
        if (this._dist(logicalX, logicalY, gate.x, gate.y) <= 30) {
          return this._rotateSluiceGate(gate);
        }
      }

      // Otherwise set click/tap destination if inside a walkable terrace/corridor
      if (this.player && HillsidePaddy.CollisionSystem) {
        if (
          HillsidePaddy.CollisionSystem.isPointWalkable(
            this,
            logicalX,
            logicalY,
            this.player.radius
          )
        ) {
          this.setPlayerMoveTarget(logicalX, logicalY);
          return {
            rotated: false,
            moved: true,
            invalidMove: false,
            prismId: null,
            periscopeId: null,
            sluiceId: null,
          };
        }

        // Clear visual feedback for invalid click/tap destination
        const reason = HillsidePaddy.CollisionSystem.diagnoseBlockedPoint(
          this,
          logicalX,
          logicalY,
          this.player.radius
        );
        this.invalidMoveEffects.push({
          x: logicalX,
          y: logicalY,
          progress: 0,
          duration: 0.62,
          label: reason,
        });
        return {
          rotated: false,
          moved: false,
          invalidMove: true,
          reason,
          prismId: null,
          periscopeId: null,
          sluiceId: null,
        };
      }

      return null;
    }

    _rotateSluiceGate(gate) {
      gate.orientationIndex = (gate.orientationIndex + 1) % 4;
      gate.targetAngle += Math.PI / 2;

      if (HillsidePaddy.WaterSystem) {
        HillsidePaddy.WaterSystem.syncOnGravityOrGateChange(this);
      }

      const label = gate.aligned
        ? 'SLUICE ALIGNED'
        : `SLUICE ${CARDINAL_LABELS[gate.orientationIndex]}`;
      this.rotationEffects.push({
        x: gate.x,
        y: gate.y,
        progress: 0,
        duration: 0.58,
        label,
        color: gate.aligned ? '#74e89b' : '#bfe8f2',
      });

      return {
        rotated: true,
        moved: false,
        prismId: null,
        periscopeId: null,
        sluiceId: gate.id,
      };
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

    _normalizeAngle(angle) {
      let a = angle;
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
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
          y: 196,
          width: 220,
          height: 92,
          tier: 0,
        });
      }

      const waterChannels = [
        {
          id: 'channel-top-west',
          sluiceId: 'sluice-1',
          overflowCorridorId: 'corridor-safe-mid',
          width: 22,
          flowSpeed: 1.0,
          fill: 0.25,
          overflowing: false,
          flowSign: 1,
          gravityAlignment: 1,
          particles: [],
          points: [
            { x: 165, y: 84 },
            { x: 165, y: 152 },
            { x: 375, y: 152 },
            { x: 375, y: 316 },
          ],
        },
        {
          id: 'channel-top-cross',
          sluiceId: 'sluice-2',
          overflowCorridorId: 'corridor-safe-upper',
          width: 22,
          flowSpeed: 0.9,
          fill: 0.25,
          overflowing: false,
          flowSign: 1,
          gravityAlignment: 1,
          particles: [],
          points: [
            { x: 440, y: 152 },
            { x: 760, y: 152 },
            { x: 960, y: 152 },
            { x: 960, y: 316 },
          ],
        },
        {
          id: 'channel-mid-cascade',
          sluiceId: 'sluice-3',
          overflowCorridorId: 'corridor-safe-low',
          width: 22,
          flowSpeed: 1.15,
          fill: 0.25,
          overflowing: false,
          flowSign: 1,
          gravityAlignment: 1,
          particles: [],
          points: [
            { x: 295, y: 436 },
            { x: 295, y: 580 },
            { x: 570, y: 580 },
          ],
        },
        {
          id: 'channel-east-drop',
          sluiceId: 'sluice-4',
          overflowCorridorId: 'corridor-safe-east',
          width: 22,
          flowSpeed: 1.05,
          fill: 0.25,
          overflowing: false,
          flowSign: 1,
          gravityAlignment: 1,
          particles: [],
          points: [
            { x: 960, y: 436 },
            { x: 960, y: 580 },
            { x: 1110, y: 580 },
          ],
        },
      ];

      // Sluice gates: orientationIndex 0=E, 1=S, 2=W, 3=N; aligned when matching active gravity
      const sluiceGates = [
        {
          id: 'sluice-1',
          x: 375,
          y: 276,
          orientationIndex: 1,
          angle: Math.PI * 0.5,
          targetAngle: Math.PI * 0.5,
          aligned: true,
          hovered: false,
        },
        {
          id: 'sluice-2',
          x: 600,
          y: 152,
          orientationIndex: 0,
          angle: 0,
          targetAngle: 0,
          aligned: false,
          hovered: false,
        },
        {
          id: 'sluice-3',
          x: 295,
          y: 478,
          orientationIndex: 1,
          angle: Math.PI * 0.5,
          targetAngle: Math.PI * 0.5,
          aligned: true,
          hovered: false,
        },
        {
          id: 'sluice-4',
          x: 960,
          y: 478,
          orientationIndex: 2,
          angle: Math.PI,
          targetAngle: Math.PI,
          aligned: false,
          hovered: false,
        },
      ];

      const corridors = [
        {
          id: 'corridor-safe-upper',
          type: 'safe',
          width: 28,
          detected: false,
          revealed: false,
          revealAlpha: 0,
          points: [
            { x: 440, y: 190 },
            { x: 760, y: 190 },
          ],
        },
        {
          id: 'corridor-safe-mid',
          type: 'safe',
          width: 28,
          detected: false,
          revealed: false,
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
          revealed: false,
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
          revealed: false,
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
          startFacing: 0,
          targetFacing: 0,
          turning: false,
          turnTimer: 0,
          turnDuration: 0.45,
          radius: 17,
          visionRange: 86,
          visionHalfAngle: 0.48,
          patrolGuardRadius: 34,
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
          startFacing: Math.PI,
          targetFacing: Math.PI,
          turning: false,
          turnTimer: 0,
          turnDuration: 0.45,
          radius: 17,
          visionRange: 82,
          visionHalfAngle: 0.48,
          patrolGuardRadius: 32,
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
          startFacing: Math.PI * 0.5,
          targetFacing: Math.PI * 0.5,
          turning: false,
          turnTimer: 0,
          turnDuration: 0.45,
          radius: 17,
          visionRange: 78,
          visionHalfAngle: 0.48,
          patrolGuardRadius: 30,
          blockingVision: false,
        });
      }

      for (let i = 0; i < sentries.length; i += 1) {
        const s = sentries[i];
        const pos = this._samplePath(s.path, s.progress);
        s.x = pos.x;
        s.y = pos.y;
        s.facing = s.direction >= 0 ? pos.angle : pos.angle + Math.PI;
        s.startFacing = s.facing;
        s.targetFacing = s.facing;
      }

      const movableObjects = [
        {
          id: 'crate-1',
          x: 145,
          y: 206,
          radius: 14,
          sliding: false,
        },
        {
          id: 'crate-2',
          x: 815,
          y: 206,
          radius: 14,
          sliding: false,
        },
        {
          id: 'crate-3',
          x: 775,
          y: 550,
          radius: 14,
          sliding: false,
        },
      ];

      if (id >= 2) {
        movableObjects.push({
          id: 'crate-4',
          x: 155,
          y: 412,
          radius: 14,
          sliding: false,
        });
      }

      const player = {
        x: 215,
        y: 184,
        radius: 13,
        facing: 0,
        moveSpeed: 215,
        inputVx: 0,
        inputVy: 0,
        targetPos: null,
        walkPhase: 0,
        moving: false,
      };

      return {
        terraces,
        waterChannels,
        sluiceGates,
        corridors,
        obstacles,
        prismStalks,
        periscopes,
        sentries,
        movableObjects,
        player,
      };
    }
  }

  HillsidePaddy.GameBoard = GameBoard;
})(window);
