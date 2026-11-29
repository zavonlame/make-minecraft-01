// Role: boots the page, selects the game loop or a staged screenshot scene, and wires sound to game events.
// Boot and the one loop: input is read every frame, the isle advances in fixed 1/60 s steps and the
// renderer paints what is there. Title, play, paused, won and lost.
//
// ?seed=N fixes the isle. ?shot=cover|title|mine|bridge (with &seed=N) stages that scene instead of
// running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP, VIEW } from './config.js';
import { createAudio } from './audio.js';
import { createGame, MODE_LOST, MODE_PAUSED, MODE_PLAY, MODE_TITLE, MODE_WON } from './game.js';
import { createHud } from './hud.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const game = createGame(seed);
const renderer = createRenderer(canvas);
const hud = createHud(canvas);
const overlay = (state, best, time) => hud.draw(state, best, time);
const audio = createAudio();

game.fx.dig = () => audio.dig();
game.fx.place = () => audio.place();
game.fx.rejected = () => audio.rejected();
game.fx.shard = () => audio.shard();
game.fx.deliver = (count) => audio.deliver(count);
game.fx.warn = () => audio.warn();
game.fx.crumble = () => audio.crumble();
game.fx.win = () => audio.win();
game.fx.fall = () => audio.fall();

window.addEventListener('keydown', () => audio.unlock());
window.addEventListener('pointerdown', () => audio.unlock());

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function runShot(name) {
  const staged = stageShot(name, game);
  const mouse = staged.mouse ?? { x: VIEW.width / 2, y: VIEW.height / 2 };
  let painted = 0;
  function paint() {
    renderer.draw(game, mouse, staged.best ?? 0, overlay, 18.5);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, VIEW);
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  function keepBest() {
    if (game.run.mode === MODE_WON && (best === 0 || game.run.time < best)) {
      best = Math.floor(game.run.time);
      try {
        window.localStorage.setItem(BEST_KEY, String(best));
      } catch {
        // Storage can be off: the best run then lasts this visit only.
      }
    }
  }

  function startRun() {
    game.reset();
    game.run.mode = MODE_PLAY;
    game.say('Mine the sunshards — build out to the ones hanging over the sky', 3.4);
    input.takeClicks();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    const mode = game.run.mode;

    if (actions & ACTION_MUTE) audio.toggle();
    if (actions & ACTION_RESTART && mode !== MODE_TITLE) startRun();
    if (actions & ACTION_CONFIRM && (mode === MODE_TITLE || mode === MODE_WON || mode === MODE_LOST)) startRun();
    else if (actions & ACTION_PAUSE && mode === MODE_PLAY) game.run.mode = MODE_PAUSED;
    else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && mode === MODE_PAUSED) game.run.mode = MODE_PLAY;

    while (accumulator >= STEP) {
      const clicks = input.takeClicks();
      const before = game.run.mode;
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
      if (before === MODE_PLAY && game.run.mode !== MODE_PLAY && game.run.mode !== MODE_PAUSED) keepBest();
      accumulator -= STEP;
    }

    if (game.run.mode === MODE_TITLE) game.focusTitle(0.05);
    renderer.draw(game, input.mouse, best, overlay);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.run.mode === MODE_PLAY) game.run.mode = MODE_PAUSED;
  });

  game.run.mode = MODE_TITLE;
  game.focusTitle(1);
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
