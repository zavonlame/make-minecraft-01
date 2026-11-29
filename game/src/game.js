// Role: one playthrough of Skyfall Isle — the isle, the walker, the shards, the crumble, and win/lose.
// A step advances, in order: the run clock and screen effects, the walker's body, the crumble clock, the
// dig or build the pointer asked for, the heart's feeding, the particles, and the camera. The module owns
// no drawing and no audio; `fx` is a set of hooks the page swaps for real sounds.
import {
  BLOCKS,
  CORE,
  CRUMBLE,
  HOTBAR,
  PLAYER,
  SHARD,
  SHARDS_TO_WIN,
  START_CARRIED,
  TILE,
  VIEW,
  WORLD,
} from './config.js';
import { createPlayer } from './player.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';

export const MODE_TITLE = 'title';
export const MODE_PLAY = 'play';
export const MODE_PAUSED = 'paused';
export const MODE_WON = 'won';
export const MODE_LOST = 'lost';

/** Minimum seconds between two digs or two builds while a mouse button is held. */
const ACTION_REPEAT = 0.15;
/** Seconds between shards fed when the walker stands beside the heart. */
const FEED_INTERVAL = 0.4;
/** How close (in tiles) the walker must stand for the heart to take a carried shard. */
const FEED_RANGE = 3.6;
/** Particle ceiling; old effects are dropped before the cleanup gets expensive. */
const PARTICLE_CAP = 320;

/** The fresh-run counters, kept in one place so reset() cannot forget one. */
function blankRun() {
  return {
    time: 0,
    carried: 0,
    delivered: 0,
    slot: 0,
    carriedBlocks: { ...START_CARRIED },
    dug: 0,
    placed: 0,
    fallen: 0,
    message: '',
    messageTime: 0,
    shake: 0,
    digClock: 0,
    placeClock: 0,
    depositClock: 0,
    lostReason: '',
  };
}

export function createGame(seed) {
  const world = createWorld(createRandom(seed), createRandom((seed ^ 0x9e3779b9) >>> 0));
  const player = createPlayer(world);
  const camera = { x: 0, y: 0 };
  const particles = [];
  const run = { mode: MODE_TITLE, ...blankRun() };

  /** Silent hooks; the page replaces these with the audio engine's cues. */
  const fx = {
    dig() {},
    place() {},
    rejected() {},
    shard() {},
    deliver() {},
    warn() {},
    crumble() {},
    win() {},
    fall() {},
  };

  const clamp = (low, high, value) => Math.max(low, Math.min(high, value));

  /* ------------------------------------------------------------- camera ---- */

  /** Keep the view inside the world's pixel bounds. */
  function clampCamera() {
    camera.x = clamp(0, world.width * TILE - VIEW.width, camera.x);
    camera.y = clamp(0, world.height * TILE - VIEW.height, camera.y);
  }

  /** Snap the view to the heart, slightly below centre, for a new isle. */
  function centreCamera() {
    camera.x = world.corePoint.x * TILE - VIEW.width / 2;
    camera.y = (WORLD.centerY + 3) * TILE - VIEW.height / 2;
    clampCamera();
  }

  /** Ease the view toward the walker by `rate`. */
  function follow(rate) {
    const body = player.body;
    const targetX = (body.x + PLAYER.width / 2) * TILE - VIEW.width / 2;
    const targetY = (body.y + PLAYER.height / 2) * TILE - VIEW.height * 0.54;
    camera.x += (targetX - camera.x) * rate;
    camera.y += (targetY - camera.y) * rate;
    clampCamera();
  }

  /** Ease toward the wide title composition, the whole isle in frame. */
  function focusTitle(rate) {
    const targetX = world.corePoint.x * TILE - VIEW.width / 2;
    const targetY = (WORLD.centerY + 3.5) * TILE - VIEW.height / 2;
    camera.x += (targetX - camera.x) * rate;
    camera.y += (targetY - camera.y) * rate;
    clampCamera();
  }

  /** World cell under a point in canvas pixels. */
  function cellAt(px, py) {
    return { x: Math.floor((px + camera.x) / TILE), y: Math.floor((py + camera.y) / TILE) };
  }

  /* ---------------------------------------------------------- particles ---- */

  /** Chips of block `id` thrown from the middle of its cell. */
  function chips(x, y, id, count) {
    const block = BLOCKS[id] || BLOCKS[2];
    for (let i = 0; i < count && particles.length < PARTICLE_CAP; i += 1) {
      particles.push({
        kind: 'chip',
        x: x + 0.3 + Math.random() * 0.4,
        y: y + 0.3 + Math.random() * 0.4,
        vx: (Math.random() - 0.5) * 5,
        vy: -Math.random() * 4 - 0.5,
        life: 0.5 + Math.random() * 0.5,
        max: 1,
        size: 3 + Math.floor(Math.random() * 4),
        color: block.color,
        rot: Math.random() * 6.28,
        spin: (Math.random() - 0.5) * 12,
        gravity: 22,
      });
    }
  }

  /** Radial sparks of light at a point — shards, the heart, a refused build. */
  function sparks(x, y, color, count, speed = 3) {
    for (let i = 0; i < count && particles.length < PARTICLE_CAP; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const power = speed * (0.3 + Math.random());
      particles.push({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * power,
        vy: Math.sin(angle) * power - 0.6,
        life: 0.5 + Math.random() * 0.7,
        max: 1.2,
        size: 2 + Math.random() * 2,
        color,
        rot: 0,
        spin: 0,
        gravity: 1.4,
      });
    }
  }

  /** A whole block tumbling into the sky; the cap evicts the oldest effect. */
  function debris(x, y, id) {
    if (particles.length >= PARTICLE_CAP) particles.shift();
    particles.push({
      kind: 'block',
      x: x + 0.5,
      y: y + 0.5,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 1 + Math.random() * 2,
      life: 1.8,
      max: 1.8,
      size: TILE,
      color: (BLOCKS[id] || BLOCKS[2]).color,
      rot: 0,
      spin: (Math.random() - 0.5) * 4,
      gravity: 16,
    });
  }

  /** Integrate every live particle and retire the expired ones. */
  function stepParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.vy += (p.gravity ?? 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
    }
  }

  /* -------------------------------------------------------------- events --- */

  /** A short toast in the HUD. */
  function say(text, seconds = 2.2) {
    run.message = text;
    run.messageTime = seconds;
  }

  /** Register whatever a fall or a crumble cut loose, with debris and a shake. */
  function applyFallen(fallen) {
    run.fallen += fallen.length;
    for (const cell of fallen) debris(cell.x, cell.y, cell.id);
    if (fallen.length >= 6) run.shake = Math.max(run.shake, 0.6);
  }

  /** Turn one crumble event batch into sparks, chips, sound and shake. */
  function applyCrumble(events) {
    for (const cell of events.cracked) {
      sparks(cell.x + 0.5, cell.y + 0.5, '#ff7fa8', 6, 1.4);
      fx.warn();
      say('The isle cracks — it is giving way', 1.8);
    }
    for (const cell of events.removed) {
      chips(cell.x, cell.y, cell.id, 7);
      run.shake = Math.max(run.shake, 0.4);
      fx.crumble();
    }
    applyFallen(events.fallen);
  }

  /* -------------------------------------------------------------- actions -- */

  /** Mine the cell the pointer names; returns whether anything was dug. */
  function digAt(x, y) {
    if (!player.reaches(x, y)) {
      say('Out of reach', 1.2);
      return false;
    }
    const result = world.dig(x, y);
    if (!result.ok) {
      if (world.get(x, y) === CORE) say('The heart will not yield', 1.5);
      return false;
    }

    run.dug += 1;
    run.shake = Math.max(run.shake, 0.22);

    if (result.id === SHARD) {
      run.carried += 1;
      chips(x, y, result.id, 8);
      sparks(x + 0.5, y + 0.5, '#fff0b8', 18, 4);
      fx.shard();
      say(`Sunshard taken — carry it to the heart (${run.delivered}/${SHARDS_TO_WIN} fed)`, 3);
    } else {
      run.carriedBlocks[result.id] = (run.carriedBlocks[result.id] ?? 0) + 1;
      chips(x, y, result.id, 5);
      fx.dig();
    }

    if (result.fallen && result.fallen.length) applyFallen(result.fallen);
    return true;
  }

  /** Build the selected hotbar block into the cell the pointer names. */
  function placeAt(x, y) {
    const id = HOTBAR[run.slot];
    if (!player.reaches(x, y)) {
      say('Out of reach', 1.2);
      return false;
    }
    if (player.overlaps(x, y)) return false;
    if ((run.carriedBlocks[id] ?? 0) <= 0) {
      say(`No ${BLOCKS[id].name} left — dig more`, 1.4);
      return false;
    }

    const result = world.place(x, y, id);
    if (result === 'taken') return false;
    if (result === 'unsupported') {
      sparks(x + 0.5, y + 0.5, '#ffd7a6', 6, 1.6);
      fx.rejected();
      say('Nothing holds it — it drops into the sky', 1.8);
      return false;
    }

    run.carriedBlocks[id] -= 1;
    run.placed += 1;
    fx.place();
    return true;
  }

  /** Stand beside the heart with a shard and it feeds automatically, shaking the isle each time. */
  function feedHeart(dt) {
    if (run.carried <= 0) {
      run.depositClock = 0;
      return;
    }
    const body = player.body;
    const dx = body.x + PLAYER.width / 2 - world.corePoint.x;
    const dy = body.y + PLAYER.height / 2 - world.corePoint.y;
    if (Math.hypot(dx, dy) > FEED_RANGE) {
      run.depositClock = 0;
      return;
    }

    run.depositClock += dt;
    if (run.depositClock < FEED_INTERVAL) return;
    run.depositClock = 0;

    run.carried -= 1;
    run.delivered += 1;
    fx.deliver(run.delivered);
    sparks(world.corePoint.x, world.corePoint.y, '#ffe9a8', 26, 5);
    run.shake = Math.max(run.shake, 0.5);
    applyCrumble(world.crush(CRUMBLE.burst));

    if (run.delivered >= SHARDS_TO_WIN) {
      run.mode = MODE_WON;
      run.message = '';
      fx.win();
    } else {
      say(`Shard ${run.delivered} of ${SHARDS_TO_WIN} — the heart steadies, the isle shudders`, 3);
    }
  }

  /** The walker is below the isle: the run is over. */
  function skyfall() {
    run.mode = MODE_LOST;
    run.lostReason = 'You fell into the Skyfall';
    run.shake = 0;
    fx.fall();
  }

  /* --------------------------------------------------------------- step ---- */

  /** Advance one fixed step with the controls read for this frame. */
  function step(dt, controls) {
    if (run.mode !== MODE_PLAY) {
      stepParticles(dt);
      return;
    }

    // Clock and screen effects decay even when nothing else happens.
    run.time += dt;
    run.shake = Math.max(0, run.shake - dt * 2.2);
    run.messageTime = Math.max(0, run.messageTime - dt);

    // Hotbar: a digit wins over the wheel when both arrived in one frame.
    if (controls.slot) {
      if (controls.slot.index >= 0) run.slot = controls.slot.index;
      else if (controls.slot.delta) {
        run.slot = (run.slot + controls.slot.delta + HOTBAR.length) % HOTBAR.length;
      }
    }

    player.update(dt, controls.move, controls.jump);
    if (player.body.y > WORLD.voidY) {
      skyfall();
      return;
    }

    const interval = Math.max(CRUMBLE.fastest, CRUMBLE.first - CRUMBLE.perShard * run.delivered);
    applyCrumble(world.crumbleTick(dt, interval));

    run.digClock = Math.max(0, run.digClock - dt);
    run.placeClock = Math.max(0, run.placeClock - dt);
    const cell = cellAt(controls.mouse.x, controls.mouse.y);

    if (controls.dig && (controls.digStart || run.digClock <= 0)) {
      run.digClock = ACTION_REPEAT;
      digAt(cell.x, cell.y);
    }
    if (controls.place && (controls.placeStart || run.placeClock <= 0)) {
      run.placeClock = ACTION_REPEAT;
      placeAt(cell.x, cell.y);
    }

    feedHeart(dt);
    stepParticles(dt);
    follow(0.16);
  }

  /* -------------------------------------------------------------- reset ---- */

  /** Rebuild the isle and clear every counter. The mode is the caller's business. */
  function reset() {
    world.generate();
    player.spawn(WORLD.centerX - 5);
    Object.assign(run, blankRun());
    particles.length = 0;
    centreCamera();
  }

  reset();

  return {
    world,
    player,
    run,
    camera,
    particles,
    fx,
    reset,
    step,
    cellAt,
    digAt,
    placeAt,
    follow,
    focusTitle,
    centreCamera,
    say,
    chips,
    sparks,
    debris,
  };
}
