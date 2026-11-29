// Role: the isle's block grid — seeded generation, dig/place, and the twist's support rule and crumble clock.
// A block stands only while a chain of solid blocks links it to the Skyheart. Anything cut loose falls;
// the isle's rim is nibbled away on a timer, and every shard fed to the heart shakes a few more cells free.
// Generation is deterministic: the same seed draws the same terrain, from the same random calls in the
// same order, so seeds and the staged screenshot scenes always rebuild byte-identical isles.
import { AIR, ASH, BLOOM, BLOCKS, CLOUD, CORE, CRUMBLE, PUFF, SHARD, WORLD } from './config.js';

/** The four orthogonal neighbours, as [dx, dy]. */
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function createWorld(terrainRandom, crumbleRandom) {
  const width = WORLD.width;
  const height = WORLD.height;
  const cells = new Uint8Array(width * height);
  const heartCells = [];
  /** The Skyheart's centre in tile space (the middle of its plus). */
  const heartPoint = { x: WORLD.centerX + 0.5, y: WORLD.centerY - 0.5 };
  const state = { cracks: [], shards: [], solidCount: 0, initialSolid: 1, crumbleClock: 0 };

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

  /** Whether a side neighbour of (x, y) is solid. */
  function hasSolidNeighbour(x, y) {
    return SIDES.some(([dx, dy]) => solid(x + dx, y + dy));
  }

  /** Whether a side neighbour of (x, y) is open sky. */
  function hasAirNeighbour(x, y) {
    return SIDES.some(([dx, dy]) => get(x + dx, y + dy) === AIR);
  }

  /** Total non-air cells, written back into the state. */
  function recount() {
    let tally = 0;
    for (let i = 0; i < cells.length; i += 1) if (cells[i] !== AIR) tally += 1;
    state.solidCount = tally;
    return tally;
  }

  /** Paint the isle's lens: bloommoss on top, puffstone under it, ashbrick beneath, over open sky. */
  function drawLens() {
    const { centerX, centerY, radiusX, radiusY } = WORLD;
    for (let x = centerX - radiusX; x <= centerX + radiusX; x += 1) {
      const across = (x - centerX) / radiusX;
      const lift = Math.sqrt(Math.max(0, 1 - across * across));
      // A little wobble per column keeps the silhouette from looking ruled.
      const wobble = (terrainRandom() - 0.5) * 1.6;
      const top = Math.round(centerY - lift * radiusY * 0.62 + wobble);
      const bottom = Math.round(centerY + lift * radiusY + wobble * 0.6);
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
          if (terrainRandom() < 0.06) id = ASH;
        }
        set(x, y, id);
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

  /** Set a sunshard in the closest solid cell to (x, y), searching outward in rings. */
  function placeShard(x, y) {
    for (let ring = 0; ring < 6; ring += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        for (let dx = -ring; dx <= ring; dx += 1) {
          const id = get(x + dx, y + dy);
          if (id !== AIR && id !== CORE && id !== SHARD) {
            set(x + dx, y + dy, SHARD);
            state.shards.push({ x: x + dx, y: y + dy });
            return;
          }
        }
      }
    }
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
      for (let y = surfaceRow; y <= floor; y += 1) set(x, y, AIR);
    }
  }

  function generate() {
    const { centerX, centerY } = WORLD;
    cells.fill(AIR);
    heartCells.length = 0;
    state.shards.length = 0;
    state.cracks.length = 0;
    state.crumbleClock = 0;

    drawLens();

    // Two hollow pockets in the underside.
    carveBlob(centerX - 12, centerY + 4, 2.4, 1.6);
    carveBlob(centerX + 11, centerY + 5, 2.8, 1.8);

    // Cloudglass seams the walker can mine for light.
    for (let seam = 0; seam < 4; seam += 1) {
      const sx = centerX + Math.round((terrainRandom() - 0.5) * 26);
      const sy = centerY + 1 + Math.round(terrainRandom() * 4);
      for (let i = 0; i < 4; i += 1) {
        if (get(sx + i, sy) === ASH) set(sx + i, sy, CLOUD);
        if (get(sx, sy + i) === PUFF) set(sx, sy + i, CLOUD);
      }
    }

    // Five sunshards: two hanging over the void, three buried in the stone.
    hangShard(Math.round(centerY + 2), -1);
    hangShard(Math.round(centerY - 1), 1);
    placeShard(centerX - 9, centerY + 5);
    placeShard(centerX + 8, centerY + 6);
    placeShard(centerX - 1, centerY + 8);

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

    // The twist applies to generation too: nothing left hanging survives the first frame.
    dropOrphans();
    state.initialSolid = Math.max(1, recount());
  }

  /**
   * Flood from the Skyheart (and from every sunshard, which the sky alone holds). Any solid cell the flood
   * never reaches has no chain to the heart, so it is cleared and reported as fallen.
   */
  function dropOrphans() {
    const reached = new Uint8Array(width * height);
    const stack = [];

    for (const [x, y] of heartCells) {
      reached[slot(x, y)] = 1;
      stack.push(slot(x, y));
    }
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

  /** Remove one block. The heart never yields. Returns what was dug and whatever that freed. */
  function dig(x, y) {
    const id = get(x, y);
    if (id === AIR || id === CORE) return { ok: false, id };
    set(x, y, AIR);
    state.solidCount -= 1;
    if (id === SHARD) state.shards = state.shards.filter((s) => s.x !== x || s.y !== y);
    return { ok: true, id, fallen: dropOrphans() };
  }

  /** Add one block. It must touch something solid, or it has nothing to hold it and the build is refused. */
  function place(x, y, id) {
    if (get(x, y) !== AIR) return 'taken';
    if (!hasSolidNeighbour(x, y)) return 'unsupported';
    set(x, y, id);
    state.solidCount += 1;
    return 'ok';
  }

  /** Every cell the crumble is allowed to take: solid, sky-touched, and away from the heart. */
  function crumbleCandidates() {
    const out = [];
    const keepClear = CRUMBLE.minRadius * CRUMBLE.minRadius;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const id = cells[slot(x, y)];
        if (id === AIR || id === CORE || id === SHARD) continue;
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
      const pick = candidates[Math.floor(crumbleRandom() * candidates.length)];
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
   * Advance the crumble clock by dt. Overdue cracks break, then a new crack starts if the interval has
   * elapsed and nothing is already cracking. `interval` is the seconds between one block going and the next.
   */
  function crumbleTick(dt, interval) {
    const events = { cracked: [], removed: [], fallen: [] };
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

  /** Feed a shard to the heart: tear `count` rim cells free at once and drop whatever they held. */
  function crush(count) {
    const events = { cracked: [], removed: [], fallen: [] };
    for (let i = 0; i < count; i += 1) {
      const pick = pickCrack();
      if (pick) take(pick, events);
    }
    if (events.removed.length) events.fallen.push(...dropOrphans());
    return events;
  }

  /** Fraction of the original isle still standing, clamped to 0..1. */
  const integrity = () => Math.max(0, Math.min(1, state.solidCount / state.initialSolid));

  generate();

  return {
    state,
    corePoint: heartPoint,
    coreCells: heartCells,
    get,
    set,
    solid,
    inside,
    dig,
    place,
    topAt,
    crumbleTick,
    crush,
    dropOrphans,
    generate,
    crumbleCandidates,
    integrity,
    width,
    height,
  };
}
