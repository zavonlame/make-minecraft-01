// Role: collects keyboard and pointer state, and hands the simulation one frame's worth of controls at a time.
// Held inputs drive movement and the two mouse buttons; anything that must fire exactly once (confirm, pause,
// restart, mute) is latched into a bit field the loop drains. The pointer is tracked in the canvas's internal
// coordinates, so a stretched canvas still aims where the player is looking.
//
// Module boundary: the DOM event listeners live here and nowhere else. Other modules receive plain values and
// never see a KeyboardEvent or a PointerEvent. Queued one-shot actions are called `pendingActions` rather
// than a bare `latched`, so a reader can distinguish a queue from the held state beside it.
//
// Pass 2b gives the identifiers their full names — `keysDown`, `justPressed`, `requestedSlotIndex`,
// `slotDeltaSteps`, `menuStepDelta` — and adds the volume key (V) as a one-shot action beside pause and mute.

/** A press that means "yes": Enter, Space, or any click on the canvas. */
export const ACTION_CONFIRM = 1;
/** A request to pause or resume (P or Esc). */
export const ACTION_PAUSE = 2;
/** A request to restart the isle (R). */
export const ACTION_RESTART = 4;
/** A request to flip the mute state (M). */
export const ACTION_MUTE = 8;
/** A request to step the master volume (V). */
export const ACTION_VOLUME = 16;

/** Keys whose default browser behaviour (scrolling, quick-find) the game must suppress. */
const SUPPRESSED_KEY_CODES = new Set(['Space', 'Slash', 'Quote']);

/** Whether a key would scroll or otherwise surprise the player if left alone. */
function shouldSuppress(code) {
  return code.startsWith('Arrow') || SUPPRESSED_KEY_CODES.has(code);
}

/**
 * Attach the input listeners and return a frame-oriented view of them.
 * @param {HTMLCanvasElement} canvas the element the pointer is captured on.
 * @param {{width: number, height: number}} view the internal drawing size.
 * @returns {object} `mouse`, plus the drains the loop calls each frame and the current move/jump state.
 */
export function createInput(canvas, view) {
  /** Every key currently down, by KeyboardEvent.code. */
  const keysDown = new Set();

  /** The pointer's position in internal canvas coordinates. */
  const mouse = { x: view.width / 2, y: view.height / 2 };

  /** Button state as the simulation sees it: true for as long as the button is held. */
  const button = { dig: false, place: false };

  /** Buttons pressed since the last drain, so the first frame of a hold acts immediately. */
  const justPressed = { dig: false, place: false };

  /** One-shot actions still waiting to be read, as ACTION_* bits. */
  let pendingActions = 0;

  /** A digit key chooses a hotbar slot; -1 means "no choice this frame". */
  let requestedSlotIndex = -1;

  /** Wheel notches (or Q/E presses) since the last drain, as a signed count. */
  let slotDeltaSteps = 0;

  /** Pause-menu movement pressed since the last drain: -1 up, 1 down, 0 none. */
  let menuStepDelta = 0;

  /** Whether the pointer is currently over the canvas; the aim reticle hides when it is not. */
  let pointerInside = false;

  /** Latch the one-shot action a key stands for, ignoring auto-repeat. */
  function pressAction(event) {
    if (event.repeat) return;
    switch (event.code) {
      case 'Space':
      case 'Enter':
      case 'NumpadEnter':
        pendingActions |= ACTION_CONFIRM;
        break;
      case 'KeyP':
      case 'Escape':
        pendingActions |= ACTION_PAUSE;
        break;
      case 'KeyR':
        pendingActions |= ACTION_RESTART;
        break;
      case 'KeyM':
        pendingActions |= ACTION_MUTE;
        break;
      case 'KeyV':
        pendingActions |= ACTION_VOLUME;
        break;
      default:
        break;
    }
  }

  /**
   * Forget every held key and button, plus any queued one-shot pick or menu step, without forgetting what
   * the player is aiming at. Used on blur and pointercancel so a lost window cannot leave stale intent.
   */
  function releaseEverything() {
    keysDown.clear();
    button.dig = false;
    button.place = false;
    justPressed.dig = false;
    justPressed.place = false;
    requestedSlotIndex = -1;
    slotDeltaSteps = 0;
    menuStepDelta = 0;
  }

  window.addEventListener('keydown', (event) => {
    pressAction(event);
    if (/^Digit[1-4]$/.test(event.code)) requestedSlotIndex = Number(event.code.slice(5)) - 1;
    // Menu movement is edge-triggered like the actions, so a held key does not race down the pause list.
    if (!event.repeat) {
      if (event.code === 'KeyW' || event.code === 'ArrowUp') menuStepDelta = Math.max(-1, menuStepDelta - 1);
      else if (event.code === 'KeyS' || event.code === 'ArrowDown') menuStepDelta = Math.min(1, menuStepDelta + 1);
      // Q and E step the hotbar without reaching for the number row; they feed the same signed delta as
      // a wheel notch, so the game needs no separate path for them.
      else if (event.code === 'KeyQ') slotDeltaSteps -= 1;
      else if (event.code === 'KeyE') slotDeltaSteps += 1;
    }
    keysDown.add(event.code);
    if (shouldSuppress(event.code)) event.preventDefault();
  });

  window.addEventListener('keyup', (event) => {
    keysDown.delete(event.code);
  });

  // Losing focus mid-stride must not leave a key or a button stuck down, and a queued menu action from
  // another window should not fire when the player comes back.
  window.addEventListener('blur', () => {
    releaseEverything();
    pendingActions = 0;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  /** Convert a client-space point into the canvas's internal coordinates. */
  function trackPointer(event) {
    const box = canvas.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    mouse.x = ((event.clientX - box.left) / box.width) * view.width;
    mouse.y = ((event.clientY - box.top) / box.height) * view.height;
  }

  canvas.addEventListener('pointerenter', (event) => {
    pointerInside = true;
    trackPointer(event);
  });

  canvas.addEventListener('pointerleave', () => {
    pointerInside = false;
  });

  canvas.addEventListener('pointermove', (event) => {
    pointerInside = true;
    trackPointer(event);
  });

  canvas.addEventListener('pointerdown', (event) => {
    trackPointer(event);
    // Capture the pointer, so a drag that slips past the canvas edge keeps aiming at the isle.
    if (canvas.setPointerCapture && Number.isInteger(event.pointerId)) {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Capture is best-effort; the window-level pointerup still ends the hold.
      }
    }
    if (event.button === 0) {
      button.dig = true;
      justPressed.dig = true;
    } else if (event.button === 2) {
      button.place = true;
      justPressed.place = true;
    }
    // Any press also advances the title, win and lost cards.
    pendingActions |= ACTION_CONFIRM;
  });

  /** A release anywhere ends the hold, even if it happens outside the canvas. */
  function endPress(event) {
    if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (event.button === 0) button.dig = false;
    if (event.button === 2) button.place = false;
  }

  canvas.addEventListener('pointerup', endPress);
  window.addEventListener('pointerup', endPress);
  window.addEventListener('pointercancel', releaseEverything);

  canvas.addEventListener(
    'wheel',
    (event) => {
      slotDeltaSteps += event.deltaY > 0 ? 1 : -1;
      event.preventDefault();
    },
    { passive: false },
  );

  return {
    mouse,
    /** Whether the aim reticle should be drawn at all. */
    pointerInside: () => pointerInside,
    /** -1, 0 or 1: the horizontal intent of the held keys. Left wins a tie, as it feels least surprising. */
    move() {
      const left = keysDown.has('KeyA') || keysDown.has('ArrowLeft');
      const right = keysDown.has('KeyD') || keysDown.has('ArrowRight');
      if (left === right) return 0;
      return right ? 1 : -1;
    },
    /** Whether a jump key is down. */
    jump() {
      return keysDown.has('KeyW') || keysDown.has('ArrowUp') || keysDown.has('Space');
    },
    /** Drain the digit and wheel picks into one slot request. */
    takeSlot() {
      const request = { index: requestedSlotIndex, delta: slotDeltaSteps };
      requestedSlotIndex = -1;
      slotDeltaSteps = 0;
      return request;
    },
    /** Drain the pointer: held buttons, plus whether each was newly pressed. */
    takeClicks() {
      const clicks = {
        dig: button.dig,
        place: button.place,
        digStart: justPressed.dig,
        placeStart: justPressed.place,
      };
      justPressed.dig = false;
      justPressed.place = false;
      return clicks;
    },
    /** Drain the pending one-shot actions as a bit field. */
    takeActions() {
      const drained = pendingActions;
      pendingActions = 0;
      return drained;
    },
    /**
     * Drain pause-menu movement since the last call: -1 for up, 1 for down, 0 for no movement.
     * @returns {number} one step, so a menu row can only move once per press.
     */
    takeMenu() {
      const step = menuStepDelta;
      menuStepDelta = 0;
      return step;
    },
  };
}
