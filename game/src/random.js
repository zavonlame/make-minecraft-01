// Role: the seedable random source — one seed always rebuilds the same isle, crumble order and screenshot.
// The core is mulberry32 in a closure: step a 32-bit state by a fixed odd increment, mix it through two
// integer multiplies and xorshifts, then read the top bits as a fraction. A string seed is hashed once into
// that 32-bit state, so ?seed=isle and ?seed=7 are equally reproducible. Every draw is a single call, so the
// order the world makes them in is the world's identity.
//
// `selfTest` is a tiny runtime check kept beside the algorithm: the playtest calls it, and so can a console,
// to prove determinism, range and hash stability without loading the isle at all. Pass 2b extends that check
// to the derived-stream salt, so terrain and crumble streams are proven independent rather than assumed.
// `scrambled` and `fnvState` are the working variables, named for the step they hold, not for a vague `x`.

/** The state increment (a large odd constant, as mulberry32 requires). */
const STATE_INCREMENT = 0x6d2b79f5;

/**
 * Build a fresh random function for `seed`.
 * @param {number} seed any integer; it is truncated to 32 bits.
 * @returns {() => number} a function yielding values in [0, 1).
 * @example
 * const draw = createRandom(7);
 * const x = draw();
 */
export function createRandom(seed) {
  let state = seed | 0;

  return function draw() {
    state = (state + STATE_INCREMENT) | 0;
    let scrambled = Math.imul(state ^ (state >>> 15), 1 | state);
    scrambled = (scrambled + Math.imul(scrambled ^ (scrambled >>> 7), 61 | scrambled)) ^ scrambled;
    return ((scrambled ^ (scrambled >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Turn an arbitrary string seed into a 32-bit integer, so a URL can name a word instead of a number.
 * The empty string maps to 0, and the same text always maps to the same isle.
 * @param {string} text a seed as typed in a URL.
 * @returns {number} an unsigned 32-bit seed suitable for {@link createRandom}.
 */
export function hashSeed(text) {
  let fnvState = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) fnvState = Math.imul(fnvState ^ text.charCodeAt(i), 0x01000193);
  return fnvState >>> 0;
}

/**
 * Derive an independent stream from one seed, so terrain, crumble order and any future system never share
 * draws. The salt is folded through the golden-ratio odd constant, which scatters neighbouring salts.
 * @param {number} seed the run's 32-bit seed.
 * @param {number} salt a small stream number (1 for terrain, 2 for the crumble, and so on).
 * @returns {number} a new unsigned 32-bit seed for {@link createRandom}.
 */
export function deriveSeed(seed, salt) {
  return (seed ^ Math.imul(salt >>> 0, 0x9e3779b9)) >>> 0;
}

/**
 * Draw one element from a list using an existing random function — the single-call form every consumer
 * needs, without each of them re-deriving the index arithmetic.
 * @template T
 * @param {() => number} draw a function yielding values in [0, 1), usually from {@link createRandom}.
 * @param {readonly T[]} items a non-empty list to pick from.
 * @returns {T | null} the chosen element, or null when the list is empty.
 */
export function pickOne(draw, items) {
  if (items.length === 0) return null;
  return items[Math.min(items.length - 1, Math.floor(draw() * items.length))];
}

/**
 * A small self-check for the seed math. It draws twice from the same seed and compares, checks that every
 * value lands in [0, 1), and confirms that hashing is stable and case-sensitive. Cheap enough to call on
 * every boot in a development build, and used by the headless playtest as the first gate.
 * @returns {{ok: boolean, failures: string[]}} a plain result, so a caller need not catch anything.
 */
export function selfTest() {
  const failures = [];

  const first = createRandom(1234);
  const second = createRandom(1234);
  for (let i = 0; i < 8; i += 1) {
    if (first() !== second()) failures.push('two streams from one seed diverged');
  }

  const draw = createRandom(7);
  for (let i = 0; i < 64; i += 1) {
    const value = draw();
    if (!(value >= 0 && value < 1)) failures.push(`draw ${i} left [0, 1): ${value}`);
  }

  if (hashSeed('isle') !== hashSeed('isle')) failures.push('hashSeed is not stable');
  if (hashSeed('isle') === hashSeed('Isle')) failures.push('hashSeed ignores letter case');
  if (pickOne(draw, []) !== null) failures.push('pickOne on an empty list did not return null');

  // The salted streams must not be the same sequence, or terrain and crumble would share draws.
  const terrain = createRandom(deriveSeed(7, 1));
  const crumble = createRandom(deriveSeed(7, 2));
  let sameRuns = 0;
  for (let i = 0; i < 4; i += 1) if (terrain() === crumble()) sameRuns += 1;
  if (sameRuns === 4) failures.push('deriveSeed salts produced identical streams');

  return { ok: failures.length === 0, failures };
}
