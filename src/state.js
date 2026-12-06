(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  /**
   * Manages canonical game states, 9-level progression, and HUD telemetry state.
   */
  class GameStateManager {
    constructor() {
      const { GAME_STATES, GRAVITY_DIRECTIONS } = HillsidePaddy;

      this._state = GAME_STATES.MENU;
      this._currentLevel = 1;
      this._runId = 0;
      this._score = 0;
      this._moves = 0;
      this._waterLevel = 0;
      this._gravityDirection = GRAVITY_DIRECTIONS.DOWN;
      this._gravityShiftCount = 0;
      this._soundEnabled = true;
      this._detection = this._createEmptyDetection();
      this._player = this._createEmptyPlayerState();
      this._gameOverReason = '';

      this._listeners = new Set();
      this._validStates = new Set(Object.values(GAME_STATES));
      this._validGravity = new Set(Object.values(GRAVITY_DIRECTIONS));
    }

    get state() {
      return this._state;
    }

    get currentLevel() {
      return this._currentLevel;
    }

    get levelConfig() {
      return HillsidePaddy.getLevelConfig(this._currentLevel);
    }

    get score() {
      return this._score;
    }

    get moves() {
      return this._moves;
    }

    get waterLevel() {
      return this._waterLevel;
    }

    get gravityDirection() {
      return this._gravityDirection;
    }

    get gravityShiftCount() {
      return this._gravityShiftCount;
    }

    get soundEnabled() {
      return this._soundEnabled;
    }

    get detection() {
      return this._detection;
    }

    /**
     * Returns the full state snapshot consumed by UI and renderers.
     */
    getSnapshot(previousState = this._state) {
      const interval = HillsidePaddy.ACTIONS_PER_GRAVITY_SHIFT || 5;
      const order = HillsidePaddy.GRAVITY_ORDER;
      const mod = this._moves % interval;
      const actionsUntilGravityShift = interval - mod;
      const nextGravityDirection =
        order[(this._gravityShiftCount + 1) % order.length];

      return {
        state: this._state,
        previousState,
        runId: this._runId,
        level: this._currentLevel,
        levelConfig: this.levelConfig,
        score: this._score,
        moves: this._moves,
        waterLevel: this._waterLevel,
        gravityDirection: this._gravityDirection,
        gravityShiftCount: this._gravityShiftCount,
        actionsUntilGravityShift,
        nextGravityDirection,
        gravityWarning:
          this._state === HillsidePaddy.GAME_STATES.PLAYING &&
          actionsUntilGravityShift === 1,
        soundEnabled: this._soundEnabled,
        detection: this._detection,
        player: this._player,
        gameOverReason: this._gameOverReason,
      };
    }

    /**
     * Registers a state change listener.
     * @param {(snapshot: object) => void} listener
     * @returns {() => void} unsubscribe callback
     */
    subscribe(listener) {
      this._listeners.add(listener);
      return () => this._listeners.delete(listener);
    }

    /**
     * Transitions to a validated game state and notifies subscribers.
     * @param {string} nextState
     */
    setState(nextState) {
      if (!this._validStates.has(nextState)) {
        throw new Error(`Invalid game state: "${nextState}"`);
      }
      if (this._state === nextState) {
        return;
      }

      const previousState = this._state;
      this._state = nextState;
      this._emit(previousState);
    }

    /**
     * Sets the active level within [1, TOTAL_LEVELS].
     * @param {number} levelNumber
     */
    setLevel(levelNumber) {
      const clamped = Math.max(
        1,
        Math.min(HillsidePaddy.TOTAL_LEVELS, Math.floor(levelNumber))
      );
      if (clamped === this._currentLevel) {
        return;
      }
      this._currentLevel = clamped;
      this._emit(this._state);
    }

    /**
     * Updates HUD metrics (intended for future gameplay hooks).
     * @param {{score?: number, moves?: number, waterLevel?: number, gravityDirection?: string}} metrics
     */
    setHudMetrics(metrics) {
      let changed = false;

      if (typeof metrics.score === 'number' && metrics.score !== this._score) {
        this._score = Math.max(0, Math.floor(metrics.score));
        changed = true;
      }
      if (typeof metrics.moves === 'number' && metrics.moves !== this._moves) {
        this._moves = Math.max(0, Math.floor(metrics.moves));
        changed = true;
      }
      if (typeof metrics.waterLevel === 'number') {
        const clampedWater = Math.max(0, Math.min(100, Math.round(metrics.waterLevel)));
        if (clampedWater !== this._waterLevel) {
          this._waterLevel = clampedWater;
          changed = true;
        }
      }
      if (
        metrics.gravityDirection &&
        this._validGravity.has(metrics.gravityDirection) &&
        metrics.gravityDirection !== this._gravityDirection
      ) {
        this._gravityDirection = metrics.gravityDirection;
        changed = true;
      }

      if (changed) {
        this._emit(this._state);
      }
    }

    /**
     * Increments the HUD action counter by 1 during active play.
     * Rotates gravity 90 degrees clockwise after every 5 actions without resetting actions.
     * @returns {{recorded: boolean, gravityShifted: boolean, gravityDirection: string}}
     */
    recordAction() {
      if (this._state !== HillsidePaddy.GAME_STATES.PLAYING) {
        return {
          recorded: false,
          gravityShifted: false,
          gravityDirection: this._gravityDirection,
        };
      }

      this._moves += 1;

      const interval = HillsidePaddy.ACTIONS_PER_GRAVITY_SHIFT || 5;
      let gravityShifted = false;
      if (this._moves > 0 && this._moves % interval === 0) {
        const order = HillsidePaddy.GRAVITY_ORDER;
        this._gravityShiftCount += 1;
        this._gravityDirection =
          order[this._gravityShiftCount % order.length];
        gravityShifted = true;
      }

      this._emit(this._state);
      return {
        recorded: true,
        gravityShifted,
        gravityDirection: this._gravityDirection,
      };
    }

    /**
     * Updates corridor detection state from the board's VisionSystem.
     * Emits only when detection values change.
     * @param {object} nextDetection
     */
    setDetectionState(nextDetection) {
      if (!nextDetection) {
        return;
      }

      const prev = this._detection;
      const prevIds = prev.detectedCorridorIds.join(',');
      const nextIds = (nextDetection.detectedCorridorIds || []).join(',');

      const changed =
        prev.safeCorridorsDetected !== nextDetection.safeCorridorsDetected ||
        prev.hiddenCorridorsRevealed !== nextDetection.hiddenCorridorsRevealed ||
        prev.blockedPathsDetected !== nextDetection.blockedPathsDetected ||
        prev.blockedBySentry !== nextDetection.blockedBySentry ||
        prevIds !== nextIds;

      if (!changed) {
        return;
      }

      this._detection = {
        safeCorridorsDetected: nextDetection.safeCorridorsDetected || 0,
        totalSafeCorridors: nextDetection.totalSafeCorridors || 0,
        hiddenCorridorsRevealed: nextDetection.hiddenCorridorsRevealed || 0,
        totalHiddenCorridors: nextDetection.totalHiddenCorridors || 0,
        blockedPathsDetected: nextDetection.blockedPathsDetected || 0,
        totalBlockedPaths: nextDetection.totalBlockedPaths || 0,
        blockedBySentry: nextDetection.blockedBySentry || 0,
        detectedCorridorIds: (nextDetection.detectedCorridorIds || []).slice(),
      };

      this._emit(this._state);
    }

    toggleSound() {
      this._soundEnabled = !this._soundEnabled;
      this._emit(this._state);
    }

    startGame(levelNumber = this._currentLevel) {
      const previousState = this._state;
      this._currentLevel = Math.max(
        1,
        Math.min(HillsidePaddy.TOTAL_LEVELS, Math.floor(levelNumber))
      );
      this._runId += 1;
      this._resetLevelMetrics();
      this._state = HillsidePaddy.GAME_STATES.PLAYING;
      this._emit(previousState);
    }

    pause() {
      if (this._state === HillsidePaddy.GAME_STATES.PLAYING) {
        this.setState(HillsidePaddy.GAME_STATES.PAUSED);
      }
    }

    resume() {
      if (this._state === HillsidePaddy.GAME_STATES.PAUSED) {
        this.setState(HillsidePaddy.GAME_STATES.PLAYING);
      }
    }

    completeLevel() {
      if (this._state === HillsidePaddy.GAME_STATES.PLAYING) {
        this.setState(HillsidePaddy.GAME_STATES.LEVEL_COMPLETE);
      }
    }

    /**
     * Updates player position, active zone, and distance traveled after successful movement.
     * Emits to subscribers when entering a new terrace/corridor zone or completing a stride step.
     * @param {{x: number, y: number, zoneId: string, zoneLabel: string, distanceMoved: number}} info
     */
    updatePlayerState(info) {
      if (!info || this._state !== HillsidePaddy.GAME_STATES.PLAYING) {
        return;
      }

      const prevZone = this._player.zoneId;
      const prevSteps = this._player.steps;
      const nextDist = this._player.distanceMoved + (info.distanceMoved || 0);
      const nextSteps = Math.floor(nextDist / 28);

      this._player = {
        x: Math.round(info.x),
        y: Math.round(info.y),
        zoneId: info.zoneId || prevZone,
        zoneLabel: info.zoneLabel || this._player.zoneLabel,
        distanceMoved: nextDist,
        steps: nextSteps,
      };

      if (this._player.zoneId !== prevZone || nextSteps !== prevSteps) {
        this._emit(this._state);
      }
    }

    triggerGameOver(reason = '') {
      if (this._state === HillsidePaddy.GAME_STATES.PLAYING) {
        this._gameOverReason = reason;
        this.setState(HillsidePaddy.GAME_STATES.GAME_OVER);
      }
    }

    nextLevel() {
      const next =
        this._currentLevel < HillsidePaddy.TOTAL_LEVELS
          ? this._currentLevel + 1
          : 1;
      this.startGame(next);
    }

    retryLevel() {
      this.startGame(this._currentLevel);
    }

    returnToMenu() {
      const previousState = this._state;
      this._resetLevelMetrics();
      this._state = HillsidePaddy.GAME_STATES.MENU;
      this._emit(previousState);
    }

    _createEmptyDetection() {
      return {
        safeCorridorsDetected: 0,
        totalSafeCorridors: 0,
        hiddenCorridorsRevealed: 0,
        totalHiddenCorridors: 0,
        blockedPathsDetected: 0,
        totalBlockedPaths: 0,
        blockedBySentry: 0,
        detectedCorridorIds: [],
      };
    }

    _createEmptyPlayerState() {
      return {
        x: 215,
        y: 184,
        zoneId: 'terrace-source',
        zoneLabel: 'Upper Spring',
        distanceMoved: 0,
        steps: 0,
      };
    }

    _resetLevelMetrics() {
      this._moves = 0;
      this._waterLevel = 0;
      this._gravityDirection = HillsidePaddy.GRAVITY_DIRECTIONS.DOWN;
      this._gravityShiftCount = 0;
      this._detection = this._createEmptyDetection();
      this._player = this._createEmptyPlayerState();
      this._gameOverReason = '';
    }

    _emit(previousState) {
      const snapshot = this.getSnapshot(previousState);
      this._listeners.forEach((listener) => listener(snapshot));
    }
  }

  HillsidePaddy.GameStateManager = GameStateManager;
})(window);
