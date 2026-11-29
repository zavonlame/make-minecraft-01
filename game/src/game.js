// Role: runs a single playthrough — shard pickup and delivery, crumble events, particles, camera and win/lose states.
// The rules of a run: the isle, the walker, the sunshards it carries and the ones the heart has
// taken, the crumble's clock, and how a run ends (five shards delivered, or the walker in the void).
// One step advances the twist's cracks and falls, the body, the dig or place the mouse asked for, and
// the particles the eye reads it all by.
import { BLOCKS, CORE, CRUMBLE, HOTBAR, PLAYER, SHARD, SHARDS_TO_WIN, START_CARRIED, TILE, VIEW, WORLD } from './config.js';
import { createPlayer } from './player.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';

export const MODE_TITLE = 'title';
export const MODE_PLAY = 'play';
export const MODE_PAUSED = 'paused';
export const MODE_WON = 'won';
export const MODE_LOST = 'lost';

const DIG_EVERY = 0.15;
const DEPOSIT_EVERY = 0.4;
const DEPOSIT_RANGE = 3.6;
const MAX_PARTICLES = 320;

export function createGame(seed) {
  const world = createWorld(createRandom(seed), createRandom((seed ^ 0x9e3779b9) >>> 0));
  const player = createPlayer(world);
  const camera = { x: 0, y: 0 };
  const particles = [];
  const run = {
    mode: MODE_TITLE,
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
  /** Sound hooks: main swaps in the audio engine, the staged scenes leave the no-ops. */
  const fx = { dig() {}, place() {}, rejected() {}, shard() {}, deliver() {}, warn() {}, crumble() {}, win() {}, fall() {} };

  const clamp = (lo, hi, v) => Math.max(lo, Math.min(hi, v));

  function reset() {
    world.generate();
    player.spawn(WORLD.centerX - 5);
    Object.assign(run, {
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
    });
    particles.length = 0;
    centreCamera();
  }

  function say(text, seconds = 2.2) {
    run.message = text;
    run.messageTime = seconds;
  }

  function clampCamera() {
    camera.x = clamp(0, world.width * TILE - VIEW.width, camera.x);
    camera.y = clamp(0, world.height * TILE - VIEW.height, camera.y);
  }

  function centreCamera() {
    camera.x = world.corePoint.x * TILE - VIEW.width / 2;
    camera.y = (WORLD.centerY + 3) * TILE - VIEW.height / 2;
    clampCamera();
  }

  /** Ease the camera toward the walker. */
  function follow(rate) {
    const b = player.body;
    const tx = (b.x + PLAYER.width / 2) * TILE - VIEW.width / 2;
    const ty = (b.y + PLAYER.height / 2) * TILE - VIEW.height * 0.54;
    camera.x += (tx - camera.x) * rate;
    camera.y += (ty - camera.y) * rate;
    clampCamera();
  }

  /** Ease toward the wide title composition: the whole isle, its heart in the middle. */
  function focusTitle(rate) {
    const tx = world.corePoint.x * TILE - VIEW.width / 2;
    const ty = (WORLD.centerY + 3.5) * TILE - VIEW.height / 2;
    camera.x += (tx - camera.x) * rate;
    camera.y += (ty - camera.y) * rate;
    clampCamera();
  }

  function cellAt(px, py) {
    return { x: Math.floor((px + camera.x) / TILE), y: Math.floor((py + camera.y) / TILE) };
  }

  /** A cloud of chips of block `id`, thrown from the middle of its cell. */
  function chips(x, y, id, count) {
    const block = BLOCKS[id] || BLOCKS[2];
    for (let i = 0; i < count && particles.length < MAX_PARTICLES; i += 1) {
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

  /** Sparks of light at a point, for a shard or the heart. */
  function sparks(x, y, color, count, speed = 3) {
    for (let i = 0; i < count && particles.length < MAX_PARTICLES; i += 1) {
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

  /** A whole block coming loose and dropping into the sky, drawn as it tumbles. */
  function debris(x, y, id) {
    if (particles.length >= MAX_PARTICLES) particles.shift();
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

  function applyFallen(fallen) {
    run.fallen += fallen.length;
    for (const cell of fallen) debris(cell.x, cell.y, cell.id);
    if (fallen.length >= 6) run.shake = Math.max(run.shake, 0.6);
  }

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

  function deposit(dt) {
    if (run.carried <= 0) {
      run.depositClock = 0;
      return;
    }
    const b = player.body;
    const dx = b.x + PLAYER.width / 2 - world.corePoint.x;
    const dy = b.y + PLAYER.height / 2 - world.corePoint.y;
    if (Math.hypot(dx, dy) > DEPOSIT_RANGE) {
      run.depositClock = 0;
      return;
    }
    run.depositClock += dt;
    if (run.depositClock < DEPOSIT_EVERY) return;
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

  function fall() {
    run.mode = MODE_LOST;
    run.lostReason = 'You fell into the Skyfall';
    run.shake = 0;
    fx.fall();
  }

  /** Advance one step of play with the controls the frame read. */
  function step(dt, controls) {
    if (run.mode !== MODE_PLAY) {
      stepParticles(dt);
      return;
    }
    run.time += dt;
    run.shake = Math.max(0, run.shake - dt * 2.2);
    run.messageTime = Math.max(0, run.messageTime - dt);

    if (controls.slot) {
      if (controls.slot.index >= 0) run.slot = controls.slot.index;
      else if (controls.slot.delta) run.slot = (run.slot + controls.slot.delta + HOTBAR.length) % HOTBAR.length;
    }

    player.update(dt, controls.move, controls.jump);
    if (player.body.y > WORLD.voidY) {
      fall();
      return;
    }

    const interval = Math.max(CRUMBLE.fastest, CRUMBLE.first - CRUMBLE.perShard * run.delivered);
    applyCrumble(world.crumbleTick(dt, interval));

    run.digClock = Math.max(0, run.digClock - dt);
    run.placeClock = Math.max(0, run.placeClock - dt);
    const cell = cellAt(controls.mouse.x, controls.mouse.y);
    if (controls.dig && (controls.digStart || run.digClock <= 0)) {
      run.digClock = DIG_EVERY;
      digAt(cell.x, cell.y);
    }
    if (controls.place && (controls.placeStart || run.placeClock <= 0)) {
      run.placeClock = DIG_EVERY;
      placeAt(cell.x, cell.y);
    }

    deposit(dt);
    stepParticles(dt);
    follow(0.16);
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
