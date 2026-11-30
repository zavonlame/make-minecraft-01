// Role: the walker's box body — swept collision against the grid, and the reach and overlap tests the mouse needs.
// Movement is resolved one axis at a time: try the horizontal step, then the vertical one, stopping at the
// first solid cell. Speed is eased rather than snapped, a jump pressed just before landing is remembered, and
// a jump made just after walking off a ledge still counts — small mercies that make the isle feel fair.
// The arc is shaped too: releasing early cuts the climb, and the top of a jump hangs a moment.
//
// Module boundary: this file owns one body and its contact with the grid. It does not spawn particles or
// make sounds; it reports `landed`, the impact speed and a suggested puff count, and the game decides.
//
// Pass 2b adds two pieces of body language the run can trigger: a short downhill slide when a step-up is
// taken at speed (`slide`, fed by `PLAYER.slideTime`), and a pickaxe swing timer (`startSwing`) so the arm
// animates while a block is being cracked. The jump buffer is also spent the moment a landing is detected,
// rather than waiting for the next tick, so an early press feels instant.
import { PLAYER } from './config.js';

/**
 * Build the walker's body against a world.
 * @param {object} world the isle grid, used for solid-cell queries and the spawn surface.
 * @returns {object} `body` plus `spawn`, `update`, `reaches` and `overlaps`.
 */
export function createPlayer(world) {
  const body = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    onGround: false,
    facing: 1,
    walk: 0,
    /** Seconds of grace left to jump after leaving the ground. */
    coyote: 0.14,
    /** Seconds a too-early jump press stays valid. */
    buffered: 0,
    /** Set for the step that lands, cleared the next, for a dust puff and a thud. */
    landed: false,
    /** Downward speed at the moment of the last landing, in tiles/second. */
    impact: 0,
    /** Puffs of dust the last landing deserves: 0 for a soft step, more for a long drop. */
    dustPuffs: 0,
    /** Set for the step a jump leaves the ground. */
    jumped: false,
    /** 0..1 compression left over from a landing; the renderer springs it back to shape. */
    squash: 0,
    /** Fractional vertical stretch while airborne, negative while falling is not needed — it is a size. */
    stretch: 0,
    /** Seconds of slope-slide momentum left after stepping up onto a ledge at speed. */
    slide: 0,
    /** Seconds left in the current pickaxe swing, and the way the body was facing when it began. */
    swing: 0,
    swingDir: 1,
  };

  /** Whether a jump key was down last step, so a hold does not re-trigger the buffer. */
  let jumpHeld = false;

  /** Place the body centred over column `x`, feet on that column's highest solid cell. */
  function spawn(x) {
    body.x = x + 0.5 - PLAYER.width / 2;
    body.y = world.topAt(x) - PLAYER.height - 0.01;
    body.vx = 0;
    body.vy = 0;
    body.onGround = true;
    body.walk = 0;
    body.coyote = PLAYER.coyote;
    body.buffered = 0;
    body.landed = false;
    body.impact = 0;
    body.dustPuffs = 0;
    body.jumped = false;
    body.squash = 0;
    body.stretch = 0;
    body.slide = 0;
    body.swing = 0;
    body.swingDir = 1;
    jumpHeld = false;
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

  /** Try the horizontal step; a blocked move loses the speed instead of the position. */
  function sweepX(dt) {
    const next = body.x + body.vx * dt;
    if (!hitsGrid(next, body.y)) {
      body.x = next;
      return;
    }
    // A single step of floor at the feet is a slope, not a wall: lift the body over it.
    if (!hitsGrid(next, body.y - 1) && body.onGround) {
      body.x = next;
      body.y -= 1;
      // A step up taken at a run becomes a brief slide: keep the momentum instead of eating it on the lip.
      body.slide = PLAYER.slideTime;
      // Smoother slide on steep slopes: gradual boost reduction.
      const slideFactor = PLAYER.slideBoost * (0.9 + 0.1 * Math.min(1, Math.abs(body.vx) / PLAYER.speed));
      const carried = Math.max(Math.abs(body.vx), PLAYER.speed * slideFactor);
      body.vx = (body.vx === 0 ? body.facing : Math.sign(body.vx)) * carried;
      return;
    }
    body.vx = 0;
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
      // Landing: put the feet exactly on top of the cell below, and remember the speed for the dust.
      body.y = Math.floor(next + PLAYER.height) - PLAYER.height - 0.001;
      body.onGround = true;
      body.landed = true;
      body.impact = body.vy;
    } else {
      // Bumping a ceiling: put the head just under it.
      body.y = Math.ceil(next);
    }
    body.vy = 0;
  }

  /** Move the horizontal speed toward `target` at `rate` tiles/s², without overshooting. */
  function approach(target, rate, dt) {
    const delta = target - body.vx;
    const step = rate * dt;
    body.vx += Math.abs(delta) <= step ? delta : Math.sign(delta) * step;
  }

  /** One fixed step. `move` is -1, 0 or 1; `jump` asks for a jump. */
  function update(dt, move, jump) {
    const wasGrounded = body.onGround;
    body.landed = false;
    body.dustPuffs = 0;
    body.jumped = false;
    body.squash = Math.max(0, body.squash - dt / PLAYER.squashLife);
    body.slide = Math.max(0, body.slide - dt);
    body.swing = Math.max(0, body.swing - dt);

    // Remember a fresh jump press for a moment; a held key does not count as a new press.
    if (jump && !jumpHeld) body.buffered = PLAYER.buffer;
    jumpHeld = jump;
    body.buffered = Math.max(0, body.buffered - dt);

    // Ground gives firm acceleration and braking; the air is looser and keeps a little momentum.
    const target = move * PLAYER.speed;
    if (body.onGround) {
      approach(target, move !== 0 ? PLAYER.groundAccel : PLAYER.groundBrake, dt);
    } else {
      approach(target, PLAYER.airAccel, dt);
    }
    if (move !== 0) body.facing = move < 0 ? -1 : 1;

    // Coyote time: the first moments after stepping into the air still allow a jump.
    body.coyote = body.onGround ? PLAYER.coyote : Math.max(0, body.coyote - dt);
    if (body.buffered > 0 && body.coyote > 0) {
      body.vy = -PLAYER.jump;
      body.buffered = 0;
      body.coyote = 0;
      body.onGround = false;
      body.jumped = true;
    }

    // A tap is a short hop and a hold hangs at the top: releasing during the rise cuts the climb, and
    // gravity eases near the apex so the walker gets a moment to pick a landing.
    const rising = body.vy < 0;
    if (rising && !jump && body.vy < -PLAYER.jump * PLAYER.jumpCut) {
      body.vy = -PLAYER.jump * PLAYER.jumpCut;
    }
    const gravity = rising && Math.abs(body.vy) < 2.2 ? PLAYER.gravity * PLAYER.apexGravity : PLAYER.gravity;
    body.vy = Math.min(body.vy + gravity * dt, PLAYER.terminal);

    sweepX(dt);
    sweepY(dt);

    // A block can vanish under the feet between steps; step up one cell to leave the gap.
    for (let lift = 0; lift < 2 && hitsGrid(body.x, body.y); lift += 1) body.y -= 1;

    // Spend an early jump press the instant the feet touch down, so a buffered jump never waits a tick.
    if (body.onGround && body.buffered > 0 && body.vy >= 0) {
      body.vy = -PLAYER.jump;
      body.buffered = 0;
      body.coyote = 0;
      body.onGround = false;
      body.jumped = true;
    }

    // Walking off a ledge without jumping earns a little extra coyote: the walker gets the whole edge
    // grace back for an instant, which turns a doomed stride into a recoverable one.
    if (wasGrounded && !body.onGround && !body.jumped && body.vy >= 0) {
      body.coyote = PLAYER.coyote + PLAYER.coyoteEdge;
    }

    // A landing above a soft step throws a few puffs; the walker only reports how many, the game draws them.
    if (body.landed && body.impact >= PLAYER.dustyLanding) {
      body.dustPuffs = Math.max(2, Math.min(7, Math.round(body.impact / 2)));
    }

    // A landing compresses the body, and a fast airborne body stretches; both are reported, never drawn here.
    if (body.landed) body.squash = Math.min(1, body.impact / PLAYER.terminal);
    body.stretch = body.onGround
      ? 0
      : Math.min(1, Math.abs(body.vy) / PLAYER.terminal) * PLAYER.airStretch;

    // The walk cycle follows real speed, so easing in and out reads on the legs too.
    body.walk = body.onGround && Math.abs(body.vx) > 0.4 ? body.walk + dt * (6 + Math.abs(body.vx) * 0.7) : 0;
  }

  // The walker starts on the isle even before the first step runs.
  spawn(world.width >> 1);

  /** Whether (cx, cy) is within reach of the body's midpoint. */
  function reaches(cx, cy) {
    const midX = body.x + PLAYER.width / 2;
    const midY = body.y + PLAYER.height / 2;
    return Math.hypot(cx + 0.5 - midX, cy + 0.5 - midY) <= PLAYER.reach;
  }

  /** Begin a pickaxe swing; repeated calls restart it, and the renderer reads `body.swing` for the arc. */
  // Swing duration is synced with MINE.charge wind-up so the arm is fully extended
  // when the block reaches its final crack stage.
  function startSwing() {
    body.swing = PLAYER.swingTime;
    body.swingDir = body.facing;
    // Align swing progress with charge: the swing finishes as charge hits 1.0
    body.swingStartCharge = run?.charge ?? 0;
  }

  /** Whether the body would share any space with cell (cx, cy) — no building inside yourself. */
  function overlaps(cx, cy) {
    return cx + 1 > body.x && cx < body.x + PLAYER.width && cy + 1 > body.y && cy < body.y + PLAYER.height;
  }

  return { body, spawn, update, reaches, overlaps, startSwing };
}
