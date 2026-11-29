// Role: paints the in-game overlay and the title, pause, victory and defeat cards on the canvas.
// The overlay: shard pips, the isle's integrity, the clock, the hotbar and its counts, the toast that
// names what just happened, and the title, paused, won and lost cards.
import { HOTBAR, BLOCKS, SHARDS_TO_WIN } from './config.js';
import { MODE_LOST, MODE_PAUSED, MODE_PLAY, MODE_TITLE, MODE_WON } from './game.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function text(g, value, x, y, { size = 16, weight = 400, colour = '#fff6e6', align = 'left', letter = '0px', alpha = 1 } = {}) {
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = colour;
  g.font = `${weight} ${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  if ('letterSpacing' in g) g.letterSpacing = letter;
  g.fillText(value, x, y);
  g.restore();
}

function panel(g, x, y, w, h, radius = 14) {
  g.beginPath();
  const r = Math.min(radius, w / 2, h / 2);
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

function diamond(g, x, y, r, fill, stroke) {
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

function drawHud(g, game, best, t) {
  const { run, world, player } = game;

  // Shards and the isle's integrity.
  panel(g, 24, 20, 268, 104);
  text(g, 'SUNSHARDS', 44, 48, { size: 11, weight: 700, colour: '#ffd8a8', letter: '3px', alpha: 0.85 });
  for (let i = 0; i < SHARDS_TO_WIN; i += 1) {
    const filled = i < run.delivered;
    const carried = !filled && i < run.delivered + run.carried;
    diamond(
      g,
      52 + i * 30,
      76,
      11,
      filled ? '#ffd05e' : carried ? 'rgba(255,236,180,0.35)' : 'rgba(255,255,255,0.06)',
      filled ? 'rgba(255,247,208,0.95)' : carried ? 'rgba(255,225,170,0.9)' : 'rgba(255,225,180,0.35)',
    );
  }
  text(g, `${run.delivered}/${SHARDS_TO_WIN}`, 196, 82, { size: 15, weight: 700, colour: '#ffe9bc' });
  text(g, 'ISLE', 44, 108, { size: 11, weight: 700, colour: '#ffd8a8', letter: '3px', alpha: 0.85 });
  const integrity = world.integrity();
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.fillRect(84, 100, 150, 8);
  g.fillStyle = `hsl(${Math.round(integrity * 120)}, 72%, 62%)`;
  g.fillRect(84, 100, Math.max(2, 150 * integrity), 8);
  text(g, `${Math.round(integrity * 100)}%`, 242, 108, { size: 12, weight: 700, colour: '#ffe9bc', align: 'right' });

  // Clock and best.
  text(g, formatTime(run.time), 1256, 52, { size: 30, weight: 700, align: 'right', colour: '#fff6e6' });
  if (best > 0) text(g, `best ${formatTime(best)}`, 1256, 76, { size: 13, align: 'right', colour: 'rgba(255,240,214,0.7)' });

  // Toast.
  if (run.messageTime > 0) {
    g.save();
    g.globalAlpha = Math.min(1, run.messageTime * 1.6);
    g.font = `600 20px ${FONT}`;
    g.textAlign = 'center';
    const width = g.measureText(run.message).width + 44;
    panel(g, 640 - width / 2, 132, width, 40, 20);
    g.fillStyle = '#ffe9c4';
    g.fillText(run.message, 640, 159);
    g.restore();
  }

  // Hotbar.
  const size = 54;
  const gap = 10;
  const total = HOTBAR.length * size + (HOTBAR.length - 1) * gap;
  const left = 640 - total / 2;
  const top = 632;
  for (let i = 0; i < HOTBAR.length; i += 1) {
    const id = HOTBAR[i];
    const block = BLOCKS[id];
    const x = left + i * (size + gap);
    const chosen = i === run.slot;
    g.beginPath();
    g.rect(x, top, size, size);
    g.fillStyle = chosen ? 'rgba(44,28,60,0.9)' : 'rgba(14,9,28,0.62)';
    g.fill();
    g.strokeStyle = chosen ? '#ffd9a0' : 'rgba(255,224,186,0.22)';
    g.lineWidth = chosen ? 2.5 : 1;
    g.stroke();

    g.fillStyle = block.color;
    g.fillRect(x + 13, top + 12, 28, 22);
    g.fillStyle = block.light;
    g.fillRect(x + 13, top + 12, 28, 4);
    g.fillStyle = block.dark;
    g.fillRect(x + 13, top + 30, 28, 4);

    text(g, String(i + 1), x + 7, top + 15, { size: 11, weight: 700, colour: 'rgba(255,236,206,0.6)' });
    text(g, String(run.carriedBlocks[id] ?? 0), x + size - 7, top + size - 7, {
      size: 14,
      weight: 700,
      align: 'right',
      colour: (run.carriedBlocks[id] ?? 0) > 0 ? '#fff3d8' : 'rgba(255,120,140,0.9)',
    });
  }
  text(g, BLOCKS[HOTBAR[run.slot]].name, 640, top - 12, { size: 14, align: 'center', colour: 'rgba(255,236,204,0.75)', letter: '1px' });
  text(g, 'A/D move · W jump · left mine · right build · 1-4 block · M mute', 24, 700, {
    size: 12,
    colour: 'rgba(255,236,204,0.5)',
  });

  // A warning only while the walker is below the isle with nothing beneath.
  if (player.body.y > 44) {
    const flash = 0.55 + 0.45 * Math.sin(t * 9);
    text(g, 'THE SKYFALL IS BELOW', 640, 240, {
      size: 22,
      weight: 800,
      align: 'center',
      colour: `rgba(255,140,160,${flash})`,
      letter: '3px',
    });
  }
}

function drawTitle(g, game, best, t) {
  void game;
  const sky = g.createLinearGradient(0, 0, 0, 720);
  sky.addColorStop(0, 'rgba(16,9,32,0.88)');
  sky.addColorStop(0.5, 'rgba(16,9,32,0.32)');
  sky.addColorStop(1, 'rgba(16,9,32,0.86)');
  g.fillStyle = sky;
  g.fillRect(0, 0, 1280, 720);

  text(g, 'A VOXEL ISLE IN THE SKY', 640, 168, { size: 13, weight: 700, align: 'center', colour: 'rgba(255,214,166,0.9)', letter: '6px' });
  const title = g.createLinearGradient(0, 198, 0, 300);
  title.addColorStop(0, '#fff4d6');
  title.addColorStop(0.55, '#ffce85');
  title.addColorStop(1, '#f0955f');
  g.save();
  g.font = `800 96px ${FONT}`;
  g.textAlign = 'center';
  if ('letterSpacing' in g) g.letterSpacing = '10px';
  g.fillStyle = 'rgba(20,8,30,0.6)';
  g.fillText('SKYFALL ISLE', 640, 288);
  g.fillStyle = title;
  g.fillText('SKYFALL ISLE', 640, 282);
  g.restore();

  text(g, 'Nothing floats here. Blocks hold only while a chain of them reaches the Skyheart,', 640, 332, {
    size: 17,
    align: 'center',
    colour: 'rgba(255,240,220,0.92)',
  });
  text(g, 'so the isle wears away a block at a time and whatever it held falls into the sky.', 640, 358, {
    size: 17,
    align: 'center',
    colour: 'rgba(255,240,220,0.92)',
  });
  text(g, 'Mine the five sunshards the isle hides, carry them back, and make the heart whole.', 640, 388, {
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
  panel(g, 352, 410, 576, 196, 16);
  rows.forEach(([key, what], i) => {
    text(g, key, 620, 446 + i * 29, { size: 15, weight: 700, align: 'right', colour: '#ffd8a0' });
    text(g, what, 648, 446 + i * 29, { size: 15, colour: 'rgba(255,242,224,0.86)' });
  });

  const pulse = 0.6 + 0.4 * Math.sin(t * 2.4);
  text(g, 'PRESS ENTER OR CLICK TO STEP ONTO THE ISLE', 640, 646, {
    size: 18,
    weight: 800,
    align: 'center',
    colour: `rgba(255,236,190,${pulse})`,
    letter: '2px',
  });
  if (best > 0) text(g, `best run ${formatTime(best)}`, 640, 676, { size: 13, align: 'center', colour: 'rgba(255,240,214,0.6)' });
  text(g, 'only shards float — the heart holds all the rest', 640, 702, { size: 12, align: 'center', colour: 'rgba(255,240,214,0.42)' });
}

function drawPaused(g) {
  g.fillStyle = 'rgba(10,5,20,0.66)';
  g.fillRect(0, 0, 1280, 720);
  text(g, 'PAUSED', 640, 320, { size: 64, weight: 800, align: 'center', colour: '#fff2d4', letter: '8px' });
  text(g, 'The isle waits. P or Enter to go on.', 640, 372, { size: 19, align: 'center', colour: 'rgba(255,240,220,0.85)' });
}

function drawWon(g, game, best) {
  const { run } = game;
  g.fillStyle = 'rgba(20,10,30,0.62)';
  g.fillRect(0, 0, 1280, 720);
  text(g, 'THE HEART IS WHOLE', 640, 268, { size: 58, weight: 800, align: 'center', colour: '#fff3ce', letter: '6px' });
  text(g, `Five sunshards fed in ${formatTime(run.time)}`, 640, 322, { size: 24, align: 'center', colour: '#ffd9a2' });
  text(g, `${run.dug} blocks mined · ${run.placed} built · ${run.fallen} lost to the sky`, 640, 358, {
    size: 17,
    align: 'center',
    colour: 'rgba(255,240,220,0.85)',
  });
  const left = Math.round(game.world.integrity() * 100);
  text(g, `${left}% of the isle still stands${best > 0 ? ` · best ${formatTime(best)}` : ''}`, 640, 386, {
    size: 17,
    align: 'center',
    colour: 'rgba(255,240,220,0.7)',
  });
  text(g, 'PRESS ENTER FOR A NEW ISLE', 640, 470, { size: 19, weight: 800, align: 'center', colour: '#ffe9b8', letter: '2px' });
}

function drawLost(g, game, best) {
  const { run } = game;
  g.fillStyle = 'rgba(12,6,24,0.7)';
  g.fillRect(0, 0, 1280, 720);
  text(g, run.lostReason.toUpperCase(), 640, 286, { size: 52, weight: 800, align: 'center', colour: '#ffd0c0', letter: '4px' });
  text(g, `${run.delivered} of ${SHARDS_TO_WIN} shards fed · ${formatTime(run.time)} on the isle`, 640, 340, {
    size: 22,
    align: 'center',
    colour: 'rgba(255,240,220,0.9)',
  });
  text(g, 'The heart still waits in the sky.', 640, 378, { size: 17, align: 'center', colour: 'rgba(255,240,220,0.65)' });
  text(g, best > 0 ? `best run ${formatTime(best)}` : 'no run kept yet', 640, 410, { size: 15, align: 'center', colour: 'rgba(255,240,220,0.55)' });
  text(g, 'PRESS ENTER TO TRY AGAIN', 640, 482, { size: 19, weight: 800, align: 'center', colour: '#ffe9b8', letter: '2px' });
}

/** Draw the overlay that fits the run's mode. */
export function drawInterface(g, game, best, t) {
  const { run } = game;
  if (run.mode === MODE_PLAY) drawHud(g, game, best, t);
  else if (run.mode === MODE_TITLE) drawTitle(g, game, best, t);
  else if (run.mode === MODE_PAUSED) {
    drawHud(g, game, best, t);
    drawPaused(g);
  } else if (run.mode === MODE_WON) drawWon(g, game, best);
  else if (run.mode === MODE_LOST) drawLost(g, game, best);
}

export function createHud(canvas) {
  const g = canvas.getContext('2d');
  return {
    draw(game, best, t) {
      drawInterface(g, game, best, t);
    },
  };
}
