// Role: translates keyboard and mouse events into movement, digging, building and one-shot menu actions.
// Keyboard and mouse. Held keys run and jump; the mouse aims at a cell, its left button digs and its
// right places; 1 to 4 or the wheel pick a block. One-shot presses (start, pause, restart, mute) are
// queued as bit flags and taken once by the loop.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

export function createInput(canvas, view) {
  const held = new Set();
  const mouse = { x: view.width / 2, y: view.height / 2 };
  const down = { dig: false, place: false };
  const fresh = { dig: false, place: false };
  let actions = 0;
  let slotIndex = -1;
  let slotDelta = 0;

  window.addEventListener('keydown', (event) => {
    if (['Space', 'Enter', 'NumpadEnter'].includes(event.code) && !event.repeat) actions |= ACTION_CONFIRM;
    if (['KeyP', 'Escape'].includes(event.code) && !event.repeat) actions |= ACTION_PAUSE;
    if (event.code === 'KeyR' && !event.repeat) actions |= ACTION_RESTART;
    if (event.code === 'KeyM' && !event.repeat) actions |= ACTION_MUTE;
    if (/^Digit[1-4]$/.test(event.code)) slotIndex = Number(event.code.slice(5)) - 1;
    held.add(event.code);
    if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => {
    held.clear();
    down.dig = false;
    down.place = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('pointermove', (event) => {
    const box = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - box.left) / box.width) * view.width;
    mouse.y = ((event.clientY - box.top) / box.height) * view.height;
  });
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button === 0) {
      down.dig = true;
      fresh.dig = true;
    }
    if (event.button === 2) {
      down.place = true;
      fresh.place = true;
    }
    actions |= ACTION_CONFIRM;
  });
  canvas.addEventListener('pointerup', (event) => {
    if (event.button === 0) down.dig = false;
    if (event.button === 2) down.place = false;
  });
  canvas.addEventListener('wheel', (event) => {
    slotDelta += event.deltaY > 0 ? 1 : -1;
    event.preventDefault();
  }, { passive: false });

  return {
    mouse,
    move() {
      const left = held.has('KeyA') || held.has('ArrowLeft');
      const right = held.has('KeyD') || held.has('ArrowRight');
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    jump() {
      return held.has('KeyW') || held.has('ArrowUp') || held.has('Space');
    },
    takeSlot() {
      const taken = { index: slotIndex, delta: slotDelta };
      slotIndex = -1;
      slotDelta = 0;
      return taken;
    },
    takeClicks() {
      const clicks = { dig: down.dig, place: down.place, digStart: fresh.dig, placeStart: fresh.place };
      fresh.dig = false;
      fresh.place = false;
      return clicks;
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
