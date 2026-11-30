// Role: one playthrough of Skyfall Isle — the isle, the walker, the shards, the crumble, and win/lose.
// A step advances, in order: the run clock and screen effects, the walker's body, the crumble clock, the
// dig or build the pointer asked for, the heart's feeding, the particles, and the camera. The module owns
// no drawing and no audio; `fx` is a set of hooks the page swaps for real sounds, and `run.mark` is the
// one-step highlight the renderer paints over whatever was just dug, built or struck.
//
// Module boundary: this is the only file that changes the run. Input is handed in as plain values, output
// is the `run` object, the particle list and `fx` calls; nothing here touches the DOM, canvas or AudioContext.
//
// Pass 2b keeps a session record (wins, losses and the current win streak) beside the per-run state, so a
// clean restart clears the isle without forgetting how the session is going. It also sets a short `nearMiss`
// flag when the walker is within two columns of a drop, and springs the one-use cloudglass net when a fall
// crosses its row.
import {
  ACTION_REPEAT,
  AIR,
  BLOCKS,
  CORE,
  CRUMBLE,
  FEED,
  HOTBAR,
  MINE,
  PARTICLE_CAP,
  PLAYER,
  SHARD,
  SHARDS_TO_WIN,
  START_CARRIED,
  TILE,
  VIEW,
  WORLD,
} from './config.js';
import { createPlayer } from './player.js';
import { createRandom, deriveSeed } from './random.js';
import { createWorld } from './world.js';

export const MODE_TITLE = 'title';
export const MODE_PLAY = 'play';
export const MODE_PAUSED = 'paused';
export const MODE_WON = 'won';
export const MODE_LOST = 'lost';

/** The pause menu's rows, in order. `run.pauseIndex` names the selected one. */
export const PAUSE_OPTIONS = ['Resume', 'Restart isle', 'Toggle sound'];

/** What choosing a pause row means to the page; `null` means nothing happened. */
const PAUSE_ACTIONS = ['resume', 'restart', 'mute'];

/** How long the highlight over the last dig, build or pick stays on screen. */
export const MARK_LIFE = 0.24;
/** A landing faster than this throws dust and a thud; gentler steps stay quiet. */
const HARD_LANDING = 9;
/** How often the same warning may repeat, in seconds. */
const WARN_COOLDOWN = 1.6;

/** The fresh-run counters, kept in one place so reset() cannot forget one. */
function blankRun() {
  return {
    time: 0,
    carried: 0,
    delivered: 0,
    slot: 0,
    /** Golden puffstone seams mined, and the bonus they paid into the run's tally. */
    gold: 0,
    bonus: 0,
    /** Selected row of the pause menu. */
    pauseIndex: 0,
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
    warnClock: 0,
    lostReason: '',
    /** How far the held dig has charged, 0..1, and the cell it is cracking. */
    charge: 0,
    chargeCell: { x: -1, y: -1 },
    /** The cell the player last acted on, and how long the highlight has left. */
    mark: { x: -1, y: -1, t: 0, kind: '' },
    /** Seconds a near-miss edge warning stays lit; 0 means the walker is safely inland. */
    nearMiss: 0,
    /** Whether this run's one cloudglass net tile has already saved the walker. */
    netUsed: false,
    /** Cooldown before the low "crumbling fast" cue may sound again. */
    dangerClock: 0,
    /** The win streak carried into this run, for the HUD and the end cards. */
    streak: 0,
  };
}

/**
 * Build one run: the isle, the walker, the particle list and the page-facing `fx` hooks.
 * @param {number} seed the 32-bit seed every generated isle is rebuilt from.
 * @returns {object} the world, player, camera, particles, run state and the step/reset entry points.
 */
export function createGame(seed) {
  const isleSeed = seed >>> 0;
  const world = createWorld(createRandom(isleSeed), createRandom(deriveSeed(isleSeed, 2)));
  const player = createPlayer(world);
  const camera = { x: 0, y: 0 };
  const particles = [];
  const run = { mode: MODE_TITLE, seed: isleSeed, ...blankRun() };
  /**
   * Session records outlive reset(): a restart is a new isle, not a new session. The streak counts
   * consecutive wins and resets on a fall; `bestStreak` and `wins` are kept for the end cards.
   */
  const session = { wins: 0, losses: 0, streak: 0, bestStreak: 0 };

  /** Silent hooks; the page replaces these with the audio engine's cues. */
  const fx = {
    dig() {},
    place() {},
    rejected() {},
    gold() {},
    shard() {},
    deliver() {},
    warn() {},
    danger() {},
    rumble() {},
    crumble() {},
    land() {},
    win() {},
    fall() {},
    lose() {},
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

  /** Ease the view toward the walker by `rate`; the vertical lift keeps the landing spot in view. */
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

  /** Whether a grounded walker is within two columns of a drop deep enough to matter. */
  function nearDropEdge() {
    const body = player.body;
    if (!body.onGround) return false;
    const column = Math.floor(body.x + PLAYER.width / 2);
    const feetRow = Math.floor(body.y + PLAYER.height - 0.01);
    for (let dx = -2; dx <= 2; dx += 1) {
      let supported = false;
      for (let dy = 0; dy < 5 && !supported; dy += 1) {
        supported = world.solid(column + dx, feetRow + dy);
      }
      if (!supported) return true;
    }
    return false;
  }

  /** A small ring of dust where the walker meets the ground. */
  function dust(x, y, count) {
    for (let i = 0; i < count && particles.length < PARTICLE_CAP; i += 1) {
      const dir = i % 2 ? 1 : -1;
      particles.push({
        kind: 'chip',
        x: x + 0.5,
        y: y + 1.55,
        vx: dir * (0.6 + Math.random() * 1.6),
        vy: -0.4 - Math.random() * 0.9,
        life: 0.28 + Math.random() * 0.2,
        max: 0.5,
        size: 2 + Math.floor(Math.random() * 3),
        color: '#e7d9ff',
        rot: 0,
        spin: (Math.random() - 0.5) * 5,
        gravity: 6,
      });
    }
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

  /** Highlight a cell for a step or two, so a dig, build or strike reads instantly. */
  function mark(x, y, kind) {
    run.mark.x = x;
    run.mark.y = y;
    run.mark.kind = kind;
    run.mark.t = MARK_LIFE;
  }

  /** Register whatever a fall or a crumble cut loose, with debris and a shake. */
  function applyFallen(fallen) {
    run.fallen += fallen.length;
    for (const cell of fallen) debris(cell.x, cell.y, cell.id);
    if (fallen.length >= 6) run.shake = Math.max(run.shake, 0.6);
  }

  /** Turn one crumble event batch into sparks, chips, sound and shake. */
  function applyCrumble(events) {
    if (events.cracked.length) {
      for (const cell of events.cracked) sparks(cell.x + 0.5, cell.y + 0.5, '#ff7fa8', 6, 1.4);
      if (run.warnClock <= 0) {
        run.warnClock = WARN_COOLDOWN;
        fx.warn();
        say('The isle cracks — it is giving way', 1.8);
      }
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
      if (world.get(x, y) === CORE) {
        mark(x, y, 'refused');
        say('The heart will not yield', 1.5);
      }
      return false;
    }

    run.dug += 1;
    run.shake = Math.max(run.shake, 0.22);
    player.startSwing();
    mark(x, y, 'dig');

    const bonus = BLOCKS[result.id]?.bonus ?? 0;
    if (bonus > 0) {
      run.gold += 1;
      run.bonus += bonus;
      sparks(x + 0.5, y + 0.5, '#ffe6a0', 10, 2.4);
      fx.gold();
      say(`Golden puffstone — +${bonus} bonus`, 2);
    }

    if (result.id === SHARD) {
      run.carried += 1;
      chips(x, y, result.id, 8);
      sparks(x + 0.5, y + 0.5, '#fff0b8', 18, 4);
      fx.shard(run.carried);
      const left = world.state.shards.length;
      say(
        left > 0
          ? `Sunshard taken — ${left} still out there (${run.delivered}/${SHARDS_TO_WIN} fed)`
          : `The last sunshard — carry it home (${run.delivered}/${SHARDS_TO_WIN} fed)`,
        3,
      );
    } else {
      run.carriedBlocks[result.id] = (run.carriedBlocks[result.id] ?? 0) + 1;
      chips(x, y, result.id, 5);
      fx.dig();
    }

    if (result.fallen && result.fallen.length) {
      applyFallen(result.fallen);
      if (result.fallen.length >= 4) say('That block was holding others — they fell with it', 2.2);
    }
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
      mark(x, y, 'refused');
      fx.rejected();
      say('Nothing holds it — it would drop into the sky', 1.8);
      return false;
    }

    run.carriedBlocks[id] -= 1;
    run.placed += 1;
    mark(x, y, 'place');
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
    if (Math.hypot(dx, dy) > FEED.range) {
      run.depositClock = 0;
      return;
    }

    run.depositClock += dt;
    if (run.depositClock < FEED.interval) return;
    run.depositClock = 0;

    run.carried -= 1;
    run.delivered += 1;
    fx.deliver(run.delivered);
    sparks(world.corePoint.x, world.corePoint.y, '#ffe9a8', 26, 5);
    // A short-lived label rising off the heart, so the delivery is legible even off to the side of the
    // screen: the shard is not just gone, it was counted.
    if (particles.length >= PARTICLE_CAP) particles.shift();
    particles.push({
      kind: 'text',
      x: world.corePoint.x + 0.7,
      y: world.corePoint.y - 0.9,
      vx: 0.5,
      vy: -1.4,
      life: 1.5,
      max: 1.5,
      size: 18,
      color: '#ffe9a8',
      label: '+1 shard',
      rot: 0,
      spin: 0,
      gravity: 0,
    });
    run.shake = Math.max(run.shake, 0.35);

    if (run.delivered >= SHARDS_TO_WIN) {
      run.mode = MODE_WON;
      run.message = '';
      run.messageTime = 0;
      session.wins += 1;
      session.streak += 1;
      session.bestStreak = Math.max(session.bestStreak, session.streak);
      run.streak = Math.min(99, session.streak);
      fx.win();
      return;
    }

    // The heart takes the shard, then the isle answers: a low rumble and a ring of edge blocks marked
    // cracking, which the crumble clock takes cascadeDelay later. Each delivery marks a wider ring.
    fx.rumble();
    const ring = Math.min(CRUMBLE.maxBurst, CRUMBLE.burst + run.delivered);
    applyCrumble(world.warnRing(ring));
    run.shake = Math.max(run.shake, 0.6);
    say(`Shard ${run.delivered} of ${SHARDS_TO_WIN} — the rim is cracking`, CRUMBLE.cascadeDelay + 0.8);
  }

  /** The walker is below the isle: the run is over. */
  function skyfall() {
    run.mode = MODE_LOST;
    run.lostReason = run.carried > 0 ? 'The sky took you and your shard' : 'You fell into the Skyfall';
    run.shake = 0;
    run.charge = 0;
    session.losses += 1;
    session.streak = 0;
    run.streak = 0;
    fx.fall();
    fx.lose();
  }

  /**
   * The one-use safety net. A falling body that crosses the net row over a live tile is hauled back to the
   * isle beside the heart and the tile breaks, so the same mistake cannot be caught twice.
   */
  function tryNetCatch(previousFeet) {
    const body = player.body;
    if (run.netUsed || body.vy <= 0) return false;
    if (previousFeet > world.netRow || body.y + PLAYER.height < world.netRow) return false;
    const firstX = Math.floor(body.x);
    const lastX = Math.floor(body.x + PLAYER.width - 1e-4);
    const hitX = world.netUnder(firstX, lastX);
    if (hitX < 0) return false;

    world.breakNet(hitX);
    run.netUsed = true;
    sparks(hitX + 0.5, world.netRow + 0.4, '#cde9f7', 20, 3.4);
    player.spawn(WORLD.centerX - 5);
    run.shake = Math.max(run.shake, 0.5);
    say('The cloudglass net catches you — once', 3);
    fx.land();
    return true;
  }

  /**
   * A held dig winds up before it bites: the target cracks in stages, one clearly per MINE.charge, and a
   * fresh press always starts a fresh charge. Air and refused targets are handled at the press so a click
   * never looks ignored.
   */
  function mineAt(cell, controls, dt) {
    const id = world.get(cell.x, cell.y);
    const inReach = player.reaches(cell.x, cell.y);

    if (!controls.dig) {
      run.charge = Math.max(0, run.charge - dt * 5);
      if (run.charge <= 0) run.chargeCell = { x: -1, y: -1 };
      return;
    }

    // A click on the heart, or out of reach, gets its refusal straight away, not after a wind-up.
    if (controls.digStart && (id === CORE || !inReach)) {
      digAt(cell.x, cell.y);
      return;
    }
    if (id === AIR || id === CORE || !inReach) {
      run.charge = 0;
      run.chargeCell = { x: -1, y: -1 };
      return;
    }

    const sameCell = run.chargeCell.x === cell.x && run.chargeCell.y === cell.y;
    if (controls.digStart || !sameCell) {
      run.charge = 0;
      run.chargeCell = { x: cell.x, y: cell.y };
      player.startSwing();
    }

    run.charge = Math.min(1, run.charge + dt / MINE.charge);
    if (run.charge < 1 || run.digClock > 0) return;

    run.digClock = ACTION_REPEAT;
    if (digAt(cell.x, cell.y)) {
      // The next block under a held dig starts its own wind-up, so the stages stay readable.
      run.charge = 0;
      if (world.get(cell.x, cell.y) === AIR) run.chargeCell = { x: -1, y: -1 };
    }
  }

  /* --------------------------------------------------------------- step ---- */

  /**
   * Move the pause menu's highlight by `delta`, wrapping at both ends.
   * The menu only exists while the run is paused; the run itself is not advanced either way.
   */
  function shiftPause(delta) {
    run.pauseIndex = (run.pauseIndex + delta + PAUSE_OPTIONS.length) % PAUSE_OPTIONS.length;
  }

  /** Resolve the selected pause row into an action string the page can carry out, or null. */
  function choosePause() {
    return PAUSE_ACTIONS[run.pauseIndex] ?? null;
  }

  /** Advance one fixed step with the controls read for this frame. */
  function step(dt, controls) {
    if (run.mode === MODE_PAUSED) return;
    if (run.mode !== MODE_PLAY) {
      stepParticles(dt);
      return;
    }

    // Clock and screen effects decay even when nothing else happens.
    run.time += dt;
    run.shake = Math.max(0, run.shake - dt * 2.2);
    run.messageTime = Math.max(0, run.messageTime - dt);
    run.warnClock = Math.max(0, run.warnClock - dt);
    run.dangerClock = Math.max(0, run.dangerClock - dt);
    run.nearMiss = Math.max(0, run.nearMiss - dt);
    // Smooth the near-miss warning flash: decay from 0.45 to 0 over 0.45s rather than snapping.
    if (run.nearMiss > 0) {
      run.nearMiss = Math.max(0, run.nearMiss - dt * 1.0);
    }
    run.mark.t = Math.max(0, run.mark.t - dt);

    // Hotbar: a digit wins over the wheel when both arrived in one frame.
    if (controls.slot) {
      if (controls.slot.index >= 0) run.slot = controls.slot.index;
      else if (controls.slot.delta) {
        run.slot = (run.slot + controls.slot.delta + HOTBAR.length) % HOTBAR.length;
      }
    }

    const previousFeet = player.body.y + PLAYER.height;
    player.update(dt, controls.move, controls.jump);
    tryNetCatch(previousFeet);
    if (nearDropEdge()) run.nearMiss = Math.min(0.45, run.nearMiss + dt * 2.0);
    if (player.body.landed && player.body.dustPuffs > 0) {
      // The body reports how many puffs the landing deserves; soft steps get two, a long drop gets seven.
      dust(player.body.x + PLAYER.width / 2 - 0.5, player.body.y, player.body.dustPuffs);
      if (player.body.impact > HARD_LANDING) {
        run.shake = Math.max(run.shake, 0.16);
        fx.land();
      }
    }
    if (player.body.y > WORLD.voidY) {
      skyfall();
      return;
    }

    // The rim holds its breath for the opening seconds; the crumble clock only starts after that grace.
    if (run.time >= CRUMBLE.grace) {
      const interval = Math.max(CRUMBLE.fastest, CRUMBLE.first - CRUMBLE.perShard * run.delivered);
      if (interval <= CRUMBLE.dangerGap && run.dangerClock <= 0) {
        run.dangerClock = 5;
        fx.danger();
      }
      const crumble = world.crumbleTick(dt, interval);
      applyCrumble(crumble);
      if (crumble.removed.length >= 2) {
        run.shake = Math.max(run.shake, 0.7);
        say('The rim gives way — a ring of the isle falls into the sky', 2.4);
      }
    }

    run.digClock = Math.max(0, run.digClock - dt);
    run.placeClock = Math.max(0, run.placeClock - dt);
    const cell = cellAt(controls.mouse.x, controls.mouse.y);

    mineAt(cell, controls, dt);
    if (controls.place && (controls.placeStart || run.placeClock <= 0)) {
      run.placeClock = ACTION_REPEAT;
      placeAt(cell.x, cell.y);
    }

    feedHeart(dt);
    stepParticles(dt);
    follow(0.16);
  }

  /* -------------------------------------------------------------- reset ---- */

  /**
   * Rebuild the isle and clear every per-run field, including the net and the near-miss flash. The session
   * record (wins, losses, streak) deliberately survives, so a restart reads as the next attempt. The mode
   * remains the caller's business.
   */
  function reset() {
    // Fresh streams from the run seed: a restart rebuilds the same isle, not the next one in the stream.
    world.reseed(createRandom(isleSeed), createRandom(deriveSeed(isleSeed, 2)));
    world.generate();
    player.spawn(WORLD.centerX - 5);
    Object.assign(run, blankRun(), { seed: isleSeed, streak: 0 });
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
    session,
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
    shiftPause,
    choosePause,
    chips,
    sparks,
    debris,
    dust,
  };
}
