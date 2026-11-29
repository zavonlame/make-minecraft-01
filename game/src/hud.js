// Role: the canvas overlay — vitals and shard pips, clock, hotbar, toasts, and the title/pause/end cards.
// Everything is drawn in the renderer's fixed 1280x720 space, so the HUD lines up with the world beneath it.
import { BLOCKS, HOTBAR, SHARDS_TO_WIN } from './config.js';
import { MODE_LOST, MODE_PAUSED, MODE_PLAY, MODE_TITLE, MODE_WON } from './game.js';

const FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const FRAME_W = 1280;
const FRAME_H = 720;

/** 0:00-style clock text for a duration in seconds. */
export function formatTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = String(Math.floor(whole / 60)).padStart(2, '0');
  const rest = String(whole % 60).padStart(2, '0');
  return `${minutes}:${rest}`;
}

/** One run of text with the overlay's usual defaults. */
function write(g, value, x, y, style = {}) {
  const {
    size = 16,
    weight = 400,
    colour = '#fff6e6',
    align = 'left',
    letter = '0px',
    alpha = 1,
  } = style;
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = colour;
  g.font = `${weight} ${size}px ${FONT_STACK}`;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  if ('letterSpacing' in g) g.letterSpacing = letter;
  g.fillText(value, x, y);
  g.restore();
}

/** A translucent rounded plate with a faint warm border. */
function backdrop(g, x, y, w, h, radius = 14) {
  const r = Math.min(radius, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
  g.fillStyle = 'rgba(14,9,28,0.58)';
  g.fill();
  g.strokeStyle = 'rgba(255,214,166,0.22)';
  g.lineWidth = 1;
  g.stroke();
}

/** A tall diamond, the shard pip shape. */
function pip(g, x, y, r, fill, stroke) {
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r * 0.78, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r * 0.78, y);
  g.closePath();
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = 1.6;
    g.stroke();
  }
}

/* ------------------------------------------------------------ play HUD ---- */

/** Shard pips, isle integrity, clock, best run, toast, hotbar and the skyfall warning. */
function drawPlayHud(g, game, best, t) {
  const { run, world, player } = game;

  // Vitals plate.
  backdrop(g, 24, 20, 268, 104);
  write(g, 'SUNSHARDS', 44, 48, { size: 11, weight: 700, colour: '#ffd8a8', letter: '3px', alpha: 0.85 });
  for (let i = 0; i < SHARDS_TO_WIN; i += 1) {
    const fed = i < run.delivered;
    const inHand = !fed && i < run.delivered + run.carried;
    pip(
      g,
      52 + i * 30,
      76,
      11,
      fed ? '#ffd05e' : inHand ? 'rgba(255,236,180,0.35)' : 'rgba(255,255,255,0.06)',
      fed ? 'rgba(255,247,208,0.95)' : inHand ? 'rgba(255,225,170,0.9)' : 'rgba(255,225,180,0.35)',
    );
  }
  write(g, `${run.delivered}/${SHARDS_TO_WIN}`, 196, 82, { size: 15, weight: 700, colour: '#ffe9bc' });

  // Integrity bar.
  write(g, 'ISLE', 44, 108, { size: 11, weight: 700, colour: '#ffd8a8', letter: '3px', alpha: 0.85 });
  const integrity = world.integrity();
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.fillRect(84, 100, 150, 8);
  g.fillStyle = `hsl(${Math.round(integrity * 120)}, 72%, 62%)`;
  g.fillRect(84, 100, Math.max(2, 150 * integrity), 8);
  write(g, `${Math.round(integrity * 100)}%`, 242, 108, { size: 12, weight: 700, colour: '#ffe9bc', align: 'right' });

  // Clock, and the stored best beneath it.
  write(g, formatTime(run.time), 1256, 52, { size: 30, weight: 700, align: 'right', colour: '#fff6e6' });
  if (best > 0) {
    write(g, `best ${formatTime(best)}`, 1256, 76, {
      size: 13,
      align: 'right',
      colour: 'rgba(255,240,214,0.7)',
    });
  }

  // Toast, fading with whatever time it has left.
  if (run.messageTime > 0) {
    g.save();
    g.globalAlpha = Math.min(1, run.messageTime * 1.6);
    g.font = `600 20px ${FONT_STACK}`;
    g.textAlign = 'center';
    const width = g.measureText(run.message).width + 44;
    backdrop(g, FRAME_W / 2 - width / 2, 132, width, 40, 20);
    g.fillStyle = '#ffe9c4';
    g.fillText(run.message, FRAME_W / 2, 159);
    g.restore();
  }

  drawHotbar(g, run);

  write(g, 'A/D move · W jump · left mine · right build · 1-4 block · M mute', 24, 700, {
    size: 12,
    colour: 'rgba(255,236,204,0.5)',
  });

  // Only while the walker is under the isle with nothing beneath.
  if (player.body.y > 44) {
    const flash = 0.55 + 0.45 * Math.sin(t * 9);
    write(g, 'THE SKYFALL IS BELOW', FRAME_W / 2, 240, {
      size: 22,
      weight: 800,
      align: 'center',
      colour: `rgba(255,140,160,${flash})`,
      letter: '3px',
    });
  }
}

/** The four build slots, their counts, and the name of the selected one. */
function drawHotbar(g, run) {
  const slotSize = 54;
  const gap = 10;
  const total = HOTBAR.length * slotSize + (HOTBAR.length - 1) * gap;
  const left = FRAME_W / 2 - total / 2;
  const top = 632;

  for (let i = 0; i < HOTBAR.length; i += 1) {
    const id = HOTBAR[i];
    const block = BLOCKS[id];
    const x = left + i * (slotSize + gap);
    const chosen = i === run.slot;

    g.beginPath();
    g.rect(x, top, slotSize, slotSize);
    g.fillStyle = chosen ? 'rgba(44,28,60,0.9)' : 'rgba(14,9,28,0.62)';
    g.fill();
    g.strokeStyle = chosen ? '#ffd9a0' : 'rgba(255,224,186,0.22)';
    g.lineWidth = chosen ? 2.5 : 1;
    g.stroke();

    // A miniature cube: face, lit top, shadowed base.
    g.fillStyle = block.color;
    g.fillRect(x + 13, top + 12, 28, 22);
    g.fillStyle = block.light;
    g.fillRect(x + 13, top + 12, 28, 4);
    g.fillStyle = block.dark;
    g.fillRect(x + 13, top + 30, 28, 4);

    write(g, String(i + 1), x + 7, top + 15, { size: 11, weight: 700, colour: 'rgba(255,236,206,0.6)' });
    const stock = run.carriedBlocks[id] ?? 0;
    write(g, String(stock), x + slotSize - 7, top + slotSize - 7, {
      size: 14,
      weight: 700,
      align: 'right',
      colour: stock > 0 ? '#fff3d8' : 'rgba(255,120,140,0.9)',
    });
  }

  write(g, BLOCKS[HOTBAR[run.slot]].name, FRAME_W / 2, top - 12, {
    size: 14,
    align: 'center',
    colour: 'rgba(255,236,204,0.75)',
    letter: '1px',
  });
}

/* ---------------------------------------------------------------- cards ---- */

/** The title card: name, the twist in two lines, the controls, and the prompt. */
function drawTitleCard(g, best, t) {
  const shade = g.createLinearGradient(0, 0, 0, FRAME_H);
  shade.addColorStop(0, 'rgba(16,9,32,0.88)');
  shade.addColorStop(0.5, 'rgba(16,9,32,0.32)');
  shade.addColorStop(1, 'rgba(16,9,32,0.86)');
  g.fillStyle = shade;
  g.fillRect(0, 0, FRAME_W, FRAME_H);

  write(g, 'A VOXEL ISLE IN THE SKY', FRAME_W / 2, 168, {
    size: 13,
    weight: 700,
    align: 'center',
    colour: 'rgba(255,214,166,0.9)',
    letter: '6px',
  });

  const gold = g.createLinearGradient(0, 198, 0, 300);
  gold.addColorStop(0, '#fff4d6');
  gold.addColorStop(0.55, '#ffce85');
  gold.addColorStop(1, '#f0955f');
  g.save();
  g.font = `800 96px ${FONT_STACK}`;
  g.textAlign = 'center';
  if ('letterSpacing' in g) g.letterSpacing = '10px';
  g.fillStyle = 'rgba(20,8,30,0.6)';
  g.fillText('SKYFALL ISLE', FRAME_W / 2, 288);
  g.fillStyle = gold;
  g.fillText('SKYFALL ISLE', FRAME_W / 2, 282);
  g.restore();

  write(g, 'Nothing floats here. Blocks hold only while a chain of them reaches the Skyheart,', FRAME_W / 2, 332, {
    size: 17,
    align: 'center',
    colour: 'rgba(255,240,220,0.92)',
  });
  write(g, 'so the isle wears away a block at a time and whatever it held falls into the sky.', FRAME_W / 2, 358, {
    size: 17,
    align: 'center',
    colour: 'rgba(255,240,220,0.92)',
  });
  write(g, 'Mine the five sunshards the isle hides, carry them back, and make the heart whole.', FRAME_W / 2, 388, {
    size: 15,
    align: 'center',
    colour: 'rgba(255,214,166,0.9)',
  });

  const rows = [
    ['A  D', 'run along the isle'],
    ['W / Space', 'jump, and climb back out of your own pits'],
    ['Left click', 'mine the block under the cursor'],
    ['Right click', 'build the block in the chosen slot'],
    ['1 - 4 / wheel', 'puffstone, ashbrick, cloudglass, bloommoss'],
    ['P · M · R', 'pause · mute · restart'],
  ];
  backdrop(g, 352, 410, 576, 196, 16);
  rows.forEach(([key, what], i) => {
    write(g, key, 620, 446 + i * 29, { size: 15, weight: 700, align: 'right', colour: '#ffd8a0' });
    write(g, what, 648, 446 + i * 29, { size: 15, colour: 'rgba(255,242,224,0.86)' });
  });

  const pulse = 0.6 + 0.4 * Math.sin(t * 2.4);
  write(g, 'PRESS ENTER OR CLICK TO STEP ONTO THE ISLE', FRAME_W / 2, 646, {
    size: 18,
    weight: 800,
    align: 'center',
    colour: `rgba(255,236,190,${pulse})`,
    letter: '2px',
  });
  if (best > 0) {
    write(g, `best run ${formatTime(best)}`, FRAME_W / 2, 676, {
      size: 13,
      align: 'center',
      colour: 'rgba(255,240,214,0.6)',
    });
  }
  write(g, 'only shards float — the heart holds all the rest', FRAME_W / 2, 702, {
    size: 12,
    align: 'center',
    colour: 'rgba(255,240,214,0.42)',
  });
}

/** Full-frame pause veil. */
function drawPauseCard(g) {
  g.fillStyle = 'rgba(10,5,20,0.66)';
  g.fillRect(0, 0, FRAME_W, FRAME_H);
  write(g, 'PAUSED', FRAME_W / 2, 320, { size: 64, weight: 800, align: 'center', colour: '#fff2d4', letter: '8px' });
  write(g, 'The isle waits. P or Enter to go on.', FRAME_W / 2, 372, {
    size: 19,
    align: 'center',
    colour: 'rgba(255,240,220,0.85)',
  });
}

/** Victory card with the run's numbers. */
function drawWinCard(g, game, best) {
  const { run } = game;
  g.fillStyle = 'rgba(20,10,30,0.62)';
  g.fillRect(0, 0, FRAME_W, FRAME_H);
  write(g, 'THE HEART IS WHOLE', FRAME_W / 2, 268, {
    size: 58,
    weight: 800,
    align: 'center',
    colour: '#fff3ce',
    letter: '6px',
  });
  write(g, `Five sunshards fed in ${formatTime(run.time)}`, FRAME_W / 2, 322, {
    size: 24,
    align: 'center',
    colour: '#ffd9a2',
  });
  write(g, `${run.dug} blocks mined · ${run.placed} built · ${run.fallen} lost to the sky`, FRAME_W / 2, 358, {
    size: 17,
    align: 'center',
    colour: 'rgba(255,240,220,0.85)',
  });
  const standing = Math.round(game.world.integrity() * 100);
  const bestSuffix = best > 0 ? ` · best ${formatTime(best)}` : '';
  write(g, `${standing}% of the isle still stands${bestSuffix}`, FRAME_W / 2, 386, {
    size: 17,
    align: 'center',
    colour: 'rgba(255,240,220,0.7)',
  });
  write(g, 'PRESS ENTER FOR A NEW ISLE', FRAME_W / 2, 470, {
    size: 19,
    weight: 800,
    align: 'center',
    colour: '#ffe9b8',
    letter: '2px',
  });
}

/** Defeat card. */
function drawLostCard(g, game, best) {
  const { run } = game;
  g.fillStyle = 'rgba(12,6,24,0.7)';
  g.fillRect(0, 0, FRAME_W, FRAME_H);
  write(g, run.lostReason.toUpperCase(), FRAME_W / 2, 286, {
    size: 52,
    weight: 800,
    align: 'center',
    colour: '#ffd0c0',
    letter: '4px',
  });
  write(g, `${run.delivered} of ${SHARDS_TO_WIN} shards fed · ${formatTime(run.time)} on the isle`, FRAME_W / 2, 340, {
    size: 22,
    align: 'center',
    colour: 'rgba(255,240,220,0.9)',
  });
  write(g, 'The heart still waits in the sky.', FRAME_W / 2, 378, {
    size: 17,
    align: 'center',
    colour: 'rgba(255,240,220,0.65)',
  });
  write(g, best > 0 ? `best run ${formatTime(best)}` : 'no run kept yet', FRAME_W / 2, 410, {
    size: 15,
    align: 'center',
    colour: 'rgba(255,240,220,0.55)',
  });
  write(g, 'PRESS ENTER TO TRY AGAIN', FRAME_W / 2, 482, {
    size: 19,
    weight: 800,
    align: 'center',
    colour: '#ffe9b8',
    letter: '2px',
  });
}

/* --------------------------------------------------------------- public ---- */

/** Pick the overlay that fits the run's mode. */
export function drawInterface(g, game, best, t) {
  switch (game.run.mode) {
    case MODE_PLAY:
      drawPlayHud(g, game, best, t);
      break;
    case MODE_TITLE:
      drawTitleCard(g, best, t);
      break;
    case MODE_PAUSED:
      drawPlayHud(g, game, best, t);
      drawPauseCard(g);
      break;
    case MODE_WON:
      drawWinCard(g, game, best);
      break;
    case MODE_LOST:
      drawLostCard(g, game, best);
      break;
    default:
      break;
  }
}

/** Wrap a canvas's 2D context as an overlay object the renderer can call once per frame. */
export function createHud(canvas) {
  const g = canvas.getContext('2d');
  return {
    draw(game, best, t) {
      drawInterface(g, game, best, t);
    },
  };
}
