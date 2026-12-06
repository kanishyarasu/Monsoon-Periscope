(function (global) {
  'use strict';

  const HillsidePaddy = (global.HillsidePaddy = global.HillsidePaddy || {});

  function prism(id, index, x, y, orientationIndex, linkedPeriscopeId = null) {
    return {
      id,
      index,
      x,
      y,
      orientationIndex,
      angle: orientationIndex * (Math.PI * 0.5),
      targetAngle: orientationIndex * (Math.PI * 0.5),
      linkedPeriscopeId,
      radius: 24,
      hovered: false,
      selected: false,
    };
  }

  function periscope(id, x, y, orientationIndex) {
    return {
      id,
      x,
      y,
      orientationIndex,
      aimAngle: orientationIndex * (Math.PI * 0.5),
      targetAimAngle: orientationIndex * (Math.PI * 0.5),
      active: false,
      radius: 24,
    };
  }

  function sluice(id, x, y, orientationIndex) {
    return {
      id,
      x,
      y,
      orientationIndex,
      angle: orientationIndex * (Math.PI * 0.5),
      targetAngle: orientationIndex * (Math.PI * 0.5),
      aligned: orientationIndex === 1,
      hovered: false,
    };
  }

  function corridor(id, type, points, width = 28) {
    return {
      id,
      type,
      width,
      detected: false,
      revealed: false,
      floodBlocked: false,
      revealAlpha: 0,
      points,
    };
  }

  function channel(id, sluiceId, overflowCorridorId, flowSpeed, points) {
    return {
      id,
      sluiceId,
      overflowCorridorId,
      width: 22,
      flowSpeed,
      fill: 0.24,
      overflowing: false,
      flowSign: 1,
      gravityAlignment: 1,
      particles: [],
      points,
    };
  }

  function sentry(id, path, speed, progress = 0.25, direction = 1, visionRange = 84) {
    return {
      id,
      path,
      progress,
      direction,
      speed,
      x: path[0].x,
      y: path[0].y,
      facing: 0,
      startFacing: 0,
      targetFacing: 0,
      turning: false,
      turnTimer: 0,
      turnDuration: 0.45,
      radius: 17,
      visionRange,
      visionHalfAngle: 0.48,
      patrolGuardRadius: 32,
      blockingVision: false,
    };
  }

  function obstacle(id, x, y, radius = 18, corridorId = null) {
    return {
      id,
      x,
      y,
      radius,
      corridorId,
      blockingVision: false,
    };
  }

  function crate(id, x, y) {
    return {
      id,
      x,
      y,
      radius: 14,
      sliding: false,
    };
  }

  /**
   * Complete 9-level progression registry with unique layouts, start/exit points,
   * sentry patrol routes, prism/periscope topologies, and escalating monsoon pressure.
   */
  HillsidePaddy.LEVELS = Object.freeze([
    {
      id: 1,
      name: 'Cloudbreak Ridge',
      monsoonLabel: 'Gentle Mist',
      terraceCount: 3,
      sluiceCount: 2,
      rainIntensity: 0.26,
      waterRateMultiplier: 0.82,
      description: 'Upper spring feeds three calm terraced basins.',
      objective: {
        summary: 'Reveal upper & hidden ridge paths, evade the sentry, and reach the Lower Basin exit.',
        requiredCorridorGroups: [['c1', 'c2']],
      },
      layout: {
        terraces: [
          { id: 't1', label: 'Upper Spring', x: 130, y: 128, width: 340, height: 120, tier: 0 },
          { id: 't2', label: 'East Crest', x: 780, y: 128, width: 360, height: 120, tier: 0 },
          { id: 't3', label: 'Lower Basin', x: 760, y: 368, width: 380, height: 140, tier: 1 },
        ],
        startPoint: { x: 195, y: 188 },
        exitPoint: { x: 1075, y: 438, radius: 22, label: 'EXIT' },
        corridors: [
          corridor('c1', 'safe', [{ x: 470, y: 188 }, { x: 780, y: 188 }]),
          corridor('c2', 'hidden', [{ x: 890, y: 248 }, { x: 890, y: 368 }]),
          corridor('c3', 'blocked', [{ x: 260, y: 248 }, { x: 260, y: 368 }], 26),
        ],
        waterChannels: [
          channel('ch1', 'sluice-1', 'c1', 0.95, [{ x: 195, y: 82 }, { x: 195, y: 148 }, { x: 780, y: 148 }]),
          channel('ch2', 'sluice-2', null, 1.0, [{ x: 1010, y: 248 }, { x: 1010, y: 368 }]),
        ],
        sluiceGates: [
          sluice('sluice-1', 625, 148, 1),
          sluice('sluice-2', 1010, 308, 0),
        ],
        obstacles: [obstacle('obs-1', 260, 308, 18, 'c3')],
        prismStalks: [
          prism('prism-1', 1, 380, 188, 2, 'periscope-1'),
          prism('prism-2', 2, 890, 188, 3),
        ],
        periscopes: [periscope('periscope-1', 1070, 188, 2)],
        sentries: [
          sentry('s1', [{ x: 805, y: 438 }, { x: 1005, y: 438 }], 0.2, 0.35, 1, 78),
        ],
        movableObjects: [crate('crate-1', 170, 222)],
      },
    },
    {
      id: 2,
      name: 'Bamboo Bend',
      monsoonLabel: 'Steady Drizzle',
      terraceCount: 4,
      sluiceCount: 3,
      rainIntensity: 0.34,
      waterRateMultiplier: 0.94,
      description: 'Split channels wind beneath old bamboo groves.',
      objective: {
        summary: 'Link the Mist Bend drop across all 3 corridors to reach the South Bend exit.',
        requiredCorridorGroups: [['c1', 'c2', 'c3']],
      },
      layout: {
        terraces: [
          { id: 't1', label: 'Bamboo Grove', x: 120, y: 124, width: 320, height: 116, tier: 0 },
          { id: 't2', label: 'Mist Bend', x: 780, y: 124, width: 360, height: 116, tier: 0 },
          { id: 't3', label: 'East Step', x: 780, y: 356, width: 360, height: 132, tier: 1 },
          { id: 't4', label: 'South Bend', x: 130, y: 356, width: 350, height: 132, tier: 1 },
        ],
        startPoint: { x: 185, y: 182 },
        exitPoint: { x: 190, y: 422, radius: 22, label: 'EXIT' },
        corridors: [
          corridor('c1', 'safe', [{ x: 440, y: 182 }, { x: 780, y: 182 }]),
          corridor('c2', 'hidden', [{ x: 890, y: 240 }, { x: 890, y: 356 }]),
          corridor('c3', 'safe', [{ x: 780, y: 422 }, { x: 480, y: 422 }]),
          corridor('c4', 'blocked', [{ x: 260, y: 240 }, { x: 260, y: 356 }], 26),
        ],
        waterChannels: [
          channel('ch1', 'sluice-1', 'c1', 1.0, [{ x: 185, y: 80 }, { x: 185, y: 144 }, { x: 780, y: 144 }]),
          channel('ch2', 'sluice-2', null, 1.05, [{ x: 1015, y: 240 }, { x: 1015, y: 356 }]),
          channel('ch3', 'sluice-3', 'c3', 1.05, [{ x: 780, y: 382 }, { x: 480, y: 382 }]),
        ],
        sluiceGates: [
          sluice('sluice-1', 610, 144, 1),
          sluice('sluice-2', 1015, 298, 0),
          sluice('sluice-3', 630, 382, 1),
        ],
        obstacles: [
          obstacle('obs-1', 260, 298, 18, 'c4'),
          obstacle('obs-2', 1070, 448, 16),
        ],
        prismStalks: [
          prism('prism-1', 1, 350, 182, 2, 'periscope-1'),
          prism('prism-2', 2, 890, 182, 3),
          prism('prism-3', 3, 890, 422, 0),
        ],
        periscopes: [periscope('periscope-1', 1070, 182, 2)],
        sentries: [
          sentry('s1', [{ x: 985, y: 380 }, { x: 985, y: 466 }], 0.24, 0.25, 1, 80),
          sentry('s2', [{ x: 270, y: 422 }, { x: 435, y: 422 }], 0.22, 0.7, -1, 80),
        ],
        movableObjects: [
          crate('crate-1', 155, 214),
          crate('crate-2', 835, 214),
        ],
      },
    },
    {
      id: 3,
      name: 'Mossy Weir',
      monsoonLabel: 'Soft Shower',
      terraceCount: 4,
      sluiceCount: 3,
      rainIntensity: 0.42,
      waterRateMultiplier: 1.06,
      description: 'Stone spillways balance two neighboring slopes.',
      objective: {
        summary: 'Reveal either the West or East spillway route down to the South Basin exit.',
        requiredCorridorGroups: [['c1', 'c3'], ['c2', 'c4']],
      },
      layout: {
        terraces: [
          { id: 't1', label: 'North Weir', x: 340, y: 112, width: 600, height: 104, tier: 0 },
          { id: 't2', label: 'West Slope', x: 130, y: 310, width: 310, height: 126, tier: 1 },
          { id: 't3', label: 'East Slope', x: 840, y: 310, width: 310, height: 126, tier: 1 },
          { id: 't4', label: 'South Basin', x: 340, y: 516, width: 600, height: 110, tier: 2 },
        ],
        startPoint: { x: 640, y: 164 },
        exitPoint: { x: 640, y: 572, radius: 22, label: 'EXIT' },
        corridors: [
          corridor('c1', 'safe', [{ x: 380, y: 216 }, { x: 380, y: 310 }]),
          corridor('c2', 'hidden', [{ x: 880, y: 216 }, { x: 880, y: 310 }]),
          corridor('c3', 'hidden', [{ x: 380, y: 436 }, { x: 380, y: 516 }]),
          corridor('c4', 'safe', [{ x: 880, y: 436 }, { x: 880, y: 516 }]),
          corridor('c5', 'blocked', [{ x: 640, y: 216 }, { x: 640, y: 516 }], 26),
        ],
        waterChannels: [
          channel('ch1', 'sluice-1', 'c1', 1.05, [{ x: 300, y: 164 }, { x: 300, y: 310 }]),
          channel('ch2', 'sluice-2', null, 1.05, [{ x: 965, y: 216 }, { x: 965, y: 310 }]),
          channel('ch3', 'sluice-3', 'c4', 1.1, [{ x: 965, y: 436 }, { x: 965, y: 516 }]),
        ],
        sluiceGates: [
          sluice('sluice-1', 300, 263, 1),
          sluice('sluice-2', 965, 263, 2),
          sluice('sluice-3', 965, 476, 1),
        ],
        obstacles: [
          obstacle('obs-1', 640, 366, 20, 'c5'),
          obstacle('obs-2', 525, 572, 16),
        ],
        prismStalks: [
          prism('prism-1', 1, 380, 164, 0, 'periscope-1'),
          prism('prism-2', 2, 380, 372, 0),
          prism('prism-3', 3, 880, 164, 3, 'periscope-2'),
        ],
        periscopes: [
          periscope('periscope-1', 760, 164, 2),
          periscope('periscope-2', 520, 164, 0),
        ],
        sentries: [
          sentry('s1', [{ x: 185, y: 372 }, { x: 325, y: 372 }], 0.25, 0.2, 1, 82),
          sentry('s2', [{ x: 935, y: 372 }, { x: 1095, y: 372 }], 0.25, 0.8, -1, 82),
        ],
        movableObjects: [
          crate('crate-1', 460, 146),
          crate('crate-2', 790, 572),
        ],
      },
    },
    {
      id: 4,
      name: 'Reed Hollow',
      monsoonLabel: 'Monsoon Gust',
      terraceCount: 5,
      sluiceCount: 3,
      rainIntensity: 0.5,
      waterRateMultiplier: 1.16,
      description: 'Lower catch basins fill quickly as winds pick up.',
      objective: {
        summary: 'Climb from Reed Pool across the northern crests and descend to the South Gate exit.',
        requiredCorridorGroups: [['c1', 'c2', 'c3', 'c4', 'c5']],
      },
      layout: {
        terraces: [
          { id: 't1', label: 'Reed Pool', x: 130, y: 504, width: 340, height: 120, tier: 2 },
          { id: 't2', label: 'North Hollow', x: 130, y: 124, width: 340, height: 114, tier: 0 },
          { id: 't3', label: 'Center Weir', x: 520, y: 124, width: 240, height: 114, tier: 0 },
          { id: 't4', label: 'East Crest', x: 810, y: 124, width: 340, height: 114, tier: 0 },
          { id: 't5', label: 'Mid Terrace', x: 810, y: 316, width: 340, height: 112, tier: 1 },
          { id: 't6', label: 'South Gate', x: 810, y: 504, width: 340, height: 120, tier: 2 },
        ],
        startPoint: { x: 195, y: 564 },
        exitPoint: { x: 1085, y: 564, radius: 22, label: 'EXIT' },
        corridors: [
          corridor('c1', 'safe', [{ x: 280, y: 504 }, { x: 280, y: 238 }]),
          corridor('c2', 'hidden', [{ x: 470, y: 180 }, { x: 520, y: 180 }]),
          corridor('c3', 'safe', [{ x: 760, y: 180 }, { x: 810, y: 180 }]),
          corridor('c4', 'hidden', [{ x: 960, y: 238 }, { x: 960, y: 316 }]),
          corridor('c5', 'safe', [{ x: 960, y: 428 }, { x: 960, y: 504 }]),
          corridor('c6', 'blocked', [{ x: 470, y: 564 }, { x: 810, y: 564 }], 26),
        ],
        waterChannels: [
          channel('ch1', 'sluice-1', 'c1', 1.1, [{ x: 215, y: 238 }, { x: 215, y: 504 }]),
          channel('ch2', 'sluice-2', 'c3', 1.1, [{ x: 640, y: 80 }, { x: 640, y: 140 }, { x: 810, y: 140 }]),
          channel('ch3', 'sluice-3', 'c5', 1.15, [{ x: 1065, y: 428 }, { x: 1065, y: 504 }]),
        ],
        sluiceGates: [
          sluice('sluice-1', 215, 370, 1),
          sluice('sluice-2', 785, 140, 0),
          sluice('sluice-3', 1065, 466, 2),
        ],
        obstacles: [
          obstacle('obs-1', 640, 564, 20, 'c6'),
          obstacle('obs-2', 395, 564, 16),
          obstacle('obs-3', 1080, 180, 16),
        ],
        prismStalks: [
          prism('prism-1', 1, 280, 180, 3, 'periscope-1'),
          prism('prism-2', 2, 640, 180, 1),
          prism('prism-3', 3, 960, 180, 0),
          prism('prism-4', 4, 960, 372, 2, 'periscope-2'),
        ],
        periscopes: [
          periscope('periscope-1', 280, 564, 3),
          periscope('periscope-2', 1085, 372, 2),
        ],
        sentries: [
          sentry('s1', [{ x: 165, y: 210 }, { x: 420, y: 210 }], 0.24, 0.2, 1, 82),
          sentry('s2', [{ x: 555, y: 210 }, { x: 725, y: 210 }], 0.26, 0.75, -1, 82),
          sentry('s3', [{ x: 855, y: 564 }, { x: 1020, y: 564 }], 0.24, 0.3, 1, 82),
        ],
        movableObjects: [
          crate('crate-1', 165, 534),
          crate('crate-2', 855, 152),
          crate('crate-3', 855, 396),
        ],
      },
    },
    {
      id: 5,
      name: 'Lantern Steps',
      monsoonLabel: 'Crosswind Rain',
      terraceCount: 5,
      sluiceCount: 4,
      rainIntensity: 0.58,
      waterRateMultiplier: 1.26,
      description: 'Five narrow steps require rhythmic gate timing.',
      objective: {
        summary: 'Reveal the descending lantern steps, avoid the L-patrol, and reach Lower Shrine.',
        requiredCorridorGroups: [['c1', 'c2', 'c3', 'c4']],
      },
      layout: {
        terraces: [
          { id: 't1', label: 'Lantern Crest', x: 110, y: 112, width: 220, height: 108, tier: 0 },
          { id: 't2', label: 'Upper Step', x: 380, y: 112, width: 220, height: 108, tier: 0 },
          { id: 't3', label: 'Central Watch', x: 380, y: 296, width: 260, height: 116, tier: 1 },
          { id: 't4', label: 'East Shelf', x: 700, y: 296, width: 240, height: 116, tier: 1 },
          { id: 't5', label: 'Lower Shrine', x: 740, y: 496, width: 410, height: 124, tier: 2 },
        ],
        startPoint: { x: 155, y: 166 },
        exitPoint: { x: 1085, y: 558, radius: 22, label: 'EXIT' },
        corridors: [
          corridor('c1', 'safe', [{ x: 330, y: 166 }, { x: 380, y: 166 }]),
          corridor('c2', 'hidden', [{ x: 490, y: 220 }, { x: 490, y: 296 }]),
          corridor('c3', 'safe', [{ x: 640, y: 354 }, { x: 700, y: 354 }]),
          corridor('c4', 'hidden', [{ x: 840, y: 412 }, { x: 840, y: 496 }]),
          corridor('c5', 'blocked', [{ x: 220, y: 220 }, { x: 220, y: 354 }, { x: 380, y: 354 }], 26),
        ],
        waterChannels: [
          channel('ch1', 'sluice-1', 'c1', 1.15, [{ x: 330, y: 134 }, { x: 380, y: 134 }]),
          channel('ch2', 'sluice-2', null, 1.15, [{ x: 560, y: 220 }, { x: 560, y: 296 }]),
          channel('ch3', 'sluice-3', 'c3', 1.2, [{ x: 640, y: 392 }, { x: 700, y: 392 }]),
          channel('ch4', 'sluice-4', 'c4', 1.2, [{ x: 910, y: 412 }, { x: 910, y: 496 }]),
        ],
        sluiceGates: [
          sluice('sluice-1', 355, 134, 1),
          sluice('sluice-2', 560, 258, 2),
          sluice('sluice-3', 670, 392, 0),
          sluice('sluice-4', 910, 454, 1),
        ],
        obstacles: [
          obstacle('obs-1', 220, 354, 18, 'c5'),
          obstacle('obs-2', 575, 166, 16),
          obstacle('obs-3', 775, 558, 16),
        ],
        prismStalks: [
          prism('prism-1', 1, 490, 166, 3, 'periscope-1'),
          prism('prism-2', 2, 490, 354, 1),
          prism('prism-3', 3, 840, 354, 0),
          prism('prism-4', 4, 840, 558, 2, 'periscope-2'),
        ],
        periscopes: [
          periscope('periscope-1', 225, 166, 0),
          periscope('periscope-2', 980, 558, 2),
        ],
        sentries: [
          sentry('s1', [{ x: 415, y: 324 }, { x: 605, y: 324 }, { x: 605, y: 390 }], 0.18, 0.2, 1, 84),
          sentry('s2', [{ x: 735, y: 326 }, { x: 905, y: 326 }], 0.26, 0.7, -1, 84),
          sentry('s3', [{ x: 910, y: 526 }, { x: 1030, y: 526 }], 0.26, 0.4, 1, 84),
        ],
        movableObjects: [
          crate('crate-1', 145, 200),
          crate('crate-2', 415, 140),
          crate('crate-3', 775, 594),
        ],
      },
    },
    {
      id: 6,
      name: 'Siltstone Fork',
      monsoonLabel: 'Heavy Squall',
      terraceCount: 6,
      sluiceCount: 4,
      rainIntensity: 0.66,
      waterRateMultiplier: 1.38,
      description: 'Twin hillside streams converge at mid-slope.',
      objective: {
        summary: 'Ascend either the West or East fork up to the Summit Weir exit.',
        requiredCorridorGroups: [['c1', 'c3', 'c5'], ['c2', 'c4', 'c6']],
      },
      layout: {
        terraces: [
          { id: 't1', label: 'Fork Basin', x: 240, y: 520, width: 800, height: 112, tier: 2 },
          { id: 't2', label: 'West Fork', x: 120, y: 330, width: 280, height: 118, tier: 1 },
          { id: 't3', label: 'East Fork', x: 880, y: 330, width: 280, height: 118, tier: 1 },
          { id: 't4', label: 'NW Crest', x: 120, y: 114, width: 280, height: 114, tier: 0 },
          { id: 't5', label: 'NE Crest', x: 880, y: 114, width: 280, height: 114, tier: 0 },
          { id: 't6', label: 'Summit Weir', x: 460, y: 114, width: 360, height: 114, tier: 0 },
        ],
        startPoint: { x: 640, y: 578 },
        exitPoint: { x: 640, y: 150, radius: 22, label: 'EXIT' },
        corridors: [
          corridor('c1', 'safe', [{ x: 300, y: 520 }, { x: 300, y: 448 }]),
          corridor('c2', 'safe', [{ x: 980, y: 520 }, { x: 980, y: 448 }]),
          corridor('c3', 'hidden', [{ x: 300, y: 330 }, { x: 300, y: 228 }]),
          corridor('c4', 'hidden', [{ x: 980, y: 330 }, { x: 980, y: 228 }]),
          corridor('c5', 'safe', [{ x: 400, y: 170 }, { x: 460, y: 170 }]),
          corridor('c6', 'safe', [{ x: 820, y: 170 }, { x: 880, y: 170 }]),
          corridor('c7', 'blocked', [{ x: 640, y: 520 }, { x: 640, y: 228 }], 26),
        ],
        waterChannels: [
          channel('ch1', 'sluice-1', 'c1', 1.2, [{ x: 225, y: 448 }, { x: 225, y: 520 }]),
          channel('ch2', 'sluice-2', 'c2', 1.2, [{ x: 1055, y: 448 }, { x: 1055, y: 520 }]),
          channel('ch3', 'sluice-3', 'c5', 1.25, [{ x: 400, y: 138 }, { x: 460, y: 138 }]),
          channel('ch4', 'sluice-4', 'c6', 1.25, [{ x: 820, y: 138 }, { x: 880, y: 138 }]),
        ],
        sluiceGates: [
          sluice('sluice-1', 225, 484, 1),
          sluice('sluice-2', 1055, 484, 2),
          sluice('sluice-3', 430, 138, 3),
          sluice('sluice-4', 850, 138, 1),
        ],
        obstacles: [
          obstacle('obs-1', 640, 374, 20, 'c7'),
          obstacle('obs-2', 165, 170, 16),
          obstacle('obs-3', 1115, 170, 16),
          obstacle('obs-4', 555, 578, 16),
        ],
        prismStalks: [
          prism('prism-1', 1, 300, 578, 1, 'periscope-1'),
          prism('prism-2', 2, 300, 170, 2),
          prism('prism-3', 3, 980, 578, 2, 'periscope-2'),
          prism('prism-4', 4, 980, 170, 0),
        ],
        periscopes: [
          periscope('periscope-1', 480, 578, 2),
          periscope('periscope-2', 800, 578, 0),
        ],
        sentries: [
          sentry('s1', [{ x: 155, y: 388 }, { x: 365, y: 388 }], 0.28, 0.25, 1, 86),
          sentry('s2', [{ x: 915, y: 388 }, { x: 1125, y: 388 }], 0.28, 0.75, -1, 86),
          sentry('s3', [{ x: 500, y: 196 }, { x: 780, y: 196 }], 0.27, 0.5, 1, 84),
        ],
        movableObjects: [
          crate('crate-1', 725, 550),
          crate('crate-2', 170, 355),
          crate('crate-3', 1105, 355),
        ],
      },
    },
    {
      id: 7,
      name: 'Heron Valley',
      monsoonLabel: 'Surging Downpour',
      terraceCount: 6,
      sluiceCount: 4,
      rainIntensity: 0.74,
      waterRateMultiplier: 1.5,
      description: 'Wide floodplain paddies demand careful overflow relief.',
      objective: {
        summary: 'Bridge the Center Island box-patrol and descend to the Heron Delta exit.',
        requiredCorridorGroups: [['c1', 'c2', 'c3', 'c4']],
      },
      layout: {
        terraces: [
          { id: 't1', label: 'East Head', x: 860, y: 120, width: 290, height: 112, tier: 0 },
          { id: 't2', label: 'High Weir', x: 470, y: 120, width: 340, height: 112, tier: 0 },
          { id: 't3', label: 'West Overlook', x: 120, y: 120, width: 300, height: 112, tier: 0 },
          { id: 't4', label: 'Center Island', x: 470, y: 316, width: 340, height: 120, tier: 1 },
          { id: 't5', label: 'West Terrace', x: 120, y: 316, width: 300, height: 120, tier: 1 },
          { id: 't6', label: 'Heron Delta', x: 120, y: 520, width: 360, height: 116, tier: 2 },
        ],
        startPoint: { x: 1085, y: 176 },
        exitPoint: { x: 195, y: 578, radius: 22, label: 'EXIT' },
        corridors: [
          corridor('c1', 'safe', [{ x: 860, y: 176 }, { x: 810, y: 176 }]),
          corridor('c2', 'hidden', [{ x: 640, y: 232 }, { x: 640, y: 316 }]),
          corridor('c3', 'safe', [{ x: 470, y: 376 }, { x: 420, y: 376 }]),
          corridor('c4', 'hidden', [{ x: 280, y: 436 }, { x: 280, y: 520 }]),
          corridor('c5', 'safe', [{ x: 470, y: 176 }, { x: 420, y: 176 }]),
          corridor('c6', 'blocked', [{ x: 280, y: 232 }, { x: 280, y: 316 }], 26),
        ],
        waterChannels: [
          channel('ch1', 'sluice-1', 'c1', 1.25, [{ x: 860, y: 146 }, { x: 810, y: 146 }]),
          channel('ch2', 'sluice-2', 'c5', 1.25, [{ x: 470, y: 146 }, { x: 420, y: 146 }]),
          channel('ch3', 'sluice-3', 'c3', 1.3, [{ x: 470, y: 408 }, { x: 420, y: 408 }]),
          channel('ch4', 'sluice-4', null, 1.3, [{ x: 175, y: 436 }, { x: 175, y: 520 }]),
        ],
        sluiceGates: [
          sluice('sluice-1', 835, 146, 2),
          sluice('sluice-2', 445, 146, 1),
          sluice('sluice-3', 445, 408, 0),
          sluice('sluice-4', 175, 478, 1),
        ],
        obstacles: [
          obstacle('obs-1', 280, 274, 18, 'c6'),
          obstacle('obs-2', 525, 176, 16),
          obstacle('obs-3', 175, 176, 16),
          obstacle('obs-4', 415, 578, 16),
        ],
        prismStalks: [
          prism('prism-1', 1, 930, 176, 1, 'periscope-1'),
          prism('prism-2', 2, 640, 176, 2),
          prism('prism-3', 3, 640, 376, 3),
          prism('prism-4', 4, 280, 376, 2, 'periscope-2'),
          prism('prism-5', 5, 280, 578, 0),
        ],
        periscopes: [
          periscope('periscope-1', 1020, 176, 2),
          periscope('periscope-2', 385, 578, 2),
        ],
        sentries: [
          sentry('s1', [{ x: 520, y: 342 }, { x: 760, y: 342 }, { x: 760, y: 412 }, { x: 520, y: 412 }], 0.16, 0.1, 1, 86),
          sentry('s2', [{ x: 160, y: 344 }, { x: 160, y: 408 }], 0.28, 0.5, 1, 84),
          sentry('s3', [{ x: 560, y: 150 }, { x: 775, y: 150 }], 0.28, 0.65, -1, 84),
          sentry('s4', [{ x: 325, y: 548 }, { x: 325, y: 612 }], 0.26, 0.3, 1, 82),
        ],
        movableObjects: [
          crate('crate-1', 890, 206),
          crate('crate-2', 495, 206),
          crate('crate-3', 775, 344),
          crate('crate-4', 360, 344),
        ],
      },
    },
    {
      id: 8,
      name: 'Cedar Gorge',
      monsoonLabel: 'Cloudburst',
      terraceCount: 6,
      sluiceCount: 5,
      rainIntensity: 0.84,
      waterRateMultiplier: 1.64,
      description: 'Steep gorge cascades test every wooden sluice.',
      objective: {
        summary: 'Balance the 5 gorge sluices and climb from Gorge Base to Gorge Peak exit.',
        requiredCorridorGroups: [['c1', 'c2', 'c3', 'c4']],
      },
      layout: {
        terraces: [
          { id: 't1', label: 'Gorge Base', x: 120, y: 518, width: 330, height: 118, tier: 2 },
          { id: 't2', label: 'South Ford', x: 510, y: 518, width: 280, height: 118, tier: 2 },
          { id: 't3', label: 'East Shelf', x: 840, y: 518, width: 310, height: 118, tier: 2 },
          { id: 't4', label: 'Cedar Ledge', x: 840, y: 316, width: 310, height: 118, tier: 1 },
          { id: 't5', label: 'Mid Alcove', x: 490, y: 316, width: 300, height: 118, tier: 1 },
          { id: 't6', label: 'Gorge Peak', x: 840, y: 120, width: 310, height: 114, tier: 0 },
        ],
        startPoint: { x: 185, y: 576 },
        exitPoint: { x: 1080, y: 176, radius: 22, label: 'EXIT' },
        corridors: [
          corridor('c1', 'safe', [{ x: 450, y: 576 }, { x: 510, y: 576 }]),
          corridor('c2', 'hidden', [{ x: 790, y: 576 }, { x: 840, y: 576 }]),
          corridor('c3', 'safe', [{ x: 960, y: 518 }, { x: 960, y: 434 }]),
          corridor('c4', 'hidden', [{ x: 960, y: 316 }, { x: 960, y: 234 }]),
          corridor('c5', 'safe', [{ x: 840, y: 376 }, { x: 790, y: 376 }]),
          corridor('c6', 'blocked', [{ x: 640, y: 518 }, { x: 640, y: 434 }], 26),
        ],
        waterChannels: [
          channel('ch1', 'sluice-1', 'c1', 1.3, [{ x: 450, y: 544 }, { x: 510, y: 544 }]),
          channel('ch2', 'sluice-2', null, 1.3, [{ x: 790, y: 608 }, { x: 840, y: 608 }]),
          channel('ch3', 'sluice-3', 'c3', 1.35, [{ x: 1070, y: 434 }, { x: 1070, y: 518 }]),
          channel('ch4', 'sluice-4', 'c5', 1.35, [{ x: 840, y: 344 }, { x: 790, y: 344 }]),
          channel('ch5', 'sluice-5', null, 1.4, [{ x: 1070, y: 234 }, { x: 1070, y: 316 }]),
        ],
        sluiceGates: [
          sluice('sluice-1', 480, 544, 1),
          sluice('sluice-2', 815, 608, 0),
          sluice('sluice-3', 1070, 476, 2),
          sluice('sluice-4', 815, 344, 3),
          sluice('sluice-5', 1070, 275, 1),
        ],
        obstacles: [
          obstacle('obs-1', 640, 476, 18, 'c6'),
          obstacle('obs-2', 395, 576, 16),
          obstacle('obs-3', 550, 376, 16),
          obstacle('obs-4', 1090, 576, 16),
          obstacle('obs-5', 890, 176, 16),
        ],
        prismStalks: [
          prism('prism-1', 1, 310, 576, 3, 'periscope-1'),
          prism('prism-2', 2, 650, 576, 1),
          prism('prism-3', 3, 960, 576, 2),
          prism('prism-4', 4, 960, 376, 0, 'periscope-2'),
          prism('prism-5', 5, 720, 376, 1),
        ],
        periscopes: [
          periscope('periscope-1', 240, 576, 0),
          periscope('periscope-2', 1090, 376, 2),
        ],
        sentries: [
          sentry('s1', [{ x: 545, y: 544 }, { x: 750, y: 544 }], 0.3, 0.2, 1, 88),
          sentry('s2', [{ x: 875, y: 544 }, { x: 1030, y: 544 }], 0.3, 0.7, -1, 86),
          sentry('s3', [{ x: 875, y: 344 }, { x: 1035, y: 344 }], 0.31, 0.3, 1, 86),
          sentry('s4', [{ x: 935, y: 148 }, { x: 1030, y: 148 }], 0.28, 0.6, -1, 82),
        ],
        movableObjects: [
          crate('crate-1', 155, 544),
          crate('crate-2', 545, 608),
          crate('crate-3', 525, 344),
          crate('crate-4', 875, 206),
        ],
      },
    },
    {
      id: 9,
      name: 'Grand Monsoon',
      monsoonLabel: 'Peak Tempest',
      terraceCount: 7,
      sluiceCount: 5,
      rainIntensity: 0.94,
      waterRateMultiplier: 1.78,
      description: 'The full watershed under peak monsoon skies.',
      objective: {
        summary: 'Master the peak tempest and cross the terraced watershed to Grand Sanctum.',
        requiredCorridorGroups: [['c1', 'c2', 'c3', 'c7'], ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']],
      },
      layout: {
        terraces: [
          { id: 't1', label: 'Upper Spring', x: 110, y: 124, width: 330, height: 112, tier: 0 },
          { id: 't2', label: 'Center Weir', x: 500, y: 124, width: 220, height: 112, tier: 0 },
          { id: 't3', label: 'East Crest', x: 780, y: 124, width: 370, height: 112, tier: 0 },
          { id: 't4', label: 'West Paddy', x: 120, y: 316, width: 340, height: 120, tier: 1 },
          { id: 't5', label: 'Sluice Terrace', x: 690, y: 316, width: 450, height: 120, tier: 1 },
          { id: 't6', label: 'Valley Basin', x: 150, y: 520, width: 420, height: 122, tier: 2 },
          { id: 't7', label: 'Grand Sanctum', x: 720, y: 520, width: 410, height: 122, tier: 2 },
        ],
        startPoint: { x: 175, y: 180 },
        exitPoint: { x: 1065, y: 580, radius: 22, label: 'EXIT' },
        corridors: [
          corridor('c1', 'safe', [{ x: 440, y: 180 }, { x: 500, y: 180 }]),
          corridor('c2', 'safe', [{ x: 720, y: 180 }, { x: 780, y: 180 }]),
          corridor('c3', 'hidden', [{ x: 880, y: 236 }, { x: 880, y: 316 }]),
          corridor('c4', 'safe', [{ x: 460, y: 376 }, { x: 690, y: 376 }]),
          corridor('c5', 'hidden', [{ x: 375, y: 436 }, { x: 375, y: 520 }]),
          corridor('c6', 'safe', [{ x: 570, y: 580 }, { x: 720, y: 580 }]),
          corridor('c7', 'safe', [{ x: 880, y: 436 }, { x: 880, y: 520 }]),
          corridor('c8', 'blocked', [{ x: 215, y: 236 }, { x: 215, y: 316 }], 26),
          corridor('c9', 'blocked', [{ x: 1060, y: 436 }, { x: 1060, y: 520 }], 26),
        ],
        waterChannels: [
          channel('ch1', 'sluice-1', 'c4', 1.3, [{ x: 165, y: 82 }, { x: 165, y: 144 }, { x: 375, y: 144 }, { x: 375, y: 316 }]),
          channel('ch2', 'sluice-2', 'c1', 1.3, [{ x: 440, y: 144 }, { x: 780, y: 144 }, { x: 960, y: 144 }, { x: 960, y: 316 }]),
          channel('ch3', 'sluice-3', 'c6', 1.35, [{ x: 295, y: 436 }, { x: 295, y: 580 }, { x: 570, y: 580 }]),
          channel('ch4', 'sluice-4', 'c7', 1.35, [{ x: 960, y: 436 }, { x: 960, y: 580 }, { x: 1110, y: 580 }]),
          channel('ch5', 'sluice-5', 'c2', 1.4, [{ x: 720, y: 216 }, { x: 780, y: 216 }]),
        ],
        sluiceGates: [
          sluice('sluice-1', 375, 276, 1),
          sluice('sluice-2', 610, 144, 0),
          sluice('sluice-3', 295, 478, 1),
          sluice('sluice-4', 960, 478, 2),
          sluice('sluice-5', 750, 216, 3),
        ],
        obstacles: [
          obstacle('obs-1', 215, 276, 18, 'c8'),
          obstacle('obs-2', 1060, 478, 18, 'c9'),
          obstacle('obs-3', 1015, 580, 16),
          obstacle('obs-4', 150, 376, 16),
          obstacle('obs-5', 535, 212, 14),
        ],
        prismStalks: [
          prism('prism-1', 1, 375, 180, 1, 'periscope-2'),
          prism('prism-2', 2, 610, 180, 0),
          prism('prism-3', 3, 880, 180, 3),
          prism('prism-4', 4, 375, 376, 2, 'periscope-1'),
          prism('prism-5', 5, 880, 580, 3),
        ],
        periscopes: [
          periscope('periscope-1', 1070, 180, 2),
          periscope('periscope-2', 215, 580, 1),
        ],
        sentries: [
          sentry('s1', [{ x: 735, y: 376 }, { x: 1090, y: 376 }], 0.32, 0.25, 1, 88),
          sentry('s2', [{ x: 185, y: 376 }, { x: 315, y: 376 }], 0.31, 0.75, -1, 86),
          sentry('s3', [{ x: 475, y: 540 }, { x: 475, y: 622 }], 0.3, 0.4, 1, 84),
          sentry('s4', [{ x: 745, y: 545 }, { x: 960, y: 545 }], 0.3, 0.6, -1, 84),
        ],
        movableObjects: [
          crate('crate-1', 145, 206),
          crate('crate-2', 820, 206),
          crate('crate-3', 775, 550),
          crate('crate-4', 165, 412),
        ],
      },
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
