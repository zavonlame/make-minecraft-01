// Role: holds every tunable constant — world shape, block table and palette, walker physics, crumble pacing.
// Every tuning number of Skyfall Isle in one place: the world, the blocks and their colours, the
// walker's body, how far it reaches, and how fast the isle's edge gives way. Tiles are the unit of
// length, seconds the unit of time.

/** The fixed simulation step, in seconds. */
export const STEP = 1 / 60;
/** The drawing surface, in pixels; the canvas is scaled to the window. */
export const VIEW = { width: 1280, height: 720 };
/** One tile on screen, in pixels. */
export const TILE = 24;

/** The world, in tiles, and the isle's lens shape at its middle. */
export const WORLD = {
  width: 112,
  height: 96,
  centerX: 56,
  centerY: 36,
  radiusX: 23,
  radiusY: 11,
  /** Below this tile the sky is void: a walker under it is lost. */
  voidY: 60,
};

/** Sunshards that must reach the Skyheart for the isle to be whole. */
export const SHARDS_TO_WIN = 5;

/** The walker: its box, how it moves, and how far it reaches to dig and place. */
export const PLAYER = { width: 0.72, height: 1.6, speed: 6.4, jump: 12.4, gravity: 34, reach: 5 };

/** The twist's clock: the second between crumbling blocks, at the first shard and at the last. */
export const CRUMBLE = {
  first: 2.7,
  fastest: 1.15,
  perShard: 0.3,
  warn: 1.4,
  minRadius: 5.5,
  /** How many cells a delivery shakes loose at once. */
  burst: 2,
};

export const AIR = 0;
export const BLOOM = 1;
export const PUFF = 2;
export const ASH = 3;
export const CLOUD = 4;
export const SHARD = 5;
export const CORE = 6;

/**
 * Each block kind: its name, its palette (face, lit top, dark underside) and whether it is solid.
 * `grain` picks the texture the renderer draws; `glow` is the light a block throws.
 */
export const BLOCKS = [
  { name: 'Air', solid: false },
  { name: 'Bloommoss', solid: true, color: '#5ec9a1', light: '#94f0c8', dark: '#2c8468', grain: 'tuft' },
  { name: 'Puffstone', solid: true, color: '#bfaee3', light: '#e3d6f8', dark: '#8a74b8', grain: 'speck' },
  { name: 'Ashbrick', solid: true, color: '#575185', light: '#7b74ab', dark: '#37325a', grain: 'brick' },
  { name: 'Cloudglass', solid: true, color: '#cde9f7', light: '#ffffff', dark: '#84b3cf', grain: 'glass', glow: 'rgba(168,226,255,0.17)' },
  { name: 'Sunshard', solid: true, color: '#ffd05e', light: '#fff6cc', dark: '#c4852a', grain: 'crystal', glow: 'rgba(255,206,96,0.45)' },
  { name: 'Skyheart', solid: true, color: '#ffbf5f', light: '#fff1c6', dark: '#a9661c', grain: 'heart', glow: 'rgba(255,196,110,0.55)' },
];

/** The blocks the walker builds with, in hotbar order. */
export const HOTBAR = [PUFF, ASH, CLOUD, BLOOM];
/** What a fresh run carries, keyed by block id. */
export const START_CARRIED = { [BLOOM]: 4, [PUFF]: 22, [ASH]: 6, [CLOUD]: 3 };

/** The sky's palette, from the top of the frame down to the horizon. */
export const SKY = ['#171033', '#33204f', '#6a3260', '#b7547a', '#ef9b74', '#ffd7a6'];

export const BEST_KEY = 'skyfall-isle-best';
