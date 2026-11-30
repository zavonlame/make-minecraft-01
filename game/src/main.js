// Role: boots the page — either the live game loop or a staged screenshot scene — and connects sound to events.
// The loop reads input once per animation frame, advances the isle in fixed 1/60 s steps, then paints. A URL
// of ?seed=N — or ?seed=anyword, which is hashed — pins the isle; ?shot=cover|title|mine|bridge&seed=N stages
// a screenshot scene, paints it twice and sets window.__shotReady instead of starting the loop.
//
// Module boundary: the only module that knows about the page. It creates the game, renderer, HUD, audio and
// input, and it alone decides when a run starts, pauses or keeps a best time; the game itself stays pure.
//
// Pass 2b names the loop's working parts in full (`MAX_FRAME_SECONDS`, `advanceSimulation`,
// `handleMenuActions`, `drawOverlay`), hides the boot message once a frame is real, and gives the volume key
// (V) a place beside mute. The simulation step is imported from config as `FIXED_STEP`, aliased to `STEP`.
import { BEST_KEY, FIXED_STEP as STEP, VIEW } from './config.js';
import { createAudio } from './audio.js';
import { createGame, MODE_LOST, MODE_PAUSED, MODE_PLAY, MODE_TITLE, MODE_WON } from './game.js';
import { createHud } from './hud.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, ACTION_VOLUME, createInput } from './input.js';
import { hashSeed } from './random.js';
import { createRenderer } from './render.js';
import { SHOT_SCENES, stageShot } from './shots.js';

/** Longest real-time gap a single frame may contribute, so a background tab cannot fast-forward the isle. */
const MAX_FRAME_SECONDS = 0.25;

/* ---------------------------------------------------------------- setup ---- */

const query = new URLSearchParams(window.location.search);
const shotName = query.get('shot');
if (shotName && !SHOT_SCENES.includes(shotName)) {
  console.warn(`skyfall-isle: unknown shot "${shotName}"; falling back to the cover. Known: ${SHOT_SCENES.join(', ')}`);
}

/**
 * ?seed= takes a number as typed or any word, which is hashed into the same 32-bit space; without one, a
 * fresh isle. Both paths are deterministic when the seed is given.
 * @param {string | null} text the raw query value.
 * @returns {number} a 32-bit seed.
 */
function seedFrom(text) {
  if (!text) return Math.floor(Math.random() * 4294967296);
  const trimmed = text.trim();
  if (/^-?\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10) >>> 0;
  return hashSeed(trimmed);
}

const seed = seedFrom(query.get('seed'));

const canvas = document.getElementById('game');
const howto = document.getElementById('howto');
const loading = document.getElementById('loading');
const game = createGame(seed);
const renderer = createRenderer(canvas);
const hud = createHud(canvas);
const drawOverlay = (state, best, time) => hud.draw(state, best, time);
const audio = createAudio();

/** Drop the boot message the first time a frame has actually been painted. */
function hideLoading() {
  if (loading) loading.hidden = true;
}

/** Point the game's silent effect hooks at the synthesised cues. Safe to call before audio is unlocked. */
function wireSound() {
  game.fx.dig = () => audio.dig();
  game.fx.place = () => audio.place();
  game.fx.rejected = () => audio.rejected();
  game.fx.gold = () => audio.gold();
  game.fx.shard = (count) => audio.shard(count);
  game.fx.deliver = (count) => audio.deliver(count);
  game.fx.warn = () => audio.warn();
  game.fx.danger = () => audio.danger();
  game.fx.rumble = () => audio.rumble();
  game.fx.crumble = () => audio.crumble();
  game.fx.land = () => audio.land();
  game.fx.win = () => audio.win();
  game.fx.fall = () => audio.fall();
  game.fx.lose = () => audio.lose();
}

wireSound();

// Browsers only allow audio after a gesture, so the first key or click unlocks it.
window.addEventListener('keydown', () => audio.unlock());
window.addEventListener('pointerdown', () => audio.unlock());

/* ------------------------------------------------------------ best time ---- */

/** Read the best completed run from localStorage, falling back to zero when storage refuses. */
function loadBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

/**
 * Persist a completed run's time.
 * @param {number} seconds the run length to remember.
 */
function storeBest(seconds) {
  try {
    window.localStorage.setItem(BEST_KEY, String(seconds));
  } catch {
    // Storage can be unavailable; the best run then lasts only for this visit.
  }
}

/* -------------------------------------------------------- staged capture --- */

/**
 * Stage one screenshot scene, paint it twice, and flag it ready. No simulation runs afterwards.
 * @param {string} name a scene name from shots.json; unknown names fall back to the cover.
 */
function captureScene(name) {
  const staged = stageShot(name, game);
  const mouse = staged.mouse ?? { x: VIEW.width / 2, y: VIEW.height / 2 };
  let passes = 0;

  const paint = () => {
    renderer.draw(game, mouse, staged.best ?? 0, drawOverlay);
    passes += 1;
    hideLoading();
    if (passes < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };

  requestAnimationFrame(paint);
}

/* ------------------------------------------------------------ game loop ---- */

/** Start the live loop: input, fixed steps, painting, and the mode transitions in between. */
function runLoop() {
  const input = createInput(canvas, VIEW);
  let best = loadBest();
  let accumulator = 0;
  let last = performance.now();

  /** Record a completed run when it beats the stored best. */
  function keepBest() {
    if (game.run.mode === MODE_WON && (best === 0 || game.run.time < best)) {
      best = Math.floor(game.run.time);
      storeBest(best);
    }
  }

  /** Fresh isle, play mode, and a hint to start with. */
  function startRun() {
    game.reset();
    game.run.mode = MODE_PLAY;
    game.say('Mine the sunshards — build out to the ones hanging over the sky', 3.4);
    input.takeClicks();
  }

  /** Drain one frame's controls into the simulation. */
  function advanceSimulation() {
    const clicks = input.takeClicks();
    const previous = game.run.mode;
    game.step(STEP, {
      move: input.move(),
      jump: input.jump(),
      slot: input.takeSlot(),
      dig: clicks.dig,
      place: clicks.place,
      digStart: clicks.digStart,
      placeStart: clicks.placeStart,
      mouse: input.mouse,
    });
    if (previous === MODE_PLAY && game.run.mode !== MODE_PLAY && game.run.mode !== MODE_PAUSED) keepBest();
  }

  /** Handle the one-shot menu actions for this frame, including the paused menu's rows. */
  function handleMenuActions(actions, mode) {
    if (actions & ACTION_MUTE) {
      // The confirmation plays before the mute lands, and a second one plays if the sound comes back.
      if (!audio.isMuted()) audio.chime(false);
      if (!audio.toggle()) audio.chime(true);
    }
    if (actions & ACTION_VOLUME) {
      const level = audio.cycleVolume();
      audio.chime(true);
      game.say(`Volume ${Math.round(level * 100)}%`, 1.4);
    }
    if (actions & ACTION_RESTART && mode !== MODE_TITLE) startRun();

    if (mode === MODE_PAUSED) {
      // While paused the run is frozen, so the menu is read from here rather than from the simulation.
      const step = input.takeMenu();
      if (step !== 0) game.shiftPause(step);
      if (actions & ACTION_PAUSE) {
        game.run.mode = MODE_PLAY;
        audio.resume();
      } else if (actions & ACTION_CONFIRM) {
        const choice = game.choosePause();
        if (choice === 'resume') {
          game.run.mode = MODE_PLAY;
          audio.resume();
        } else if (choice === 'restart') {
          startRun();
          audio.resume();
        } else if (choice === 'mute') {
          if (!audio.toggle()) audio.chime(true);
        }
      }
      return;
    }

    if (actions & ACTION_CONFIRM && (mode === MODE_TITLE || mode === MODE_WON || mode === MODE_LOST)) {
      startRun();
    } else if (actions & ACTION_PAUSE && mode === MODE_PLAY) {
      game.run.pauseIndex = 0;
      game.run.mode = MODE_PAUSED;
      audio.pause();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);

    accumulator += Math.min((now - last) / 1000, MAX_FRAME_SECONDS);
    last = now;

    const mode = game.run.mode;
    handleMenuActions(input.takeActions(), mode);

    while (accumulator >= STEP) {
      advanceSimulation();
      accumulator -= STEP;
    }

    if (game.run.mode === MODE_TITLE) game.focusTitle(0.05);

    // The page's how-to-play panel is part of the title screen only.
    if (howto) howto.hidden = game.run.mode !== MODE_TITLE;

    // With the pointer off the canvas there is nothing to aim at, so the reticle steps aside.
    renderer.draw(game, input.pointerInside() ? input.mouse : null, best, drawOverlay);
    hideLoading();
  }

  // A hidden tab or a lost window pauses the isle rather than letting the walker fall unobserved.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.run.mode === MODE_PLAY) {
      game.run.pauseIndex = 0;
      game.run.mode = MODE_PAUSED;
    }
  });
  window.addEventListener('blur', () => {
    if (game.run.mode === MODE_PLAY) {
      game.run.pauseIndex = 0;
      game.run.mode = MODE_PAUSED;
    }
  });

  game.run.mode = MODE_TITLE;
  game.focusTitle(1);
  requestAnimationFrame(frame);
}

/* ---------------------------------------------------------------- start ---- */

if (shotName) captureScene(shotName);
else runLoop();
