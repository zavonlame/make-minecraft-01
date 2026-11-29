// Role: the single tuning table for Skyfall Isle — layout, world shape, block palette, walker physics, crumble pacing.
// Lengths are tiles and times are seconds. Tweak a number here and the isle, the walker and the twist all
// follow; nothing else in the game hard-codes a tuning value.

/* ---------------------------------------------------------------- frame ---- */

/** Simulation tick length. Everything downstream assumes this fixed step. */
export const STEP = 1 / 60;

/** The internal drawing surface; the canvas is stretched to fit the window. */
export const VIEW = { width: 1280, height: 720 };

/** Pixels per tile, in that internal surface. */
export const TILE = 24;

/* ---------------------------------------------------------------- world ---- */

/** Grid size, the lens the isle is cut from, and where the sky begins to take the walker. */
export const WORLD = {
  width: 112,
  height: 96,
  centerX: 56,
  centerY: 36,
  radiusX: 23,
  radiusY: 11,
  /** Any walker whose feet pass below this row is lost to the skyfall. */
  voidY: 60,
};

/** How many sunshards the Skyheart needs before the isle is whole. */
export const SHARDS_TO_WIN = 5;

/* --------------------------------------------------------------- walker ---- */

/** The walker's box, run and jump speeds, gravity, and how far it can dig or build from its middle. */
export const PLAYER = {
  width: 0.72,
  height: 1.6,
  speed: 6.4,
  jump: 12.4,
  gravity: 34,
  reach: 5,
};

/* -------------------------------------------------------------- crumble ---- */

/** The twist's clock: seconds between rim blocks giving way, and how a delivery shakes the edge. */
export const CRUMBLE = {
  /** Gap between crumbles before the first shard is fed. */
  first: 2.7,
  /** The floor that gap falls to once every shard is in. */
  fastest: 1.15,
  /** How much each fed shard shortens that gap. */
  perShard: 0.3,
  /** How long a block visibly cracks before it goes. */
  warn: 1.4,
  /** Nothing within this radius of the heart ever crumbles. */
  minRadius: 5.5,
  /** Rim blocks shaken loose at the instant a shard is fed. */
  burst: 2,
};

/* ---------------------------------------------------------- block table ---- */

/** Block ids. Air is zero so a cleared Uint8Array is already an empty sky. */
const IDS = { air: 0, bloom: 1, puff: 2, ash: 3, cloud: 4, shard: 5, core: 6 };

export const AIR = IDS.air;
export const BLOOM = IDS.bloom;
export const PUFF = IDS.puff;
export const ASH = IDS.ash;
export const CLOUD = IDS.cloud;
export const SHARD = IDS.shard;
export const CORE = IDS.core;

/**
 * Palette per block, in id order. `grain` names the texture the renderer paints, `glow` the light the
 * block throws, and light/dark are the lit top and shadowed underside of each cube.
 */
const PALETTE = [
  { name: 'Air', solid: false },
  { name: 'Bloommoss', solid: true, color: '#5ec9a1', light: '#94f0c8', dark: '#2c8468', grain: 'tuft' },
  { name: 'Puffstone', solid: true, color: '#bfaee3', light: '#e3d6f8', dark: '#8a74b8', grain: 'speck' },
  { name: 'Ashbrick', solid: true, color: '#575185', light: '#7b74ab', dark: '#37325a', grain: 'brick' },
  {
    name: 'Cloudglass',
    solid: true,
    color: '#cde9f7',
    light: '#ffffff',
    dark: '#84b3cf',
    grain: 'glass',
    glow: 'rgba(168,226,255,0.17)',
  },
  {
    name: 'Sunshard',
    solid: true,
    color: '#ffd05e',
    light: '#fff6cc',
    dark: '#c4852a',
    grain: 'crystal',
    glow: 'rgba(255,206,96,0.45)',
  },
  {
    name: 'Skyheart',
    solid: true,
    color: '#ffbf5f',
    light: '#fff1c6',
    dark: '#a9661c',
    grain: 'heart',
    glow: 'rgba(255,196,110,0.55)',
  },
];

/** The block table, indexed by block id. */
export const BLOCKS = PALETTE;

/* ----------------------------------------------------------- inventory ----- */

/** Buildable blocks in hotbar order. */
export const HOTBAR = [PUFF, ASH, CLOUD, BLOOM];

/** What the walker starts a run carrying, keyed by block id. */
export const START_CARRIED = { [BLOOM]: 4, [PUFF]: 22, [ASH]: 6, [CLOUD]: 3 };

/* ---------------------------------------------------------------- sky ------ */

/** Sky gradient stops, from the top of the frame down toward the horizon. */
export const SKY = ['#171033', '#33204f', '#6a3260', '#b7547a', '#ef9b74', '#ffd7a6'];

/** localStorage key for the best completed run. */
export const BEST_KEY = 'skyfall-isle-best';
