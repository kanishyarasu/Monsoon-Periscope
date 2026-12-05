(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  /**
   * Top-level game coordinator linking state management, responsive renderer, UI, and frame loop.
   */
  class Game {
    constructor() {
      const canvas = document.getElementById('game-canvas');
      const canvasWrapper = document.getElementById('canvas-wrapper');

      if (!canvas || !canvasWrapper) {
        throw new Error('Required canvas stage elements are missing from the DOM.');
      }

      this.stateManager = new HillsidePaddy.GameStateManager();
      this.renderer = new HillsidePaddy.CanvasRenderer(canvas, canvasWrapper);
      this.ui = new HillsidePaddy.UIManager(this.stateManager);

      this._rafId = null;
      this._lastTimestamp = 0;
      this._tick = (timestamp) => this._loop(timestamp);
    }

    /**
     * Initializes modules and starts the render loop.
     */
    start() {
      this.renderer.init();
      this.ui.init();

      this._lastTimestamp = global.performance.now();
      this._rafId = global.requestAnimationFrame(this._tick);
    }

    /**
     * Stops the frame loop and detaches observers/listeners.
     */
    destroy() {
      if (this._rafId !== null) {
        global.cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
      this.renderer.destroy();
      this.ui.destroy();
    }

    _loop(timestamp) {
      const rawDt = (timestamp - this._lastTimestamp) / 1000;
      this._lastTimestamp = timestamp;

      // Clamp delta time to avoid spikes after tab switching
      const dtSeconds = Math.min(Math.max(rawDt, 0), 0.05);

      this.update(dtSeconds);
      this.render();

      this._rafId = global.requestAnimationFrame(this._tick);
    }

    /**
     * Frame update hook; future gameplay systems plug in here.
     * @param {number} dtSeconds
     */
    update(dtSeconds) {
      this.renderer.update(
        dtSeconds,
        this.stateManager.state,
        this.stateManager.levelConfig
      );
    }

    /**
     * Frame render hook.
     */
    render() {
      this.renderer.render(
        this.stateManager.state,
        this.stateManager.levelConfig
      );
    }
  }

  HillsidePaddy.Game = Game;
})(window);
