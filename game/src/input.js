// Role: collects keyboard and pointer state, and hands the simulation one frame's worth of controls at a time.
// Held inputs are movement and the two mouse buttons; anything that must fire exactly once (confirm, pause,
// restart, mute) is latched into a bit field that the loop drains. The pointer's position is tracked in the
// canvas's internal coordinates, not screen pixels.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

/** Codes that scroll the page by default and must not. */
const QUIET = new Set(['Space']);

/** Keys whose browser scroll we suppress: the arrows and the space bar. */
function suppressScroll(code) {
  return code.startsWith('Arrow') || QUIET.has(code);
}

export function createInput(canvas, view) {
  const held = new Set();
  const mouse = { x: view.width / 2, y: view.height / 2 };
  /** Button state as the simulation sees it: true while held. */
  const button = { dig: false, place: false };
  /** Buttons pressed since the last drain, so the first frame of a hold acts immediately. */
  const fresh = { dig: false, place: false };
  /** One-shot actions still waiting to be read. */
  let latched = 0;
  /** A digit key chooses a hotbar slot; -1 means "no choice this frame". */
  let chosenSlot = -1;
  /** Wheel notches since the last drain, as a signed count. */
  let wheelSteps = 0;

  function pressAction(event) {
    if (event.repeat) return;
    switch (event.code) {
      case 'Space':
      case 'Enter':
      case 'NumpadEnter':
        latched |= ACTION_CONFIRM;
        break;
      case 'KeyP':
      case 'Escape':
        latched |= ACTION_PAUSE;
        break;
      case 'KeyR':
        latched |= ACTION_RESTART;
        break;
      case 'KeyM':
        latched |= ACTION_MUTE;
        break;
      default:
        break;
    }
  }

  window.addEventListener('keydown', (event) => {
    pressAction(event);
    if (/^Digit[1-4]$/.test(event.code)) chosenSlot = Number(event.code.slice(5)) - 1;
    held.add(event.code);
    if (suppressScroll(event.code)) event.preventDefault();
  });

  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });

  // Losing focus mid-stride must not leave a key or a button stuck down.
  window.addEventListener('blur', () => {
    held.clear();
    button.dig = false;
    button.place = false;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  canvas.addEventListener('pointermove', (event) => {
    const box = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - box.left) / box.width) * view.width;
    mouse.y = ((event.clientY - box.top) / box.height) * view.height;
  });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button === 0) {
      button.dig = true;
      fresh.dig = true;
    } else if (event.button === 2) {
      button.place = true;
      fresh.place = true;
    }
    // Any press also advances the title, win and lost cards.
    latched |= ACTION_CONFIRM;
  });

  canvas.addEventListener('pointerup', (event) => {
    if (event.button === 0) button.dig = false;
    if (event.button === 2) button.place = false;
  });

  canvas.addEventListener(
    'wheel',
    (event) => {
      wheelSteps += event.deltaY > 0 ? 1 : -1;
      event.preventDefault();
    },
    { passive: false },
  );

  return {
    mouse,
    /** -1, 0 or 1: the horizontal intent of the held keys. */
    move() {
      const left = held.has('KeyA') || held.has('ArrowLeft');
      const right = held.has('KeyD') || held.has('ArrowRight');
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    /** Whether a jump key is down. */
    jump() {
      return held.has('KeyW') || held.has('ArrowUp') || held.has('Space');
    },
    /** Drain the digit and wheel picks into one slot request. */
    takeSlot() {
      const request = { index: chosenSlot, delta: wheelSteps };
      chosenSlot = -1;
      wheelSteps = 0;
      return request;
    },
    /** Drain the pointer: held buttons, plus whether each was newly pressed. */
    takeClicks() {
      const clicks = {
        dig: button.dig,
        place: button.place,
        digStart: fresh.dig,
        placeStart: fresh.place,
      };
      fresh.dig = false;
      fresh.place = false;
      return clicks;
    },
    /** Drain the latched one-shot actions as a bit field. */
    takeActions() {
      const drained = latched;
      latched = 0;
      return drained;
    },
  };
}
