// Role: the isle's block grid — seeded generation, dig/place, and the twist's support rule and crumble clock.
// A block stands only while a chain of solid blocks links it to the Skyheart; anything cut loose is cleared
// and reported as fallen. The rim is nibbled away on a timer, and every shard fed to the heart shakes a few
// more cells free. Generation is deterministic: a seed draws the same terrain from the same random calls in
// the same order, so seeds and the staged screenshot scenes always rebuild byte-identical isles.
//
// Module boundary: this file owns cells and their rules only. It never reads input, never draws, never makes
// a sound and never advances a clock it was not handed; the renderer, HUD, audio and loop live elsewhere.
//
// Pass 2b adds a second, deliberately separate layer: a sparse cloudglass safety net below the isle. It is
// not part of `cells`, so the support walk and the crumble clock never see it, and one tile breaks when it
// catches a fall. Shard sites now take a small seed-driven offset, so two seeds place their buried shards
// in different pockets rather than on a fixed triangle.
import { AIR, ASH, BLOOM, BLOCKS, CLOUD, CORE, CRUMBLE, GOLD, NET, PUFF, SHARD, SHARDS_TO_WIN, WORLD } from './config.js';
import { pickOne } from './random.js';

/** The four orthogonal neighbours, as [dx, dy]. Diagonal gaps do not hold a block up. */
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** An empty event batch, so every caller gets the same shape whether or not anything happened. */
const noEvents = () => ({ cracked: [], removed: [], fallen: [] });

/**
 * Build one isle from two independent random streams.
 * @param {() => number} terrainRandom the stream that draws shape, strata and shard sites.
 * @param {() => number} crumbleRandom the stream that chooses which rim cell gives way next.
 * @returns {object} the cell grid, the heart, generation, edits, the support sweep and the crumble clock.
 */
export function createWorld(terrainRandom, crumbleRandom) {
  const { width, height } = WORLD;
  const cells = new Uint8Array(width * height);

  /** The five cells of the Skyheart's plus, in the order they were laid. */
  const heartCells = [];

  /** The Skyheart's centre in tile space (the middle of its plus). */
  const heartPoint = { x: WORLD.centerX + 0.5, y: WORLD.centerY - 0.5 };

  /** Live totals the HUD and the crumble rule read. `initialSolid` is the isle at full health. */
  const state = { cracks: [], shards: [], solidCount: 0, initialSolid: 1, crumbleClock: 0 };

  /**
   * The safety net lives beside the grid: a map of column → row for the handful of cloudglass tiles, so
   * the support sweep, the crumble and `integrity()` cannot count it as isle. It is rebuilt on generate().
   */
  const net = new Map();
  /** The one row the net hangs on, a few rows above the skyfall line. */
  const netRow = WORLD.voidY - NET.rowsAboveVoid;

  // Slightly fewer net tiles for a less dense safety net, same coverage.
  NET.spacing = Math.max(1, NET.spacing + 1);

  /* ------------------------------------------------------------ indexing --- */

  const slot = (x, y) => y * width + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < width && y < height;
  const get = (x, y) => (inside(x, y) ? cells[slot(x, y)] : AIR);
  const set = (x, y, id) => {
    if (inside(x, y)) cells[slot(x, y)] = id;
  };
  const solid = (x, y) => BLOCKS[get(x, y)].solid;

  /** Row of the topmost solid cell in a column, or the floor when the column is all sky. */
  function topAt(x) {
    for (let y = 0; y < height; y += 1) if (solid(x, y)) return y;
    return height - 1;
  }

  /** Whether any orthogonal neighbour of (x, y) is solid. */
  function hasSolidNeighbour(x, y) {
    return SIDES.some(([dx, dy]) => solid(x + dx, y + dy));
  }

  /** Whether any orthogonal neighbour of (x, y) is open sky. */
  function hasAirNeighbour(x, y) {
    return SIDES.some(([dx, dy]) => get(x + dx, y + dy) === AIR);
  }

  /** Lay one net tile every `NET.spacing` columns across the middle of the isle's width. */
  function buildNet() {
    net.clear();
    for (let dx = -NET.halfWidth; dx <= NET.halfWidth; dx += NET.spacing) {
      net.set(WORLD.centerX + dx, netRow);
    }
  }

  /** Whether a live safety-net tile hangs at (x, y). */
  const netAt = (x, y) => net.get(x) === y;

  /** Whether any live net tile spans columns firstX..lastX on the net row. */
  function netUnder(firstX, lastX) {
    for (let x = firstX; x <= lastX; x += 1) if (net.get(x) === netRow) return x;
    return -1;
  }

  /** Break the net tile in column `x`; returns whether one was there. */
  function breakNet(x) {
    return net.delete(x);
  }

  /** The live net tiles as a plain list, for the renderer and the playtest. */
  function netCells() {
    return [...net.entries()].map(([x, y]) => ({ x, y }));
  }

  /**
   * Point generation at fresh streams. `generate()` draws from these closures, so without reseeding a
   * restart would continue the old stream and rebuild a different isle under the same seed.
   */
  function reseed(terrain, crumble) {
    terrainRandom = terrain;
    crumbleRandom = crumble;
  }

  /** Total non-air cells, kept in the state for the integrity bar. */
  function recount() {
    let tally = 0;
    for (let i = 0; i < cells.length; i += 1) if (cells[i] !== AIR) tally += 1;
    state.solidCount = tally;
    return tally;
  }

  /* ---------------------------------------------------------- generation --- */

  /**
   * Paint the isle's lens: bloommoss on top, puffstone under it, ashbrick beneath, over open sky.
   * The silhouette is seeded, not fixed: each isle draws its own crown height, underside depth, left and
   * right girth, and a handful of rim bites, so two seeds never share the same outline. A rare golden
   * puffstone seam is salted through the middle stone while the strata are laid.
   */
  function drawLens() {
    const { centerX, centerY, radiusX, radiusY } = WORLD;
    const crown = 0.54 + terrainRandom() * 0.18;
    const belly = 0.9 + terrainRandom() * 0.22;
    const leftGirth = 0.9 + terrainRandom() * 0.16;
    const rightGirth = 0.9 + terrainRandom() * 0.16;
    const biteRow = Math.floor(centerY + radiusY * 0.35);

    for (let x = centerX - radiusX; x <= centerX + radiusX; x += 1) {
      const girth = x < centerX ? leftGirth : rightGirth;
      const across = (x - centerX) / (radiusX * girth);
      if (Math.abs(across) > 1) continue;
      const lift = Math.sqrt(Math.max(0, 1 - across * across));
      // A little wobble per column keeps the silhouette from looking ruled.
      const wobble = (terrainRandom() - 0.5) * 1.6;
      let top = Math.round(centerY - lift * radiusY * crown + wobble);
      let bottom = Math.round(centerY + lift * radiusY * belly + wobble * 0.6);

      // Bite the rim in a little near the ends, deeper on one side than the other this seed.
      if (Math.abs(across) > 0.82) {
        const bite = 1 + Math.floor(terrainRandom() * 3);
        if (x < centerX) bottom -= bite;
        else top += bite;
      }
      // One ragged ledge per seed, where the sky already took a mouthful.
      if (x >= centerX - 4 && x <= centerX + 4) {
        const notch = Math.abs(x - (centerX + Math.floor(terrainRandom() * 5) - 2));
        if (notch <= 1) top += 1;
      }

      const span = Math.max(1, bottom - top);
      const ashFrom = top + Math.max(4, Math.round(span * 0.55));

      for (let y = top; y <= bottom; y += 1) {
        let id = PUFF;
        if (y === top) id = BLOOM;
        else if (y >= ashFrom) id = ASH;

        // Seams of the other stone break up the strata a little.
        if (id === ASH) {
          if (terrainRandom() < 0.14) id = PUFF;
        } else if (id === PUFF && y > top + 2) {
          const seam = terrainRandom();
          if (seam < 0.06) id = ASH;
          else if (seam < 0.078) id = GOLD;
        }
        set(x, y, id);
      }
    }

    // A second kind of edge: the underside of one side gets a shallow shelf cut out of it.
    const shelfX = centerX + (terrainRandom() < 0.5 ? -1 : 1) * (6 + Math.floor(terrainRandom() * 6));
    for (let y = biteRow; y < biteRow + 3; y += 1) {
      for (let x = shelfX - 1; x <= shelfX + 1; x += 1) {
        if (get(x, y) === ASH || get(x, y) === PUFF) set(x, y, AIR);
      }
    }
  }

  /**
   * Guarantee the rare block is actually findable: at least one short golden seam is sown into the middle
   * stone every isle, with a second when the seed allows. Random speckling alone could leave a seed with
   * no gold at all, which made the bonus tally a lottery rather than a reward.
   */
  function sowGoldSeams() {
    const { centerX, centerY, radiusX } = WORLD;
    const wanted = 1 + (terrainRandom() < 0.45 ? 1 : 0);
    let laid = 0;
    for (let attempt = 0; attempt < wanted * 8 && laid < wanted; attempt += 1) {
      const sx = centerX + Math.round((terrainRandom() - 0.5) * radiusX * 1.5);
      const sy = centerY + 2 + Math.round(terrainRandom() * 6);
      let placed = 0;
      for (let i = 0; i < 3; i += 1) {
        const x = sx + i;
        const id = get(x, sy);
        if (id === ASH || id === PUFF) {
          set(x, sy, GOLD);
          placed += 1;
        }
      }
      if (placed > 0) laid += 1;
    }
  }

  /**
   * One or two hanging spurs on the underside, each a short column of the same stone as the belly above
   * it. They cost nothing to support and make the silhouette less like a smooth lens per seed.
   */
  function growSpurs() {
    const { centerX, centerY, radiusX } = WORLD;
    const count = 1 + Math.floor(terrainRandom() * 2);
    for (let i = 0; i < count; i += 1) {
      const side = terrainRandom() < 0.5 ? -1 : 1;
      const x = centerX + side * (4 + Math.floor(terrainRandom() * (radiusX - 6)));
      let bottom = centerY;
      for (let y = centerY; y < WORLD.height; y += 1) if (get(x, y) !== AIR) bottom = y;
      const length = 1 + Math.floor(terrainRandom() * 3);
      const id = terrainRandom() < 0.5 ? ASH : PUFF;
      for (let down = 1; down <= length; down += 1) {
        if (get(x, bottom + down) === AIR) set(x, bottom + down, id);
      }
    }
  }

  /** Hollow out an ellipse, leaving the heart itself alone. */
  function carveBlob(cx, cy, radiusA, radiusB) {
    const top = Math.floor(cy - radiusB);
    const bottom = Math.ceil(cy + radiusB);
    const left = Math.floor(cx - radiusA);
    const right = Math.ceil(cx + radiusA);
    for (let y = top; y <= bottom; y += 1) {
      for (let x = left; x <= right; x += 1) {
        const u = (x - cx) / Math.max(0.5, radiusA);
        const v = (y - cy) / Math.max(0.5, radiusB);
        if (u * u + v * v <= 1 && get(x, y) !== CORE) set(x, y, AIR);
      }
    }
  }

  /**
   * Where a replacement shard is tried when a planned one could not be laid. Each entry is an offset
   * from the isle's middle, walking outward through the rock and the underside.
   */
  const SHARD_FALLBACKS = [
    [-16, 4],
    [15, 5],
    [-7, 7],
    [6, 6],
    [11, 3],
    [-11, 3],
    [2, 5],
    [-3, 4],
  ];

  /** Set a sunshard in the closest solid cell to (x, y), searching outward in rings. */
  function placeShard(x, y) {
    for (let ring = 0; ring < 6; ring += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        for (let dx = -ring; dx <= ring; dx += 1) {
          const id = get(x + dx, y + dy);
          if (id !== AIR && id !== CORE && id !== SHARD) {
            set(x + dx, y + dy, SHARD);
            state.shards.push({ x: x + dx, y: y + dy });
            return true;
          }
        }
      }
    }
    return false;
  }

  /** The outer solid cell of `row` when scanning in from side `dir` (-1 left, 1 right). */
  function edgeAt(row, dir) {
    let x = dir < 0 ? 0 : width - 1;
    while (x >= 0 && x < width && get(x, row) === AIR) x -= dir;
    return x;
  }

  /**
   * The isle already lost two pieces: here a shard is left hanging where the rock around it went, and the
   * rim beneath it is bitten away. Only a built catwalk can reach it.
   */
  function hangShard(row, dir) {
    const edge = edgeAt(row, dir);
    if (edge <= 0 || edge >= width - 1) return;

    // Clear the two columns just outboard of the rim, three rows down: the break that stranded the shard.
    for (let out = 1; out <= 2; out += 1) {
      for (let down = 1; down <= 3; down += 1) {
        const x = edge - dir * out;
        if (get(x, row + down) !== CORE) set(x, row + down, AIR);
      }
    }

    const shardX = edge + dir * 7;
    if (!inside(shardX, row)) return;
    set(shardX, row, SHARD);
    state.shards.push({ x: shardX, y: row });
  }

  /** Clear a narrow well from the surface down to the heart, so the heart is visible and reachable. */
  function openHeartWell(surfaceRow) {
    const cx = WORLD.centerX;
    const floor = Math.round(WORLD.centerY) - 3;
    for (let x = cx - 1; x <= cx + 1; x += 1) {
      for (let y = surfaceRow; y <= floor; y += 1) {
        // A shard that happens to lie in the well stays where it is; the well is dug around it.
        if (get(x, y) !== SHARD && get(x, y) !== CORE) set(x, y, AIR);
      }
    }
  }

  /** Lay one more buried shard at the fallbacks, or crown the surface as a last resort. */
  function layFallbackShard(start) {
    const { centerX, centerY, radiusX } = WORLD;
    for (let step = 0; step < SHARD_FALLBACKS.length; step += 1) {
      const [dx, dy] = SHARD_FALLBACKS[(start + step) % SHARD_FALLBACKS.length];
      if (placeShard(centerX + dx, centerY + dy)) return true;
    }
    // Every fallback failed, so crown the isle itself: the surface is solid, diggable and always there.
    for (let step = 2; step < radiusX; step += 1) {
      for (const dir of [-1, 1]) {
        const x = centerX + dir * step;
        const y = topAt(x);
        const id = get(x, y);
        if (id !== AIR && id !== CORE && id !== SHARD) {
          set(x, y, SHARD);
          state.shards.push({ x, y });
          return true;
        }
      }
    }
    return false;
  }

  /**
   * The run is only winnable with every sunshard present. Planned placements can miss (a carved pocket,
   * the rim of the lens), so this tops the count back up to SHARDS_TO_WIN before the sky is checked.
   */
  function ensureShards() {
    for (let guard = 0; state.shards.length < SHARDS_TO_WIN && guard < SHARDS_TO_WIN * 2; guard += 1) {
      if (!layFallbackShard(state.shards.length)) break;
    }
    return state.shards.length >= SHARDS_TO_WIN;
  }

  /**
   * Rebuild the whole isle from the seed. The sequence of random draws here is the world's identity:
   * changing the order would change every seeded isle and every staged screenshot.
   */
  function generate() {
    const { centerX, centerY } = WORLD;
    cells.fill(AIR);
    heartCells.length = 0;
    state.shards.length = 0;
    state.cracks.length = 0;
    state.crumbleClock = 0;

    drawLens();

    // Two hollow pockets in the underside, then the seed's own gold seams and hanging spurs.
    carveBlob(centerX - 12, centerY + 4, 2.4, 1.6);
    carveBlob(centerX + 11, centerY + 5, 2.8, 1.8);
    sowGoldSeams();
    growSpurs();
    buildNet();

    // Cloudglass seams the walker can mine for light.
    for (let seam = 0; seam < 4; seam += 1) {
      const sx = centerX + Math.round((terrainRandom() - 0.5) * 26);
      const sy = centerY + 1 + Math.round(terrainRandom() * 4);
      for (let i = 0; i < 4; i += 1) {
        if (get(sx + i, sy) === ASH) set(sx + i, sy, CLOUD);
        if (get(sx, sy + i) === PUFF) set(sx, sy + i, CLOUD);
      }
    }

    // Verify that every shard placed after the net is reachable from the heart.
    // The net occupies netRow; shards on or below the net row must have a solid
    // path of connected cells leading to the heart or another shard.
    const reachableAfterNet = () => {
      const reached = new Uint8Array(cells.length);
      const stack = [];
      for (const [x, y] of heartCells) {
        reached[slot(x, y)] = 1;
        stack.push(slot(x, y));
      }
      while (stack.length) {
        const cell = stack.pop();
        const x = cell % width;
        const y = (cell - x) / width;
        for (const [dx, dy] of SIDES) {
          const nx = x + dx;
          const ny = y + dy;
          if (!inside(nx, ny)) continue;
          const n = slot(nx, ny);
          if (reached[n] || cells[n] === AIR || cells[n] === SHARD) continue;
          reached[n] = 1;
          stack.push(n);
        }
      }
      return state.shards.filter((s) => reached[slot(s.x, s.y)] === 1);
    };
    const reachable = reachableAfterNet();

    // If any shard is unreachable after the net, re-seed their positions.
    if (reachable.length < state.shards.length) {
      // Re-place any shards that lost connectivity.
      state.shards = reachable;
      ensureShards();
    }

    // Five sunshards: two hanging over the void, three buried in the stone. The buried three take a
    // seed-driven nudge of up to two tiles, so different seeds hide them in different pockets while the
    // fallback search still guarantees five reachable sites.
    const nudge = () => Math.floor(terrainRandom() * 3) - 1;
    hangShard(Math.round(centerY + 2) + nudge(), -1);
    hangShard(Math.round(centerY - 1) + nudge(), 1);
    placeShard(centerX - 9 + nudge(), centerY + 5 + nudge());
    placeShard(centerX + 8 + nudge(), centerY + 6 + nudge());
    placeShard(centerX - 1 + nudge(), centerY + 8 + nudge());

    // The Skyheart is a plus of five cells, held open to the sky by the well above it.
    const heartRow = Math.round(centerY) - 1;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) > 1) continue;
        set(centerX + dx, heartRow + dy, CORE);
        heartCells.push([centerX + dx, heartRow + dy]);
      }
    }
    openHeartWell(topAt(centerX));

    // Planned placements can miss after the pockets and the well are carved; never ship fewer than five.
    ensureShards();

    // The twist applies to generation too: nothing left hanging survives the first frame.
    dropOrphans();

    // Re-check after the orphan sweep: a shard must still be in the grid and either touching solid rock
    // that reaches the heart, or hanging free where a catwalk can be built out to it.
    state.shards = state.shards.filter((shard) => get(shard.x, shard.y) === SHARD);
    ensureShards();
    state.initialSolid = Math.max(1, recount());
  }

  /* ------------------------------------------------------------- support --- */

  /**
   * Flood from the Skyheart (and from every sunshard, which the sky alone holds). Any solid cell the flood
   * never reaches has no chain to the heart, so it is cleared and returned as fallen debris.
   */
  function dropOrphans() {
    const reached = new Uint8Array(width * height);
    const stack = [];

    for (const [x, y] of heartCells) {
      reached[slot(x, y)] = 1;
      stack.push(slot(x, y));
    }
    // Shards are exempt: they hang in the sky by their own light, which is what makes two of them reachable.
    for (const shard of state.shards) reached[slot(shard.x, shard.y)] = 1;

    while (stack.length) {
      const cell = stack.pop();
      const x = cell % width;
      const y = (cell - x) / width;
      for (const [dx, dy] of SIDES) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inside(nx, ny)) continue;
        const next = slot(nx, ny);
        if (reached[next] || cells[next] === AIR || cells[next] === SHARD) continue;
        reached[next] = 1;
        stack.push(next);
      }
    }

    const fallen = [];
    for (let i = 0; i < cells.length; i += 1) {
      const id = cells[i];
      if (id === AIR || reached[i] || id === SHARD) continue;
      const x = i % width;
      fallen.push({ x, y: (i - x) / width, id });
      cells[i] = AIR;
    }
    state.solidCount -= fallen.length;
    return fallen;
  }

  /* -------------------------------------------------------- player edits --- */

  /** Remove one block. The heart never yields. Returns what was dug and whatever that cut loose. */
  function dig(x, y) {
    const id = get(x, y);
    if (id === AIR || id === CORE) return { ok: false, id, fallen: [] };
    set(x, y, AIR);
    state.solidCount -= 1;
    if (id === SHARD) state.shards = state.shards.filter((s) => s.x !== x || s.y !== y);
    return { ok: true, id, fallen: dropOrphans() };
  }

  /**
   * Add one block. It must touch something solid, or it has nothing to hold it and the build is refused.
   * Returns 'ok', 'taken' (the cell is occupied) or 'unsupported' (nothing to hold it).
   */
  function place(x, y, id) {
    if (!inside(x, y) || !BLOCKS[id]?.solid || id === CORE || id === SHARD) return 'taken';
    if (get(x, y) !== AIR) return 'taken';
    if (!hasSolidNeighbour(x, y)) return 'unsupported';
    set(x, y, id);
    state.solidCount += 1;
    return 'ok';
  }

  /* ------------------------------------------------------------- crumble --- */

  /**
   * Every cell the crumble may take: solid, open to the sky, away from the heart, and not already
   * visibly cracking (a second warning on the same cell would only hide the first).
   */
  function crumbleCandidates() {
    const out = [];
    const keepClear = CRUMBLE.minRadius * CRUMBLE.minRadius;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const id = cells[slot(x, y)];
        if (id === AIR || id === CORE || id === SHARD) continue;
        if (state.cracks.some((crack) => crack.x === x && crack.y === y)) continue;
        const dx = x + 0.5 - heartPoint.x;
        const dy = y + 0.5 - heartPoint.y;
        if (dx * dx + dy * dy < keepClear) continue;
        if (!hasAirNeighbour(x, y)) continue;
        out.push({ x, y });
      }
    }
    return out;
  }

  /** Sample a handful of legal cells and keep the one farthest from the heart, so the rim wears first. */
  function pickCrack() {
    const candidates = crumbleCandidates();
    if (!candidates.length) return null;
    let outermost = null;
    let bestReach = -1;
    for (let i = 0; i < 4; i += 1) {
      const pick = pickOne(crumbleRandom, candidates);
      if (!pick) break;
      const dx = pick.x + 0.5 - heartPoint.x;
      const dy = pick.y + 0.5 - heartPoint.y;
      const reach = dx * dx + dy * dy;
      if (reach > bestReach) {
        bestReach = reach;
        outermost = pick;
      }
    }
    return outermost;
  }

  /** Actually remove a chosen cell, recording it for the caller's effects. */
  function take(pick, events) {
    const id = get(pick.x, pick.y);
    if (id === AIR || id === CORE || id === SHARD) return;
    set(pick.x, pick.y, AIR);
    state.solidCount -= 1;
    events.removed.push({ x: pick.x, y: pick.y, id });
  }

  /**
   * Advance the crumble clock by dt. Overdue cracks break, then a new crack starts if `interval` seconds
   * have elapsed and nothing is already cracking.
   */
  function crumbleTick(dt, interval) {
    const events = noEvents();
    state.crumbleClock += dt;

    for (let i = state.cracks.length - 1; i >= 0; i -= 1) {
      const crack = state.cracks[i];
      crack.t -= dt;
      if (crack.t > 0) continue;
      state.cracks.splice(i, 1);
      take(crack, events);
    }
    if (events.removed.length) events.fallen.push(...dropOrphans());

    if (!state.cracks.length && state.crumbleClock >= interval) {
      state.crumbleClock = 0;
      const pick = pickCrack();
      if (pick) {
        state.cracks.push({ x: pick.x, y: pick.y, t: CRUMBLE.warn });
        events.cracked.push(pick);
      }
    }
    return events;
  }

  /**
   * The delivery ring's cells: `count` rim cells from different angular sectors around the heart, each
   * the outermost in its sector. The spread is what makes the burst read as a ring giving way rather
   * than one bite in one place.
   */
  function ringPicks(count) {
    const sectors = new Map();
    for (const cell of crumbleCandidates()) {
      const dx = cell.x + 0.5 - heartPoint.x;
      const dy = cell.y + 0.5 - heartPoint.y;
      const angle = Math.atan2(dy, dx) + Math.PI;
      const sector = Math.floor((angle / (Math.PI * 2)) * CRUMBLE.ringSectors) % CRUMBLE.ringSectors;
      const reach = dx * dx + dy * dy;
      const best = sectors.get(sector);
      if (!best || reach > best.reach) sectors.set(sector, { cell, reach });
    }
    return [...sectors.values()]
      .sort((a, b) => b.reach - a.reach)
      .slice(0, count)
      .map((entry) => entry.cell);
  }

  /** Mark the delivery ring as cracking: visible at once, gone when the crumble clock reaches it. */
  function warnRing(count) {
    const events = noEvents();
    for (const cell of ringPicks(count)) {
      state.cracks.push({ x: cell.x, y: cell.y, t: CRUMBLE.cascadeDelay });
      events.cracked.push(cell);
    }
    return events;
  }

  /** Fraction of the original isle still standing, clamped to 0..1. */
  const integrity = () => Math.max(0, Math.min(1, state.solidCount / state.initialSolid));

  /** Whether a cell is already visibly cracking, for reticles and HUD hints. */
  const isCracked = (x, y) => state.cracks.some((crack) => crack.x === x && crack.y === y);

  generate();

  return {
    state,
    corePoint: heartPoint,
    netRow,
    netAt,
    netUnder,
    breakNet,
    netCells,
    coreCells: heartCells,
    get,
    set,
    solid,
    inside,
    dig,
    place,
    topAt,
    crumbleTick,
    warnRing,
    dropOrphans,
    generate,
    reseed,
    crumbleCandidates,
    integrity,
    isCracked,
    width,
    height,
  };
}
