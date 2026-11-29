// Role: builds and edits the block grid, and enforces the support rule that makes unsupported blocks fall.
// The isle's block grid: generation from a seed (a lens of bloommoss, puffstone and ashbrick over an
// open sky, with hollow pockets and five buried sunshards), reading and writing cells, digging and
// placing, and the twist itself: a block only holds while a chain of blocks joins it to the
// Skyheart, so the isle's edge can be picked away a block at a time and whatever it held falls away.
import { AIR, ASH, BLOOM, BLOCKS, CLOUD, CORE, CRUMBLE, PUFF, SHARD, WORLD } from './config.js';

export function createWorld(terrainRandom, crumbleRandom) {
  const w = WORLD.width;
  const h = WORLD.height;
  const cells = new Uint8Array(w * h);
  const coreCells = [];
  const corePoint = { x: WORLD.centerX + 0.5, y: WORLD.centerY - 0.5 };
  const state = { cracks: [], shards: [], solidCount: 0, initialSolid: 1, crumbleClock: 0 };

  const index = (x, y) => y * w + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  const get = (x, y) => (inside(x, y) ? cells[index(x, y)] : AIR);
  const set = (x, y, id) => {
    if (inside(x, y)) cells[index(x, y)] = id;
  };
  const solid = (x, y) => BLOCKS[get(x, y)].solid;

  /** The top solid cell of a column, or the last row when the column is empty. */
  function topAt(x) {
    for (let y = 0; y < h; y += 1) if (solid(x, y)) return y;
    return h - 1;
  }

  /** The solid cells beside a cell (the chain the twist needs). */
  function hasSolidNeighbour(x, y) {
    return solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1);
  }

  function hasAirNeighbour(x, y) {
    return get(x - 1, y) === AIR || get(x + 1, y) === AIR || get(x, y - 1) === AIR || get(x, y + 1) === AIR;
  }

  function recount() {
    let count = 0;
    for (let i = 0; i < cells.length; i += 1) if (cells[i] !== AIR) count += 1;
    state.solidCount = count;
    return count;
  }

  function drawLens() {
    const { centerX, centerY, radiusX, radiusY } = WORLD;
    for (let x = centerX - radiusX; x <= centerX + radiusX; x += 1) {
      const t = (x - centerX) / radiusX;
      const k = Math.sqrt(Math.max(0, 1 - t * t));
      const wobble = (terrainRandom() - 0.5) * 1.6;
      const top = Math.round(centerY - k * radiusY * 0.62 + wobble);
      const bottom = Math.round(centerY + k * radiusY + wobble * 0.6);
      const span = Math.max(1, bottom - top);
      const ashFrom = top + Math.max(4, Math.round(span * 0.55));
      for (let y = top; y <= bottom; y += 1) {
        let id = PUFF;
        if (y === top) id = BLOOM;
        else if (y >= ashFrom) id = ASH;
        // A pale crust over a dark base, with the odd seam of the other stone through it.
        if (id === ASH && terrainRandom() < 0.14) id = PUFF;
        else if (id === PUFF && y > top + 2 && terrainRandom() < 0.06) id = ASH;
        set(x, y, id);
      }
    }
  }

  function carveBlob(cx, cy, rx, ryy) {
    for (let y = Math.floor(cy - ryy); y <= Math.ceil(cy + ryy); y += 1) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
        const dx = (x - cx) / Math.max(0.5, rx);
        const dy = (y - cy) / Math.max(0.5, ryy);
        if (dx * dx + dy * dy <= 1 && get(x, y) !== CORE) set(x, y, AIR);
      }
    }
  }

  /** Put a sunshard in the nearest solid cell to (x, y). */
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

  /** The outermost solid cell of row `row`, scanning in from the side `dir` (-1 left, 1 right). */
  function edgeAt(row, dir) {
    let x = dir < 0 ? 0 : w - 1;
    while (x >= 0 && x < w && get(x, row) === AIR) x -= dir;
    return x;
  }

  /**
   * The isle already gave way in two places: a sunshard left hanging over open sky, the blocks that
   * held it gone, and a notch bitten out of the rim beneath. The only way out is to build one.
   */
  function hangShard(row, dir) {
    const edge = edgeAt(row, dir);
    if (edge <= 0 || edge >= w - 1) return;
    for (let out = 1; out <= 2; out += 1) {
      for (let down = 1; down <= 3; down += 1) {
        const x = edge - dir * out;
        if (get(x, row + down) !== CORE) set(x, row + down, AIR);
      }
    }
    const sx = edge + dir * 7;
    if (!inside(sx, row)) return;
    set(sx, row, SHARD);
    state.shards.push({ x: sx, y: row });
  }

  /** Dig a pocket open to the sky above the heart, so the Skyheart can be seen and fed. */
  function openHeartWell(top) {
    const cx = WORLD.centerX;
    for (let x = cx - 1; x <= cx + 1; x += 1) {
      for (let y = top; y <= Math.round(WORLD.centerY) - 3; y += 1) set(x, y, AIR);
    }
  }

  function generate() {
    const { centerX, centerY, radiusX, radiusY } = WORLD;
    cells.fill(AIR);
    coreCells.length = 0;
    state.shards.length = 0;
    state.cracks.length = 0;
    state.crumbleClock = 0;

    drawLens();

    // Hollow pockets in the underside, and the little cloudglass seams the walker mines for light.
    carveBlob(centerX - 12, centerY + 4, 2.4, 1.6);
    carveBlob(centerX + 11, centerY + 5, 2.8, 1.8);
    for (let seam = 0; seam < 4; seam += 1) {
      const sx = centerX + Math.round((terrainRandom() - 0.5) * 26);
      const sy = centerY + 1 + Math.round(terrainRandom() * 4);
      for (let i = 0; i < 4; i += 1) {
        if (get(sx + i, sy) === ASH) set(sx + i, sy, CLOUD);
        if (get(sx, sy + i) === PUFF) set(sx, sy + i, CLOUD);
      }
    }

    // The five sunshards: two left hanging where the isle broke away, three buried in its stone.
    hangShard(Math.round(centerY + 2), -1);
    hangShard(Math.round(centerY - 1), 1);
    placeShard(centerX - 9, centerY + 5);
    placeShard(centerX + 8, centerY + 6);
    placeShard(centerX - 1, centerY + 8);

    // The Skyheart: five cells in a plus, held open to the sky by a narrow well.
    const heartRow = Math.round(centerY) - 1;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) > 1) continue;
        set(centerX + dx, heartRow + dy, CORE);
        coreCells.push([centerX + dx, heartRow + dy]);
      }
    }
    openHeartWell(topAt(centerX));

    // Generation must obey the twist too: anything it left hanging is dropped before the first frame.
    dropOrphans();
    state.initialSolid = Math.max(1, recount());
  }

  /**
   * Walk the chain from the Skyheart: everything solid it cannot reach has nothing holding it, so it
   * falls out of the world. Sunshards hang where they are, the one thing the sky keeps. Returns the
   * cells that fell.
   */
  function dropOrphans() {
    const seen = new Uint8Array(w * h);
    const stack = [];
    for (const [x, y] of coreCells) {
      const i = index(x, y);
      seen[i] = 1;
      stack.push(i);
    }
    for (const shard of state.shards) seen[index(shard.x, shard.y)] = 1;
    while (stack.length) {
      const i = stack.pop();
      const x = i % w;
      const y = (i - x) / w;
      for (let d = 0; d < 4; d += 1) {
        const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0);
        const ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (!inside(nx, ny)) continue;
        const j = index(nx, ny);
        if (seen[j] || cells[j] === AIR || cells[j] === SHARD) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    const fallen = [];
    for (let i = 0; i < cells.length; i += 1) {
      const id = cells[i];
      if (id === AIR || seen[i] || id === SHARD) continue;
      const x = i % w;
      fallen.push({ x, y: (i - x) / w, id });
      cells[i] = AIR;
    }
    state.solidCount -= fallen.length;
    return fallen;
  }

  /** Dig a block; the core never yields. Returns the id dug and whatever that let go. */
  function dig(x, y) {
    const id = get(x, y);
    if (id === AIR || id === CORE) return { ok: false, id };
    set(x, y, AIR);
    state.solidCount -= 1;
    if (id === SHARD) state.shards = state.shards.filter((s) => s.x !== x || s.y !== y);
    return { ok: true, id, fallen: dropOrphans() };
  }

  /** Place a block; it needs a solid neighbour or it has nothing to hold it, so it drops. */
  function place(x, y, id) {
    if (get(x, y) !== AIR) return 'taken';
    if (!hasSolidNeighbour(x, y)) return 'unsupported';
    set(x, y, id);
    state.solidCount += 1;
    return 'ok';
  }

  /** Cells the crumble may take: solid, rimmed by sky, and clear of the heart's own ground. */
  function crumbleCandidates() {
    const out = [];
    const min = CRUMBLE.minRadius * CRUMBLE.minRadius;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const id = cells[index(x, y)];
        if (id === AIR || id === CORE || id === SHARD) continue;
        const dx = x + 0.5 - corePoint.x;
        const dy = y + 0.5 - corePoint.y;
        if (dx * dx + dy * dy < min) continue;
        if (!hasAirNeighbour(x, y)) continue;
        out.push({ x, y });
      }
    }
    return out;
  }

  /** Pick the outermost of a few rim cells, so the edge wears away rather than the middle. */
  function pickCrack() {
    const candidates = crumbleCandidates();
    if (!candidates.length) return null;
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < 4 && candidates.length; i += 1) {
      const pick = candidates[Math.floor(crumbleRandom() * candidates.length)];
      const dx = pick.x + 0.5 - corePoint.x;
      const dy = pick.y + 0.5 - corePoint.y;
      const score = dx * dx + dy * dy;
      if (score > bestScore) {
        bestScore = score;
        best = pick;
      }
    }
    return best;
  }

  function take(pick, events) {
    const id = get(pick.x, pick.y);
    if (id === AIR || id === CORE || id === SHARD) return;
    set(pick.x, pick.y, AIR);
    state.solidCount -= 1;
    events.removed.push({ x: pick.x, y: pick.y, id });
  }

  /**
   * One step of the twist's clock: warnings crack, then the cell gives way and its severed part
   * falls. `interval` is the seconds between one block giving way and the next.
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

  /** Shake `count` rim cells loose at once: what a shard arriving at the heart does to the isle. */
  function crush(count) {
    const events = { cracked: [], removed: [], fallen: [] };
    for (let i = 0; i < count; i += 1) {
      const pick = pickCrack();
      if (pick) take(pick, events);
    }
    if (events.removed.length) events.fallen.push(...dropOrphans());
    return events;
  }

  /** The share of the isle still standing, 0 to 1. */
  const integrity = () => Math.max(0, Math.min(1, state.solidCount / state.initialSolid));

  generate();
  return {
    state,
    corePoint,
    coreCells,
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
    width: w,
    height: h,
  };
}
