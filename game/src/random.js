// Role: a seedable random source, so one seed always rebuilds the same isle, crumble order and screenshot.
// The generator is mulberry32 in a closure: advance a 32-bit state by a fixed odd increment, then mix it
// through two integer multiplications and xorshifts, and read the top bits as a fraction.

/** The state increment (a large odd constant, as mulberry32 requires). */
const INCREMENT = 0x6d2b79f5;

/**
 * Build a fresh random function for `seed`.
 * @param {number} seed any integer; it is truncated to 32 bits.
 * @returns {() => number} a function yielding values in [0, 1).
 */
export function createRandom(seed) {
  let state = seed | 0;

  // One draw: mutate the state in place and hand back the mixed fraction.
  const draw = () => {
    state = (state + INCREMENT) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };

  return draw;
}
