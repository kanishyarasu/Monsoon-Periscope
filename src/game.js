(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  /**
   * Top-level game coordinator linking state management, board entities,
   * player movement, prism/periscope controls, collision/detection audio, and render loop.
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
      this.sound = new HillsidePaddy.SoundEffects();
      this.board = new HillsidePaddy.GameBoard();
      this.renderer = new HillsidePaddy.CanvasRenderer(canvas, canvasWrapper);
      this.ui = new HillsidePaddy.UIManager(this.stateManager, this.sound);

      this._rafId = null;
      this._lastTimestamp = 0;
      this._unsubscribeState = null;
      this._loadedRunId = -1;
      this._keysDown = new Set();
      this._needsRender = true;
      this._activeTouchPointerId = null;

      this._tick = (timestamp) => this._loop(timestamp);
      this._onPointerMove = (event) => this._handlePointerMove(event);
      this._onPointerDown = (event) => this._handlePointerDown(event);
      this._onPointerUp = (event) => this._handlePointerUp(event);
      this._onPointerLeave = () => this._handlePointerLeave();
      this._onTouchMoveGuard = (event) => {
        if (event.cancelable) {
          event.preventDefault();
        }
      };
      this._onKeyDown = (event) => this._handleKeyDown(event);
      this._onKeyUp = (event) => this._handleKeyUp(event);
      this._onBlur = () => this._clearMovementKeys();
      this._onResize = () => {
        this._needsRender = true;
      };
      this._onVisibilityChange = () => {
        this.sound.setDocumentHidden(Boolean(document.hidden));
        if (document.hidden) {
          this._clearMovementKeys();
        } else {
          this._needsRender = true;
          this._lastTimestamp = global.performance.now();
        }
      };
      this._onFirstGesture = () => {
        this.sound.unlock();
      };
    }

    /**
     * Initializes modules, loads the active level board, and starts the render loop.
     */
    start() {
      this.renderer.setOnResize(() => {
        this._needsRender = true;
      });
      this.renderer.init();
      this.ui.init();

      const snapshot = this.stateManager.getSnapshot();
      this._syncAudioWithSnapshot(snapshot);
      this.board.loadLevel(this.stateManager.levelConfig);
      this._loadedRunId = snapshot.runId;
      this.stateManager.setHudMetrics({ waterLevel: this.board.waterLevel });
      this.stateManager.setDetectionState(this.board.getDetectionSummary());

      this._unsubscribeState = this.stateManager.subscribe((nextSnapshot) =>
        this._handleStateChange(nextSnapshot)
      );

      this.canvas.addEventListener('pointermove', this._onPointerMove);
      this.canvas.addEventListener('pointerdown', this._onPointerDown);
      this.canvas.addEventListener('pointerup', this._onPointerUp);
      this.canvas.addEventListener('pointercancel', this._onPointerUp);
      this.canvas.addEventListener('pointerleave', this._onPointerLeave);
      this.canvas.addEventListener('touchmove', this._onTouchMoveGuard, {
        passive: false,
      });
      global.addEventListener('keydown', this._onKeyDown);
      global.addEventListener('keyup', this._onKeyUp);
      global.addEventListener('blur', this._onBlur);
      global.addEventListener('resize', this._onResize);
      document.addEventListener('visibilitychange', this._onVisibilityChange);
      document.addEventListener('pointerdown', this._onFirstGesture, { once: true });
      document.addEventListener('keydown', this._onFirstGesture, { once: true });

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
      this.canvas.removeEventListener('pointerup', this._onPointerUp);
      this.canvas.removeEventListener('pointercancel', this._onPointerUp);
      this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
      this.canvas.removeEventListener('touchmove', this._onTouchMoveGuard);
      global.removeEventListener('keydown', this._onKeyDown);
      global.removeEventListener('keyup', this._onKeyUp);
      global.removeEventListener('blur', this._onBlur);
      global.removeEventListener('resize', this._onResize);
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
      document.removeEventListener('pointerdown', this._onFirstGesture);
      document.removeEventListener('keydown', this._onFirstGesture);

      this.sound.destroy();
      this.renderer.destroy();
      this.ui.destroy();
    }

    _syncAudioWithSnapshot(snapshot) {
      const { GAME_STATES } = HillsidePaddy;
      this.sound.setEnabled(snapshot.soundEnabled);
      this.sound.setVolumes({
        musicVolume: snapshot.musicVolume,
        sfxVolume: snapshot.sfxVolume,
      });
      this.sound.setPaused(snapshot.state === GAME_STATES.PAUSED);
      this.sound.setMusicActive(
        snapshot.state === GAME_STATES.PLAYING ||
          snapshot.state === GAME_STATES.MENU
      );
      if (snapshot.state !== GAME_STATES.PLAYING) {
        this.sound.setWaterFlowLevel(0, false);
      }
    }

    _isInteractiveState() {
      return this.stateManager.state === HillsidePaddy.GAME_STATES.PLAYING;
    }

    _handleStateChange(snapshot) {
      const { GAME_STATES } = HillsidePaddy;
      this._syncAudioWithSnapshot(snapshot);
      this._needsRender = true;

      if (snapshot.state !== GAME_STATES.PLAYING) {
        this._activeTouchPointerId = null;
        this.board.clearHover();
        this._clearMovementKeys();
        this.canvas.style.cursor = 'default';
      }

      if (
        snapshot.runId !== this._loadedRunId ||
        snapshot.level !== this.board.levelId
      ) {
        this._loadedRunId = snapshot.runId;
        this.board.loadLevel(snapshot.levelConfig);
        this.stateManager.setHudMetrics({ waterLevel: this.board.waterLevel });
        this.stateManager.setDetectionState(this.board.getDetectionSummary());
      }

      this.board.setGravityWarning(
        snapshot.gravityWarning,
        snapshot.nextGravityDirection
      );
    }

    _handlePointerMove(event) {
      if (!this._isInteractiveState()) {
        return;
      }
      if (event.pointerType !== 'mouse') {
        if (this._activeTouchPointerId !== event.pointerId) {
          return;
        }
        const dragPoint = this.renderer.screenToLogical(
          event.clientX,
          event.clientY
        );
        if (
          HillsidePaddy.CollisionSystem &&
          this.board.player &&
          HillsidePaddy.CollisionSystem.isPointWalkable(
            this.board,
            dragPoint.x,
            dragPoint.y,
            this.board.player.radius
          )
        ) {
          this.board.setPlayerMoveTarget(dragPoint.x, dragPoint.y);
        }
        return;
      }
      const point = this.renderer.screenToLogical(event.clientX, event.clientY);
      const hoveringPrism = this.board.handlePointerMove(point.x, point.y);
      const hoveringWalkable =
        !hoveringPrism &&
        HillsidePaddy.CollisionSystem &&
        this.board.player &&
        HillsidePaddy.CollisionSystem.isPointWalkable(
          this.board,
          point.x,
          point.y,
          this.board.player.radius
        );
      this.canvas.style.cursor =
        hoveringPrism || hoveringWalkable ? 'pointer' : 'default';
    }

    _handlePointerDown(event) {
      if (!this._isInteractiveState()) {
        return;
      }
      if (event.pointerType === 'mouse' && event.button !== 0) {
        return;
      }

      this.sound.unlock();
      const point = this.renderer.screenToLogical(event.clientX, event.clientY);
      const touchPad = event.pointerType !== 'mouse' ? 10 : 0;
      const result = this.board.handlePointerDown(point.x, point.y, touchPad);
      if (result && result.rotated) {
        this._activeTouchPointerId = null;
        if (result.sluiceId) {
          this.sound.playSplash();
        } else {
          this.sound.playPrismRotate();
        }
        if (result.periscopeActivated) {
          this.sound.playPeriscopeActivate();
        }
        this._recordPlayerAction();
      } else if (result && result.moved && event.pointerType !== 'mouse') {
        this._activeTouchPointerId = event.pointerId;
      } else if (result && result.invalidMove) {
        this._activeTouchPointerId = null;
        this.sound.playBlockedBump();
      }
    }

    _handlePointerUp(event) {
      if (this._activeTouchPointerId === event.pointerId) {
        this._activeTouchPointerId = null;
      }
    }

    _handlePointerLeave() {
      this.board.clearHover();
      this.canvas.style.cursor = 'default';
    }

    _handleKeyDown(event) {
      if (!this._isInteractiveState()) {
        return;
      }

      this.sound.unlock();
      const key = event.key;
      const lower = key.length === 1 ? key.toLowerCase() : key;
      const isToolbarButtonFocused =
        event.target &&
        typeof event.target.closest === 'function' &&
        Boolean(event.target.closest('button'));

      // Player movement keys (WASD / Arrow keys)
      if (
        lower === 'w' ||
        lower === 'a' ||
        lower === 's' ||
        lower === 'd' ||
        key === 'ArrowUp' ||
        key === 'ArrowDown' ||
        key === 'ArrowLeft' ||
        key === 'ArrowRight'
      ) {
        event.preventDefault();
        this._keysDown.add(lower);
        this._syncPlayerMovementInput();
        return;
      }

      // Cycle prism selection (Q / E / [ / ] / Tab)
      if (lower === 'q' || key === '[') {
        event.preventDefault();
        this.board.cycleSelectedPrism(-1);
        return;
      }

      if (lower === 'e' || key === ']' || key === 'Tab') {
        event.preventDefault();
        this.board.cycleSelectedPrism(event.shiftKey ? -1 : 1);
        return;
      }

      // Direct number key prism selection (1..9)
      if (/^[1-9]$/.test(key)) {
        const index = Number(key) - 1;
        if (index < this.board.prismStalks.length) {
          this.board.selectPrismByIndex(index);
        }
        return;
      }

      // Rotate selected prism 90 degrees clockwise
      const isRotateKey =
        lower === 'r' ||
        ((key === ' ' || key === 'Enter') && !isToolbarButtonFocused);

      if (isRotateKey) {
        event.preventDefault();
        const result = this.board.rotateSelectedPrism();
        if (result && result.rotated) {
          this.sound.playPrismRotate();
          if (result.periscopeActivated) {
            this.sound.playPeriscopeActivate();
          }
          this._recordPlayerAction();
        }
      }
    }

    _recordPlayerAction() {
      const actionResult = this.stateManager.recordAction();
      const snapshot = this.stateManager.getSnapshot();
      this.stateManager.setDetectionState(this.board.getDetectionSummary());

      this.board.setGravityWarning(
        snapshot.gravityWarning,
        snapshot.nextGravityDirection
      );

      if (actionResult && actionResult.gravityShifted) {
        this.sound.playGravityShift();
        this.board.applyGravityShift(
          snapshot.gravityDirection,
          snapshot.gravityShiftCount,
          snapshot.nextGravityDirection
        );
      }
    }

    _handleKeyUp(event) {
      const key = event.key;
      const lower = key.length === 1 ? key.toLowerCase() : key;
      if (this._keysDown.delete(lower)) {
        this._syncPlayerMovementInput();
      }
    }

    _clearMovementKeys() {
      this._keysDown.clear();
      this.board.setPlayerInput(0, 0);
    }

    _syncPlayerMovementInput() {
      let vx = 0;
      let vy = 0;
      if (this._keysDown.has('a') || this._keysDown.has('ArrowLeft')) vx -= 1;
      if (this._keysDown.has('d') || this._keysDown.has('ArrowRight')) vx += 1;
      if (this._keysDown.has('w') || this._keysDown.has('ArrowUp')) vy -= 1;
      if (this._keysDown.has('s') || this._keysDown.has('ArrowDown')) vy += 1;
      this.board.setPlayerInput(vx, vy);
    }

    _loop(timestamp) {
      const rawDt = (timestamp - this._lastTimestamp) / 1000;
      this._lastTimestamp = timestamp;

      // Clamp delta time to avoid spikes after tab switching
      const dtSeconds = Math.min(Math.max(rawDt, 0), 0.05);
      const isPaused =
        this.stateManager.state === HillsidePaddy.GAME_STATES.PAUSED;

      if (!document.hidden && (!isPaused || this._needsRender)) {
        this.update(dtSeconds);
        this.render();
        this._needsRender = !isPaused;
      }

      this._rafId = global.requestAnimationFrame(this._tick);
    }

    /**
     * Frame update hook advancing rain, sentry patrols, player movement, vision, and collisions.
     * @param {number} dtSeconds
     */
    update(dtSeconds) {
      const state = this.stateManager.state;
      this.renderer.update(dtSeconds, state, this.stateManager.levelConfig);
      const outcome = this.board.update(dtSeconds, state);
      this.stateManager.setDetectionState(this.board.getDetectionSummary());

      if (state === HillsidePaddy.GAME_STATES.PLAYING) {
        this.stateManager.advanceElapsedTime(dtSeconds);
        this.stateManager.setHudMetrics({ waterLevel: this.board.waterLevel });
        if (
          outcome &&
          outcome.playerMoved &&
          outcome.playerMoved.movedDist > 0.15 &&
          this.board.player
        ) {
          this.stateManager.updatePlayerState({
            x: this.board.player.x,
            y: this.board.player.y,
            zoneId: outcome.playerMoved.zoneId,
            zoneLabel: outcome.playerMoved.zoneLabel,
            distanceMoved: outcome.playerMoved.movedDist,
          });
        }
      }

      this.sound.setWaterFlowLevel(
        (this.board.waterLevel || 0) / 100,
        state === HillsidePaddy.GAME_STATES.PLAYING
      );

      if (outcome && outcome.periscopeActivated) {
        this.sound.playPeriscopeActivate();
      }

      if (outcome && outcome.newlyOverflowed) {
        this.sound.playWaterOverflow();
      } else if (outcome && outcome.newlySplashed) {
        this.sound.playSplash();
      }

      if (outcome && outcome.blockedBump) {
        this.sound.playBlockedBump();
      }

      if (outcome && outcome.overflowCritical) {
        this.sound.playWaterOverflow();
        this.stateManager.triggerGameOver(outcome.reason);
      } else if (outcome && outcome.detected) {
        this.sound.playDetectionAlert();
        this.stateManager.triggerGameOver(outcome.reason);
      } else if (outcome && outcome.levelCompleted) {
        this.sound.playLevelComplete();
        this.stateManager.completeLevel(this.board.waterLevel);
      }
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
