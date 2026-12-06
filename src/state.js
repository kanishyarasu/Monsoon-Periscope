(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});
  const PROGRESS_STORAGE_KEY = 'hillside_paddy_sluices_progress_v1';
  const AUDIO_STORAGE_KEY = 'hillside_paddy_sluices_audio_v1';

  /**
   * Manages canonical game states, 9-level progression, localStorage persistence, and HUD telemetry.
   */
  class GameStateManager {
    constructor() {
      const { GAME_STATES, GRAVITY_DIRECTIONS } = HillsidePaddy;

      const saved = this._loadProgress();
      const savedAudio = this._loadAudioSettings();

      this._state = GAME_STATES.MENU;
      this._highestUnlockedLevel = saved.highestUnlockedLevel;
      this._completedLevels = new Set(saved.completedLevels);
      this._bestScores = saved.bestScores;
      this._bestStars = saved.bestStars;
      this._currentLevel = 1;
      this._runId = 0;
      this._score = saved.totalScore;
      this._moves = 0;
      this._waterLevel = 0;
      this._elapsedSeconds = 0;
      this._gravityDirection = GRAVITY_DIRECTIONS.DOWN;
      this._gravityShiftCount = 0;
      this._soundEnabled = savedAudio.soundEnabled;
      this._musicVolume = savedAudio.musicVolume;
      this._sfxVolume = savedAudio.sfxVolume;
      this._detection = this._createEmptyDetection();
      this._player = this._createEmptyPlayerState();
      this._failedAttemptsByLevel = {};
      this._gameOverReason = '';
      this._lastPenalty = null;
      this._lastCompletion = null;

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

    get musicVolume() {
      return this._musicVolume;
    }

    get sfxVolume() {
      return this._sfxVolume;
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
        highestUnlockedLevel: this._highestUnlockedLevel,
        completedLevels: Array.from(this._completedLevels).sort((a, b) => a - b),
        completedCount: this._completedLevels.size,
        bestStars: Object.assign({}, this._bestStars),
        totalStars: HillsidePaddy.ScoringSystem
          ? HillsidePaddy.ScoringSystem.getTotalStars(this._bestStars)
          : 0,
        maxStars: HillsidePaddy.TOTAL_LEVELS * 3,
        score: this._score,
        moves: this._moves,
        waterLevel: this._waterLevel,
        elapsedSeconds: this._elapsedSeconds,
        gravityDirection: this._gravityDirection,
        gravityShiftCount: this._gravityShiftCount,
        actionsUntilGravityShift,
        nextGravityDirection,
        gravityWarning:
          this._state === HillsidePaddy.GAME_STATES.PLAYING &&
          actionsUntilGravityShift === 1,
        soundEnabled: this._soundEnabled,
        musicVolume: this._musicVolume,
        sfxVolume: this._sfxVolume,
        detection: this._detection,
        player: this._player,
        gameOverReason: this._gameOverReason,
        lastPenalty: this._lastPenalty,
        lastCompletion: this._lastCompletion,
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
      this._saveAudioSettings();
      this._emit(this._state);
    }

    setMusicVolume(volume) {
      const num = Number(volume);
      if (!Number.isFinite(num)) {
        return;
      }
      this._musicVolume = Math.max(0, Math.min(1, num));
      this._saveAudioSettings();
      this._emit(this._state);
    }

    setSfxVolume(volume) {
      const num = Number(volume);
      if (!Number.isFinite(num)) {
        return;
      }
      this._sfxVolume = Math.max(0, Math.min(1, num));
      this._saveAudioSettings();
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

    selectUnlockedLevel(levelNumber) {
      const clamped = Math.max(
        1,
        Math.min(this._highestUnlockedLevel, Math.floor(levelNumber))
      );
      this.setLevel(clamped);
    }

    advanceElapsedTime(dtSeconds) {
      if (this._state === HillsidePaddy.GAME_STATES.PLAYING) {
        this._elapsedSeconds += Math.max(0, dtSeconds);
      }
    }

    completeLevel(waterLevel = this._waterLevel) {
      if (this._state !== HillsidePaddy.GAME_STATES.PLAYING) {
        return;
      }

      const failedAttempts = this._failedAttemptsByLevel[this._currentLevel] || 0;
      const calc = HillsidePaddy.ScoringSystem
        ? HillsidePaddy.ScoringSystem.calculateLevelCompletion({
            level: this._currentLevel,
            moves: this._moves,
            elapsedSeconds: this._elapsedSeconds,
            waterLevel,
            levelFailedAttempts: failedAttempts,
          })
        : {
            basePoints: 700,
            actionBonus: 0,
            safetyBonus: 0,
            timeBonus: 0,
            scoreEarned: 700,
            stars: 1,
          };

      const wasCompleted = this._completedLevels.has(this._currentLevel);
      const prevBest = this._bestScores[this._currentLevel] || 0;

      if (!wasCompleted) {
        this._score += calc.scoreEarned;
      } else if (calc.scoreEarned > prevBest) {
        this._score += calc.scoreEarned - prevBest;
      }

      this._completedLevels.add(this._currentLevel);
      if (calc.scoreEarned > prevBest) {
        this._bestScores[this._currentLevel] = calc.scoreEarned;
      }

      const prevStars = this._bestStars[this._currentLevel] || 0;
      if (calc.stars > prevStars) {
        this._bestStars[this._currentLevel] = calc.stars;
      }

      this._failedAttemptsByLevel[this._currentLevel] = 0;

      const newlyUnlockedLevel = Math.min(
        HillsidePaddy.TOTAL_LEVELS,
        this._currentLevel + 1
      );
      if (newlyUnlockedLevel > this._highestUnlockedLevel) {
        this._highestUnlockedLevel = newlyUnlockedLevel;
      }

      const totalStars = HillsidePaddy.ScoringSystem
        ? HillsidePaddy.ScoringSystem.getTotalStars(this._bestStars)
        : 0;

      this._lastCompletion = {
        level: this._currentLevel,
        levelName: this.levelConfig.name,
        scoreEarned: calc.scoreEarned,
        breakdown: {
          basePoints: calc.basePoints,
          actionBonus: calc.actionBonus,
          safetyBonus: calc.safetyBonus,
          timeBonus: calc.timeBonus,
        },
        stars: calc.stars,
        totalStars,
        maxStars: HillsidePaddy.TOTAL_LEVELS * 3,
        totalScore: this._score,
        moves: this._moves,
        timeSeconds: this._elapsedSeconds,
        unlockedLevel: this._highestUnlockedLevel,
        allCompleted: this._completedLevels.size >= HillsidePaddy.TOTAL_LEVELS,
      };

      this._saveProgress();
      this.setState(HillsidePaddy.GAME_STATES.LEVEL_COMPLETE);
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
        const penalty = HillsidePaddy.ScoringSystem
          ? HillsidePaddy.ScoringSystem.FAILURE_PENALTY
          : 150;
        const prevScore = this._score;
        this._score = Math.max(0, this._score - penalty);
        const deducted = prevScore - this._score;

        this._failedAttemptsByLevel[this._currentLevel] =
          (this._failedAttemptsByLevel[this._currentLevel] || 0) + 1;
        this._lastPenalty = {
          nominal: penalty,
          deducted,
        };
        this._gameOverReason = reason;
        this._saveProgress();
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
      this._runId += 1;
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

    _loadProgress() {
      const fallback = {
        highestUnlockedLevel: 1,
        completedLevels: [],
        bestScores: {},
        bestStars: {},
        totalScore: 0,
      };
      try {
        if (!global.localStorage) {
          return fallback;
        }
        const raw = global.localStorage.getItem(PROGRESS_STORAGE_KEY);
        if (!raw) {
          return fallback;
        }
        const parsed = JSON.parse(raw);
        const highest = Math.max(
          1,
          Math.min(
            HillsidePaddy.TOTAL_LEVELS,
            Number(parsed.highestUnlockedLevel) || 1
          )
        );
        const completed = Array.isArray(parsed.completedLevels)
          ? parsed.completedLevels
              .map((n) => Number(n))
              .filter(
                (n) =>
                  Number.isInteger(n) &&
                  n >= 1 &&
                  n <= HillsidePaddy.TOTAL_LEVELS
              )
          : [];
        const bestScores =
          parsed.bestScores && typeof parsed.bestScores === 'object'
            ? parsed.bestScores
            : {};
        const bestStars =
          parsed.bestStars && typeof parsed.bestStars === 'object'
            ? parsed.bestStars
            : {};

        let totalScore = Number(parsed.totalScore);
        if (!Number.isFinite(totalScore) || totalScore < 0) {
          totalScore = Object.values(bestScores).reduce(
            (sum, val) => sum + (Number(val) || 0),
            0
          );
        }

        return {
          highestUnlockedLevel: highest,
          completedLevels: completed,
          bestScores,
          bestStars,
          totalScore: Math.max(0, Math.floor(totalScore)),
        };
      } catch (_) {
        return fallback;
      }
    }

    _saveProgress() {
      try {
        if (!global.localStorage) {
          return;
        }
        const payload = {
          highestUnlockedLevel: this._highestUnlockedLevel,
          completedLevels: Array.from(this._completedLevels).sort((a, b) => a - b),
          bestScores: this._bestScores,
          bestStars: this._bestStars,
          totalScore: this._score,
        };
        global.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(payload));
      } catch (_) {
        // Ignore storage errors in restricted environments
      }
    }

    _loadAudioSettings() {
      const fallback = {
        soundEnabled: true,
        musicVolume: 0.45,
        sfxVolume: 0.7,
      };
      try {
        if (!global.localStorage) {
          return fallback;
        }
        const raw = global.localStorage.getItem(AUDIO_STORAGE_KEY);
        if (!raw) {
          return fallback;
        }
        const parsed = JSON.parse(raw);
        const musicVol = Number(parsed.musicVolume);
        const sfxVol = Number(parsed.sfxVolume);
        return {
          soundEnabled:
            typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
          musicVolume: Number.isFinite(musicVol)
            ? Math.max(0, Math.min(1, musicVol))
            : fallback.musicVolume,
          sfxVolume: Number.isFinite(sfxVol)
            ? Math.max(0, Math.min(1, sfxVol))
            : fallback.sfxVolume,
        };
      } catch (_) {
        return fallback;
      }
    }

    _saveAudioSettings() {
      try {
        if (!global.localStorage) {
          return;
        }
        const payload = {
          soundEnabled: this._soundEnabled,
          musicVolume: Math.round(this._musicVolume * 100) / 100,
          sfxVolume: Math.round(this._sfxVolume * 100) / 100,
        };
        global.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(payload));
      } catch (_) {
        // Ignore storage errors in restricted environments
      }
    }

    _resetLevelMetrics() {
      this._moves = 0;
      this._waterLevel = 0;
      this._elapsedSeconds = 0;
      this._gravityDirection = HillsidePaddy.GRAVITY_DIRECTIONS.DOWN;
      this._gravityShiftCount = 0;
      this._detection = this._createEmptyDetection();
      this._player = this._createEmptyPlayerState();
      this._gameOverReason = '';
      this._lastPenalty = null;
      this._lastCompletion = null;
    }

    _emit(previousState) {
      const snapshot = this.getSnapshot(previousState);
      this._listeners.forEach((listener) => listener(snapshot));
    }
  }

  HillsidePaddy.GameStateManager = GameStateManager;
})(window);
