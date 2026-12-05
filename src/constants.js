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
    skyTop: '#16292c',
    skyMid: '#234042',
    skyHorizon: '#35584e',
    mistGlow: 'rgba(195, 224, 219, 0.14)',
    ridgeFar: '#1b3332',
    ridgeMid: '#224139',
    terraceTiers: ['#2d563c', '#356643', '#41774b', '#4d8852', '#5b995b'],
    waterSurface: 'rgba(138, 194, 189, 0.24)',
    bundEarth: '#6e583d',
    rainStreak: 'rgba(214, 236, 232, 0.26)',
  });
})(window);
