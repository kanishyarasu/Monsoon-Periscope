(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  // 0: East, 1: South, 2: West, 3: North
  const DIR_VECTORS = Object.freeze([
    { dx: 1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: -1, dy: 0 },
    { dx: 0, dy: -1 },
  ]);

  const BOARD_BOUNDS = Object.freeze({
    minX: 72,
    maxX: 1208,
    minY: 72,
    maxY: 668,
  });

  /**
   * Computes periscope vision rays redirected through prism stalks,
   * obstructed by sentries and obstacles, and detects safe, blocked, and hidden corridors.
   */
  class VisionSystem {
    /**
     * Evaluates the entire vision graph for the current board state.
     * @param {HillsidePaddy.GameBoard} board
     * @returns {{segments: Array<object>, impacts: Array<object>, detectedCorridorIds: Array<string>, summary: object}}
     */
    static compute(board) {
      const segments = [];
      const impacts = [];
      const detectedCorridorIds = new Set();
      const visitedPrisms = new Set();

      const corridors = board.corridors || [];
      const prismStalks = board.prismStalks || [];
      const periscopes = board.periscopes || [];
      const sentries = board.sentries || [];
      const obstacles = board.obstacles || [];

      for (let i = 0; i < corridors.length; i += 1) {
        corridors[i].detected = false;
      }
      for (let i = 0; i < sentries.length; i += 1) {
        sentries[i].blockingVision = false;
      }
      for (let i = 0; i < obstacles.length; i += 1) {
        obstacles[i].blockingVision = false;
      }

      const queue = [];
      for (let i = 0; i < periscopes.length; i += 1) {
        const scope = periscopes[i];
        queue.push({
          x: scope.x,
          y: scope.y,
          dirIndex: scope.orientationIndex,
          depth: 0,
        });
      }

      let blockedBySentry = 0;
      const maxBounces = 12;

      while (queue.length > 0) {
        const ray = queue.shift();
        if (ray.depth > maxBounces) {
          continue;
        }

        const dir = DIR_VECTORS[((ray.dirIndex % 4) + 4) % 4];
        const maxT = this._distanceToBounds(ray.x, ray.y, dir.dx, dir.dy);
        let bestHit = {
          t: maxT,
          type: 'bounds',
          entity: null,
        };

        // Check prism stalks along the ray
        for (let i = 0; i < prismStalks.length; i += 1) {
          const prism = prismStalks[i];
          if (visitedPrisms.has(prism.id)) {
            continue;
          }
          const t = this._intersectRayCircle(
            ray.x,
            ray.y,
            dir.dx,
            dir.dy,
            prism.x,
            prism.y,
            14
          );
          if (t !== null && t > 10 && t < bestHit.t) {
            bestHit = { t, type: 'prism', entity: prism };
          }
        }

        // Check patrolling sentries blocking vision
        for (let i = 0; i < sentries.length; i += 1) {
          const sentry = sentries[i];
          const t = this._intersectRayCircle(
            ray.x,
            ray.y,
            dir.dx,
            dir.dy,
            sentry.x,
            sentry.y,
            (sentry.radius || 17) + 2
          );
          if (t !== null && t > 4 && t < bestHit.t) {
            bestHit = { t, type: 'sentry', entity: sentry };
          }
        }

        // Check static obstacles / barricades blocking vision
        for (let i = 0; i < obstacles.length; i += 1) {
          const obs = obstacles[i];
          const t = this._intersectRayCircle(
            ray.x,
            ray.y,
            dir.dx,
            dir.dy,
            obs.x,
            obs.y,
            obs.radius || 18
          );
          if (t !== null && t > 4 && t < bestHit.t) {
            bestHit = { t, type: 'obstacle', entity: obs };
          }
        }

        const endX =
          bestHit.type === 'prism'
            ? bestHit.entity.x
            : ray.x + dir.dx * bestHit.t;
        const endY =
          bestHit.type === 'prism'
            ? bestHit.entity.y
            : ray.y + dir.dy * bestHit.t;

        segments.push({
          x1: ray.x,
          y1: ray.y,
          x2: endX,
          y2: endY,
          hitType: bestHit.type,
        });

        // Mark corridors intersected by this vision segment
        for (let i = 0; i < corridors.length; i += 1) {
          const corridor = corridors[i];
          if (
            this._segmentTouchesCorridor(
              ray.x,
              ray.y,
              endX,
              endY,
              corridor
            )
          ) {
            corridor.detected = true;
            if (corridor.type === 'safe' || corridor.type === 'hidden') {
              corridor.revealed = true;
            }
            detectedCorridorIds.add(corridor.id);
          }
        }

        if (bestHit.type === 'prism') {
          const prism = bestHit.entity;
          visitedPrisms.add(prism.id);
          impacts.push({ x: prism.x, y: prism.y, kind: 'prism' });
          queue.push({
            x: prism.x,
            y: prism.y,
            dirIndex: prism.orientationIndex,
            depth: ray.depth + 1,
          });
        } else if (bestHit.type === 'sentry') {
          bestHit.entity.blockingVision = true;
          blockedBySentry += 1;
          impacts.push({ x: endX, y: endY, kind: 'sentry' });
        } else if (bestHit.type === 'obstacle') {
          bestHit.entity.blockingVision = true;
          impacts.push({ x: endX, y: endY, kind: 'obstacle' });
        }
      }

      // Compute detection summary for GameStateManager
      let totalSafeCorridors = 0;
      let safeCorridorsDetected = 0;
      let totalHiddenCorridors = 0;
      let hiddenCorridorsRevealed = 0;
      let totalBlockedPaths = 0;
      let blockedPathsDetected = 0;

      for (let i = 0; i < corridors.length; i += 1) {
        const c = corridors[i];
        if (c.type === 'safe') {
          totalSafeCorridors += 1;
          if (c.detected) {
            safeCorridorsDetected += 1;
          }
        } else if (c.type === 'hidden') {
          totalHiddenCorridors += 1;
          if (c.detected) {
            hiddenCorridorsRevealed += 1;
          }
        } else if (c.type === 'blocked') {
          totalBlockedPaths += 1;
          if (c.detected) {
            blockedPathsDetected += 1;
          }
        }
      }

      const sortedIds = Array.from(detectedCorridorIds).sort();

      return {
        segments,
        impacts,
        detectedCorridorIds: sortedIds,
        summary: {
          safeCorridorsDetected,
          totalSafeCorridors,
          hiddenCorridorsRevealed,
          totalHiddenCorridors,
          blockedPathsDetected,
          totalBlockedPaths,
          blockedBySentry,
          detectedCorridorIds: sortedIds,
        },
      };
    }

    static _distanceToBounds(ox, oy, dx, dy) {
      if (dx > 0) {
        return Math.max(0, BOARD_BOUNDS.maxX - ox);
      }
      if (dx < 0) {
        return Math.max(0, ox - BOARD_BOUNDS.minX);
      }
      if (dy > 0) {
        return Math.max(0, BOARD_BOUNDS.maxY - oy);
      }
      return Math.max(0, oy - BOARD_BOUNDS.minY);
    }

    /**
     * Axis-aligned / general ray-circle intersection returning nearest positive t.
     */
    static _intersectRayCircle(ox, oy, dx, dy, cx, cy, r) {
      const fx = ox - cx;
      const fy = oy - cy;
      const b = 2 * (fx * dx + fy * dy);
      const c = fx * fx + fy * fy - r * r;
      const discriminant = b * b - 4 * c;
      if (discriminant < 0) {
        return null;
      }
      const sqrtDisc = Math.sqrt(discriminant);
      const t1 = (-b - sqrtDisc) * 0.5;
      if (t1 > 0) {
        return t1;
      }
      const t2 = (-b + sqrtDisc) * 0.5;
      if (t2 > 0) {
        return t2;
      }
      return null;
    }

    /**
     * Checks whether an orthogonal ray segment overlaps a corridor's bounding span.
     */
    static _segmentTouchesCorridor(x1, y1, x2, y2, corridor) {
      if (!corridor.points || corridor.points.length < 2) {
        return false;
      }

      let cMinX = Infinity;
      let cMaxX = -Infinity;
      let cMinY = Infinity;
      let cMaxY = -Infinity;

      for (let i = 0; i < corridor.points.length; i += 1) {
        const pt = corridor.points[i];
        if (pt.x < cMinX) cMinX = pt.x;
        if (pt.x > cMaxX) cMaxX = pt.x;
        if (pt.y < cMinY) cMinY = pt.y;
        if (pt.y > cMaxY) cMaxY = pt.y;
      }

      const pad = Math.max(16, (corridor.width || 24) * 0.65);
      const rMinX = Math.min(x1, x2);
      const rMaxX = Math.max(x1, x2);
      const rMinY = Math.min(y1, y2);
      const rMaxY = Math.max(y1, y2);

      // Horizontal ray vs corridor span
      if (Math.abs(y1 - y2) < 1) {
        if (y1 < cMinY - pad || y1 > cMaxY + pad) {
          return false;
        }
        const overlap = Math.min(rMaxX, cMaxX) - Math.max(rMinX, cMinX);
        return overlap >= 12 || (rMaxX >= cMinX && rMinX <= cMaxX && cMaxX - cMinX < 8);
      }

      // Vertical ray vs corridor span
      if (Math.abs(x1 - x2) < 1) {
        if (x1 < cMinX - pad || x1 > cMaxX + pad) {
          return false;
        }
        const overlap = Math.min(rMaxY, cMaxY) - Math.max(rMinY, cMinY);
        return overlap >= 12 || (rMaxY >= cMinY && rMinY <= cMaxY && cMaxY - cMinY < 8);
      }

      return false;
    }
  }

  HillsidePaddy.VisionSystem = VisionSystem;
})(window);
