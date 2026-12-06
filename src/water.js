(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  // 0: East, 1: South, 2: West, 3: North (matches orientationIndex)
  const DIR_VECTORS = Object.freeze([
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 0, y: -1 },
  ]);

  const GRAVITY_TO_INDEX = Object.freeze({
    RIGHT: 0,
    DOWN: 1,
    LEFT: 2,
    UP: 3,
  });

  /**
   * Simulates gravity-driven monsoon runoff, sluice alignment redirection,
   * channel overflow detection, flood-blocked corridors, and water splash particles.
   */
  class WaterSystem {
    /**
     * Initializes channel runoff particles and splash buffers for a loaded board.
     * @param {HillsidePaddy.GameBoard} board
     */
    static initBoard(board) {
      board.waterLevel = 12;
      board.waterSplashes = [];
      board.waterWavePhase = 0;

      const channels = board.waterChannels || [];
      for (let i = 0; i < channels.length; i += 1) {
        const ch = channels[i];
        ch.fill = 0.25;
        ch.overflowing = false;
        ch.flowSign = 1;
        ch.gravityAlignment = 1;
        ch.particles = this._createChannelParticles(ch, 7);
      }

      this._syncSluiceAlignment(board);
    }

    /**
     * Advances water levels, channel fill/overflow, sluice rotation easing,
     * gravity-driven flow particles, and splash effects.
     * @param {HillsidePaddy.GameBoard} board
     * @param {number} dtSeconds
     * @param {string} gameState
     * @param {object} levelConfig
     * @returns {{overflowCritical: boolean, newlyOverflowed: boolean}}
     */
    static update(board, dtSeconds, gameState, levelConfig) {
      const { GAME_STATES } = HillsidePaddy;

      if (
        gameState === GAME_STATES.PAUSED ||
        gameState === GAME_STATES.GAME_OVER ||
        gameState === GAME_STATES.LEVEL_COMPLETE
      ) {
        return { overflowCritical: false, newlyOverflowed: false };
      }

      board.waterWavePhase = (board.waterWavePhase || 0) + dtSeconds * 2.8;

      const gVec =
        HillsidePaddy.GRAVITY_VECTORS[board.gravityDirection] || { x: 0, y: 1 };
      const rainIntensity = levelConfig ? levelConfig.rainIntensity : 0.35;
      const waterRateMultiplier =
        levelConfig && typeof levelConfig.waterRateMultiplier === 'number'
          ? levelConfig.waterRateMultiplier
          : 1.0;

      // Ease sluice gate rotation animations
      const gates = board.sluiceGates || [];
      for (let i = 0; i < gates.length; i += 1) {
        const gate = gates[i];
        const diff = gate.targetAngle - gate.angle;
        if (Math.abs(diff) > 0.001) {
          gate.angle += diff * Math.min(1, dtSeconds * 13);
        } else {
          gate.angle = gate.targetAngle;
        }
      }

      this._syncSluiceAlignment(board);

      // Update each channel's flow direction & particles from active gravity
      const channels = board.waterChannels || [];
      let alignedCount = 0;
      for (let i = 0; i < gates.length; i += 1) {
        if (gates[i].aligned) {
          alignedCount += 1;
        }
      }

      let newlyOverflowed = false;

      for (let i = 0; i < channels.length; i += 1) {
        const ch = channels[i];
        const gate = gates.find((g) => g.id === ch.sluiceId);
        const isAligned = gate ? gate.aligned : true;

        // Compute average channel tangent alignment with active gravity
        const pStart = ch.points[0];
        const pEnd = ch.points[ch.points.length - 1];
        const spanDx = pEnd.x - pStart.x;
        const spanDy = pEnd.y - pStart.y;
        const spanLen = Math.hypot(spanDx, spanDy) || 1;
        const dot = (spanDx / spanLen) * gVec.x + (spanDy / spanLen) * gVec.y;

        ch.gravityAlignment = dot;
        ch.flowSign = dot >= -0.15 ? 1 : -1;

        // Update particles along channel path
        if (ch.particles) {
          const speed = (0.28 + Math.abs(dot) * 0.28) * (ch.flowSpeed || 1);
          for (let p = 0; p < ch.particles.length; p += 1) {
            const pt = ch.particles[p];
            pt.t += ch.flowSign * speed * dtSeconds;
            if (pt.t > 1) pt.t -= 1;
            if (pt.t < 0) pt.t += 1;
          }
        }

        // Only accumulate water pressure & overflow during active PLAYING state
        if (gameState === GAME_STATES.PLAYING) {
          const wasOverflowing = ch.overflowing;
          if (isAligned) {
            // Aligned sluice safely redirects water and relieves channel pressure
            ch.fill = Math.max(0.22, ch.fill - dtSeconds * 0.22);
          } else {
            // Misaligned sluice backs up monsoon runoff
            const backupRate = (0.095 + rainIntensity * 0.08) * waterRateMultiplier;
            ch.fill = Math.min(1, ch.fill + dtSeconds * backupRate);
          }

          if (ch.overflowing && ch.fill < 0.58) {
            ch.overflowing = false;
          } else if (!ch.overflowing && ch.fill >= 0.75) {
            ch.overflowing = true;
          }

          if (ch.overflowing && !wasOverflowing) {
            newlyOverflowed = true;
          }
        }
      }

      // Sync corridor floodBlocked flags from overflowing channels
      const corridors = board.corridors || [];
      for (let i = 0; i < corridors.length; i += 1) {
        corridors[i].floodBlocked = false;
      }
      for (let i = 0; i < channels.length; i += 1) {
        const ch = channels[i];
        if (ch.overflowing && ch.overflowCorridorId) {
          const target = corridors.find((c) => c.id === ch.overflowCorridorId);
          if (target) {
            target.floodBlocked = true;
          }
        }
      }

      // Gradually increase global water level during active play
      let overflowCritical = false;
      if (gameState === GAME_STATES.PLAYING) {
        const totalGates = Math.max(1, gates.length);
        const misalignedRatio = (totalGates - alignedCount) / totalGates;
        const baseRise = (0.4 + rainIntensity * 0.5) * waterRateMultiplier;
        const backupRise =
          misalignedRatio * (2.3 + rainIntensity * 1.25) * waterRateMultiplier;

        board.waterLevel = Math.min(
          100,
          board.waterLevel + (baseRise + backupRise) * dtSeconds
        );

        if (board.waterLevel >= 100) {
          overflowCritical = true;
        }
      }

      // Update splash particles
      const newlySplashed = this._updateSplashes(
        board,
        dtSeconds,
        gVec,
        gameState
      );

      return { overflowCritical, newlyOverflowed, newlySplashed };
    }

    /**
     * Re-evaluates sluice gate alignment whenever gravity shifts or a gate rotates.
     * @param {HillsidePaddy.GameBoard} board
     */
    static syncOnGravityOrGateChange(board) {
      this._syncSluiceAlignment(board);
    }

    static _syncSluiceAlignment(board) {
      const targetIndex =
        GRAVITY_TO_INDEX[board.gravityDirection] !== undefined
          ? GRAVITY_TO_INDEX[board.gravityDirection]
          : 1;
      const gVec = DIR_VECTORS[targetIndex];
      const gates = board.sluiceGates || [];

      for (let i = 0; i < gates.length; i += 1) {
        const gate = gates[i];
        const gateVec = DIR_VECTORS[((gate.orientationIndex % 4) + 4) % 4];
        const dot = gateVec.x * gVec.x + gateVec.y * gVec.y;
        gate.aligned = dot > 0.5;
      }
    }

    static _updateSplashes(board, dtSeconds, gVec, gameState) {
      const splashes = board.waterSplashes || (board.waterSplashes = []);
      const gates = board.sluiceGates || [];
      const channels = board.waterChannels || [];
      let spawnedOverflowSplash = false;

      // Spawn gentle splashes at sluices and vigorous splashes at overflowing channels
      if (splashes.length < 56) {
        for (let i = 0; i < gates.length; i += 1) {
          const gate = gates[i];
          if (Math.random() < dtSeconds * (gate.aligned ? 4.5 : 2.5)) {
            splashes.push({
              x: gate.x + (Math.random() - 0.5) * 14,
              y: gate.y + (Math.random() - 0.5) * 14,
              vx: gVec.x * (24 + Math.random() * 24) + (Math.random() - 0.5) * 26,
              vy: gVec.y * (24 + Math.random() * 24) + (Math.random() - 0.5) * 26,
              life: 0,
              maxLife: 0.42 + Math.random() * 0.25,
              size: 2 + Math.random() * 2.2,
              overflow: false,
            });
          }
        }

        if (gameState === HillsidePaddy.GAME_STATES.PLAYING) {
          for (let i = 0; i < channels.length; i += 1) {
            const ch = channels[i];
            if (!ch.overflowing || !ch.points || ch.points.length < 2) {
              continue;
            }
            if (Math.random() < dtSeconds * 9) {
              const mid = ch.points[Math.floor(ch.points.length / 2)];
              splashes.push({
                x: mid.x + (Math.random() - 0.5) * 24,
                y: mid.y + (Math.random() - 0.5) * 24,
                vx: gVec.x * 36 + (Math.random() - 0.5) * 58,
                vy: gVec.y * 36 + (Math.random() - 0.5) * 58,
                life: 0,
                maxLife: 0.48 + Math.random() * 0.24,
                size: 2.6 + Math.random() * 2.6,
                overflow: true,
              });
              spawnedOverflowSplash = true;
            }
          }
        }
      }

      for (let i = splashes.length - 1; i >= 0; i -= 1) {
        const sp = splashes[i];
        sp.life += dtSeconds;
        if (sp.life >= sp.maxLife) {
          splashes.splice(i, 1);
          continue;
        }
        sp.vx += gVec.x * 48 * dtSeconds;
        sp.vy += gVec.y * 48 * dtSeconds;
        sp.x += sp.vx * dtSeconds;
        sp.y += sp.vy * dtSeconds;
      }

      return spawnedOverflowSplash;
    }

    static _createChannelParticles(channel, count) {
      const particles = [];
      for (let i = 0; i < count; i += 1) {
        particles.push({
          t: i / count + Math.random() * 0.08,
          offset: (Math.random() - 0.5) * ((channel.width || 22) * 0.35),
          size: 2.2 + Math.random() * 1.8,
        });
      }
      return particles;
    }
  }

  HillsidePaddy.WaterSystem = WaterSystem;
})(window);
