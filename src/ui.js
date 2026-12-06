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

      // HUD progression & metric elements
      this.hudLevelName = document.getElementById('hud-level-name');
      this.hudLevelIndicator = document.getElementById('hud-level-indicator');
      this.hudLevelTrack = document.getElementById('hud-level-track');
      this.hudScore = document.getElementById('hud-score');
      this.hudActionsCard = document.getElementById('hud-actions-card');
      this.hudMoves = document.getElementById('hud-moves');
      this.hudWaterCard = document.getElementById('hud-water-card');
      this.hudWaterValue = document.getElementById('hud-water-value');
      this.hudWaterFill = document.getElementById('hud-water-fill');
      this.hudWaterMeter = document.querySelector('.water-meter');
      this.hudGravityCard = document.getElementById('hud-gravity-card');
      this.hudGravityBadge = document.getElementById('hud-gravity-badge');
      this.hudGravityLabel = document.getElementById('hud-gravity-label');
      this.hudGravityCountdown = document.getElementById('hud-gravity-countdown');

      // Toolbar buttons & icons
      this.btnHudPause = document.getElementById('btn-hud-pause');
      this.labelHudPause = document.getElementById('label-hud-pause');
      this.iconPause = document.getElementById('icon-pause');
      this.iconPlayResume = document.getElementById('icon-play-resume');

      this.btnHudRestart = document.getElementById('btn-hud-restart');

      this.btnHudSound = document.getElementById('btn-hud-sound');
      this.labelHudSound = document.getElementById('label-hud-sound');
      this.iconSoundOn = document.getElementById('icon-sound-on');
      this.iconSoundOff = document.getElementById('icon-sound-off');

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
      this.gameOverHeading = document.getElementById('game-over-heading');
      this.gameOverSummary = document.getElementById('game-over-summary');

      // Overlay action buttons
      this.btnPlay = document.getElementById('btn-play');
      this.btnResume = document.getElementById('btn-resume');
      this.btnPausedMenu = document.getElementById('btn-paused-menu');
      this.btnNextLevel = document.getElementById('btn-next-level');
      this.btnCompleteMenu = document.getElementById('btn-complete-menu');
      this.btnRetry = document.getElementById('btn-retry');
      this.btnGameOverMenu = document.getElementById('btn-gameover-menu');

      this._unsubscribe = null;
      this._lastRenderedMoves = 0;
      this._lastGravityShiftCount = 0;
      this._pulseTimeoutId = null;
      this._gravityPulseTimeoutId = null;
      this._onKeyDown = (event) => this._handleKeyDown(event);
    }

    init() {
      this._buildLevelIndicators();
      this._bindEvents();
      this._unsubscribe = this.stateManager.subscribe((snapshot) =>
        this.renderState(snapshot)
      );

      this.renderState(this.stateManager.getSnapshot());
    }

    destroy() {
      if (this._unsubscribe) {
        this._unsubscribe();
        this._unsubscribe = null;
      }
      if (this._pulseTimeoutId !== null) {
        global.clearTimeout(this._pulseTimeoutId);
        this._pulseTimeoutId = null;
      }
      if (this._gravityPulseTimeoutId !== null) {
        global.clearTimeout(this._gravityPulseTimeoutId);
        this._gravityPulseTimeoutId = null;
      }
      global.removeEventListener('keydown', this._onKeyDown);
    }

    /**
     * Updates HUD metrics, progression indicator, toolbar state, and overlays.
     * @param {object} snapshot
     */
    renderState(snapshot) {
      const { GAME_STATES, GRAVITY_LABELS, TOTAL_LEVELS } = HillsidePaddy;
      const {
        state,
        level,
        levelConfig,
        score,
        moves,
        waterLevel,
        gravityDirection,
        gravityShiftCount = 0,
        actionsUntilGravityShift = 5,
        gravityWarning = false,
        soundEnabled,
        gameOverReason,
      } = snapshot;

      if (this.appShell) {
        this.appShell.dataset.gameState = state;
      }

      // Sync HUD title & 9-level progression
      this.hudLevelName.textContent = `Terrace ${level} \u00b7 ${levelConfig.name}`;
      this.hudLevelIndicator.textContent = `${level} / ${TOTAL_LEVELS}`;
      this._updateLevelTrack(level);

      // Sync Score, Actions, Water Level
      this.hudScore.textContent = score.toLocaleString();
      this.hudMoves.textContent = String(moves);
      if (moves > this._lastRenderedMoves && this.hudActionsCard) {
        this.hudActionsCard.classList.remove('is-pulsing');
        // Force reflow so rapid consecutive rotations re-trigger the subtle pulse
        void this.hudActionsCard.offsetWidth;
        this.hudActionsCard.classList.add('is-pulsing');
        if (this._pulseTimeoutId !== null) {
          global.clearTimeout(this._pulseTimeoutId);
        }
        this._pulseTimeoutId = global.setTimeout(() => {
          if (this.hudActionsCard) {
            this.hudActionsCard.classList.remove('is-pulsing');
          }
          this._pulseTimeoutId = null;
        }, 220);
      }
      this._lastRenderedMoves = moves;
      this.hudWaterValue.textContent = `${waterLevel}%`;
      this.hudWaterFill.style.width = `${waterLevel}%`;
      if (this.hudWaterMeter) {
        this.hudWaterMeter.setAttribute('aria-valuenow', String(waterLevel));
      }
      if (this.hudWaterCard) {
        this.hudWaterCard.classList.toggle(
          'is-high',
          waterLevel >= 60 && waterLevel < 85
        );
        this.hudWaterCard.classList.toggle('is-critical', waterLevel >= 85);
      }

      // Sync Gravity Direction indicator, cumulative clockwise rotation, and shift warning
      if (this.hudGravityBadge) {
        this.hudGravityBadge.dataset.direction = gravityDirection;
        this.hudGravityBadge.style.transform = `rotate(${gravityShiftCount * 90}deg)`;
      }
      this.hudGravityLabel.textContent =
        GRAVITY_LABELS[gravityDirection] || 'Down';

      if (this.hudGravityCountdown) {
        this.hudGravityCountdown.textContent = gravityWarning
          ? 'Shift next!'
          : `${actionsUntilGravityShift} left`;
      }
      if (this.hudGravityCard) {
        this.hudGravityCard.classList.toggle('is-warning', Boolean(gravityWarning));
        if (gravityShiftCount > this._lastGravityShiftCount) {
          this.hudGravityCard.classList.remove('is-shifted');
          void this.hudGravityCard.offsetWidth;
          this.hudGravityCard.classList.add('is-shifted');
          if (this._gravityPulseTimeoutId !== null) {
            global.clearTimeout(this._gravityPulseTimeoutId);
          }
          this._gravityPulseTimeoutId = global.setTimeout(() => {
            if (this.hudGravityCard) {
              this.hudGravityCard.classList.remove('is-shifted');
            }
            this._gravityPulseTimeoutId = null;
          }, 360);
        }
      }
      this._lastGravityShiftCount = gravityShiftCount;

      // Sync Toolbar Controls (Pause, Restart, Sound)
      const isPlaying = state === GAME_STATES.PLAYING;
      const isPaused = state === GAME_STATES.PAUSED;
      const isMenu = state === GAME_STATES.MENU;

      this.btnHudPause.disabled = !isPlaying && !isPaused;
      this.btnHudPause.classList.toggle('is-active', isPaused);
      this.btnHudPause.setAttribute(
        'aria-label',
        isPaused ? 'Resume Game' : 'Pause Game'
      );
      this.labelHudPause.textContent = isPaused ? 'Resume' : 'Pause';
      this.iconPause.hidden = isPaused;
      this.iconPlayResume.hidden = !isPaused;

      this.btnHudRestart.disabled = isMenu;

      this.btnHudSound.setAttribute('aria-pressed', String(soundEnabled));
      this.btnHudSound.setAttribute(
        'aria-label',
        soundEnabled ? 'Mute Sound' : 'Unmute Sound'
      );
      this.labelHudSound.textContent = soundEnabled ? 'Sound' : 'Muted';
      this.iconSoundOn.hidden = !soundEnabled;
      this.iconSoundOff.hidden = soundEnabled;

      // Sync Overlays
      Object.entries(this.overlays).forEach(([overlayState, element]) => {
        if (element) {
          element.hidden = overlayState !== state;
        }
      });

      this._updateMenuLevelDots(level);
      this.pausedLevelSummary.textContent = `Level ${level} \u2014 ${levelConfig.name}`;
      this.levelCompleteSummary.textContent = `Terrace ${level} (${levelConfig.name}) stabilized.`;
      if (this.gameOverHeading) {
        if (!gameOverReason) {
          this.gameOverHeading.textContent = 'Monsoon Overflow';
        } else if (
          gameOverReason.toLowerCase().includes('overflow') ||
          gameOverReason.toLowerCase().includes('runoff')
        ) {
          this.gameOverHeading.textContent = 'Monsoon Overflow!';
        } else {
          this.gameOverHeading.textContent = 'Sentry Alert!';
        }
      }
      this.gameOverSummary.textContent =
        gameOverReason ||
        `Terrace ${level} (${levelConfig.name}) channels gave way.`;

      if (this.btnNextLevel) {
        this.btnNextLevel.textContent =
          level < TOTAL_LEVELS ? 'Next Terrace' : 'Play Again';
      }
    }

    _buildLevelIndicators() {
      const total = HillsidePaddy.TOTAL_LEVELS;

      if (this.hudLevelTrack) {
        this.hudLevelTrack.innerHTML = '';
        for (let i = 1; i <= total; i += 1) {
          const step = document.createElement('li');
          step.className = 'level-step';
          step.dataset.level = String(i);
          step.title = `Level ${i}: ${HillsidePaddy.getLevelConfig(i).name}`;
          this.hudLevelTrack.appendChild(step);
        }
      }

      if (this.menuLevelDots) {
        this.menuLevelDots.innerHTML = '';
        for (let i = 1; i <= total; i += 1) {
          const dot = document.createElement('span');
          dot.className = 'level-dot';
          dot.dataset.level = String(i);
          dot.textContent = String(i);
          this.menuLevelDots.appendChild(dot);
        }
      }
    }

    _updateLevelTrack(activeLevel) {
      if (!this.hudLevelTrack) {
        return;
      }
      const steps = this.hudLevelTrack.querySelectorAll('.level-step');
      steps.forEach((step) => {
        const stepLevel = Number(step.dataset.level);
        step.classList.toggle('is-completed', stepLevel < activeLevel);
        step.classList.toggle('is-current', stepLevel === activeLevel);
      });
    }

    _updateMenuLevelDots(activeLevel) {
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

      this.btnHudRestart.addEventListener('click', () => {
        if (this.stateManager.state !== HillsidePaddy.GAME_STATES.MENU) {
          this.stateManager.retryLevel();
        }
      });

      this.btnHudSound.addEventListener('click', () => {
        this.stateManager.toggleSound();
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
