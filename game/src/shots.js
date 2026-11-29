// Role: stages the four deterministic screenshot frames (cover, title, mine, bridge) behind ?shot=NAME.
// Each scene builds a fresh isle from the seed and then plays the real rules into position: blocks are dug
// and placed through the world's own functions, cracks are real crack entries, and the stats are the run's
// own counters. The same seed and name therefore always reproduce the same frame.
import { AIR, ASH, CLOUD, PUFF, TILE, VIEW, WORLD } from './config.js';
import { MODE_PLAY, MODE_TITLE } from './game.js';

/** Stand the walker directly on top of cell (x, y). */
function standAtop(game, x, y) {
  game.player.body.x = x + 0.5 - 0.36;
  game.player.body.y = y - 1.6 - 0.01;
  game.player.body.vx = 0;
  game.player.body.vy = 0;
  game.player.body.onGround = true;
}

/** Build cells through the real placement rule, counting the ones that succeed. */
function raise(game, cells, id) {
  for (const [x, y] of cells) {
    if (game.world.get(x, y) !== AIR) continue;
    if (game.world.place(x, y, id) === 'ok') game.run.placed += 1;
  }
}

/** Dig cells through the real dig rule, throwing the chips the eye expects. */
function excavate(game, cells) {
  for (const [x, y] of cells) {
    const result = game.world.dig(x, y);
    if (!result.ok) continue;
    game.run.dug += 1;
    game.chips(x, y, result.id, 4);
  }
}

/** The first solid cell of `row` walking inward from side `dir`. */
function outerEdge(game, row, dir) {
  let x = dir < 0 ? 0 : WORLD.width - 1;
  while (x > 0 && x < WORLD.width - 1 && game.world.get(x, row) === AIR) x -= dir;
  return x;
}

/** Clamp a hand-panned camera back inside the world's pixel bounds. */
function keepCameraInside(game) {
  const maxX = game.world.width * TILE - VIEW.width;
  const maxY = game.world.height * TILE - VIEW.height;
  game.camera.x = Math.max(0, Math.min(maxX, game.camera.x));
  game.camera.y = Math.max(0, Math.min(maxY, game.camera.y));
}

/* ---------------------------------------------------------------- scenes --- */

/** Hero frame: the whole isle, heart lit, one shard still hanging past the edge. */
function coverScene(game) {
  game.reset();
  game.run.mode = MODE_PLAY;

  // A small excavation and rebuild just right of the heart, so the frame shows the twist being played.
  excavate(game, [
    [WORLD.centerX + 5, game.world.topAt(WORLD.centerX + 5)],
    [WORLD.centerX + 5, game.world.topAt(WORLD.centerX + 5) + 1],
    [WORLD.centerX + 6, game.world.topAt(WORLD.centerX + 6)],
  ]);
  raise(game, [[WORLD.centerX + 5, game.world.topAt(WORLD.centerX + 5) + 2]], ASH);
  raise(game, [[WORLD.centerX + 6, game.world.topAt(WORLD.centerX + 6) + 1]], CLOUD);

  // A real crack on the right rim, with debris already falling.
  const rim = outerEdge(game, WORLD.centerY + 2, 1);
  game.world.state.cracks.push({ x: rim, y: WORLD.centerY + 2, t: 1.2 });
  for (let i = 0; i < 3; i += 1) game.debris(rim + 2 + i, WORLD.centerY + 9 + i, i % 2 ? ASH : PUFF);

  standAtop(game, WORLD.centerX - 6, game.world.topAt(WORLD.centerX - 6));
  game.player.body.facing = 1;
  game.run.delivered = 2;
  game.run.carried = 1;
  game.run.time = 96;
  game.run.dug = 34;
  game.run.placed = 19;
  game.run.fallen = 12;
  game.say('Two shards fed — three still out there', 4);

  game.follow(1);
  game.camera.x = game.world.corePoint.x * TILE - 380;
  game.camera.y = WORLD.centerY * TILE - VIEW.height * 0.5;
  keepCameraInside(game);

  return {
    best: 214,
    mouse: {
      x: (WORLD.centerX + 2) * TILE - game.camera.x,
      y: game.world.topAt(WORLD.centerX + 2) * TILE - game.camera.y,
    },
  };
}

/** Title card, with the isle sunk low so the sky has room for the type. */
function titleScene(game) {
  game.reset();
  game.run.mode = MODE_TITLE;

  const surface = game.world.topAt(WORLD.centerX - 6);
  game.camera.x = WORLD.centerX * TILE - VIEW.width / 2;
  game.camera.y = Math.max(0, surface * TILE - 540);
  keepCameraInside(game);

  for (let i = 0; i < 3; i += 1) {
    const x = WORLD.centerX - 14 + i * 12;
    game.chips(x, game.world.topAt(x) - 2, ASH, 3);
  }

  return { best: 214, mouse: { x: VIEW.width / 2, y: VIEW.height / 2 } };
}

/** Down a hand-dug shaft, a buried sunshard lit in the dark. */
function mineScene(game) {
  game.reset();
  game.run.mode = MODE_PLAY;

  const shard = game.world.state.shards[2];
  const x = shard.x;
  const y = shard.y;

  // Clear a chamber around the vein...
  const chamber = [
    [-1, -1],
    [-1, 0],
    [1, 0],
    [0, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
    [0, 1],
  ];
  excavate(game, chamber.map(([dx, dy]) => [x + dx, y + dy]));

  // ...and a two-wide shaft back up to the sky.
  const surface = game.world.topAt(x - 1);
  for (let yy = y - 1; yy > surface - 1; yy -= 1) excavate(game, [[x - 1, yy], [x - 2, yy]]);

  // Ashbrick steps out of the shaft, and a cloudglass lamp on the chamber wall.
  raise(game, [[x - 1, y + 1], [x - 2, y + 1]], ASH);
  raise(game, [[x + 1, y - 1]], CLOUD);

  // The twist reaches down here too.
  game.world.state.cracks.push({ x: x - 2, y: y - 1, t: 1.1 });
  game.debris(x + 2, y + 6, ASH);

  standAtop(game, x - 1, y + 1);
  game.player.body.facing = 1;
  game.run.time = 74;
  game.run.dug = 41;
  game.run.placed = 7;
  game.run.fallen = 16;
  game.say('The sunshards are buried in the stone', 4);

  game.follow(1);
  game.camera.y -= 40;
  keepCameraInside(game);

  return {
    best: 214,
    mouse: { x: (x + 0.5) * TILE - game.camera.x, y: (y + 0.5) * TILE - game.camera.y },
  };
}

/** A catwalk built out from the rim to a shard left hanging over the void. */
function bridgeScene(game) {
  game.reset();
  game.run.mode = MODE_PLAY;

  const shard = game.world.state.shards[1];
  const row = shard.y;
  // The walkway stops one cell short of the shard, so the player still has to reach for it.
  for (let out = 1; out <= 6; out += 1) {
    raise(game, [[shard.x - out, row + 1]], out % 2 ? ASH : PUFF);
  }

  // Cracks on the catwalk and the rim, with blocks already lost to the sky.
  const rim = outerEdge(game, row + 2, 1);
  game.world.state.cracks.push(
    { x: shard.x - 1, y: row + 1, t: 1.25 },
    { x: shard.x - 4, y: row + 1, t: 0.75 },
    { x: rim, y: row + 2, t: 1.05 },
  );
  game.debris(shard.x + 2, row + 6, PUFF);
  game.debris(shard.x + 4, row + 8, ASH);
  game.debris(rim, row + 5, PUFF);

  standAtop(game, shard.x - 1, row + 1);
  game.player.body.facing = 1;
  game.run.delivered = 1;
  game.run.carried = 1;
  game.run.time = 137;
  game.run.dug = 23;
  game.run.placed = 9;
  game.run.fallen = 26;
  game.say('Carry the shard home — the isle is giving way', 4);

  game.follow(1);
  // Pan the heart into the left of the frame, leaving the catwalk and the void on the right.
  game.camera.x = game.world.corePoint.x * TILE - 430;
  keepCameraInside(game);

  return {
    best: 214,
    mouse: { x: (shard.x + 0.5) * TILE - game.camera.x, y: (shard.y + 0.5) * TILE - game.camera.y },
  };
}

/**
 * Stage the named scene on `game`, returning the best time to display and where the cursor points.
 * An unknown name falls back to the cover.
 */
export function stageShot(name, game) {
  switch (name) {
    case 'title':
      return titleScene(game);
    case 'mine':
      return mineScene(game);
    case 'bridge':
      return bridgeScene(game);
    default:
      return coverScene(game);
  }
}
