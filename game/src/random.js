// Role: supplies a seedable pseudo-random generator so each seed rebuilds the same isle and crumble order.
// A small seeded random number generator (mulberry32): the same seed gives the same isle, the same
// crumble order and the same staged screenshots.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
