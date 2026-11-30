// Role: the one tuning table for Skyfall Isle — frames, world shape, palette, walker physics, pacing and feedback.
// Lengths are tiles and times are seconds. Every other module reads its numbers from here, so the isle, the
// walker and the twist can all be rebalanced without hunting through the game for a magic constant.
// Names here are chosen to be read at the call site: `FIXED_STEP`, `SKY_STOPS` and `NET` each say what the value is rather than only
// where it is used. Pass 2b widened the vocabulary rather than adding magic numbers: the master-volume ceiling lives here,
// and the block-id table is now named `BLOCK_NUMBERS` so the ids read as numbers in the palette below, where the array
// is `BLOCK_TABLE`.

/* ---------------------------------------------------------------- frame ---- */

/** Simulation tick length. The loop accumulates real time and advances in whole steps of this size. */
export const FIXED_STEP = 1 / 60;

/** The internal drawing surface. The canvas is stretched to the window; nothing is laid out in CSS pixels. */
export const VIEW = { width: 1280, height: 720 };

/** Pixels per tile on that internal surface. */
export const TILE = 24;

/* ---------------------------------------------------------------- world ---- */

/** Grid size, the lens the isle is cut from, and the row where the sky takes the walker. */
export const WORLD = {
  width: 112,
  height: 96,
  centerX: 56,
  centerY: 36,
  radiusX: 23,
  radiusY: 11,
  /** A walker whose feet pass below this row is lost to the skyfall. */
  voidY: 60,
};

/** How many sunshards the Skyheart needs before the isle is whole. */
export const SHARDS_TO_WIN = 5;

/* --------------------------------------------------------------- walker ---- */

/**
 * The walker's body and how it moves.
 * `speed` is the top run speed, but the body eases into it: `groundAccel` while running, `groundBrake`
 * when released, and the gentler `airAccel` twin in mid-air. `coyote` is how long a jump still counts
 * after walking off a ledge, and `buffer` how long an early jump press is remembered. `jumpCut` and
 * `apexGravity` shape the arc: a tap is a short hop, a hold hangs at the top.
 */
export const PLAYER = {
  width: 0.72,
  height: 1.6,
  speed: 6.4,
  jump: 12.8,
  gravity: 34,
  /** Releasing jump this early into the rise cuts the climb, so taps are short hops. */
  jumpCut: 0.45,
  /** Gravity is this fraction of normal near the top of an arc, which makes the jump hang a moment. */
  apexGravity: 0.6,
  /** Downward speed ceiling, so a long fall does not tunnel through the isle. */
  terminal: 34,
  groundAccel: 58,
  groundBrake: 72,
  airAccel: 34,
  coyote: 0.14,
  /** Extra grace granted the step the walker walks off a ledge, on top of `coyote`. */
  coyoteEdge: 0.06,
  buffer: 0.12,
  reach: 5,
  /** Impact speed below which a landing is quiet; above it the feet throw dust. */
  dustyLanding: 6,
  /** Seconds for a landing's squash to spring back, and how far the body compresses at full impact. */
  squashLife: 0.18,
  squashAmount: 0.22,
  /** How much a fast rising or falling body stretches, as a fraction of its height. */
  airStretch: 0.08,
  /** Seconds a step up a slope keeps a slide going, and the extra speed it carries. */
  slideTime: 0.3,
  slideBoost: 1.28,
  /** Seconds the pickaxe swing takes to come down; input can swing again as soon as it is done. */
  swingTime: 0.22,
  /** The walker aims this close to the heart to be rescued by the cloudglass net. */
  netReach: 9,
};

/* -------------------------------------------------------------- crumble ---- */

/** The twist's clock: seconds between rim blocks giving way, and how a delivery shakes the edge. */
export const CRUMBLE = {
  /** Gap between crumbles before the first shard is fed. */
  first: 2.7,
  /** The floor that gap falls to once every shard is in. */
  fastest: 1.15,
  /** The rim holds still for this long at the start of a run, so the first breath is not a crisis. */
  grace: 2.4,
  /** How much each fed shard shortens that gap. */
  perShard: 0.3,
  /** How long a block visibly cracks before it goes. */
  warn: 1.4,
  /** Nothing within this radius of the heart ever crumbles. */
  minRadius: 5.5,
  /** Seconds the warning rumble runs before a delivery's rim blocks actually give way. */
  cascadeDelay: 0.9,
  /** Rim blocks torn loose by a delivery, before the shard already fed is counted. */
  burst: 3,
  /** Ceiling on one delivery's burst, however many shards are in. */
  maxBurst: 6,
  /** A crumble interval at or below this is "fast": the isle is loud enough to warn about every time. */
  dangerGap: 1.7,
  /** Angular sectors the delivery burst spreads its cells across, so it reads as a ring. */
  ringSectors: 8,
};

/* ---------------------------------------------------------------- mining --- */

/** A held dig cracks its target in stages for this long before the block gives way. */
export const MINE = { charge: 0.2 };

/* --------------------------------------------------------------- actions --- */

/** Seconds between repeats while a mouse button is held down for digging or building. */
export const ACTION_REPEAT = 0.15;

/** Standing this close to the heart lets it take a carried shard, one every `interval` seconds. */
export const FEED = { interval: 0.4, range: 3.6 };

/** Effect budgets: particles are cheap but not free, so the oldest are evicted first. */
export const PARTICLE_CAP = 320;

/* ---------------------------------------------------------- block table ---- */

/** Block ids. Air is zero, so a cleared Uint8Array is already an empty sky. */
const BLOCK_NUMBERS = { air: 0, bloom: 1, puff: 2, ash: 3, cloud: 4, shard: 5, core: 6, gold: 7 };

export const AIR = BLOCK_NUMBERS.air;
export const BLOOM = BLOCK_NUMBERS.bloom;
export const PUFF = BLOCK_NUMBERS.puff;
export const ASH = BLOCK_NUMBERS.ash;
export const CLOUD = BLOCK_NUMBERS.cloud;
export const SHARD = BLOCK_NUMBERS.shard;
export const CORE = BLOCK_NUMBERS.core;
/** A rare seam of golden puffstone: a normal block, but it pays a bonus into the run's tally. */
export const GOLD = BLOCK_NUMBERS.gold;

/**
 * The palette, in id order. `grain` names the texture the renderer paints, `glow` the light the block
 * throws, and `light`/`dark` are the lit top and shadowed underside of each cube.
 */
const BLOCK_TABLE = [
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
  {
    name: 'Golden puffstone',
    solid: true,
    color: '#e6b44c',
    light: '#ffe6a0',
    dark: '#a97a22',
    grain: 'speck',
    glow: 'rgba(255,214,110,0.28)',
    /** Bonus added to the run's tally for every seam of this block that is mined. */
    bonus: 3,
  },
];

/** The block table, indexed by block id (see `BLOCK_NUMBERS`). Element 0 is air and has no solid face. */
export const BLOCKS = BLOCK_TABLE;

/* ----------------------------------------------------------- inventory ----- */

/** Buildable blocks, in hotbar order. Golden puffstone is found, never placed. */
export const HOTBAR = [PUFF, ASH, CLOUD, BLOOM];

/** What the walker starts a run carrying, keyed by block id. */
export const START_CARRIED = { [BLOOM]: 4, [PUFF]: 22, [ASH]: 6, [CLOUD]: 3 };

/* ---------------------------------------------------------------- sky ------ */

/** Sky gradient stops, from the top of the frame down toward the horizon. */
export const SKY_STOPS = ['#171033', '#33204f', '#6a3260', '#b7547a', '#ef9b74', '#ffd7a6'];

/* ---------------------------------------------------------------- net ------ */

/**
 * The last-chance cloudglass net: one sparse row of blocks in the sky below the isle. It is not part of the
 * crumble or the support sweep, and it catches a fall exactly once, then shatters for the rest of the run.
 */
export const NET = {
  /** Rows above `voidY` where the net hangs, so a fall passes it just before the sky takes the walker. */
  rowsAboveVoid: 3,
  /** One net tile every this many columns, so the layer reads as a net rather than a floor. */
  spacing: 4,
  /** How many columns the net spans either side of the isle's middle. */
  halfWidth: 26,
};

/** localStorage key for the best completed run. */
export const BEST_KEY = 'skyfall-isle-best';

/** sessionStorage key for the player's mute choice, which survives a reload of the tab. */
export const MUTE_KEY = 'skyfall-isle-muted';

/** sessionStorage key for the master volume, so a level chosen with V lasts the tab. */
export const VOLUME_KEY = 'skyfall-isle-volume';

/** The loudest the master volume may go; every cue is scaled by this and a mute flattens it to zero. */
export const MAX_VOLUME = 1;
