(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  const CARDINAL_LABELS = ['E', 'S', 'W', 'N'];

  /**
   * Builds and updates the 2D hillside paddy game board entities in 1280x720 logical space.
   * Coordinates player movement, smooth sentry patrolling & turning, collision detection,
   * prism rotation, periscope vision raycasting, water overflow, and exit objectives.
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
      this.startPoint = null;
      this.exitPoint = null;
      this.objective = null;
      this._levelConfig = null;

      this.traversedCorridorIds = new Set();
      this.objectiveSatisfied = false;
      this.levelCompleteFx = null;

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
      this.startPoint = layout.startPoint;
      this.exitPoint = layout.exitPoint;
      this.objective = levelConfig ? levelConfig.objective || null : null;

      this.traversedCorridorIds = new Set();
      this.objectiveSatisfied = false;
      this.levelCompleteFx = null;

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
      this._evaluateObjectives();
    }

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

    setGravityWarning(isWarning, nextDirection) {
      this.gravityWarning = Boolean(isWarning);
      if (nextDirection) {
        this.nextGravityDirection = nextDirection;
      }
    }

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

    setPlayerMoveTarget(x, y) {
      if (!this.player) {
        return;
      }
      this.player.targetPos = { x, y };
    }

    recomputeVision(snapVisuals = false) {
      if (!HillsidePaddy.VisionSystem) {
        return { periscopeActivated: false };
      }

      const prevScopeActive = this.periscopes.some((s) => s.active);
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

      let anyScopeActive = false;
      for (let i = 0; i < this.periscopes.length; i += 1) {
        const scope = this.periscopes[i];
        scope.active = result.summary.hiddenCorridorsRevealed > 0;
        if (scope.active) {
          anyScopeActive = true;
        }
      }
      const periscopeActivated = !snapVisuals && !prevScopeActive && anyScopeActive;

      for (let i = 0; i < this.corridors.length; i += 1) {
        const c = this.corridors[i];
        if (snapVisuals) {
          c.revealAlpha = c.detected ? 1 : 0;
          c.revealPulse = 0;
        } else if (c.detected && !prevDetected.has(c.id)) {
          c.revealPulse = 1;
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

      return { periscopeActivated };
    }

    /**
     * Advances board animations, sentry patrols, player movement, vision, water, and completion.
     * @param {number} dtSeconds
     * @param {string} gameState
     * @returns {object}
     */
    update(dtSeconds, gameState) {
      const { GAME_STATES } = HillsidePaddy;

      if (this.detectionAlert) {
        this.detectionAlert.timer += dtSeconds;
      }
      if (this.levelCompleteFx) {
        this._updateLevelCompleteFx(dtSeconds);
      }

      if (
        gameState === GAME_STATES.PAUSED ||
        gameState === GAME_STATES.GAME_OVER ||
        gameState === GAME_STATES.LEVEL_COMPLETE
      ) {
        if (gameState === GAME_STATES.LEVEL_COMPLETE) {
          for (let i = this.rotationEffects.length - 1; i >= 0; i -= 1) {
            const fx = this.rotationEffects[i];
            fx.progress += dtSeconds / fx.duration;
            if (fx.progress >= 1) {
              this.rotationEffects.splice(i, 1);
            }
          }
        }
        return {
          detected: false,
          overflowCritical: false,
          levelCompleted: false,
          blockedBump: false,
          playerMoved: { movedDist: 0, zoneId: null, zoneLabel: '' },
          reason: '',
        };
      }

      this.ambientTime += dtSeconds;
      this.flowOffset = (this.flowOffset + dtSeconds * 68) % 1000;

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

      for (let i = 0; i < this.prismStalks.length; i += 1) {
        const prism = this.prismStalks[i];
        const diff = prism.targetAngle - prism.angle;
        if (Math.abs(diff) > 0.001) {
          prism.angle += diff * Math.min(1, dtSeconds * 13);
        } else {
          prism.angle = prism.targetAngle;
        }
      }

      for (let i = 0; i < this.periscopes.length; i += 1) {
        const scope = this.periscopes[i];
        const aimDiff = scope.targetAimAngle - scope.aimAngle;
        if (Math.abs(aimDiff) > 0.001) {
          scope.aimAngle += aimDiff * Math.min(1, dtSeconds * 11);
        } else {
          scope.aimAngle = scope.targetAimAngle;
        }
      }

      for (let i = 0; i < this.corridors.length; i += 1) {
        const corridor = this.corridors[i];
        const target = corridor.detected ? 1 : 0;
        const delta = target - corridor.revealAlpha;
        if (Math.abs(delta) > 0.002) {
          corridor.revealAlpha += delta * Math.min(1, dtSeconds * 7.5);
        } else {
          corridor.revealAlpha = target;
        }
        if (corridor.revealPulse > 0) {
          corridor.revealPulse = Math.max(
            0,
            corridor.revealPulse - dtSeconds * 1.35
          );
        }
      }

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
          this._recordTraversedCorridors();
        }
      }

      let waterOutcome = {
        overflowCritical: false,
        newlyOverflowed: false,
        newlySplashed: false,
      };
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
          newlyOverflowed: Boolean(waterOutcome.newlyOverflowed),
          newlySplashed: Boolean(waterOutcome.newlySplashed),
          periscopeActivated: false,
          levelCompleted: false,
          blockedBump: playerMoveResult.blockedBump,
          playerMoved: playerMoveResult,
          reason: 'Monsoon runoff reached critical overflow limit (100%).',
        };
      }

      const visionOutcome = this.recomputeVision(false);
      this._evaluateObjectives();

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

      // Check level completion only if safe from sentries and overflow, and objectives satisfied
      let levelCompleted = false;
      if (
        gameState === GAME_STATES.PLAYING &&
        !detectionResult.detected &&
        this.waterLevel < 100 &&
        this.player &&
        this.exitPoint
      ) {
        const distToExit = this._dist(
          this.player.x,
          this.player.y,
          this.exitPoint.x,
          this.exitPoint.y
        );
        const exitThreshold =
          (this.player.radius || 13) + (this.exitPoint.radius || 22) - 2;
        if (distToExit <= exitThreshold && this.objectiveSatisfied) {
          levelCompleted = true;
          this.levelCompleteFx = {
            x: this.exitPoint.x,
            y: this.exitPoint.y,
            timer: 0,
            particles: this._createCompletionParticles(
              this.exitPoint.x,
              this.exitPoint.y
            ),
          };
          this.rotationEffects.push({
            x: this.exitPoint.x,
            y: this.exitPoint.y,
            progress: 0,
            duration: 0.9,
            label: 'TERRACE CLEARED!',
            color: '#8cf0ae',
          });
        }
      }

      return {
        detected: detectionResult.detected,
        overflowCritical: false,
        newlyOverflowed: Boolean(waterOutcome.newlyOverflowed),
        newlySplashed: Boolean(waterOutcome.newlySplashed),
        periscopeActivated: Boolean(visionOutcome && visionOutcome.periscopeActivated),
        levelCompleted,
        blockedBump: playerMoveResult.blockedBump,
        playerMoved: playerMoveResult,
        reason: detectionResult.reason,
      };
    }

    _createCompletionParticles(originX, originY) {
      const colors = ['#8cf0ae', '#ffd98a', '#9ceeff', '#f5f0e1'];
      const particles = [];
      for (let i = 0; i < 28; i += 1) {
        const angle = (Math.PI * 2 * i) / 28 + (Math.random() - 0.5) * 0.25;
        const speed = 55 + Math.random() * 115;
        particles.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 35,
          life: 0,
          maxLife: 0.95 + Math.random() * 0.75,
          size: 2.5 + Math.random() * 3.2,
          color: colors[i % colors.length],
        });
      }
      return particles;
    }

    _updateLevelCompleteFx(dtSeconds) {
      const fx = this.levelCompleteFx;
      if (!fx) {
        return;
      }
      fx.timer += dtSeconds;
      const particles = fx.particles;
      if (!particles) {
        return;
      }
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const pt = particles[i];
        pt.life += dtSeconds;
        if (pt.life >= pt.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        pt.vx *= Math.max(0, 1 - dtSeconds * 1.4);
        pt.vy = pt.vy * Math.max(0, 1 - dtSeconds * 0.8) + 42 * dtSeconds;
        pt.x += pt.vx * dtSeconds;
        pt.y += pt.vy * dtSeconds;
      }
    }

    _recordTraversedCorridors() {
      if (!this.player || !HillsidePaddy.CollisionSystem) {
        return;
      }

      for (let i = 0; i < this.corridors.length; i += 1) {
        const c = this.corridors[i];
        if (c.type === 'blocked' || c.floodBlocked) {
          continue;
        }
        const isUnlocked =
          (c.type === 'safe' && (c.revealed || c.detected)) ||
          (c.type === 'hidden' && (c.detected || (c.revealAlpha || 0) >= 0.45));
        if (!isUnlocked || !c.points || c.points.length < 2) {
          continue;
        }

        const halfWidth = (c.width || 26) * 0.5 + 12;
        for (let p = 0; p < c.points.length - 1; p += 1) {
          const d = HillsidePaddy.CollisionSystem._distancePointToSegment(
            this.player.x,
            this.player.y,
            c.points[p].x,
            c.points[p].y,
            c.points[p + 1].x,
            c.points[p + 1].y
          );
          if (d <= halfWidth) {
            this.traversedCorridorIds.add(c.id);
            break;
          }
        }
      }
    }

    _evaluateObjectives() {
      if (
        !this.objective ||
        !Array.isArray(this.objective.requiredCorridorGroups) ||
        this.objective.requiredCorridorGroups.length === 0
      ) {
        this.objectiveSatisfied = true;
        return;
      }

      const groups = this.objective.requiredCorridorGroups;
      let satisfied = false;

      for (let g = 0; g < groups.length; g += 1) {
        const group = groups[g];
        let allMet = true;
        for (let i = 0; i < group.length; i += 1) {
          const cId = group[i];
          const corridor = this.corridors.find((c) => c.id === cId);
          const isRevealed =
            corridor && (corridor.revealed || corridor.detected);
          if (!isRevealed || !this.traversedCorridorIds.has(cId)) {
            allMet = false;
            break;
          }
        }
        if (allMet) {
          satisfied = true;
          break;
        }
      }

      this.objectiveSatisfied = satisfied;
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

      const surgeScale =
        this.gravityShiftTimer > 0
          ? 64 * (this.gravityShiftTimer / this.gravityShiftDuration)
          : 0;

      if (!hasManualInput && surgeScale <= 0.5) {
        p.moving = false;
        return { movedDist: 0, blockedBump: false, zoneId: null, zoneLabel: '' };
      }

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

    handlePointerDown(logicalX, logicalY, touchPadding = 0) {
      const pad = Math.max(0, Number(touchPadding) || 0);
      for (let i = 0; i < this.prismStalks.length; i += 1) {
        const prism = this.prismStalks[i];
        if (
          this._dist(logicalX, logicalY, prism.x, prism.y) <= prism.radius + 14 + pad
        ) {
          this.selectedPrismId = prism.id;
          this._syncSelectionFlags();
          const res = this._rotatePrism(prism);
          return {
            rotated: res.rotated,
            moved: false,
            invalidMove: false,
            prismId: res.prismId,
            periscopeId: res.periscopeId,
            periscopeActivated: Boolean(res.periscopeActivated),
            sluiceId: null,
          };
        }
      }

      for (let i = 0; i < this.sluiceGates.length; i += 1) {
        const gate = this.sluiceGates[i];
        if (this._dist(logicalX, logicalY, gate.x, gate.y) <= 30 + pad) {
          return this._rotateSluiceGate(gate);
        }
      }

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
        invalidMove: false,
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
      const visionOutcome = this.recomputeVision(false);

      return {
        rotated: true,
        prismId: prism.id,
        periscopeId: scope ? scope.id : null,
        periscopeActivated: Boolean(
          visionOutcome && visionOutcome.periscopeActivated
        ),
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
     * Deep-clones the level-specific layout from levels.js and initializes sentry/player spawns.
     */
    _createLayoutForLevel(levelConfig) {
      const source =
        levelConfig && levelConfig.layout
          ? levelConfig.layout
          : HillsidePaddy.getLevelConfig(1).layout;

      const clone = JSON.parse(JSON.stringify(source));
      const sentries = clone.sentries || [];

      for (let i = 0; i < sentries.length; i += 1) {
        const s = sentries[i];
        const pos = this._samplePath(s.path, s.progress);
        s.x = pos.x;
        s.y = pos.y;
        s.facing = s.direction >= 0 ? pos.angle : pos.angle + Math.PI;
        s.startFacing = s.facing;
        s.targetFacing = s.facing;
      }

      const start = clone.startPoint || { x: 195, y: 188 };
      const player = {
        x: start.x,
        y: start.y,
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
        terraces: clone.terraces || [],
        waterChannels: clone.waterChannels || [],
        sluiceGates: clone.sluiceGates || [],
        corridors: clone.corridors || [],
        obstacles: clone.obstacles || [],
        prismStalks: clone.prismStalks || [],
        periscopes: clone.periscopes || [],
        sentries,
        movableObjects: clone.movableObjects || [],
        startPoint: start,
        exitPoint: clone.exitPoint || { x: 1075, y: 438, radius: 22, label: 'EXIT' },
        player,
      };
    }
  }

  HillsidePaddy.GameBoard = GameBoard;
})(window);
