// Role: the canvas overlay — shard pips, isle integrity, clock, hotbar, toasts, and the title/pause/end cards.
// Everything is drawn in the renderer's fixed 1280x720 space, so the HUD lines up with the world beneath it.
// The overlay never changes the run: it only reads the game's counters and states what the player should do
// next — carry a shard home, watch the cracks, or step off the title card.
//
// Module boundary: HUD and renderer share one 2D context, and this file only ever draws. Menu movement is
// owned by game.js (`run.pauseIndex`); the HUD merely paints the row that is selected.
//
// Pass 2b adds a five-segment shard-progress bar under the compass, an always-present best-time line, a
// red edge flash while `run.nearMiss` is lit, the live win streak, and a restart hint on the lose card.
import { BLOCKS, FEED, HOTBAR, PLAYER, SHARD, SHARDS_TO_WIN, WORLD } from './config.js';
import { MODE_LOST, MODE_PAUSED, MODE_PLAY, MODE_TITLE, MODE_WON, PAUSE_OPTIONS } from './game.js';

const FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const FRAME_W = 1280;
const FRAME_H = 720;

/** Where the isle is low enough that the next step could be the last. */
const EDGE_WARNING_ROW = WORLD.voidY - 9;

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

/** A rounded rectangle path, so the overlay does not depend on CanvasRenderingContext2D.roundRect. */
function roundedBox(g, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + radius, y);
  g.arcTo(x + w, y, x + w, y + h, radius);
  g.arcTo(x + w, y + h, x, y + h, radius);
  g.arcTo(x, y + h, x, y, radius);
  g.arcTo(x, y, x + w, y, radius);
  g.closePath();
}

/**
 * The play HUD's five shard slots: a filled gold socket for every shard fed, a breathing outline for the
 * one being carried, and an empty socket for the shards still out in the isle.
 */
function drawShardSlots(g, delivered, carried, x, y, size, gap, t) {
  for (let i = 0; i < SHARDS_TO_WIN; i += 1) {
    const fed = i < delivered;
    const inHand = !fed && i < delivered + carried;
    const sx = x + i * (size + gap);

    roundedBox(g, sx, y, size, size, 5);
    g.fillStyle = fed ? 'rgba(255,208,94,0.16)' : 'rgba(255,255,255,0.04)';
    g.fill();
    g.strokeStyle = fed
      ? 'rgba(255,232,150,0.95)'
      : inHand
        ? `rgba(255,226,150,${0.55 + 0.4 * Math.sin(t * 5 + i)})`
        : 'rgba(255,225,180,0.22)';
    g.lineWidth = fed ? 1.6 : 1.2;
    g.stroke();

    if (fed || inHand) {
      pip(g, sx + size / 2, y + size / 2, size * (fed ? 0.3 : 0.22), fed ? '#ffd05e' : null, fed ? '#fff6cf' : 'rgba(255,236,180,0.9)');
    }
  }
}

/**
 * The five pips: gold for fed, a warm outline for carried in hand, a faint socket for shards still out
 * in the isle. Used by the end cards, so a run always reads the same way.
 */
function drawPips(g, delivered, carried, x, y, spacing, r) {
  for (let i = 0; i < SHARDS_TO_WIN; i += 1) {
    const fed = i < delivered;
    const inHand = !fed && i < delivered + carried;
    pip(
      g,
      x + i * spacing,
      y,
      r,
      fed ? '#ffd05e' : inHand ? 'rgba(255,236,180,0.4)' : 'rgba(255,255,255,0.06)',
      fed ? 'rgba(255,247,208,0.95)' : inHand ? 'rgba(255,235,180,0.95)' : 'rgba(255,225,180,0.32)',
    );
  }
}

/** Distance in tiles from the walker's middle to the heart. */
function heartDistance(game) {
  const body = game.player.body;
  const dx = body.x + PLAYER.width / 2 - game.world.corePoint.x;
  const dy = body.y + PLAYER.height / 2 - game.world.corePoint.y;
  return Math.hypot(dx, dy);
}

/**
 * The loose shard closest to the walker, with the direction to it, or null when none are left.
 * @param {object} game the current run.
 * @returns {{dx: number, dy: number, dist: number} | null} offset and distance in tiles.
 */
function nearestShard(game) {
  const body = game.player.body;
  const midX = body.x + PLAYER.width / 2;
  const midY = body.y + PLAYER.height / 2;
  let best = null;
  for (const shard of game.world.state.shards) {
    if (game.world.get(shard.x, shard.y) !== SHARD) continue;
    const dx = shard.x + 0.5 - midX;
    const dy = shard.y + 0.5 - midY;
    const dist = Math.hypot(dx, dy);
    if (!best || dist < best.dist) best = { dx, dy, dist };
  }
  return best;
}

/**
 * A one-line compass to the nearest shard, shown only while empty-handed. It answers "where do I go?"
 * without adding a minimap the isle does not need.
 */
function drawShardCompass(g, game) {
  const aim = nearestShard(game);
  if (!aim) return;
  const sideways = Math.abs(aim.dx) > Math.abs(aim.dy) * 1.4;
  const arrow = sideways ? (aim.dx > 0 ? 'EAST →' : '← WEST') : aim.dy > 0 ? 'BELOW ↓' : 'ABOVE ↑';
  write(g, 'NEAREST SHARD', FRAME_W / 2, 26, {
    size: 10,
    weight: 700,
    align: 'center',
    colour: 'rgba(255,214,166,0.7)',
    letter: '3px',
  });
  write(g, `${arrow} · ${Math.round(aim.dist)} TILES`, FRAME_W / 2, 48, {
    size: 14,
    weight: 700,
    align: 'center',
    colour: 'rgba(255,238,196,0.9)',
  });
}

/* ------------------------------------------------------------ play HUD ---- */

/**
 * The five-segment shard-progress bar: each segment is one sunshard, filled gold when fed, outlined while
 * carried, and faint while still out in the isle. It reads as progress even when the pipes are off-screen.
 */
function drawShardProgress(g, delivered, carried, t) {
  const width = 240;
  const left = FRAME_W / 2 - width / 2 - 20;
  const segment = width / SHARDS_TO_WIN - 3;
  write(g, 'SHARD PROGRESS', FRAME_W / 2 - width / 2 - 20, 68, {
    size: 10,
    weight: 700,
    align: 'center',
    colour: 'rgba(255,214,166,0.7)',
    letter: '3px',
  });
  for (let i = 0; i < SHARDS_TO_WIN; i += 1) {
    const x = left + i * (segment + 3);
    const fed = i < delivered;
    const inHand = !fed && i < delivered + carried;
    g.fillStyle = fed ? '#ffcf68' : 'rgba(255,255,255,0.08)';
    g.fillRect(x, 76, segment, 7);
    if (inHand) {
      g.strokeStyle = `rgba(255,226,150,${0.5 + 0.45 * Math.sin(t * 5 + i)})`;
      g.lineWidth = 1.5;
      g.strokeRect(x + 0.5, 76.5, segment - 1, 6);
    }
  }
}

/** Shard pips, isle integrity, clock, best run, toast, hotbar and the skyfall warning. */
function drawPlayHud(g, game, best, t) {
  const { run, world, player } = game;

  // Vitals plate: the five shard slots, what the player is carrying, and how much isle is left.
  backdrop(g, 24, 20, 286, 118);
  write(g, 'SUNSHARDS', 44, 44, { size: 11, weight: 700, colour: '#ffd8a8', letter: '3px', alpha: 0.85 });
  drawShardSlots(g, run.delivered, run.carried, 44, 54, 24, 8, t);
  write(g, `${run.delivered}/${SHARDS_TO_WIN}`, 286, 72, {
    size: 15,
    weight: 700,
    align: 'right',
    colour: '#ffe9bc',
  });

  if (run.carried > 0) {
    const pulse = 0.65 + 0.35 * Math.sin(t * 4);
    write(g, `IN HAND ${run.carried}`, 286, 100, {
      size: 11,
      weight: 700,
      align: 'right',
      colour: `rgba(255,214,140,${pulse})`,
      letter: '1px',
    });
  }

  // Integrity meter, in ten segments that go out one at a time and turn hot as the isle gets thin.
  write(g, 'ISLE', 44, 128, { size: 11, weight: 700, colour: '#ffd8a8', letter: '3px', alpha: 0.85 });
  const integrity = world.integrity();
  const segments = 10;
  const lit = Math.ceil(integrity * segments - 0.0001);
  const segmentWidth = 150 / segments;
  const meterColour = `hsl(${Math.round(integrity * 120)}, 72%, ${
    integrity < 0.35 ? 56 + Math.sin(t * 8) * 6 : 62
  }%)`;
  for (let i = 0; i < segments; i += 1) {
    const sx = 84 + i * segmentWidth;
    g.fillStyle = 'rgba(255,255,255,0.11)';
    g.fillRect(sx, 120, segmentWidth - 2, 8);
    if (i < lit) {
      g.fillStyle = meterColour;
      g.fillRect(sx, 120, segmentWidth - 2, 8);
    }
  }
  write(g, `${Math.round(integrity * 100)}%`, 286, 128, {
    size: 12,
    weight: 700,
    align: 'right',
    colour: integrity < 0.35 ? '#ffb3ae' : '#ffe9bc',
  });
  if (integrity < 0.35) {
    write(g, 'THE ISLE IS THIN — MIND THE EDGE', 184, 152, {
      size: 10,
      weight: 700,
      align: 'center',
      colour: `rgba(255,150,150,${0.6 + 0.4 * Math.sin(t * 6)})`,
      letter: '1px',
    });
  }

  drawShardProgress(g, run.delivered, run.carried, t);

  // Elapsed run time, labelled so it reads as a stopwatch rather than a score; the stored best beneath it.
  write(g, 'ELAPSED', 1256, 26, {
    size: 10,
    weight: 700,
    align: 'right',
    colour: 'rgba(255,214,166,0.75)',
    letter: '3px',
  });
  write(g, formatTime(run.time), 1256, 56, { size: 30, weight: 700, align: 'right', colour: '#fff6e6' });
  write(g, `BEST ${best > 0 ? formatTime(best) : '--:--'}`, 1256, 78, {
    size: 13,
    weight: 600,
    align: 'right',
    colour: 'rgba(255,240,214,0.7)',
  });
  if (run.streak > 0) {
    write(g, `WIN STREAK ${run.streak}`, 1256, 98, {
      size: 10,
      weight: 700,
      align: 'right',
      colour: `rgba(255,224,150,${0.6 + 0.3 * Math.sin(t * 4)})`,
      letter: '1.5px',
    });
  }
  if (run.bonus > 0) {
    write(g, `GOLD +${run.bonus}`, 1256, 100, {
      size: 11,
      weight: 700,
      align: 'right',
      colour: 'rgba(255,222,140,0.85)',
      letter: '1px',
    });
  }

  // Empty-handed? Point at the closest shard instead of leaving the player to search the whole rim.
  if (run.carried === 0 && run.delivered < SHARDS_TO_WIN) drawShardCompass(g, game);

  // Crumble alert, top right: the pink ring says how many cells are visibly giving way.
  const cracking = world.state.cracks.length;
  if (cracking > 0) {
    const pulse = 0.55 + 0.45 * Math.sin(t * 7);
    g.strokeStyle = `rgba(255,140,175,${pulse})`;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(1232, 112, 10, 0, Math.PI * 2);
    g.stroke();
    write(g, String(cracking), 1232, 117, {
      size: 11,
      weight: 700,
      align: 'center',
      colour: '#ffd0dd',
    });
    write(g, 'CRACKING', 1214, 118, { size: 10, weight: 700, align: 'right', colour: 'rgba(255,180,200,0.8)' });
  }

  // Toast, fading with whatever time it has left.
  if (run.messageTime > 0) {
    g.save();
    g.globalAlpha = Math.min(1, run.messageTime * 1.6);
    g.font = `600 20px ${FONT_STACK}`;
    g.textAlign = 'center';
    const width = Math.min(FRAME_W - 80, g.measureText(run.message).width + 44);
    backdrop(g, FRAME_W / 2 - width / 2, 132, width, 40, 20);
    g.fillStyle = '#ffe9c4';
    g.fillText(run.message, FRAME_W / 2, 159);
    g.restore();
  }

  drawHotbar(g, run);
  drawObjective(g, game, run, t);

  write(g, 'A/D move · W jump · left mine · right build · 1-4 block · M mute · V volume', 24, 700, {
    size: 12,
    colour: 'rgba(255,236,204,0.5)',
  });

  // A near-miss edge flash: the walker is two columns from a drop, so the frame itself warns.
  if (run.nearMiss > 0) {
    const heat = Math.min(1, run.nearMiss / 0.45);
    g.save();
    g.strokeStyle = `rgba(255,120,140,${heat * 0.55})`;
    g.lineWidth = 14;
    g.strokeRect(7, 7, FRAME_W - 14, FRAME_H - 14);
    g.restore();
    write(g, 'MIND THE EDGE', FRAME_W / 2, 214, {
      size: 15,
      weight: 800,
      align: 'center',
      colour: `rgba(255,168,176,${heat})`,
      letter: '2px',
    });
  }

  // Only while the walker is dangerously low, with the void close beneath.
  if (player.body.y > EDGE_WARNING_ROW) {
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

/**
 * The one-line "what now" above the hotbar: carry a shard home, feed the heart, or go find the rest.
 * It only appears when it has something useful to say.
 */
function drawObjective(g, game, run, t) {
  if (run.messageTime > 1.2) return;
  const distance = heartDistance(game);

  let text = '';
  let colour = 'rgba(255,236,204,0.8)';
  if (run.carried > 0) {
    if (distance <= FEED.range) {
      text = 'FEEDING THE HEART';
      colour = `rgba(255,224,150,${0.7 + 0.3 * Math.sin(t * 8)})`;
    } else {
      const side = game.world.corePoint.x > game.player.body.x ? '→' : '←';
      text = `CARRY IT HOME ${side} ${Math.round(distance)} TILES TO THE HEART`;
      colour = `rgba(255,214,150,${0.75 + 0.25 * Math.sin(t * 3)})`;
    }
  } else if (run.delivered < SHARDS_TO_WIN && game.world.state.shards.length > 0) {
    text = `${game.world.state.shards.length} SUNSHARDS STILL OUT IN THE ISLE`;
  }
  if (!text) return;

  write(g, text, FRAME_W / 2, 596, {
    size: 12,
    weight: 700,
    align: 'center',
    colour,
    letter: '1.5px',
  });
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
    const stock = run.carriedBlocks[id] ?? 0;

    g.beginPath();
    g.rect(x, top, slotSize, slotSize);
    g.fillStyle = chosen ? 'rgba(44,28,60,0.92)' : 'rgba(14,9,28,0.62)';
    g.fill();
    g.strokeStyle = chosen ? '#ffd9a0' : stock > 0 ? 'rgba(255,224,186,0.22)' : 'rgba(255,150,160,0.2)';
    g.lineWidth = chosen ? 2.5 : 1;
    g.stroke();

    // A miniature cube: face, lit top, shadowed base, dimmed when the slot is empty.
    g.globalAlpha = stock > 0 ? 1 : 0.35;
    g.fillStyle = block.color;
    g.fillRect(x + 13, top + 12, 28, 22);
    g.fillStyle = block.light;
    g.fillRect(x + 13, top + 12, 28, 4);
    g.fillStyle = block.dark;
    g.fillRect(x + 13, top + 30, 28, 4);
    g.globalAlpha = 1;

    write(g, String(i + 1), x + 7, top + 15, { size: 11, weight: 700, colour: 'rgba(255,236,206,0.6)' });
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

/**
 * The win/lose banner: the run's goal stated plainly, then which way this run went. It sits above the
 * result card so the stakes are readable even on the end screen.
 */
function drawGoalBanner(g, outcome, t) {
  const width = 640;
  backdrop(g, FRAME_W / 2 - width / 2, 92, width, 64, 18);
  write(g, 'GOAL · MINE 5 SUNSHARDS AND CARRY THEM TO THE SKYHEART', FRAME_W / 2, 118, {
    size: 13,
    weight: 700,
    align: 'center',
    colour: 'rgba(255,232,190,0.9)',
    letter: '1.5px',
  });
  const glow = 0.65 + 0.35 * Math.sin(t * 3);
  write(g, outcome, FRAME_W / 2, 142, {
    size: 12,
    weight: 800,
    align: 'center',
    colour: `rgba(255,206,140,${glow})`,
    letter: '3px',
  });
}

/**
 * The title card: name, one glance-readable goal pill, the twist in two short lines, the controls, and the
 * prompt. The goal sits directly under the title so a player who reads nothing else still knows the run.
 */
function drawTitleCard(g, best, t) {
  const shade = g.createLinearGradient(0, 0, 0, FRAME_H);
  shade.addColorStop(0, 'rgba(16,9,32,0.88)');
  shade.addColorStop(0.5, 'rgba(16,9,32,0.32)');
  shade.addColorStop(1, 'rgba(16,9,32,0.86)');
  g.fillStyle = shade;
  g.fillRect(0, 0, FRAME_W, FRAME_H);

  write(g, 'A VOXEL ISLE IN THE SKY', FRAME_W / 2, 150, {
    size: 13,
    weight: 700,
    align: 'center',
    colour: 'rgba(255,214,166,0.9)',
    letter: '6px',
  });

  const gold = g.createLinearGradient(0, 180, 0, 282);
  gold.addColorStop(0, '#fff4d6');
  gold.addColorStop(0.55, '#ffce85');
  gold.addColorStop(1, '#f0955f');
  g.save();
  g.font = `800 96px ${FONT_STACK}`;
  g.textAlign = 'center';
  if ('letterSpacing' in g) g.letterSpacing = '10px';
  g.fillStyle = 'rgba(20,8,30,0.6)';
  g.fillText('SKYFALL ISLE', FRAME_W / 2, 270);
  g.fillStyle = gold;
  g.fillText('SKYFALL ISLE', FRAME_W / 2, 264);
  g.restore();

  // The goal, on a plate of its own: the one line that must land before any other.
  backdrop(g, FRAME_W / 2 - 320, 294, 640, 52, 26);
  write(g, 'GOAL · MINE 5 SUNSHARDS AND FEED THE SKYHEART', FRAME_W / 2, 327, {
    size: 17,
    weight: 800,
    align: 'center',
    colour: '#ffe3a8',
    letter: '1.5px',
  });

  write(g, 'Nothing floats here: blocks hold only while a chain of them reaches the heart,', FRAME_W / 2, 376, {
    size: 15,
    align: 'center',
    colour: 'rgba(255,240,220,0.86)',
  });
  write(g, 'so the isle wears away a block at a time and whatever it held falls into the sky.', FRAME_W / 2, 397, {
    size: 15,
    align: 'center',
    colour: 'rgba(255,240,220,0.86)',
  });

  const rows = [
    ['A  D', 'run along the isle'],
    ['W / Space', 'jump, and climb back out of your own pits'],
    ['Left click', 'mine the block under the cursor'],
    ['Right click', 'build the block in the chosen slot'],
    ['1 - 4 / wheel', 'puffstone, ashbrick, cloudglass, bloommoss'],
    ['P · M · V · R', 'pause · mute · volume · restart'],
  ];
  backdrop(g, 352, 416, 576, 186, 16);
  rows.forEach(([key, what], i) => {
    write(g, key, 620, 449 + i * 28, { size: 15, weight: 700, align: 'right', colour: '#ffd8a0' });
    write(g, what, 648, 449 + i * 28, { size: 15, colour: 'rgba(255,242,224,0.86)' });
  });

  const pulse = 0.6 + 0.4 * Math.sin(t * 2.4);
  write(g, 'PRESS ENTER OR CLICK TO STEP ONTO THE ISLE', FRAME_W / 2, 642, {
    size: 18,
    weight: 800,
    align: 'center',
    colour: `rgba(255,236,190,${pulse})`,
    letter: '2px',
  });
  if (best > 0) {
    write(g, `best run ${formatTime(best)}`, FRAME_W / 2, 672, {
      size: 13,
      align: 'center',
      colour: 'rgba(255,240,214,0.6)',
    });
  }
  write(g, 'only shards float — the heart holds all the rest', FRAME_W / 2, 700, {
    size: 12,
    align: 'center',
    colour: 'rgba(255,240,214,0.42)',
  });
}

/**
 * Full-frame pause card: the run's state, a real three-row menu (the simulation is stopped, so the menu can
 * afford to be read), and a one-line controls reminder for anyone who paused to remember them.
 */
function drawPauseCard(g, game, best) {
  const { run } = game;
  g.fillStyle = 'rgba(10,5,20,0.66)';
  g.fillRect(0, 0, FRAME_W, FRAME_H);
  write(g, 'PAUSED', FRAME_W / 2, 250, { size: 64, weight: 800, align: 'center', colour: '#fff2d4', letter: '8px' });
  write(g, 'The isle waits — nothing moves until you do.', FRAME_W / 2, 292, {
    size: 18,
    align: 'center',
    colour: 'rgba(255,240,220,0.85)',
  });
  drawPips(g, run.delivered, run.carried, FRAME_W / 2 - 60, 330, 30, 10);
  write(
    g,
    `ELAPSED ${formatTime(run.time)} · ${run.carried > 0 ? `${run.carried} in hand` : 'nothing in hand'}${
      best > 0 ? ` · best ${formatTime(best)}` : ''
    } · seed ${run.seed}`,
    FRAME_W / 2,
    364,
    { size: 14, align: 'center', colour: 'rgba(255,240,214,0.65)' },
  );
  write(
    g,
    `${run.dug} mined · ${run.placed} built · ${run.fallen} lost${run.bonus > 0 ? ` · gold +${run.bonus}` : ''}`,
    FRAME_W / 2,
    388,
    { size: 13, align: 'center', colour: 'rgba(255,214,166,0.55)' },
  );

  // The menu: the selected row gets the plate, the others only their label.
  PAUSE_OPTIONS.forEach((label, i) => {
    const active = i === run.pauseIndex;
    const rowY = 424 + i * 42;
    if (active) backdrop(g, FRAME_W / 2 - 150, rowY - 24, 300, 38, 12);
    write(g, label, FRAME_W / 2, rowY, {
      size: active ? 20 : 17,
      weight: active ? 800 : 500,
      align: 'center',
      colour: active ? '#ffe3a8' : 'rgba(255,240,220,0.55)',
      letter: active ? '1px' : '0px',
    });
  });

  write(g, '↑ ↓ choose · Enter select · P or Esc resume', FRAME_W / 2, 556, {
    size: 14,
    weight: 600,
    align: 'center',
    colour: 'rgba(255,236,204,0.8)',
  });
  write(
    g,
    'A/D move · W jump · left click mine · right click build · 1–4 block · M mute · R restart',
    FRAME_W / 2,
    584,
    { size: 12, align: 'center', colour: 'rgba(255,236,204,0.45)' },
  );
}

/** Victory card with the run's numbers and a clear "new best" moment. */
function drawWinCard(g, game, best, t) {
  const { run } = game;
  g.fillStyle = 'rgba(20,10,30,0.62)';
  g.fillRect(0, 0, FRAME_W, FRAME_H);
  drawGoalBanner(g, 'WON · THE BEACON IS LIT', t);

  const plate = g.createLinearGradient(0, 196, 0, 540);
  plate.addColorStop(0, 'rgba(60,34,26,0.75)');
  plate.addColorStop(1, 'rgba(24,12,28,0.82)');
  g.fillStyle = plate;
  g.fillRect(0, 196, FRAME_W, 344);
  g.strokeStyle = 'rgba(255,206,120,0.35)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 196);
  g.lineTo(FRAME_W, 196);
  g.moveTo(0, 544);
  g.lineTo(FRAME_W, 544);
  g.stroke();

  write(g, 'YOU LIT THE BEACON!', FRAME_W / 2, 270, {
    size: 54,
    weight: 800,
    align: 'center',
    colour: '#fff3ce',
    letter: '5px',
  });
  write(g, `Five sunshards fed in ${formatTime(run.time)}`, FRAME_W / 2, 314, {
    size: 24,
    align: 'center',
    colour: '#ffd9a2',
  });
  drawPips(g, SHARDS_TO_WIN, 0, FRAME_W / 2 - 60, 340, 30, 11);

  write(g, `${run.dug} blocks mined · ${run.placed} built · ${run.fallen} lost to the sky`, FRAME_W / 2, 392, {
    size: 17,
    align: 'center',
    colour: 'rgba(255,240,220,0.85)',
  });
  const standing = Math.round(game.world.integrity() * 100);
  const goldPart = run.bonus > 0 ? ` · gold +${run.bonus} (${run.gold} seams)` : '';
  write(g, `${standing}% of the isle still stands${goldPart}`, FRAME_W / 2, 418, {
    size: 16,
    align: 'center',
    colour: 'rgba(255,240,220,0.7)',
  });

  // `best` is already updated to this run when it beat the record, so a tie at the top is a new best.
  if (best > 0 && Math.floor(run.time) <= best) {
    write(g, 'NEW BEST RUN', FRAME_W / 2, 454, {
      size: 16,
      weight: 800,
      align: 'center',
      colour: '#ffe08a',
      letter: '3px',
    });
  } else if (best > 0) {
    write(g, `best run ${formatTime(best)}`, FRAME_W / 2, 454, {
      size: 14,
      align: 'center',
      colour: 'rgba(255,240,220,0.6)',
    });
  }

  write(g, 'PRESS ENTER FOR A NEW ISLE', FRAME_W / 2, 496, {
    size: 19,
    weight: 800,
    align: 'center',
    colour: '#ffe9b8',
    letter: '2px',
  });
}

/** Defeat card: why the run ended, what was achieved, and one clear hint for the next try. */
function drawLostCard(g, game, best, t) {
  const { run } = game;
  g.fillStyle = 'rgba(12,6,24,0.7)';
  g.fillRect(0, 0, FRAME_W, FRAME_H);
  drawGoalBanner(g, 'LOST · THE SKY TOOK THE ISLE', t);

  write(g, 'THE ISLE FELL AWAY.', FRAME_W / 2, 258, {
    size: 50,
    weight: 800,
    align: 'center',
    colour: '#ffd0c0',
    letter: '4px',
  });
  write(g, run.lostReason, FRAME_W / 2, 294, {
    size: 17,
    align: 'center',
    colour: 'rgba(255,220,206,0.8)',
  });
  write(g, `Elapsed ${formatTime(run.time)}`, FRAME_W / 2, 316, {
    size: 15,
    align: 'center',
    colour: 'rgba(255,240,220,0.6)',
  });
  drawPips(g, run.delivered, 0, FRAME_W / 2 - 60, 358, 30, 12);
  write(g, `${run.delivered} of ${SHARDS_TO_WIN} shards fed`, FRAME_W / 2, 380, {
    size: 22,
    align: 'center',
    colour: 'rgba(255,240,220,0.9)',
  });
  write(g, 'The heart still waits in the sky.', FRAME_W / 2, 406, {
    size: 17,
    align: 'center',
    colour: 'rgba(255,240,220,0.65)',
  });
  write(g, 'Bridge out to the hanging shards early — the rim only gets thinner.', FRAME_W / 2, 430, {
    size: 14,
    align: 'center',
    colour: 'rgba(255,214,166,0.7)',
  });
  write(g, best > 0 ? `best run ${formatTime(best)}` : 'no completed run yet', FRAME_W / 2, 454, {
    size: 15,
    align: 'center',
    colour: 'rgba(255,240,220,0.55)',
  });
  write(g, 'PRESS R OR ENTER TO TRY AGAIN', FRAME_W / 2, 488, {
    size: 19,
    weight: 800,
    align: 'center',
    colour: '#ffe9b8',
    letter: '2px',
  });
  write(g, 'R restarts at once — a fresh isle, the same seed', FRAME_W / 2, 510, {
    size: 13,
    align: 'center',
    colour: 'rgba(255,236,204,0.5)',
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
      drawPauseCard(g, game, best);
      break;
    case MODE_WON:
      drawWinCard(g, game, best, t);
      break;
    case MODE_LOST:
      drawLostCard(g, game, best, t);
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
