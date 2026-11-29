// Role: boots the page — either the live game loop or a staged screenshot scene — and connects sound to events.
// The loop reads input once per animation frame, advances the isle in fixed 1/60 s steps, then paints. A URL
// of ?seed=N pins the isle; ?shot=cover|title|mine|bridge&seed=N stages a screenshot scene, paints it twice
// and sets window.__shotReady instead of starting the loop.
import { BEST_KEY, STEP, VIEW } from './config.js';
import { createAudio } from './audio.js';
import { createGame, MODE_LOST, MODE_PAUSED, MODE_PLAY, MODE_TITLE, MODE_WON } from './game.js';
import { createHud } from './hud.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

/** Longest real-time gap a single frame may contribute, so a background tab cannot fast-forward the isle. */
const MAX_FRAME = 0.25;

/* ---------------------------------------------------------------- setup ---- */

const query = new URLSearchParams(window.location.search);
const shotName = query.get('shot');
const seedArg = Number.parseInt(query.get('seed') ?? '', 10);
const seed = Number.isInteger(seedArg) ? seedArg : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const game = createGame(seed);
const renderer = createRenderer(canvas);
const hud = createHud(canvas);
const overlay = (state, best, time) => hud.draw(state, best, time);
const audio = createAudio();

/** Point the game's silent effect hooks at the synthesised cues. */
function wireSound() {
  game.fx.dig = () => audio.dig();
  game.fx.place = () => audio.place();
  game.fx.rejected = () => audio.rejected();
  game.fx.shard = () => audio.shard();
  game.fx.deliver = (count) => audio.deliver(count);
  game.fx.warn = () => audio.warn();
  game.fx.crumble = () => audio.crumble();
  game.fx.win = () => audio.win();
  game.fx.fall = () => audio.fall();
}

wireSound();

// Browsers only allow audio after a gesture, so the first key or click unlocks it.
window.addEventListener('keydown', () => audio.unlock());
window.addEventListener('pointerdown', () => audio.unlock());

/* ------------------------------------------------------------ best time ---- */

function loadBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function storeBest(seconds) {
  try {
    window.localStorage.setItem(BEST_KEY, String(seconds));
  } catch {
    // Storage can be unavailable; the best run then lasts only for this visit.
  }
}

/* -------------------------------------------------------- staged capture --- */

/** Stage one screenshot scene, paint it twice, and flag it ready. No simulation runs afterwards. */
function captureScene(name) {
  const staged = stageShot(name, game);
  const mouse = staged.mouse ?? { x: VIEW.width / 2, y: VIEW.height / 2 };
  let passes = 0;

  const paint = () => {
    renderer.draw(game, mouse, staged.best ?? 0, overlay);
    passes += 1;
    if (passes < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };

  requestAnimationFrame(paint);
}

/* ------------------------------------------------------------ game loop ---- */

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
  function advance() {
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

  /** Handle the one-shot menu actions for this frame. */
  function menu(actions, mode) {
    if (actions & ACTION_MUTE) audio.toggle();
    if (actions & ACTION_RESTART && mode !== MODE_TITLE) startRun();
    if (actions & ACTION_CONFIRM && (mode === MODE_TITLE || mode === MODE_WON || mode === MODE_LOST)) {
      startRun();
    } else if (actions & ACTION_PAUSE && mode === MODE_PLAY) {
      game.run.mode = MODE_PAUSED;
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && mode === MODE_PAUSED) {
      game.run.mode = MODE_PLAY;
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);

    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;

    const mode = game.run.mode;
    menu(input.takeActions(), mode);

    while (accumulator >= STEP) {
      advance();
      accumulator -= STEP;
    }

    if (game.run.mode === MODE_TITLE) game.focusTitle(0.05);
    renderer.draw(game, input.mouse, best, overlay);
  }

  // A hidden tab pauses the isle rather than letting the walker fall unobserved.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.run.mode === MODE_PLAY) game.run.mode = MODE_PAUSED;
  });

  game.run.mode = MODE_TITLE;
  game.focusTitle(1);
  requestAnimationFrame(frame);
}

/* ---------------------------------------------------------------- start ---- */

if (shotName) captureScene(shotName);
else runLoop();
