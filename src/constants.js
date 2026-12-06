(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  /**
   * Canonical game states for Hillside Paddy Sluices.
   * @readonly
   * @enum {string}
   */
  HillsidePaddy.GAME_STATES = Object.freeze({
    MENU: 'MENU',
    PLAYING: 'PLAYING',
    LEVEL_COMPLETE: 'LEVEL_COMPLETE',
    GAME_OVER: 'GAME_OVER',
    PAUSED: 'PAUSED',
  });

  /**
   * Supported gravity directions for the HUD indicator and future physics.
   * @readonly
   * @enum {string}
   */
  HillsidePaddy.GRAVITY_DIRECTIONS = Object.freeze({
    DOWN: 'DOWN',
    LEFT: 'LEFT',
    UP: 'UP',
    RIGHT: 'RIGHT',
  });

  /**
   * 90-degree clockwise gravity cycle order and unit vectors.
   */
  HillsidePaddy.GRAVITY_ORDER = Object.freeze([
    HillsidePaddy.GRAVITY_DIRECTIONS.DOWN,
    HillsidePaddy.GRAVITY_DIRECTIONS.LEFT,
    HillsidePaddy.GRAVITY_DIRECTIONS.UP,
    HillsidePaddy.GRAVITY_DIRECTIONS.RIGHT,
  ]);

  HillsidePaddy.GRAVITY_VECTORS = Object.freeze({
    DOWN: Object.freeze({ x: 0, y: 1 }),
    LEFT: Object.freeze({ x: -1, y: 0 }),
    UP: Object.freeze({ x: 0, y: -1 }),
    RIGHT: Object.freeze({ x: 1, y: 0 }),
  });

  HillsidePaddy.ACTIONS_PER_GRAVITY_SHIFT = 5;

  /**
   * Human-readable labels for each gravity direction.
   */
  HillsidePaddy.GRAVITY_LABELS = Object.freeze({
    DOWN: 'Down',
    LEFT: 'Left',
    UP: 'Up',
    RIGHT: 'Right',
  });

  /**
   * Current release version.
   */
  HillsidePaddy.VERSION = '1.0.0';

  /**
   * Total number of planned hillside levels.
   */
  HillsidePaddy.TOTAL_LEVELS = 9;

  /**
   * Reference logical coordinate space for responsive canvas scaling.
   */
  HillsidePaddy.LOGICAL_VIEW = Object.freeze({
    WIDTH: 1280,
    HEIGHT: 720,
  });

  /**
   * Visual palette shared by canvas backdrop and future entity renderers.
   */
  HillsidePaddy.PALETTE = Object.freeze({
    skyTop: '#192c2f',
    skyMid: '#244247',
    skyHorizon: '#355c54',
    mistGlow: 'rgba(191, 232, 242, 0.14)',
    ridgeFar: '#1d3633',
    ridgeMid: '#25473a',
    terraceTiers: ['#2b5638', '#346640', '#3e7b47', '#4e8e52', '#63a45c'],
    waterSurface: 'rgba(107, 192, 214, 0.28)',
    bundEarth: '#7a5a3d',
    rainStreak: 'rgba(229, 243, 246, 0.26)',
  });
})(window);
