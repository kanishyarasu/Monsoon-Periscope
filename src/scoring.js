(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  const FAILURE_PENALTY = 150;

  /**
   * Computes level scores, efficiency/stealth/water/time bonuses, failure penalties,
   * and 1-3 star ratings across all 9 levels.
   */
  class ScoringSystem {
    /**
     * Points deducted when a level attempt ends in GAME_OVER.
     */
    static get FAILURE_PENALTY() {
      return FAILURE_PENALTY;
    }

    /**
     * Calculates the full score breakdown and 1-3 star rating for a completed level.
     * @param {{
     *   level: number,
     *   moves: number,
     *   elapsedSeconds: number,
     *   waterLevel: number,
     *   levelFailedAttempts?: number,
     * }} params
     */
    static calculateLevelCompletion(params) {
      const level = Math.max(1, Math.min(9, Number(params.level) || 1));
      const moves = Math.max(0, Math.floor(params.moves || 0));
      const elapsedSeconds = Math.max(0, Number(params.elapsedSeconds) || 0);
      const waterLevel = Math.max(0, Math.min(100, Number(params.waterLevel) || 0));
      const failedAttempts = Math.max(0, Math.floor(params.levelFailedAttempts || 0));

      // 1. Base completion points scaled by level difficulty
      const basePoints = 600 + level * 100;

      // 2. Action efficiency bonus (fewer prism/sluice actions = higher reward)
      const parActions = 4 + level * 2;
      const maxActionBonus = 400;
      const actionBonus = Math.max(
        0,
        Math.min(maxActionBonus, (parActions + 4 - moves) * 35)
      );

      // 3. Safety bonus for avoiding sentries (clean run) and keeping water overflow low
      const stealthBonus = failedAttempts === 0 ? 200 : 80;
      const waterAvoidanceBonus = Math.max(0, Math.round((100 - waterLevel) * 4));
      const safetyBonus = stealthBonus + waterAvoidanceBonus;

      // 4. Time-based bonus
      const parTime = 24 + level * 8;
      const maxTimeBonus = 400;
      const timeBonus = Math.max(
        0,
        Math.min(maxTimeBonus, Math.round((parTime * 1.8 - elapsedSeconds) * 6))
      );

      const rawTotal = basePoints + actionBonus + safetyBonus + timeBonus;
      const retryAdjustment = Math.min(240, failedAttempts * 60);
      const scoreEarned = Math.max(basePoints, rawTotal - retryAdjustment);

      // 1-3 Stars based on performance ratio vs ideal benchmark
      const benchmarkMax = basePoints + maxActionBonus + 200 + 360 + maxTimeBonus;
      const ratio = scoreEarned / benchmarkMax;

      let stars = 1;
      if (ratio >= 0.78 && failedAttempts === 0 && waterLevel < 75) {
        stars = 3;
      } else if (ratio >= 0.56 || (waterLevel < 70 && moves <= parActions + 6)) {
        stars = 2;
      }

      return {
        basePoints,
        actionBonus,
        safetyBonus,
        timeBonus,
        scoreEarned,
        stars,
        parActions,
        parTime,
      };
    }

    /**
     * Sums star ratings across all 9 levels.
     * @param {Record<string|number, number>} bestStars
     * @returns {number}
     */
    static getTotalStars(bestStars) {
      if (!bestStars || typeof bestStars !== 'object') {
        return 0;
      }
      let total = 0;
      for (let i = 1; i <= HillsidePaddy.TOTAL_LEVELS; i += 1) {
        const s = Number(bestStars[i]) || 0;
        total += Math.max(0, Math.min(3, s));
      }
      return total;
    }
  }

  HillsidePaddy.ScoringSystem = ScoringSystem;
})(window);
