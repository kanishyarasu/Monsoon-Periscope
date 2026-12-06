(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  /**
   * Handles walkable surface containment, solid object collision resolution,
   * sentry-occupied path blocking, and sentry danger-zone detection.
   */
  class CollisionSystem {
    /**
     * Resolves candidate player movement against walkable terraces/corridors,
     * static obstacles, interactive bases, and sentry-occupied patrol segments.
     * @param {HillsidePaddy.GameBoard} board
     * @param {{x: number, y: number, radius: number}} player
     * @param {number} desiredX
     * @param {number} desiredY
     * @returns {{x: number, y: number, blockedByPatrol: boolean, blockedByObstacle: boolean}}
     */
    static resolvePlayerMovement(board, player, desiredX, desiredY) {
      const r = player.radius || 13;
      let nextX = desiredX;
      let nextY = desiredY;

      let blockedByObstacle = false;
      let blockedByPatrol = false;
      let blockedByBoundary = false;
      let blockedReason = '';

      // Try full step; if outside walkable terrain (or if currently caught in flood), keep safe movement
      const wasWalkable = this.isPointWalkable(board, player.x, player.y, r);
      if (wasWalkable && !this.isPointWalkable(board, nextX, nextY, r)) {
        const canX = this.isPointWalkable(board, nextX, player.y, r);
        const canY = this.isPointWalkable(board, player.x, nextY, r);
        if (canX && !canY) {
          nextY = player.y;
          blockedByBoundary = true;
        } else if (canY && !canX) {
          nextX = player.x;
          blockedByBoundary = true;
        } else {
          nextX = player.x;
          nextY = player.y;
          blockedByBoundary = true;
        }
        blockedReason = this.diagnoseBlockedPoint(board, desiredX, desiredY, r);
      } else if (!wasWalkable && !this.isPointWalkable(board, nextX, nextY, r, true)) {
        nextX = player.x;
        nextY = player.y;
        blockedByBoundary = true;
        blockedReason = this.diagnoseBlockedPoint(board, desiredX, desiredY, r);
      }

      // Resolve against static obstacles
      const obstacles = board.obstacles || [];
      for (let i = 0; i < obstacles.length; i += 1) {
        const obs = obstacles[i];
        const pushed = this._pushOutCircle(
          nextX,
          nextY,
          r,
          obs.x,
          obs.y,
          (obs.radius || 18) + 2
        );
        if (pushed.hit) {
          nextX = pushed.x;
          nextY = pushed.y;
          blockedByObstacle = true;
        }
      }

      // Resolve against prism stalk bases, periscope plinths, and sluice gates
      const prisms = board.prismStalks || [];
      for (let i = 0; i < prisms.length; i += 1) {
        const pushed = this._pushOutCircle(
          nextX,
          nextY,
          r,
          prisms[i].x,
          prisms[i].y,
          15
        );
        if (pushed.hit) {
          nextX = pushed.x;
          nextY = pushed.y;
        }
      }

      const periscopes = board.periscopes || [];
      for (let i = 0; i < periscopes.length; i += 1) {
        const pushed = this._pushOutCircle(
          nextX,
          nextY,
          r,
          periscopes[i].x,
          periscopes[i].y,
          17
        );
        if (pushed.hit) {
          nextX = pushed.x;
          nextY = pushed.y;
        }
      }

      // Resolve against movable sluice crates
      const movables = board.movableObjects || [];
      for (let i = 0; i < movables.length; i += 1) {
        const obj = movables[i];
        const pushed = this._pushOutCircle(
          nextX,
          nextY,
          r,
          obj.x,
          obj.y,
          (obj.radius || 14) + 1
        );
        if (pushed.hit) {
          nextX = pushed.x;
          nextY = pushed.y;
        }
      }

      // Prevent crossing paths currently occupied by patrolling sentries
      const sentries = board.sentries || [];
      for (let i = 0; i < sentries.length; i += 1) {
        const sentry = sentries[i];
        const guardSpan = this.getSentryOccupiedSpan(sentry);
        if (!guardSpan) {
          continue;
        }

        // Only block crossing the occupied patrol line if not already stepping into front danger cone
        const distToSpan = this._distancePointToSegment(
          nextX,
          nextY,
          guardSpan.x1,
          guardSpan.y1,
          guardSpan.x2,
          guardSpan.y2
        );

        const prevDistToSpan = this._distancePointToSegment(
          player.x,
          player.y,
          guardSpan.x1,
          guardSpan.y1,
          guardSpan.x2,
          guardSpan.y2
        );

        const blockThickness = r + 14;
        if (distToSpan < blockThickness && prevDistToSpan >= blockThickness - 2) {
          // If the player is behind the sentry (outside its front cone), prevent crossing the occupied path
          if (!this.isPointInSentryCone(board, sentry, nextX, nextY, r * 0.5)) {
            const pushed = this._pushOutSegment(
              nextX,
              nextY,
              player.x,
              player.y,
              guardSpan.x1,
              guardSpan.y1,
              guardSpan.x2,
              guardSpan.y2,
              blockThickness
            );
            nextX = pushed.x;
            nextY = pushed.y;
            blockedByPatrol = true;
          }
        }
      }

      // Final walkable clamp so push-outs never force the player off a terrace edge
      if (wasWalkable && !this.isPointWalkable(board, nextX, nextY, r)) {
        nextX = player.x;
        nextY = player.y;
        blockedByBoundary = true;
        if (!blockedReason) {
          blockedReason = this.diagnoseBlockedPoint(board, desiredX, desiredY, r);
        }
      }

      if (blockedByPatrol) {
        blockedReason = 'SENTRY PATROL';
      } else if (blockedByObstacle && !blockedReason) {
        blockedReason = 'OBSTACLE';
      }

      return {
        x: nextX,
        y: nextY,
        blockedByPatrol,
        blockedByObstacle,
        blockedByBoundary,
        blockedReason,
      };
    }

    /**
     * Resolves a gravity-driven movable object's step without leaving walkable bounds
     * or overlapping obstacles, structures, sentries, other crates, or the player.
     * @param {HillsidePaddy.GameBoard} board
     * @param {{id: string, x: number, y: number, radius: number}} obj
     * @param {number} desiredX
     * @param {number} desiredY
     * @returns {{x: number, y: number, blocked: boolean}}
     */
    static resolveObjectMovement(board, obj, desiredX, desiredY) {
      const r = obj.radius || 14;
      let nextX = desiredX;
      let nextY = desiredY;
      let blocked = false;

      if (!this.isPointWalkable(board, nextX, nextY, r + 2)) {
        const canX = this.isPointWalkable(board, nextX, obj.y, r + 2);
        const canY = this.isPointWalkable(board, obj.x, nextY, r + 2);
        if (canX && !canY) {
          nextY = obj.y;
          blocked = true;
        } else if (canY && !canX) {
          nextX = obj.x;
          blocked = true;
        } else {
          return { x: obj.x, y: obj.y, blocked: true };
        }
      }

      const colliders = [];

      const obstacles = board.obstacles || [];
      for (let i = 0; i < obstacles.length; i += 1) {
        colliders.push({
          x: obstacles[i].x,
          y: obstacles[i].y,
          radius: (obstacles[i].radius || 18) + 2,
        });
      }

      const prisms = board.prismStalks || [];
      for (let i = 0; i < prisms.length; i += 1) {
        colliders.push({ x: prisms[i].x, y: prisms[i].y, radius: 17 });
      }

      const periscopes = board.periscopes || [];
      for (let i = 0; i < periscopes.length; i += 1) {
        colliders.push({ x: periscopes[i].x, y: periscopes[i].y, radius: 19 });
      }

      const sentries = board.sentries || [];
      for (let i = 0; i < sentries.length; i += 1) {
        colliders.push({
          x: sentries[i].x,
          y: sentries[i].y,
          radius: (sentries[i].radius || 17) + 4,
        });
      }

      const movables = board.movableObjects || [];
      for (let i = 0; i < movables.length; i += 1) {
        if (movables[i].id !== obj.id) {
          colliders.push({
            x: movables[i].x,
            y: movables[i].y,
            radius: (movables[i].radius || 14) + 2,
          });
        }
      }

      if (board.player) {
        colliders.push({
          x: board.player.x,
          y: board.player.y,
          radius: (board.player.radius || 13) + 2,
        });
      }

      for (let i = 0; i < colliders.length; i += 1) {
        const c = colliders[i];
        const dist = Math.hypot(nextX - c.x, nextY - c.y);
        if (dist < r + c.radius) {
          // Stop cleanly before overlapping rather than snapping into a wall or player
          return { x: obj.x, y: obj.y, blocked: true };
        }
      }

      return { x: nextX, y: nextY, blocked };
    }

    /**
     * Checks whether (x, y) lies inside any walkable terrace or revealed, unflooded safe corridor.
     */
    static isPointWalkable(board, x, y, radius = 12, allowFloodEscape = false) {
      const margin = Math.max(6, radius * 0.65);

      const terraces = board.terraces || [];
      for (let i = 0; i < terraces.length; i += 1) {
        const t = terraces[i];
        if (
          x >= t.x + margin &&
          x <= t.x + t.width - margin &&
          y >= t.y + margin &&
          y <= t.y + t.height - margin
        ) {
          return true;
        }
      }

      const corridors = board.corridors || [];
      for (let i = 0; i < corridors.length; i += 1) {
        const c = corridors[i];
        if (c.type === 'blocked') {
          continue;
        }
        if (c.floodBlocked && !allowFloodEscape) {
          continue;
        }
        if (c.type === 'safe' && !c.revealed && !c.detected) {
          continue;
        }
        if (c.type === 'hidden' && !c.detected && (c.revealAlpha || 0) < 0.45) {
          continue;
        }
        if (!c.points || c.points.length < 2) {
          continue;
        }

        const halfWidth = (c.width || 26) * 0.5 + 8;
        for (let p = 0; p < c.points.length - 1; p += 1) {
          const d = this._distancePointToSegment(
            x,
            y,
            c.points[p].x,
            c.points[p].y,
            c.points[p + 1].x,
            c.points[p + 1].y
          );
          if (d <= halfWidth) {
            return true;
          }
        }
      }

      return false;
    }

    /**
     * Identifies why a target point is invalid/blocked for clear user feedback.
     * @returns {string}
     */
    static diagnoseBlockedPoint(board, x, y, radius = 13) {
      const corridors = board.corridors || [];
      for (let i = 0; i < corridors.length; i += 1) {
        const c = corridors[i];
        if (!c.points || c.points.length < 2) {
          continue;
        }
        const halfWidth = (c.width || 26) * 0.5 + 14;
        for (let p = 0; p < c.points.length - 1; p += 1) {
          const d = this._distancePointToSegment(
            x,
            y,
            c.points[p].x,
            c.points[p].y,
            c.points[p + 1].x,
            c.points[p + 1].y
          );
          if (d <= halfWidth) {
            if (c.type === 'blocked') {
              return 'BLOCKED PATH';
            }
            if (c.floodBlocked) {
              return 'FLOODED PATH';
            }
            if (c.type === 'safe' && !c.revealed && !c.detected) {
              return 'UNREVEALED CORRIDOR';
            }
            if (c.type === 'hidden' && !c.detected) {
              return 'HIDDEN PATH';
            }
          }
        }
      }

      const sentries = board.sentries || [];
      for (let i = 0; i < sentries.length; i += 1) {
        if (Math.hypot(x - sentries[i].x, y - sentries[i].y) <= (sentries[i].visionRange || 84)) {
          return 'SENTRY ZONE';
        }
      }

      const obstacles = board.obstacles || [];
      for (let i = 0; i < obstacles.length; i += 1) {
        if (Math.hypot(x - obstacles[i].x, y - obstacles[i].y) <= (obstacles[i].radius || 18) + radius + 6) {
          return 'OBSTACLE';
        }
      }

      return 'TERRACE WALL';
    }

    /**
     * Returns the terrace or corridor zone currently containing (x, y).
     */
    static getPlayerZone(board, x, y) {
      const terraces = board.terraces || [];
      for (let i = 0; i < terraces.length; i += 1) {
        const t = terraces[i];
        if (x >= t.x && x <= t.x + t.width && y >= t.y && y <= t.y + t.height) {
          return { zoneId: t.id, zoneLabel: t.label };
        }
      }

      const corridors = board.corridors || [];
      for (let i = 0; i < corridors.length; i += 1) {
        const c = corridors[i];
        if (!c.points || c.points.length < 2) {
          continue;
        }
        const halfWidth = (c.width || 26) * 0.5 + 10;
        for (let p = 0; p < c.points.length - 1; p += 1) {
          const d = this._distancePointToSegment(
            x,
            y,
            c.points[p].x,
            c.points[p].y,
            c.points[p + 1].x,
            c.points[p + 1].y
          );
          if (d <= halfWidth) {
            return { zoneId: c.id, zoneLabel: 'Safe Corridor' };
          }
        }
      }

      return { zoneId: 'terrace-source', zoneLabel: 'Upper Spring' };
    }

    /**
     * Computes the portion of the patrol path currently occupied by a sentry.
     */
    static getSentryOccupiedSpan(sentry) {
      if (!sentry.path || sentry.path.length < 2) {
        return null;
      }
      const p0 = sentry.path[0];
      const p1 = sentry.path[sentry.path.length - 1];
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) {
        return null;
      }
      const ux = dx / len;
      const uy = dy / len;
      const guardHalfLen = sentry.patrolGuardRadius || 32;

      return {
        x1: sentry.x - ux * guardHalfLen,
        y1: sentry.y - uy * guardHalfLen,
        x2: sentry.x + ux * guardHalfLen,
        y2: sentry.y + uy * guardHalfLen,
      };
    }

    /**
     * Detects collisions between the player and sentries (body contact or danger cone).
     * @returns {{detected: boolean, sentry: object | null, reason: string, hitX: number, hitY: number}}
     */
    static checkSentryDetection(board, player) {
      const sentries = board.sentries || [];
      const pr = player.radius || 13;

      for (let i = 0; i < sentries.length; i += 1) {
        const s = sentries[i];
        const dist = Math.hypot(player.x - s.x, player.y - s.y);

        // Direct collision with sentry body / immediate proximity danger ring
        if (dist <= pr + (s.radius || 17) + 2) {
          return {
            detected: true,
            sentry: s,
            reason: 'Collided with a patrolling terrace sentry.',
            hitX: player.x,
            hitY: player.y,
          };
        }

        // Entering the sentry's forward vision danger zone
        if (this.isPointInSentryCone(board, s, player.x, player.y, pr * 0.7)) {
          return {
            detected: true,
            sentry: s,
            reason: 'Entered a patrolling sentry detection zone.',
            hitX: player.x,
            hitY: player.y,
          };
        }
      }

      return {
        detected: false,
        sentry: null,
        reason: '',
        hitX: 0,
        hitY: 0,
      };
    }

    /**
     * Checks whether a circle at (px, py, tolerance) falls inside a sentry's vision cone
     * without being blocked by an obstacle.
     */
    static isPointInSentryCone(board, sentry, px, py, tolerance = 0) {
      const range = sentry.visionRange || 84;
      const halfAngle = sentry.visionHalfAngle || 0.48;
      const dx = px - sentry.x;
      const dy = py - sentry.y;
      const dist = Math.hypot(dx, dy);

      if (dist > range + tolerance || dist < 1) {
        return false;
      }

      const angleToPoint = Math.atan2(dy, dx);
      const angleDiff = Math.abs(this._normalizeAngle(angleToPoint - sentry.facing));
      if (angleDiff > halfAngle) {
        return false;
      }

      // Obstacles shield the player if between sentry and player
      const obstacles = board.obstacles || [];
      for (let i = 0; i < obstacles.length; i += 1) {
        const obs = obstacles[i];
        const dSeg = this._distancePointToSegment(
          obs.x,
          obs.y,
          sentry.x,
          sentry.y,
          px,
          py
        );
        if (dSeg < (obs.radius || 18)) {
          return false;
        }
      }

      return true;
    }

    static _normalizeAngle(angle) {
      let a = angle;
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    }

    static _pushOutCircle(px, py, pr, cx, cy, cr) {
      const dx = px - cx;
      const dy = py - cy;
      const dist = Math.hypot(dx, dy);
      const minDist = pr + cr;
      if (dist >= minDist) {
        return { x: px, y: py, hit: false };
      }
      if (dist < 0.001) {
        return { x: cx + minDist, y: cy, hit: true };
      }
      const scale = minDist / dist;
      return {
        x: cx + dx * scale,
        y: cy + dy * scale,
        hit: true,
      };
    }

    static _pushOutSegment(px, py, prevX, prevY, x1, y1, x2, y2, minDist) {
      const vx = x2 - x1;
      const vy = y2 - y1;
      const lenSq = vx * vx + vy * vy;
      if (lenSq < 0.001) {
        return { x: prevX, y: prevY };
      }
      let t = ((px - x1) * vx + (py - y1) * vy) / lenSq;
      t = Math.max(0, Math.min(1, t));
      const cx = x1 + t * vx;
      const cy = y1 + t * vy;

      const dx = px - cx;
      const dy = py - cy;
      const d = Math.hypot(dx, dy);
      if (d < 0.001 || d >= minDist) {
        return { x: prevX, y: prevY };
      }
      return {
        x: cx + (dx / d) * minDist,
        y: cy + (dy / d) * minDist,
      };
    }

    static _distancePointToSegment(px, py, x1, y1, x2, y2) {
      const vx = x2 - x1;
      const vy = y2 - y1;
      const lenSq = vx * vx + vy * vy;
      if (lenSq < 0.0001) {
        return Math.hypot(px - x1, py - y1);
      }
      let t = ((px - x1) * vx + (py - y1) * vy) / lenSq;
      t = Math.max(0, Math.min(1, t));
      const projX = x1 + t * vx;
      const projY = y1 + t * vy;
      return Math.hypot(px - projX, py - projY);
    }
  }

  HillsidePaddy.CollisionSystem = CollisionSystem;
})(window);
