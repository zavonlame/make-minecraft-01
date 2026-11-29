// Role: the walker's box body — swept collision against the grid, and the reach and overlap tests the mouse needs.
// Movement is resolved one axis at a time: try the horizontal step, then the vertical one, stopping at the
// first solid cell. The body knows nothing about the camera or the HUD; it only reads the world's solidity.
import { PLAYER } from './config.js';

/** Hard ceiling on downward speed, in tiles per second (also the gravity constant's own scale). */
const TERMINAL = 34;

export function createPlayer(world) {
  const body = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    onGround: false,
    facing: 1,
    walk: 0,
  };

  /** Place the body centred over column `x`, feet on that column's highest solid cell. */
  function spawn(x) {
    body.x = x + 0.5 - PLAYER.width / 2;
    body.y = world.topAt(x) - PLAYER.height - 0.01;
    body.vx = 0;
    body.vy = 0;
    body.onGround = true;
    body.walk = 0;
  }

  /** Whether any cell the body would occupy at (x, y) is solid. */
  function hitsGrid(x, y) {
    const firstX = Math.floor(x);
    const lastX = Math.floor(x + PLAYER.width - 1e-4);
    const firstY = Math.floor(y);
    const lastY = Math.floor(y + PLAYER.height - 1e-4);
    for (let cy = firstY; cy <= lastY; cy += 1) {
      for (let cx = firstX; cx <= lastX; cx += 1) {
        if (world.solid(cx, cy)) return true;
      }
    }
    return false;
  }

  /** Try the horizontal step; a blocked move loses the momentum instead of the position. */
  function sweepX(dt) {
    const next = body.x + body.vx * dt;
    if (!hitsGrid(next, body.y)) body.x = next;
    else body.vx = 0;
  }

  /** Try the vertical step, snapping the feet or the head to the cell that stopped it. */
  function sweepY(dt) {
    const next = body.y + body.vy * dt;
    body.onGround = false;
    if (!hitsGrid(body.x, next)) {
      body.y = next;
      return;
    }
    if (body.vy > 0) {
      // Landing: put the feet exactly on top of the cell below.
      body.y = Math.floor(next + PLAYER.height) - PLAYER.height - 0.001;
      body.onGround = true;
    } else {
      // Bumping a ceiling: put the head just under it.
      body.y = Math.ceil(next);
    }
    body.vy = 0;
  }

  /** One fixed step. `move` is -1, 0 or 1; `jump` asks for a jump (only honoured on the ground). */
  function update(dt, move, jump) {
    body.vx = move * PLAYER.speed;
    if (move !== 0) body.facing = move < 0 ? -1 : 1;

    if (jump && body.onGround) body.vy = -PLAYER.jump;
    body.vy = Math.min(body.vy + PLAYER.gravity * dt, TERMINAL);

    sweepX(dt);
    sweepY(dt);

    // A block can vanish under the feet between steps; step up one cell to leave the gap.
    if (hitsGrid(body.x, body.y)) body.y -= 1;

    body.walk = body.onGround && move !== 0 ? body.walk + dt * 9 : 0;
  }

  /** Whether (cx, cy) is within reach of the body's midpoint. */
  function reaches(cx, cy) {
    const midX = body.x + PLAYER.width / 2;
    const midY = body.y + PLAYER.height / 2;
    return Math.hypot(cx + 0.5 - midX, cy + 0.5 - midY) <= PLAYER.reach;
  }

  /** Whether the body would share any space with cell (cx, cy) — no building inside yourself. */
  function overlaps(cx, cy) {
    return (
      cx + 1 > body.x &&
      cx < body.x + PLAYER.width &&
      cy + 1 > body.y &&
      cy < body.y + PLAYER.height
    );
  }

  return { body, spawn, update, reaches, overlaps };
}
