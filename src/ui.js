(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});
  const TUTORIAL_STORAGE_KEY = 'hillside_paddy_sluices_tutorial_v1';

  /**
   * Synchronizes the separate HUD section and overlay screens with GameStateManager.
   */
  class UIManager {
    /**
     * @param {HillsidePaddy.GameStateManager} stateManager
     * @param {HillsidePaddy.SoundEffects} [sound]
     */
    constructor(stateManager, sound = null) {
      this.stateManager = stateManager;
      this.sound = sound;

      this.appShell = document.getElementById('app');

      // HUD progression & metric elements
      this.hudLevelName = document.getElementById('hud-level-name');
      this.hudLevelIndicator = document.getElementById('hud-level-indicator');
      this.hudCompletionBadge = document.getElementById('hud-completion-badge');
      this.hudLevelTrack = document.getElementById('hud-level-track');
      this.hudScoreCard = document.getElementById('hud-score-card');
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

      this.btnHudAudioMenu = document.getElementById('btn-hud-audio-menu');
      this.audioPopover = document.getElementById('audio-popover');
      this.sliderMusicVolume = document.getElementById('slider-music-volume');
      this.valueMusicVolume = document.getElementById('value-music-volume');
      this.sliderSfxVolume = document.getElementById('slider-sfx-volume');
      this.valueSfxVolume = document.getElementById('value-sfx-volume');

      // Overlay containers
      this.overlays = {
        [HillsidePaddy.GAME_STATES.MENU]: document.getElementById('overlay-menu'),
        [HillsidePaddy.GAME_STATES.PAUSED]: document.getElementById('overlay-paused'),
        [HillsidePaddy.GAME_STATES.LEVEL_COMPLETE]: document.getElementById('overlay-level-complete'),
        [HillsidePaddy.GAME_STATES.GAME_OVER]: document.getElementById('overlay-game-over'),
      };

      // Dynamic overlay text
      this.menuProgressText = document.getElementById('menu-progress-text');
      this.menuLevelDots = document.getElementById('menu-level-dots');
      this.pausedLevelSummary = document.getElementById('paused-level-summary');
      this.levelCompleteHeading = document.getElementById('level-complete-heading');
      this.levelCompleteSummary = document.getElementById('level-complete-summary');
      this.completeStars = document.getElementById('complete-stars');
      this.completeScore = document.getElementById('complete-score');
      this.completeActions = document.getElementById('complete-actions');
      this.completeTime = document.getElementById('complete-time');
      this.completeBreakdown = document.getElementById('complete-breakdown');
      this.completeTotalScore = document.getElementById('complete-total-score');
      this.completeTotalStars = document.getElementById('complete-total-stars');
      this.gameOverHeading = document.getElementById('game-over-heading');
      this.gameOverSummary = document.getElementById('game-over-summary');
      this.gameOverPenalty = document.getElementById('gameover-penalty');

      // Overlay action buttons
      this.btnPlay = document.getElementById('btn-play');
      this.btnResume = document.getElementById('btn-resume');
      this.btnPausedRestart = document.getElementById('btn-paused-restart');
      this.btnPausedMenu = document.getElementById('btn-paused-menu');
      this.btnNextLevel = document.getElementById('btn-next-level');
      this.btnReplayLevel = document.getElementById('btn-replay-level');
      this.btnCompleteMenu = document.getElementById('btn-complete-menu');
      this.btnRetry = document.getElementById('btn-retry');
      this.btnGameOverMenu = document.getElementById('btn-gameover-menu');

      this.btnHudHelp = document.getElementById('btn-hud-help');
      this.menuSelectedLevelInfo = document.getElementById('menu-selected-level-info');
      this.btnOpenTutorial = document.getElementById('btn-open-tutorial');
      this.overlayTutorial = document.getElementById('overlay-tutorial');
      this.btnTutorialClose = document.getElementById('btn-tutorial-close');

      this.overlayConfirm = document.getElementById('overlay-confirm');
      this.confirmHeading = document.getElementById('confirm-heading');
      this.confirmMessage = document.getElementById('confirm-message');
      this.btnConfirmCancel = document.getElementById('btn-confirm-cancel');
      this.btnConfirmAccept = document.getElementById('btn-confirm-accept');

      this._pendingConfirmAction = null;
      this._resumeAfterModal = false;
      this._startAfterTutorial = false;

      this._unsubscribe = null;
      this._displayedScore = this.stateManager.score || 0;
      this._targetScore = this._displayedScore;
      this._scoreAnimRaf = null;
      this._scorePulseTimeoutId = null;
      this._lastRenderedMoves = 0;
      this._lastGravityShiftCount = 0;
      this._pulseTimeoutId = null;
      this._gravityPulseTimeoutId = null;
      this._onKeyDown = (event) => this._handleKeyDown(event);
      this._onDocumentClick = (event) => this._handleDocumentClick(event);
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
      if (this._scorePulseTimeoutId !== null) {
        global.clearTimeout(this._scorePulseTimeoutId);
        this._scorePulseTimeoutId = null;
      }
      if (this._scoreAnimRaf !== null) {
        global.cancelAnimationFrame(this._scoreAnimRaf);
        this._scoreAnimRaf = null;
      }
      global.removeEventListener('keydown', this._onKeyDown);
      document.removeEventListener('click', this._onDocumentClick);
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
        highestUnlockedLevel = 1,
        completedLevels = [],
        completedCount = 0,
        bestStars = {},
        totalStars = 0,
        maxStars = 27,
        score,
        moves,
        waterLevel,
        gravityDirection,
        gravityShiftCount = 0,
        actionsUntilGravityShift = 5,
        gravityWarning = false,
        soundEnabled,
        musicVolume = 0.45,
        sfxVolume = 0.7,
        gameOverReason,
        lastPenalty,
        lastCompletion,
      } = snapshot;

      if (this.appShell) {
        this.appShell.dataset.gameState = state;
      }
      if (state !== GAME_STATES.PLAYING && state !== GAME_STATES.MENU) {
        this._setAudioPopoverOpen(false);
      }

      // Sync HUD title & 9-level progression
      this.hudLevelName.textContent = `Terrace ${level} \u00b7 ${levelConfig.name}`;
      this.hudLevelIndicator.textContent = `${level} / ${TOTAL_LEVELS}`;
      if (this.hudCompletionBadge) {
        this.hudCompletionBadge.textContent = `${completedCount}/${TOTAL_LEVELS} Done`;
      }
      this._updateLevelTrack(level, highestUnlockedLevel, completedLevels);

      // Sync Score with smooth animated counter & pulse feedback
      this._animateScoreTo(score);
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

      const musicPct = Math.round(Math.max(0, Math.min(1, musicVolume)) * 100);
      const sfxPct = Math.round(Math.max(0, Math.min(1, sfxVolume)) * 100);
      if (this.sliderMusicVolume) {
        this.sliderMusicVolume.value = String(musicPct);
      }
      if (this.valueMusicVolume) {
        this.valueMusicVolume.textContent = `${musicPct}%`;
      }
      if (this.sliderSfxVolume) {
        this.sliderSfxVolume.value = String(sfxPct);
      }
      if (this.valueSfxVolume) {
        this.valueSfxVolume.textContent = `${sfxPct}%`;
      }

      // Sync Overlays with smooth transitions & screen-reader visibility
      Object.entries(this.overlays).forEach(([overlayState, element]) => {
        if (element) {
          const isHidden = overlayState !== state;
          element.hidden = isHidden;
          element.setAttribute('aria-hidden', String(isHidden));
        }
      });

      this._updateMenuLevelDots(level, highestUnlockedLevel, completedLevels, bestStars);
      if (this.menuProgressText) {
        this.menuProgressText.textContent = `9 Hillside Terraces \u00b7 ${completedCount} / ${TOTAL_LEVELS} Done \u00b7 ${totalStars} / ${maxStars} \u2605`;
      }
      if (this.menuSelectedLevelInfo) {
        this.menuSelectedLevelInfo.textContent = `Selected: Terrace ${level} \u00b7 ${levelConfig.name} (${levelConfig.monsoonLabel})`;
      }
      this.pausedLevelSummary.textContent = `Level ${level} \u2014 ${levelConfig.name}`;

      if (this.levelCompleteHeading) {
        this.levelCompleteHeading.textContent =
          lastCompletion && lastCompletion.allCompleted && level === TOTAL_LEVELS
            ? 'Grand Monsoon Mastered!'
            : `Terrace ${level} Complete`;
      }
      this.levelCompleteSummary.textContent =
        lastCompletion && lastCompletion.allCompleted && level === TOTAL_LEVELS
          ? `All 9 terraces mastered! Final Score: ${score.toLocaleString()} (${totalStars}/${maxStars} \u2605).`
          : `Level ${level} (${levelConfig.name}) cleared safely without detection or overflow.`;

      const earnedStars = lastCompletion ? lastCompletion.stars : 0;
      if (this.completeStars) {
        const starSlots = this.completeStars.querySelectorAll('.star-slot');
        starSlots.forEach((slot) => {
          const starNum = Number(slot.dataset.star);
          slot.classList.toggle('is-earned', starNum <= earnedStars);
        });
      }

      if (this.completeScore) {
        const earned = lastCompletion ? lastCompletion.scoreEarned : 0;
        this.completeScore.textContent = `+${earned.toLocaleString()}`;
      }
      if (this.completeActions) {
        this.completeActions.textContent = String(
          lastCompletion ? lastCompletion.moves : moves
        );
      }
      if (this.completeTime) {
        this.completeTime.textContent = this._formatDuration(
          lastCompletion ? lastCompletion.timeSeconds : 0
        );
      }
      if (this.completeBreakdown) {
        if (lastCompletion && lastCompletion.breakdown) {
          const b = lastCompletion.breakdown;
          this.completeBreakdown.textContent = `Base +${b.basePoints} \u00b7 Actions +${b.actionBonus} \u00b7 Safety +${b.safetyBonus} \u00b7 Time +${b.timeBonus}`;
        } else {
          this.completeBreakdown.textContent = '';
        }
      }
      if (this.completeTotalScore) {
        this.completeTotalScore.textContent = score.toLocaleString();
      }
      if (this.completeTotalStars) {
        this.completeTotalStars.textContent = `${totalStars} / ${maxStars} \u2605`;
      }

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

      if (this.gameOverPenalty) {
        const penaltyAmt = lastPenalty ? lastPenalty.nominal : 150;
        this.gameOverPenalty.textContent = `Failed Attempt Penalty: -${penaltyAmt} pts \u00b7 Total Score: ${score.toLocaleString()}`;
      }

      if (this.btnNextLevel) {
        this.btnNextLevel.textContent =
          level < TOTAL_LEVELS ? 'Next Level' : 'Play From Level 1';
      }
    }

    _animateScoreTo(nextScore) {
      if (!this.hudScore) {
        return;
      }
      const target = Math.max(0, Math.floor(nextScore || 0));
      if (target === this._targetScore && this._scoreAnimRaf === null) {
        this.hudScore.textContent = target.toLocaleString();
        return;
      }

      const prevTarget = this._targetScore;
      this._targetScore = target;

      if (this.hudScoreCard && target !== prevTarget) {
        const isUp = target > prevTarget;
        this.hudScoreCard.classList.remove('is-score-up', 'is-score-down');
        void this.hudScoreCard.offsetWidth;
        this.hudScoreCard.classList.add(isUp ? 'is-score-up' : 'is-score-down');
        if (this._scorePulseTimeoutId !== null) {
          global.clearTimeout(this._scorePulseTimeoutId);
        }
        this._scorePulseTimeoutId = global.setTimeout(() => {
          if (this.hudScoreCard) {
            this.hudScoreCard.classList.remove('is-score-up', 'is-score-down');
          }
          this._scorePulseTimeoutId = null;
        }, 420);
      }

      if (this._scoreAnimRaf !== null) {
        global.cancelAnimationFrame(this._scoreAnimRaf);
        this._scoreAnimRaf = null;
      }

      const startVal = this._displayedScore;
      const delta = target - startVal;
      if (delta === 0) {
        this.hudScore.textContent = target.toLocaleString();
        return;
      }

      const durationMs = 420;
      const startTime = global.performance ? global.performance.now() : Date.now();

      const step = (now) => {
        const currentNow = now || Date.now();
        const t = Math.min(1, (currentNow - startTime) / durationMs);
        const easeOut = 1 - Math.pow(1 - t, 3);
        const currentVal = Math.round(startVal + delta * easeOut);
        this._displayedScore = currentVal;
        if (this.hudScore) {
          this.hudScore.textContent = currentVal.toLocaleString();
        }
        if (t < 1) {
          this._scoreAnimRaf = global.requestAnimationFrame(step);
        } else {
          this._displayedScore = target;
          this._scoreAnimRaf = null;
        }
      };

      this._scoreAnimRaf = global.requestAnimationFrame(step);
    }

    _formatDuration(seconds) {
      const safe = Math.max(0, Number(seconds) || 0);
      if (safe < 60) {
        return `${safe.toFixed(1)}s`;
      }
      const mins = Math.floor(safe / 60);
      const secs = Math.floor(safe % 60);
      return `${mins}m ${String(secs).padStart(2, '0')}s`;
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
          const dot = document.createElement('button');
          dot.type = 'button';
          dot.className = 'level-dot';
          dot.dataset.level = String(i);
          dot.textContent = String(i);
          dot.title = `Level ${i}: ${HillsidePaddy.getLevelConfig(i).name}`;
          dot.addEventListener('click', () => {
            this._playClickSound();
            this.stateManager.selectUnlockedLevel(i);
          });
          this.menuLevelDots.appendChild(dot);
        }
      }
    }

    _updateLevelTrack(activeLevel, highestUnlockedLevel, completedLevels) {
      if (!this.hudLevelTrack) {
        return;
      }
      const completedSet = new Set(completedLevels || []);
      const steps = this.hudLevelTrack.querySelectorAll('.level-step');
      steps.forEach((step) => {
        const stepLevel = Number(step.dataset.level);
        step.classList.toggle('is-completed', completedSet.has(stepLevel));
        step.classList.toggle('is-current', stepLevel === activeLevel);
        step.classList.toggle('is-locked', stepLevel > highestUnlockedLevel);
      });
    }

    _updateMenuLevelDots(activeLevel, highestUnlockedLevel, completedLevels, bestStars) {
      if (!this.menuLevelDots) {
        return;
      }
      const completedSet = new Set(completedLevels || []);
      const starsMap = bestStars || {};
      const dots = this.menuLevelDots.querySelectorAll('.level-dot');
      dots.forEach((dot) => {
        const dotLevel = Number(dot.dataset.level);
        const locked = dotLevel > highestUnlockedLevel;
        const stars = Number(starsMap[dotLevel]) || 0;
        const cfg = HillsidePaddy.getLevelConfig(dotLevel);
        dot.disabled = locked;
        dot.classList.toggle('is-locked', locked);
        dot.classList.toggle('is-completed', completedSet.has(dotLevel));
        dot.classList.toggle('is-active', dotLevel === activeLevel);
        dot.title = stars > 0
          ? `Level ${dotLevel}: ${cfg.name} (${'\u2605'.repeat(stars)})`
          : `Level ${dotLevel}: ${cfg.name}`;
      });
    }

    _playClickSound() {
      if (!this.sound) {
        return;
      }
      this.sound.unlock();
      this.sound.playButtonClick();
    }

    _setAudioPopoverOpen(isOpen) {
      if (!this.audioPopover || !this.btnHudAudioMenu) {
        return;
      }
      this.audioPopover.hidden = !isOpen;
      this.btnHudAudioMenu.setAttribute('aria-expanded', String(isOpen));
      this.btnHudAudioMenu.classList.toggle('is-active', isOpen);
    }

    _handleDocumentClick(event) {
      if (!this.audioPopover || this.audioPopover.hidden) {
        return;
      }
      if (
        event.target &&
        typeof event.target.closest === 'function' &&
        event.target.closest('.audio-menu-anchor')
      ) {
        return;
      }
      this._setAudioPopoverOpen(false);
    }

    _hasSeenTutorial() {
      try {
        return Boolean(
          global.localStorage &&
            global.localStorage.getItem(TUTORIAL_STORAGE_KEY) === '1'
        );
      } catch (_) {
        return true;
      }
    }

    _markTutorialSeen() {
      try {
        if (global.localStorage) {
          global.localStorage.setItem(TUTORIAL_STORAGE_KEY, '1');
        }
      } catch (_) {
        // Ignore storage restrictions
      }
    }

    _openTutorial(startGameOnClose = false) {
      if (!this.overlayTutorial) {
        if (startGameOnClose) {
          this.stateManager.startGame(this.stateManager.currentLevel);
        }
        return;
      }
      this._startAfterTutorial = Boolean(startGameOnClose);
      if (
        !startGameOnClose &&
        this.stateManager.state === HillsidePaddy.GAME_STATES.PLAYING
      ) {
        this._resumeAfterModal = true;
        this.stateManager.pause();
      }
      this.overlayTutorial.hidden = false;
      this.overlayTutorial.setAttribute('aria-hidden', 'false');
    }

    _closeTutorial() {
      if (this.overlayTutorial) {
        this.overlayTutorial.hidden = true;
        this.overlayTutorial.setAttribute('aria-hidden', 'true');
      }
      this._markTutorialSeen();
      const shouldStart = this._startAfterTutorial;
      const shouldResume = this._resumeAfterModal;
      this._startAfterTutorial = false;
      this._resumeAfterModal = false;

      if (shouldStart) {
        this.stateManager.startGame(this.stateManager.currentLevel);
      } else if (
        shouldResume &&
        this.stateManager.state === HillsidePaddy.GAME_STATES.PAUSED
      ) {
        this.stateManager.resume();
      }
    }

    _openConfirm({ heading, message, acceptLabel, onAccept }) {
      if (!this.overlayConfirm) {
        if (typeof onAccept === 'function') {
          onAccept();
        }
        return;
      }
      if (this.stateManager.state === HillsidePaddy.GAME_STATES.PLAYING) {
        this._resumeAfterModal = true;
        this.stateManager.pause();
      }
      if (this.confirmHeading) {
        this.confirmHeading.textContent = heading || 'Confirm Action';
      }
      if (this.confirmMessage) {
        this.confirmMessage.textContent = message || '';
      }
      if (this.btnConfirmAccept) {
        this.btnConfirmAccept.textContent = acceptLabel || 'Confirm';
      }
      this._pendingConfirmAction = typeof onAccept === 'function' ? onAccept : null;
      this.overlayConfirm.hidden = false;
      this.overlayConfirm.setAttribute('aria-hidden', 'false');
    }

    _closeConfirm(executeAction = false) {
      const action = executeAction ? this._pendingConfirmAction : null;
      const shouldResume = !executeAction && this._resumeAfterModal;
      this._pendingConfirmAction = null;
      this._resumeAfterModal = false;

      if (this.overlayConfirm) {
        this.overlayConfirm.hidden = true;
        this.overlayConfirm.setAttribute('aria-hidden', 'true');
      }

      if (action) {
        action();
      } else if (
        shouldResume &&
        this.stateManager.state === HillsidePaddy.GAME_STATES.PAUSED
      ) {
        this.stateManager.resume();
      }
    }

    _bindEvents() {
      this.btnPlay.addEventListener('click', () => {
        this._playClickSound();
        if (!this._hasSeenTutorial() && this.stateManager.currentLevel === 1) {
          this._openTutorial(true);
          return;
        }
        this.stateManager.startGame(this.stateManager.currentLevel);
      });

      if (this.btnOpenTutorial) {
        this.btnOpenTutorial.addEventListener('click', () => {
          this._playClickSound();
          this._openTutorial(false);
        });
      }

      if (this.btnHudHelp) {
        this.btnHudHelp.addEventListener('click', (event) => {
          if (event.detail > 0) {
            this.btnHudHelp.blur();
          }
          this._playClickSound();
          this._openTutorial(false);
        });
      }

      if (this.btnTutorialClose) {
        this.btnTutorialClose.addEventListener('click', () => {
          this._playClickSound();
          this._closeTutorial();
        });
      }

      if (this.btnConfirmCancel) {
        this.btnConfirmCancel.addEventListener('click', () => {
          this._playClickSound();
          this._closeConfirm(false);
        });
      }

      if (this.btnConfirmAccept) {
        this.btnConfirmAccept.addEventListener('click', () => {
          this._playClickSound();
          this._closeConfirm(true);
        });
      }

      this.btnHudPause.addEventListener('click', (event) => {
        if (event.detail > 0) {
          this.btnHudPause.blur();
        }
        this._playClickSound();
        if (this.stateManager.state === HillsidePaddy.GAME_STATES.PLAYING) {
          this.stateManager.pause();
        } else if (this.stateManager.state === HillsidePaddy.GAME_STATES.PAUSED) {
          this.stateManager.resume();
        }
      });

      this.btnHudRestart.addEventListener('click', (event) => {
        if (event.detail > 0) {
          this.btnHudRestart.blur();
        }
        this._playClickSound();
        if (this.stateManager.state !== HillsidePaddy.GAME_STATES.MENU) {
          this._openConfirm({
            heading: 'Restart Terrace?',
            message: `Reset Level ${this.stateManager.currentLevel} water, actions, and positions from the start?`,
            acceptLabel: 'Restart',
            onAccept: () => this.stateManager.retryLevel(),
          });
        }
      });

      this.btnHudSound.addEventListener('click', (event) => {
        if (event.detail > 0) {
          this.btnHudSound.blur();
        }
        const wasEnabled = this.stateManager.soundEnabled;
        if (wasEnabled) {
          this._playClickSound();
        }
        this.stateManager.toggleSound();
        if (!wasEnabled) {
          this._playClickSound();
        }
      });

      if (this.btnHudAudioMenu) {
        this.btnHudAudioMenu.addEventListener('click', (event) => {
          event.stopPropagation();
          if (event.detail > 0) {
            this.btnHudAudioMenu.blur();
          }
          this._playClickSound();
          const willOpen = this.audioPopover ? this.audioPopover.hidden : false;
          this._setAudioPopoverOpen(willOpen);
        });
      }

      if (this.sliderMusicVolume) {
        this.sliderMusicVolume.addEventListener('input', (event) => {
          if (this.sound) {
            this.sound.unlock();
          }
          const val = Number(event.target.value) / 100;
          this.stateManager.setMusicVolume(val);
        });
      }

      if (this.sliderSfxVolume) {
        this.sliderSfxVolume.addEventListener('input', (event) => {
          if (this.sound) {
            this.sound.unlock();
          }
          const val = Number(event.target.value) / 100;
          this.stateManager.setSfxVolume(val);
        });
        this.sliderSfxVolume.addEventListener('change', () => {
          this._playClickSound();
        });
      }

      this.btnResume.addEventListener('click', () => {
        this._playClickSound();
        this.stateManager.resume();
      });

      if (this.btnPausedRestart) {
        this.btnPausedRestart.addEventListener('click', () => {
          this._playClickSound();
          this._openConfirm({
            heading: 'Restart Terrace?',
            message: `Reset Level ${this.stateManager.currentLevel} from its initial state?`,
            acceptLabel: 'Restart',
            onAccept: () => this.stateManager.retryLevel(),
          });
        });
      }

      this.btnPausedMenu.addEventListener('click', () => {
        this._playClickSound();
        this._openConfirm({
          heading: 'Return to Main Menu?',
          message: 'Your unlocked levels and saved scores stay safe, while this active attempt ends.',
          acceptLabel: 'Main Menu',
          onAccept: () => this.stateManager.returnToMenu(),
        });
      });

      this.btnNextLevel.addEventListener('click', () => {
        this._playClickSound();
        this.stateManager.nextLevel();
      });

      if (this.btnReplayLevel) {
        this.btnReplayLevel.addEventListener('click', () => {
          this._playClickSound();
          this.stateManager.retryLevel();
        });
      }

      this.btnCompleteMenu.addEventListener('click', () => {
        this._playClickSound();
        this.stateManager.returnToMenu();
      });

      this.btnRetry.addEventListener('click', () => {
        this._playClickSound();
        this.stateManager.retryLevel();
      });

      this.btnGameOverMenu.addEventListener('click', () => {
        this._playClickSound();
        this.stateManager.returnToMenu();
      });

      global.addEventListener('keydown', this._onKeyDown);
      document.addEventListener('click', this._onDocumentClick);
    }

    _handleKeyDown(event) {
      if (event.key === 'Escape') {
        if (this.overlayConfirm && !this.overlayConfirm.hidden) {
          this._closeConfirm(false);
          return;
        }
        if (this.overlayTutorial && !this.overlayTutorial.hidden) {
          this._closeTutorial();
          return;
        }
        if (this.audioPopover && !this.audioPopover.hidden) {
          this._setAudioPopoverOpen(false);
          return;
        }
      }
      if (
        (this.overlayConfirm && !this.overlayConfirm.hidden) ||
        (this.overlayTutorial && !this.overlayTutorial.hidden)
      ) {
        return;
      }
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
