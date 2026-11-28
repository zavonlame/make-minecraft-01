// Skyfall Isle — prototype configuration and shared helpers.
// Classic script. Attaches to window.Skyfall. No network, no dependencies.
(function () {
  'use strict';
  window.Skyfall = window.Skyfall || {};
  var S = window.Skyfall;

  S.Config = {
    SEED_DEFAULT: 7,
    ISLAND_HALF: 32,            // island footprint is 64 x 64 blocks
    ISLAND_TOP_BASE: 6,         // base top height of the island
    VOID_Y: -40,                // falling below this = lost to the void
    GRAVITY: -26,
    JUMP_VELOCITY: 8.6,
    WALK_SPEED: 5.6,
    PLAYER_HALF: 0.3,
    PLAYER_HEIGHT: 1.8,
    EYE_HEIGHT: 1.62,
    REACH: 6,                   // block break/place reach in blocks
    PAR_TIME_SECONDS: 900,      // 15 min par for the win time bonus

    // Block type ids (names describe the block; never Minecraft names).
    BLOCK: {
      grass: 1, dirt: 2, stone: 3, deeprock: 4,
      wood: 5, leaves: 6, crystalBlock: 7
    },
    BLOCK_NAME: {
      1: 'grass', 2: 'dirt', 3: 'stone', 4: 'deeprock',
      5: 'wood', 6: 'leaves', 7: 'crystalBlock'
    },
    // Hotbar order (keys 1-6).
    HOTBAR: ['grass', 'dirt', 'stone', 'wood', 'leaves', 'crystalBlock'],
    // Face colors: top / side / bottom (own palette, dusk voxel look).
    BLOCK_COLORS: {
      grass:        { top: 0x62b844, side: 0x7a5230, bottom: 0x5d3d22 },
      dirt:         { top: 0x7a5230, side: 0x7a5230, bottom: 0x5d3d22 },
      stone:        { top: 0x8d8d94, side: 0x82828a, bottom: 0x6e6e76 },
      deeprock:     { top: 0x4a4a55, side: 0x43434d, bottom: 0x35353e },
      wood:         { top: 0xa9834f, side: 0x7c5a30, bottom: 0x7c5a30 },
      leaves:       { top: 0x3f9140, side: 0x37853a, bottom: 0x2c6e30 },
      crystalBlock: { top: 0x4fe3ea, side: 0x2fb9c4, bottom: 0x1e8a94 }
    },
    UNBREAKABLE: { deeprock: true },

    CRUMBLE: {
      // Crack stages by progress.
      STAGE1: 0.45, STAGE2: 0.75,
      ACTIVE_RATE: 1 / 30,        // an actively cracking block falls in ~30 s
      ACTIVATION_PER_SECOND: 1,   // how many rim blocks start cracking per second
      ACTIVATION_CHANCE: 0.3,     // per attempt
      RAMP_PER_SECOND: 1 / 300,   // activation chance grows with elapsed time
      RAMP_MAX: 3,
      MINING_BOOST: 0.35,         // crack progress added to neighbours when mining
      MINING_RADIUS: 2,
      PLACED_RATE_FACTOR: 0.6,    // cracking next to a placed block is slower
      PLACED_ACTIVATION_FACTOR: 0.4,
      INTEGRITY_PER_FALL: 0.25,   // integrity % lost per fallen block
      RIM_DEPTH: 3                // outer N rings of the footprint can crumble
    },

    SCORE: { crystal: 100, place: 5, survivePer10s: 10 },

    CRYSTAL_COLLECT_RADIUS: 1.8,
    BEACON_CHARGE_RADIUS: 3.5
  };

  // Deterministic seeded RNG (mulberry32).
  S.mulberry32 = function (seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // Deterministic 2D value noise in [-1, 1] from integer coords + seed.
  S.noise2 = function (x, z, seed) {
    function hash(ix, iz) {
      var h = (ix * 374761393 + iz * 668265263 + seed * 974634211) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
    }
    var ix = Math.floor(x), iz = Math.floor(z);
    var fx = x - ix, fz = z - iz;
    var sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    var a = hash(ix, iz), b = hash(ix + 1, iz);
    var c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
    var ab = a + (b - a) * sx, cd = c + (d - c) * sx;
    return ab + (cd - ab) * sz;
  };

  S.clamp = function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };
  S.lerp = function (a, b, t) { return a + (b - a) * t; };
})();
