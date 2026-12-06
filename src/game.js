(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  /**
   * Top-level game coordinator linking state management, board entities,
   * responsive renderer, UI, and frame loop.
   */
  class Game {
    constructor() {
      const canvas = document.getElementById('game-canvas');
      const canvasWrapper = document.getElementById('canvas-wrapper');

      if (!canvas || !canvasWrapper) {
        throw new Error('Required canvas stage elements are missing from the DOM.');
      }

      this.canvas = canvas;
      this.stateManager = new HillsidePaddy.GameStateManager();
      this.board = new HillsidePaddy.GameBoard();
      this.renderer = new HillsidePaddy.CanvasRenderer(canvas, canvasWrapper);
      this.ui = new HillsidePaddy.UIManager(this.stateManager);

      this._rafId = null;
      this._lastTimestamp = 0;
      this._unsubscribeState = null;

      this._tick = (timestamp) => this._loop(timestamp);
      this._onPointerMove = (event) => this._handlePointerMove(event);
      this._onPointerDown = (event) => this._handlePointerDown(event);
      this._onPointerLeave = () => this._handlePointerLeave();
    }

    /**
     * Initializes modules, loads the active level board, and starts the render loop.
     */
    start() {
      this.renderer.init();
      this.ui.init();
      this.board.loadLevel(this.stateManager.levelConfig);

      this._unsubscribeState = this.stateManager.subscribe((snapshot) =>
        this._handleStateChange(snapshot)
      );

      this.canvas.addEventListener('pointermove', this._onPointerMove);
      this.canvas.addEventListener('pointerdown', this._onPointerDown);
      this.canvas.addEventListener('pointerleave', this._onPointerLeave);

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
      if (this._unsubscribeState) {
        this._unsubscribeState();
        this._unsubscribeState = null;
      }
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      this.canvas.removeEventListener('pointerleave', this._onPointerLeave);

      this.renderer.destroy();
      this.ui.destroy();
    }

    _handleStateChange(snapshot) {
      const { GAME_STATES } = HillsidePaddy;

      if (snapshot.state !== GAME_STATES.PLAYING) {
        this.board.clearHover();
        this.canvas.style.cursor = 'default';
      }

      if (
        snapshot.state === GAME_STATES.PLAYING &&
        snapshot.previousState !== GAME_STATES.PAUSED
      ) {
        this.board.loadLevel(snapshot.levelConfig);
      } else if (snapshot.level !== this.board.levelId) {
        this.board.loadLevel(snapshot.levelConfig);
      }
    }

    _handlePointerMove(event) {
      if (this.stateManager.state !== HillsidePaddy.GAME_STATES.PLAYING) {
        return;
      }
      const point = this.renderer.screenToLogical(event.clientX, event.clientY);
      const hovering = this.board.handlePointerMove(point.x, point.y);
      this.canvas.style.cursor = hovering ? 'pointer' : 'default';
    }

    _handlePointerDown(event) {
      if (this.stateManager.state !== HillsidePaddy.GAME_STATES.PLAYING) {
        return;
      }
      const point = this.renderer.screenToLogical(event.clientX, event.clientY);
      this.board.handlePointerClick(point.x, point.y);
    }

    _handlePointerLeave() {
      this.board.clearHover();
      this.canvas.style.cursor = 'default';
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
     * Frame update hook advancing ambient rain and board animations.
     * @param {number} dtSeconds
     */
    update(dtSeconds) {
      const state = this.stateManager.state;
      this.renderer.update(dtSeconds, state, this.stateManager.levelConfig);
      this.board.update(dtSeconds, state);
    }

    /**
     * Frame render hook drawing backdrop and main game board.
     */
    render() {
      this.renderer.render(
        this.stateManager.state,
        this.stateManager.levelConfig,
        this.board
      );
    }
  }

  HillsidePaddy.Game = Game;
})(window);
