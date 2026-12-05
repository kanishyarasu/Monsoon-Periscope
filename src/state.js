(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  /**
   * Manages canonical game states and 9-level progression.
   */
  class GameStateManager {
    constructor() {
      const { GAME_STATES } = HillsidePaddy;

      this._state = GAME_STATES.MENU;
      this._currentLevel = 1;
      this._listeners = new Set();

      this._validStates = new Set(Object.values(GAME_STATES));
    }

    /**
     * @returns {string}
     */
    get state() {
      return this._state;
    }

    /**
     * @returns {number} 1-based level index (1..9)
     */
    get currentLevel() {
      return this._currentLevel;
    }

    /**
     * @returns {object}
     */
    get levelConfig() {
      return HillsidePaddy.getLevelConfig(this._currentLevel);
    }

    /**
     * Registers a state change listener.
     * @param {(snapshot: {state: string, previousState: string, level: number, levelConfig: object}) => void} listener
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

    startGame(levelNumber = this._currentLevel) {
      this._currentLevel = Math.max(
        1,
        Math.min(HillsidePaddy.TOTAL_LEVELS, Math.floor(levelNumber))
      );
      this.setState(HillsidePaddy.GAME_STATES.PLAYING);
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

    triggerGameOver() {
      if (this._state === HillsidePaddy.GAME_STATES.PLAYING) {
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
      this.setState(HillsidePaddy.GAME_STATES.MENU);
    }

    _emit(previousState) {
      const snapshot = {
        state: this._state,
        previousState,
        level: this._currentLevel,
        levelConfig: this.levelConfig,
      };
      this._listeners.forEach((listener) => listener(snapshot));
    }
  }

  HillsidePaddy.GameStateManager = GameStateManager;
})(window);
