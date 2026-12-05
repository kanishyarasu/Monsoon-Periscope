(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  /**
   * Extensible 9-level progression registry.
   * Each entry holds metadata and structural parameters for future gameplay systems.
   */
  HillsidePaddy.LEVELS = Object.freeze([
    {
      id: 1,
      name: 'Cloudbreak Ridge',
      monsoonLabel: 'Gentle Mist',
      terraceCount: 3,
      sluiceCount: 2,
      rainIntensity: 0.3,
      description: 'Upper spring feeds three calm terraced basins.',
    },
    {
      id: 2,
      name: 'Bamboo Bend',
      monsoonLabel: 'Steady Drizzle',
      terraceCount: 4,
      sluiceCount: 3,
      rainIntensity: 0.4,
      description: 'Split channels wind beneath old bamboo groves.',
    },
    {
      id: 3,
      name: 'Mossy Weir',
      monsoonLabel: 'Soft Shower',
      terraceCount: 4,
      sluiceCount: 4,
      rainIntensity: 0.48,
      description: 'Stone spillways balance two neighboring slopes.',
    },
    {
      id: 4,
      name: 'Reed Hollow',
      monsoonLabel: 'Monsoon Gust',
      terraceCount: 5,
      sluiceCount: 4,
      rainIntensity: 0.56,
      description: 'Lower catch basins fill quickly as winds pick up.',
    },
    {
      id: 5,
      name: 'Lantern Steps',
      monsoonLabel: 'Crosswind Rain',
      terraceCount: 5,
      sluiceCount: 5,
      rainIntensity: 0.64,
      description: 'Five narrow steps require rhythmic gate timing.',
    },
    {
      id: 6,
      name: 'Siltstone Fork',
      monsoonLabel: 'Heavy Squall',
      terraceCount: 6,
      sluiceCount: 6,
      rainIntensity: 0.72,
      description: 'Twin hillside streams converge at mid-slope.',
    },
    {
      id: 7,
      name: 'Heron Valley',
      monsoonLabel: 'Surging Downpour',
      terraceCount: 6,
      sluiceCount: 7,
      rainIntensity: 0.8,
      description: 'Wide floodplain paddies demand careful overflow relief.',
    },
    {
      id: 8,
      name: 'Cedar Gorge',
      monsoonLabel: 'Cloudburst',
      terraceCount: 7,
      sluiceCount: 8,
      rainIntensity: 0.88,
      description: 'Steep gorge cascades test every wooden sluice.',
    },
    {
      id: 9,
      name: 'Grand Monsoon',
      monsoonLabel: 'Peak Tempest',
      terraceCount: 8,
      sluiceCount: 9,
      rainIntensity: 0.96,
      description: 'The full nine-terrace watershed under peak monsoon skies.',
    },
  ]);

  /**
   * Safely retrieves a level configuration by 1-based level number.
   * @param {number} levelNumber
   * @returns {object}
   */
  HillsidePaddy.getLevelConfig = function getLevelConfig(levelNumber) {
    const index = Math.max(
      0,
      Math.min(HillsidePaddy.LEVELS.length - 1, levelNumber - 1)
    );
    return HillsidePaddy.LEVELS[index];
  };
})(window);
