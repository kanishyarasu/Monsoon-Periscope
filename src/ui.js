(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  /**
   * Synchronizes the separate HUD section and overlay screens with GameStateManager.
   */
  class UIManager {
    /**
     * @param {HillsidePaddy.GameStateManager} stateManager
     */
    constructor(stateManager) {
      this.stateManager = stateManager;

      this.appShell = document.getElementById('app');

      // HUD elements
      this.hudLevelName = document.getElementById('hud-level-name');
      this.hudLevelIndicator = document.getElementById('hud-level-indicator');
      this.hudMonsoonStatus = document.getElementById('hud-monsoon-status');
      this.hudStateBadge = document.getElementById('hud-state-badge');
      this.btnHudPause = document.getElementById('btn-hud-pause');
      this.btnHudMenu = document.getElementById('btn-hud-menu');

      // Overlay containers
      this.overlays = {
        [HillsidePaddy.GAME_STATES.MENU]: document.getElementById('overlay-menu'),
        [HillsidePaddy.GAME_STATES.PAUSED]: document.getElementById('overlay-paused'),
        [HillsidePaddy.GAME_STATES.LEVEL_COMPLETE]: document.getElementById('overlay-level-complete'),
        [HillsidePaddy.GAME_STATES.GAME_OVER]: document.getElementById('overlay-game-over'),
      };

      // Dynamic overlay text
      this.menuLevelDots = document.getElementById('menu-level-dots');
      this.pausedLevelSummary = document.getElementById('paused-level-summary');
      this.levelCompleteSummary = document.getElementById('level-complete-summary');
      this.gameOverSummary = document.getElementById('game-over-summary');

      // Action buttons
      this.btnPlay = document.getElementById('btn-play');
      this.btnResume = document.getElementById('btn-resume');
      this.btnPausedMenu = document.getElementById('btn-paused-menu');
      this.btnNextLevel = document.getElementById('btn-next-level');
      this.btnCompleteMenu = document.getElementById('btn-complete-menu');
      this.btnRetry = document.getElementById('btn-retry');
      this.btnGameOverMenu = document.getElementById('btn-gameover-menu');

      this._unsubscribe = null;
      this._onKeyDown = (event) => this._handleKeyDown(event);
    }

    init() {
      this._buildMenuLevelDots();
      this._bindEvents();
      this._unsubscribe = this.stateManager.subscribe((snapshot) =>
        this.renderState(snapshot)
      );

      this.renderState({
        state: this.stateManager.state,
        previousState: this.stateManager.state,
        level: this.stateManager.currentLevel,
        levelConfig: this.stateManager.levelConfig,
      });
    }

    destroy() {
      if (this._unsubscribe) {
        this._unsubscribe();
        this._unsubscribe = null;
      }
      global.removeEventListener('keydown', this._onKeyDown);
    }

    /**
     * Updates HUD labels, button states, and active overlay for the given state snapshot.
     * @param {{state: string, level: number, levelConfig: object}} snapshot
     */
    renderState(snapshot) {
      const { GAME_STATES, TOTAL_LEVELS } = HillsidePaddy;
      const { state, level, levelConfig } = snapshot;

      if (this.appShell) {
        this.appShell.dataset.gameState = state;
      }

      // Sync HUD section
      this.hudLevelName.textContent = `Terrace ${level} \u00b7 ${levelConfig.name}`;
      this.hudLevelIndicator.textContent = `${level} / ${TOTAL_LEVELS}`;
      this.hudMonsoonStatus.textContent = levelConfig.monsoonLabel;
      this.hudStateBadge.textContent = state;

      const isPlaying = state === GAME_STATES.PLAYING;
      const isPaused = state === GAME_STATES.PAUSED;
      const isMenu = state === GAME_STATES.MENU;

      this.btnHudPause.disabled = !isPlaying && !isPaused;
      this.btnHudPause.textContent = isPaused ? 'Resume' : 'Pause';
      this.btnHudMenu.hidden = isMenu;

      // Sync Overlays
      Object.entries(this.overlays).forEach(([overlayState, element]) => {
        if (element) {
          element.hidden = overlayState !== state;
        }
      });

      this._updateLevelDots(level);
      this.pausedLevelSummary.textContent = `Level ${level} \u2014 ${levelConfig.name}`;
      this.levelCompleteSummary.textContent = `Terrace ${level} (${levelConfig.name}) stabilized.`;
      this.gameOverSummary.textContent = `Terrace ${level} (${levelConfig.name}) channels gave way.`;

      if (this.btnNextLevel) {
        this.btnNextLevel.textContent =
          level < TOTAL_LEVELS ? 'Next Terrace' : 'Play Again';
      }
    }

    _buildMenuLevelDots() {
      if (!this.menuLevelDots) {
        return;
      }
      this.menuLevelDots.innerHTML = '';
      for (let i = 1; i <= HillsidePaddy.TOTAL_LEVELS; i += 1) {
        const dot = document.createElement('span');
        dot.className = 'level-dot';
        dot.dataset.level = String(i);
        dot.textContent = String(i);
        this.menuLevelDots.appendChild(dot);
      }
    }

    _updateLevelDots(activeLevel) {
      if (!this.menuLevelDots) {
        return;
      }
      const dots = this.menuLevelDots.querySelectorAll('.level-dot');
      dots.forEach((dot) => {
        const dotLevel = Number(dot.dataset.level);
        dot.classList.toggle('is-active', dotLevel === activeLevel);
      });
    }

    _bindEvents() {
      this.btnPlay.addEventListener('click', () => {
        this.stateManager.startGame(this.stateManager.currentLevel);
      });

      this.btnHudPause.addEventListener('click', () => {
        if (this.stateManager.state === HillsidePaddy.GAME_STATES.PLAYING) {
          this.stateManager.pause();
        } else if (this.stateManager.state === HillsidePaddy.GAME_STATES.PAUSED) {
          this.stateManager.resume();
        }
      });

      this.btnHudMenu.addEventListener('click', () => {
        this.stateManager.returnToMenu();
      });

      this.btnResume.addEventListener('click', () => {
        this.stateManager.resume();
      });

      this.btnPausedMenu.addEventListener('click', () => {
        this.stateManager.returnToMenu();
      });

      this.btnNextLevel.addEventListener('click', () => {
        this.stateManager.nextLevel();
      });

      this.btnCompleteMenu.addEventListener('click', () => {
        this.stateManager.returnToMenu();
      });

      this.btnRetry.addEventListener('click', () => {
        this.stateManager.retryLevel();
      });

      this.btnGameOverMenu.addEventListener('click', () => {
        this.stateManager.returnToMenu();
      });

      global.addEventListener('keydown', this._onKeyDown);
    }

    _handleKeyDown(event) {
      if (event.key === 'Escape' || event.key === 'p' || event.key === 'P') {
        if (this.stateManager.state === HillsidePaddy.GAME_STATES.PLAYING) {
          this.stateManager.pause();
        } else if (this.stateManager.state === HillsidePaddy.GAME_STATES.PAUSED) {
          this.stateManager.resume();
        }
      }
    }
  }

  HillsidePaddy.UIManager = UIManager;
})(window);
