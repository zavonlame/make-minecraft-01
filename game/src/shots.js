// Role: stages the deterministic cover, title, mine and bridge frames used for the screenshots.
// The screenshot scenes behind ?shot=cover|title|mine|bridge. Each one starts a fresh isle from the
// seed and plays the real rules into position -- blocks are dug and placed through the world's own
// functions, cracks are real cracks, the HUD and the clock are the run's own -- so the same seed and
// scene always give the same frame.
import { AIR, ASH, CLOUD, PUFF, TILE, VIEW, WORLD } from './config.js';
import { MODE_PLAY, MODE_TITLE } from './game.js';

/** Stand the walker on top of cell (x, y). */
function standOn(game, x, y) {
  game.player.body.x = x + 0.5 - 0.36;
  game.player.body.y = y - 1.6 - 0.01;
  game.player.body.vx = 0;
  game.player.body.vy = 0;
  game.player.body.onGround = true;
}

/** Place blocks the way the rules would, counting them as built. */
function build(game, cells, id) {
  for (const [x, y] of cells) {
    if (game.world.get(x, y) !== AIR) continue;
    if (game.world.place(x, y, id) === 'ok') game.run.placed += 1;
  }
}

/** Mine cells the way the rules would, leaving the chips they threw. */
function mine(game, cells) {
  for (const [x, y] of cells) {
    const result = game.world.dig(x, y);
    if (!result.ok) continue;
    game.run.dug += 1;
    game.chips(x, y, result.id, 4);
  }
}

/** The first solid cell of row `row`, walking in from the `dir` side. */
function rimAt(game, row, dir) {
  let x = dir < 0 ? 0 : WORLD.width - 1;
  while (x > 0 && x < WORLD.width - 1 && game.world.get(x, row) === AIR) x -= dir;
  return x;
}

/** Keep the camera inside the world after a scene pans it by hand. */
function clampCamera(game) {
  game.camera.x = Math.max(0, Math.min(game.world.width * TILE - VIEW.width, game.camera.x));
  game.camera.y = Math.max(0, Math.min(game.world.height * TILE - VIEW.height, game.camera.y));
}

/** The hero frame: the whole isle, its heart lit, one shard still hanging off the edge. */
function stageCover(game) {
  game.reset();
  game.run.mode = MODE_PLAY;

  mine(game, [
    [WORLD.centerX + 5, game.world.topAt(WORLD.centerX + 5)],
    [WORLD.centerX + 5, game.world.topAt(WORLD.centerX + 5) + 1],
    [WORLD.centerX + 6, game.world.topAt(WORLD.centerX + 6)],
  ]);
  build(game, [[WORLD.centerX + 5, game.world.topAt(WORLD.centerX + 5) + 2]], ASH);
  build(game, [[WORLD.centerX + 6, game.world.topAt(WORLD.centerX + 6) + 1]], CLOUD);

  const rim = rimAt(game, WORLD.centerY + 2, 1);
  game.world.state.cracks.push({ x: rim, y: WORLD.centerY + 2, t: 1.2 });
  for (let i = 0; i < 3; i += 1) game.debris(rim + 2 + i, WORLD.centerY + 9 + i, i % 2 ? ASH : PUFF);

  standOn(game, WORLD.centerX - 6, game.world.topAt(WORLD.centerX - 6));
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
  clampCamera(game);
  return {
    best: 214,
    mouse: { x: (WORLD.centerX + 2) * TILE - game.camera.x, y: game.world.topAt(WORLD.centerX + 2) * TILE - game.camera.y },
  };
}

/** The title card over the isle, sunk to the bottom of the frame so the sky has room. */
function stageTitle(game) {
  game.reset();
  game.run.mode = MODE_TITLE;
  const top = game.world.topAt(WORLD.centerX - 6);
  game.camera.x = WORLD.centerX * TILE - VIEW.width / 2;
  game.camera.y = Math.max(0, top * TILE - 540);
  clampCamera(game);
  for (let i = 0; i < 3; i += 1) {
    const x = WORLD.centerX - 14 + i * 12;
    game.chips(x, game.world.topAt(x) - 2, ASH, 3);
  }
  return { best: 214, mouse: { x: VIEW.width / 2, y: VIEW.height / 2 } };
}

/** Down a hand-dug shaft, a buried sunshard lit up in the dark. */
function stageMine(game) {
  game.reset();
  game.run.mode = MODE_PLAY;
  const shard = game.world.state.shards[2];
  const x = shard.x;
  const y = shard.y;

  // Open the chamber around the vein, and a shaft back up to the sky.
  const chamber = [[-1, -1], [-1, 0], [1, 0], [0, -1], [1, -1], [-1, 1], [1, 1], [0, 1]];
  mine(game, chamber.map(([dx, dy]) => [x + dx, y + dy]));
  const top = game.world.topAt(x - 1);
  for (let yy = y - 1; yy > top - 1; yy -= 1) mine(game, [[x - 1, yy], [x - 2, yy]]);

  // Steps of ashbrick out of the shaft, and a cloudglass lamp on the chamber wall.
  build(game, [[x - 1, y + 1], [x - 2, y + 1]], ASH);
  build(game, [[x + 1, y - 1]], CLOUD);

  // The wall is cracking: the twist reaches even down here.
  game.world.state.cracks.push({ x: x - 2, y: y - 1, t: 1.1 });
  game.debris(x + 2, y + 6, ASH);

  standOn(game, x - 1, y + 1);
  game.player.body.facing = 1;
  game.run.time = 74;
  game.run.dug = 41;
  game.run.placed = 7;
  game.run.fallen = 16;
  game.say('The sunshards are buried in the stone', 4);
  game.follow(1);
  game.camera.y -= 40;
  clampCamera(game);
  return {
    best: 214,
    mouse: { x: (x + 0.5) * TILE - game.camera.x, y: (y + 0.5) * TILE - game.camera.y },
  };
}

/** The catwalk built out from the isle to a shard left hanging over the sky. */
function stageBridge(game) {
  game.reset();
  game.run.mode = MODE_PLAY;
  const shard = game.world.state.shards[1];
  const row = shard.y;
  // The catwalk runs from the rim out under the shard, and stops one cell short of it.
  for (let out = 1; out <= 6; out += 1) build(game, [[shard.x - out, row + 1]], out % 2 ? ASH : PUFF);

  // The twist at work: the catwalk cracking, and what the edge has already let go.
  const rim = rimAt(game, row + 2, 1);
  game.world.state.cracks.push(
    { x: shard.x - 1, y: row + 1, t: 1.25 },
    { x: shard.x - 4, y: row + 1, t: 0.75 },
    { x: rim, y: row + 2, t: 1.05 },
  );
  game.debris(shard.x + 2, row + 6, PUFF);
  game.debris(shard.x + 4, row + 8, ASH);
  game.debris(rim, row + 5, PUFF);

  standOn(game, shard.x - 1, row + 1);
  game.player.body.facing = 1;
  game.run.delivered = 1;
  game.run.carried = 1;
  game.run.time = 137;
  game.run.dug = 23;
  game.run.placed = 9;
  game.run.fallen = 26;
  game.say('Carry the shard home — the isle is giving way', 4);
  game.follow(1);
  // Pan the heart into the left of the frame, leaving the catwalk and the void at its right.
  game.camera.x = game.world.corePoint.x * TILE - 430;
  clampCamera(game);
  return {
    best: 214,
    mouse: { x: (shard.x + 0.5) * TILE - game.camera.x, y: (shard.y + 0.5) * TILE - game.camera.y },
  };
}

/**
 * Set `game` to the named scene, returning the best time the screen shows and where the cursor
 * points. Any other name stages the cover.
 */
export function stageShot(name, game) {
  if (name === 'title') return stageTitle(game);
  if (name === 'mine') return stageMine(game);
  if (name === 'bridge') return stageBridge(game);
  return stageCover(game);
}
