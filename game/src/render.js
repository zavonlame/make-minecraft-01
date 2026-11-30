// Role: paints a frame of Skyfall Isle — sky, clouds, the block grid, the heart, shards, effects, walker, aim.
// The renderer owns no game state beyond the canvas, the palette and a short delivery-shake timer; it reads
// the game each frame and draws in a fixed order: backdrop, isle, glow and effects, walker, void, aim,
// vignette, then the HUD callback.
//
// Module boundary: this file only paints. It never mutates the world, the player or the run; the one piece
// of retained state, `deliverShake`, is screen feedback that decays on its own.
//
// Pass 2b feeds the frame three more layers of atmosphere: an inner breathing vignette over the existing
// corner shade, a slow independent breath on each cloud band (on top of the camera parallax), and a bright
// ring that keeps pulsing out from the Skyheart. It also paints the sparse cloudglass net and the pickaxe
// arc the player body now reports.
import { AIR, BLOCKS, CLOUD, CORE, GOLD, HOTBAR, PLAYER, SHARD, SKY_STOPS as SKY, TILE, VIEW, WORLD } from './config.js';
import { MARK_LIFE, MODE_LOST, MODE_PLAY, MODE_WON } from './game.js';

/** Move a hex colour toward white (positive amount) or black (negative). */
function tint(hex, amount) {
  const value = Number.parseInt(hex.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  const toward = (channel) => Math.round(amount >= 0 ? channel + (255 - channel) * amount : channel * (1 + amount));
  return `rgb(${toward(r)},${toward(g)},${toward(b)})`;
}

/** A stable per-cell hash in [0, 1), so grain and speckles never crawl between frames. */
function cellNoise(x, y) {
  let hash = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  const g = canvas.getContext('2d');

  /** Per block: its base face plus a slightly darker and lighter variant, picked per cell. */
  const faces = BLOCKS.map((block) => {
    if (!block.solid) return null;
    return [block.color, tint(block.color, -0.07), tint(block.color, 0.06)];
  });

  /** Short screen-shake timer owned by the renderer: bumped on a delivery, decayed every frame. */
  let deliverShake = 0;
  /** 0..1 progress of the light ring that spreads from the heart on a delivery; 1 means finished. */
  let deliverRipple = 1;
  let lastDelivered = 0;
  let lastFrame = performance.now() / 1000;

  /** A fixed field of twinkling stars for the upper sky. */
  const stars = Array.from({ length: 110 }, (_, i) => {
    const a = Math.sin(i * 12.9898) * 43758.5453;
    const b = Math.sin(i * 78.233) * 12345.6789;
    return {
      x: (a - Math.floor(a)) * VIEW.width,
      y: (b - Math.floor(b)) * VIEW.height * 0.62,
      r: 0.6 + Math.abs((a * 3) % 1) * 1.6,
      phase: b * 6,
    };
  });

  /**
   * A slow-warming day tint: the sky starts cool violet and drifts toward amber as shards are fed, so the
   * world visibly warms with progress instead of changing all at once on the win.
   */
  function paintDayTint(game) {
    const progress = Math.min(1, game.run.delivered / 5);
    const wash = g.createLinearGradient(0, 0, 0, VIEW.height);
    wash.addColorStop(0, `rgba(40,26,92,${0.2 - progress * 0.14})`);
    wash.addColorStop(0.6, `rgba(120,70,120,${0.05 + progress * 0.03})`);
    wash.addColorStop(1, `rgba(255,176,104,${0.03 + progress * 0.1})`);
    g.fillStyle = wash;
    g.fillRect(0, 0, VIEW.width, VIEW.height);
  }

  /* ------------------------------------------------------------- backdrop ---- */

  /** Sky gradient, soft bands and horizon haze, sun and halo, and the drifting star field. */
  function paintSky(t, cam) {
    const gradient = g.createLinearGradient(0, 0, 0, VIEW.height);
    SKY.forEach((colour, i) => gradient.addColorStop(i / (SKY.length - 1), colour));
    g.fillStyle = gradient;
    g.fillRect(0, 0, VIEW.width, VIEW.height);

    // Wide horizontal bands laid over the gradient, so the dusk reads as layers rather than one wash.
    const bandHeight = VIEW.height / SKY.length;
    for (let i = 0; i < SKY.length; i += 1) {
      g.globalAlpha = 0.07;
      g.fillStyle = SKY[i];
      g.fillRect(0, i * bandHeight, VIEW.width, bandHeight + 1);
    }
    g.globalAlpha = 1;

    // A warm haze lifting off the horizon, where the isle and its clouds sit in the light.
    const haze = g.createLinearGradient(0, VIEW.height * 0.42, 0, VIEW.height);
    haze.addColorStop(0, 'rgba(255,214,170,0)');
    haze.addColorStop(0.62, 'rgba(255,178,132,0.13)');
    haze.addColorStop(1, 'rgba(255,150,120,0.03)');
    g.fillStyle = haze;
    g.fillRect(0, VIEW.height * 0.42, VIEW.width, VIEW.height * 0.58);

    // The sun behind the isle: the source the whole palette is keyed from.
    const sunX = VIEW.width * 0.78 - cam.x * 0.03;
    const sunY = VIEW.height * 0.22 - cam.y * 0.04;
    const halo = g.createRadialGradient(sunX, sunY, 20, sunX, sunY, 340);
    halo.addColorStop(0, 'rgba(255,238,196,0.55)');
    halo.addColorStop(0.35, 'rgba(255,196,138,0.22)');
    halo.addColorStop(1, 'rgba(255,160,110,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, VIEW.width, VIEW.height);

    g.fillStyle = 'rgba(255,246,214,0.92)';
    g.beginPath();
    g.arc(sunX, sunY, 58, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,236,190,0.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(sunX, sunY, 74 + Math.sin(t * 0.8) * 2, 0, Math.PI * 2);
    g.stroke();

    for (const star of stars) {
      const twinkle = 0.35 + 0.35 * Math.sin(t * 1.4 + star.phase);
      g.fillStyle = `rgba(255,248,230,${twinkle * (0.25 + star.y / VIEW.height)})`;
      g.beginPath();
      g.arc(star.x + Math.sin(t * 0.2 + star.phase) * 3, star.y, star.r, 0, Math.PI * 2);
      g.fill();
    }
  }

  /** A flat bank of long cloud blobs, used by every parallax layer. */
  function cloudPuff(cx, cy, radius, colour, alpha) {
    g.fillStyle = colour;
    g.globalAlpha = alpha;
    for (let i = 0; i < 6; i += 1) {
      const shift = (i - 2.5) * radius * 0.42;
      const lift = Math.sin((i / 5) * Math.PI) * radius * 0.16;
      g.beginPath();
      g.ellipse(
        cx + shift,
        cy - lift,
        radius * (0.55 + 0.18 * Math.sin(i * 1.7 + cx)),
        radius * 0.34,
        0,
        0,
        Math.PI * 2,
      );
      g.fill();
    }
    g.globalAlpha = 1;
  }

  /** Four parallax cloud bands, each tied to a fraction of the camera's travel. */
  function paintClouds(t, cam) {
    const bands = [
      { y: 0.34, spacing: 460, r: 92, colour: '#ffd9c9', alpha: 0.1, speed: 3, parallax: 0.06 },
      { y: 0.52, spacing: 380, r: 74, colour: '#b58ac4', alpha: 0.12, speed: 6, parallax: 0.12 },
      { y: 0.72, spacing: 520, r: 110, colour: '#2b1c46', alpha: 0.16, speed: 10, parallax: 0.2 },
      { y: 1.02, spacing: 300, r: 78, colour: '#3b2257', alpha: 0.22, speed: 16, parallax: 0.3 },
    ];
    for (const band of bands) {
      // The camera supplies parallax and `t * speed` supplies wind; a slow sine adds a third, gentler
      // drift so the banks never move as one rigid sheet.
      const breath = Math.sin(t * 0.11 + band.parallax * 9) * 24;
      const drift = -(((cam.x * band.parallax + t * band.speed + breath) % band.spacing) + band.spacing) % band.spacing;
      for (let x = drift - band.spacing; x < VIEW.width + band.spacing; x += band.spacing) {
        const bob = Math.sin((x + band.spacing) * 0.004) * 18;
        cloudPuff(x, VIEW.height * band.y + bob, band.r, band.colour, band.alpha);
      }
    }

    // Thin high wisps, drifting faster than the banks, give the sky a far layer to sit behind.
    g.globalAlpha = 0.09;
    g.fillStyle = '#ffe6d6';
    const wispDrift = -((cam.x * 0.04 + t * 14) % 420);
    for (let x = wispDrift - 420; x < VIEW.width + 420; x += 420) {
      for (let i = 0; i < 3; i += 1) {
        g.beginPath();
        g.ellipse(x + i * 88, VIEW.height * 0.24 + i * 15, 128 - i * 24, 3.5, -0.05, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  /* ---------------------------------------------------------------- isle ---- */

  /** One cube: base face, lit top/left, shadowed base/right, then its grain. */
  function paintCube(x, y, id, cam, ox, oy) {
    const sx = Math.round(x * TILE - cam.x + ox);
    const sy = Math.round(y * TILE - cam.y + oy);
    const block = BLOCKS[id];
    g.fillStyle = faces[id][Math.floor(cellNoise(x, y) * 3)];
    g.fillRect(sx, sy, TILE, TILE);

    g.fillStyle = block.light;
    g.globalAlpha = 0.5;
    g.fillRect(sx, sy, TILE, 2);
    g.fillRect(sx, sy, 2, TILE);
    g.globalAlpha = 1;

    g.fillStyle = block.dark;
    g.globalAlpha = 0.45;
    g.fillRect(sx, sy + TILE - 2, TILE, 2);
    g.fillRect(sx + TILE - 2, sy, 2, TILE);
    g.globalAlpha = 1;

    const noise = cellNoise(x + 7, y + 3);
    g.fillStyle = block.dark;
    switch (block.grain) {
      case 'speck':
        g.globalAlpha = 0.25;
        for (let i = 0; i < 3; i += 1) {
          const px = sx + 3 + ((noise * 977 + i * 313) % (TILE - 8));
          const py = sy + 4 + ((noise * 613 + i * 197) % (TILE - 9));
          g.fillRect(px, py, 3, 3);
        }
        g.globalAlpha = 1;
        break;
      case 'brick':
        g.globalAlpha = 0.35;
        g.fillRect(sx, sy + TILE * 0.46, TILE, 2);
        g.fillRect(sx + (noise > 0.5 ? TILE * 0.3 : TILE * 0.66), sy, 2, TILE * 0.46);
        g.fillRect(sx + (noise > 0.5 ? TILE * 0.66 : TILE * 0.34), sy + TILE * 0.46, 2, TILE * 0.54);
        g.globalAlpha = 1;
        break;
      case 'glass':
        g.globalAlpha = 0.5;
        g.strokeStyle = block.light;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(sx + 5, sy + TILE - 6);
        g.lineTo(sx + TILE - 6, sy + 5);
        g.stroke();
        g.globalAlpha = 1;
        break;
      case 'crystal':
        g.globalAlpha = 0.6;
        g.fillStyle = block.light;
        g.beginPath();
        g.moveTo(sx + TILE / 2, sy + 3);
        g.lineTo(sx + TILE - 4, sy + TILE / 2);
        g.lineTo(sx + TILE / 2, sy + TILE - 3);
        g.lineTo(sx + 4, sy + TILE / 2);
        g.closePath();
        g.fill();
        g.globalAlpha = 1;
        break;
      case 'tuft':
        if (cellNoise(x, y - 1) > 0.55) {
          g.globalAlpha = 0.75;
          g.fillStyle = block.light;
          for (let i = 0; i < 3; i += 1) {
            const px = sx + 4 + i * 7;
            g.beginPath();
            g.moveTo(px - 2, sy + 1);
            g.lineTo(px, sy - 5 - ((noise * 10 + i) % 4));
            g.lineTo(px + 2, sy + 1);
            g.fill();
          }
          g.globalAlpha = 1;
        }
        break;
      default:
        break;
    }
  }

  /** Every visible solid cell, plus the crumb shadows under sky-touched blocks. Returns the shake offset. */
  function paintGrid(game, t, extraShake = 0) {
    const { world, camera } = game;
    const shake = Math.max(game.run.shake, extraShake);
    const ox = Math.sin(t * 47) * shake * 7;
    const oy = Math.cos(t * 53) * shake * 6;
    const x0 = Math.floor(camera.x / TILE) - 1;
    const y0 = Math.floor(camera.y / TILE) - 1;
    const x1 = x0 + VIEW.width / TILE + 2;
    const y1 = y0 + VIEW.height / TILE + 2;

    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const id = world.get(x, y);
        if (id === AIR || id === CORE) continue;
        paintCube(x, y, id, camera, ox, oy);
      }
    }

    // A couple of dark crumbs under any block open to the sky.
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const id = world.get(x, y);
        if (id === AIR || id === CORE) continue;
        if (world.get(x, y + 1) !== AIR) continue;
        const n = cellNoise(x * 3, y * 5);
        const sx = x * TILE - camera.x + ox;
        const sy = y * TILE - camera.y + oy + TILE;
        g.globalAlpha = 0.35;
        g.fillRect(sx + 4 + n * 8, sy, 3, 2 + n * 4);
        g.fillRect(sx + 14 - n * 6, sy, 2, 2 + (1 - n) * 3);
        g.globalAlpha = 1;
      }
    }

    return { ox, oy };
  }

  /** Additive halos around cloudglass and loose shards. */
  function paintGlow(game, t, ox, oy) {
    const { world, camera } = game;
    const x0 = Math.floor(camera.x / TILE) - 2;
    const y0 = Math.floor(camera.y / TILE) - 2;
    const x1 = x0 + VIEW.width / TILE + 4;
    const y1 = y0 + VIEW.height / TILE + 4;

    g.globalCompositeOperation = 'lighter';
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const id = world.get(x, y);
        if (id !== CLOUD && id !== SHARD) continue;
        const block = BLOCKS[id];
        const sx = (x + 0.5) * TILE - camera.x + ox;
        const sy = (y + 0.5) * TILE - camera.y + oy;
        const pulse =
          id === SHARD ? 1.55 + Math.sin(t * 3.4 + x * 0.7 + y * 0.4) * 0.4 : 0.75;
        const glow = g.createRadialGradient(sx, sy, 2, sx, sy, TILE * 2.2 * pulse);
        glow.addColorStop(0, block.glow);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = glow;
        g.fillRect(sx - TILE * 3, sy - TILE * 3, TILE * 6, TILE * 6);
      }
    }
    g.globalCompositeOperation = 'source-over';
  }

  /**
   * A slow four-point glint on every golden seam in view. Gold is the one block worth detouring for, so it
   * advertises itself through the rock instead of waiting to be discovered by chance.
   */
  function paintGoldGlints(game, t, ox, oy) {
    const { world, camera } = game;
    const x0 = Math.floor(camera.x / TILE) - 1;
    const y0 = Math.floor(camera.y / TILE) - 1;
    const x1 = x0 + VIEW.width / TILE + 2;
    const y1 = y0 + VIEW.height / TILE + 2;

    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (world.get(x, y) !== GOLD) continue;
        const sx = (x + 0.5) * TILE - camera.x + ox;
        const sy = (y + 0.5) * TILE - camera.y + oy;
        const beat = 0.5 + 0.5 * Math.sin(t * 2.1 + cellNoise(x, y) * 6.28);
        const glow = g.createRadialGradient(sx, sy, 1, sx, sy, TILE * 0.9);
        glow.addColorStop(0, `rgba(255,236,170,${0.2 + beat * 0.25})`);
        glow.addColorStop(1, 'rgba(255,190,80,0)');
        g.fillStyle = glow;
        g.fillRect(sx - TILE, sy - TILE, TILE * 2, TILE * 2);

        // A pin-point cross, sized by the beat, so the glint reads even at the edge of the screen.
        const arm = 2 + beat * 3;
        g.strokeStyle = `rgba(255,244,190,${0.2 + beat * 0.55})`;
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(sx - arm, sy);
        g.lineTo(sx + arm, sy);
        g.moveTo(sx, sy - arm);
        g.lineTo(sx, sy + arm);
        g.stroke();
      }
    }
    g.restore();
  }

  /**
   * The delivery's expanding ring of light at the heart. It starts the frame a shard is counted and widens
   * past the heart's aura, so the moment of feeding has a shape as well as a shake.
   */
  function paintDeliveryRipple(game, ox, oy) {
    if (deliverRipple >= 1) return;
    const { world, camera } = game;
    const sx = world.corePoint.x * TILE - camera.x + ox;
    const sy = world.corePoint.y * TILE - camera.y + oy;
    const fade = 1 - deliverRipple;

    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let ring = 0; ring < 2; ring += 1) {
      const phase = Math.min(1, deliverRipple + ring * 0.16);
      const radius = TILE * (1.2 + phase * 8.5);
      g.strokeStyle = `rgba(255,${ring === 0 ? 224 : 196},${ring === 0 ? 150 : 110},${fade * (0.6 - ring * 0.28)})`;
      g.lineWidth = 4.5 * (1 - phase) + 0.6;
      g.beginPath();
      g.arc(sx, sy, radius, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  }

  /** Four rotating petals and a hot centre on every shard still in the world. */
  function paintShardSparkle(game, t, ox, oy) {
    const { world, camera } = game;
    for (const shard of world.state.shards) {
      if (world.get(shard.x, shard.y) !== SHARD) continue;
      const sx = (shard.x + 0.5) * TILE - camera.x + ox;
      const sy = (shard.y + 0.5) * TILE - camera.y + oy;
      if (sx < -80 || sx > VIEW.width + 80 || sy < -80 || sy > VIEW.height + 80) continue;

      // A slow pulse and an expanding ring, so a shard reads as a live beacon in a single frame.
      const beat = 0.5 + 0.5 * Math.sin(t * 2.6 + shard.x * 0.7);
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = `rgba(255,226,138,${0.22 + beat * 0.4})`;
      g.lineWidth = 1.8 + beat;
      g.beginPath();
      g.arc(sx, sy, TILE * (0.72 + beat * 0.6), 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = `rgba(255,240,190,${0.1 + beat * 0.18})`;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(sx, sy, TILE * (1.5 + beat * 0.9), 0, Math.PI * 2);
      g.stroke();
      g.globalCompositeOperation = 'source-over';
      g.restore();

      g.save();
      g.translate(sx, sy);
      g.rotate(t * 0.9);
      g.scale(0.92 + beat * 0.22, 0.92 + beat * 0.22);
      g.fillStyle = 'rgba(255,246,200,0.9)';
      for (let i = 0; i < 4; i += 1) {
        g.rotate(Math.PI / 2);
        g.beginPath();
        g.moveTo(0, -TILE * 0.62);
        g.lineTo(3, 0);
        g.lineTo(0, TILE * 0.2);
        g.lineTo(-3, 0);
        g.closePath();
        g.fill();
      }
      g.restore();

      g.fillStyle = '#fff6cc';
      g.beginPath();
      g.arc(sx, sy, 3.4, 0, Math.PI * 2);
      g.fill();
    }
  }

  /** The Skyheart crystal: pulsing halo, orbiting motes, faceted body and one socket per shard fed. */
  function paintHeart(game, t, ox, oy) {
    const { world, camera, run } = game;
    const sx = world.corePoint.x * TILE - camera.x + ox;
    const sy = world.corePoint.y * TILE - camera.y + oy;
    if (sx < -400 || sx > VIEW.width + 400 || sy < -400 || sy > VIEW.height + 400) return;

    // A whole heart throws long rays, so the win reads even before the card arrives.
    if (run.mode === MODE_WON) {
      g.save();
      g.translate(sx, sy);
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 12; i += 1) {
        const angle = (i / 12) * Math.PI * 2 + t * 0.15;
        const length = TILE * (5 + Math.sin(t * 2.4 + i) * 1.2);
        const ray = g.createLinearGradient(0, 0, Math.cos(angle) * length, Math.sin(angle) * length);
        ray.addColorStop(0, 'rgba(255,238,184,0.5)');
        ray.addColorStop(1, 'rgba(255,190,110,0)');
        g.strokeStyle = ray;
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(Math.cos(angle) * length, Math.sin(angle) * length);
        g.stroke();
      }
      g.globalCompositeOperation = 'source-over';
      g.restore();
    }

    const beat = 1 + Math.sin(t * 2.1) * 0.05 + run.delivered * 0.03;
    const reach = TILE * (5.2 + run.delivered * 0.4) * beat;

    // A wide, faint outer aura beyond the inner halo, so the heart lights the rock around it.
    const aura = g.createRadialGradient(sx, sy, reach * 0.55, sx, sy, reach * 2.2);
    aura.addColorStop(0, 'rgba(255,190,120,0.13)');
    aura.addColorStop(1, 'rgba(255,150,90,0)');
    g.fillStyle = aura;
    g.fillRect(sx - reach * 2.2, sy - reach * 2.2, reach * 4.4, reach * 4.4);
    const glow = g.createRadialGradient(sx, sy, 4, sx, sy, reach);
    glow.addColorStop(0, 'rgba(255,238,186,0.85)');
    glow.addColorStop(0.35, 'rgba(255,178,96,0.35)');
    glow.addColorStop(1, 'rgba(255,140,80,0)');
    g.fillStyle = glow;
    g.fillRect(sx - reach, sy - reach, reach * 2, reach * 2);

    // A ring that keeps leaving the crystal: one bright pulse on a slow loop, plus a second, fainter echo.
    const pulse = (t * 0.55) % 1;
    for (let ring = 0; ring < 2; ring += 1) {
      const phase = Math.min(1, pulse + ring * 0.34);
      g.strokeStyle = `rgba(255,226,158,${(1 - phase) * (ring === 0 ? 0.5 : 0.22)})`;
      g.lineWidth = 3 * (1 - phase) + 0.5;
      g.beginPath();
      g.arc(sx, sy, TILE * (1.1 + phase * 4.6), 0, Math.PI * 2);
      g.stroke();
    }

    for (let i = 0; i < 7; i += 1) {
      const angle = t * 0.7 + (i / 7) * Math.PI * 2;
      const radius = TILE * (1.9 + Math.sin(t * 1.6 + i) * 0.35);
      g.fillStyle = 'rgba(255,232,168,0.75)';
      g.beginPath();
      g.arc(sx + Math.cos(angle) * radius, sy + Math.sin(angle) * radius * 0.7, 2.2, 0, Math.PI * 2);
      g.fill();
    }

    g.save();
    g.translate(sx, sy);
    g.scale(beat, beat);

    const body = g.createLinearGradient(0, -TILE * 2.1, 0, TILE * 2.2);
    body.addColorStop(0, '#fff3cd');
    body.addColorStop(0.45, '#ffc15e');
    body.addColorStop(1, '#e08831');
    g.fillStyle = body;
    g.beginPath();
    g.moveTo(0, -TILE * 2);
    g.lineTo(TILE * 1.35, -TILE * 0.1);
    g.lineTo(0, TILE * 2.2);
    g.lineTo(-TILE * 1.35, -TILE * 0.1);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(255,255,240,0.75)';
    g.lineWidth = 1.5;
    g.stroke();

    // A bright facet down the left of the crystal.
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.beginPath();
    g.moveTo(0, -TILE * 1.75);
    g.lineTo(TILE * 0.5, -TILE * 0.1);
    g.lineTo(0, TILE * 1.7);
    g.closePath();
    g.fill();

    for (let i = 0; i < 5; i += 1) {
      const filled = i < run.delivered;
      const angle = -Math.PI / 2 + (i / 5) * Math.PI * 2;
      const px = Math.cos(angle) * TILE * 2.4;
      const py = Math.sin(angle) * TILE * 1.9;
      g.fillStyle = filled ? 'rgba(255,247,208,0.95)' : 'rgba(90,60,90,0.55)';
      g.beginPath();
      g.arc(px, py, filled ? 3.4 : 2.4, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  /** Jagged warning cracks on cells the crumble has marked. */
  function paintCracks(game, t, ox, oy) {
    const { world, camera } = game;
    for (const crack of world.state.cracks) {
      const wobbleX = Math.sin(t * 40) * 1.5;
      const wobbleY = Math.cos(t * 37) * 1.5;
      const sx = crack.x * TILE - camera.x + ox + wobbleX;
      const sy = crack.y * TILE - camera.y + oy + wobbleY;
      const urgency = 1 - Math.max(0, Math.min(1, crack.t / 1.4));

      g.globalAlpha = 0.55 + urgency * 0.45;
      g.strokeStyle = '#ff8fb0';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(sx + 4, sy + 3);
      g.lineTo(sx + 10, sy + 10);
      g.lineTo(sx + 7, sy + 15);
      g.lineTo(sx + 14, sy + 21);
      g.stroke();
      g.beginPath();
      g.moveTo(sx + 19, sy + 4);
      g.lineTo(sx + 13, sy + 11);
      g.lineTo(sx + 17, sy + 16);
      g.stroke();
      g.globalAlpha = 1;

      g.strokeStyle = `rgba(255,150,180,${0.25 + urgency * 0.4})`;
      g.lineWidth = 2;
      g.strokeRect(sx + 1, sy + 1, TILE - 2, TILE - 2);
    }
  }

  /**
   * The staged mining charge. Each third of the wind-up adds a branch to the crack, thickens and warms it,
   * throws a few chips, and lights another of the three stage pips under the cell — so a held dig is legible
   * at a glance, and the last stage visibly strains before the block gives way.
   */
  function paintCharge(game, t, ox, oy) {
    const { charge, chargeCell } = game.run;
    if (charge <= 0.04 || chargeCell.x < 0) return;
    const stage = Math.min(3, Math.ceil(charge * 3));
    const sx = chargeCell.x * TILE - game.camera.x + ox;
    const sy = chargeCell.y * TILE - game.camera.y + oy;
    const warmth = 0.45 + stage * 0.18;

    g.save();

    // Each stage lays a brighter coat over the whole cell, so the crack is not the only signal.
    g.globalAlpha = 0.05 + stage * 0.045;
    g.fillStyle = '#ffcf8a';
    g.fillRect(sx + 1, sy + 1, TILE - 2, TILE - 2);
    g.globalAlpha = 1;

    // A full-frame ring fills clockwise with the charge: a third, two thirds, ready.
    g.strokeStyle = `rgba(255,214,150,${0.25 + charge * 0.45})`;
    g.lineWidth = 2 + stage * 0.6;
    g.beginPath();
    g.arc(sx + TILE / 2, sy + TILE / 2, TILE * 0.62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * charge);
    g.stroke();

    g.strokeStyle = `rgba(255,${Math.round(222 - stage * 40)},${Math.round(200 - stage * 52)},${warmth + 0.35})`;
    g.lineWidth = 2.2 + stage * 0.7;
    g.lineCap = 'round';

    // The first crack is always there; the second and third branch off it as the charge builds.
    g.beginPath();
    g.moveTo(sx + 4, sy + 2);
    g.lineTo(sx + 9, sy + 9);
    g.lineTo(sx + 6, sy + 15);
    g.stroke();
    if (stage >= 2) {
      g.beginPath();
      g.moveTo(sx + 9, sy + 9);
      g.lineTo(sx + 17, sy + 12);
      g.lineTo(sx + 21, sy + 20);
      g.stroke();
    }
    if (stage >= 3) {
      g.beginPath();
      g.moveTo(sx + 9, sy + 9);
      g.lineTo(sx + 7, sy + 3);
      g.moveTo(sx + 17, sy + 12);
      g.lineTo(sx + 20, sy + 5);
      g.moveTo(sx + 12, sy + 16);
      g.lineTo(sx + 19, sy + 22);
      g.stroke();
    }

    // Chips off the working point: small, short-lived specks that speed up with the stage.
    for (let i = 0; i < stage + 2; i += 1) {
      const seed = Math.sin((chargeCell.x * 37 + chargeCell.y * 91 + i * 53.7) * 12.9898) * 43758.5453;
      const phase = (t * (2.2 + stage * 0.8) + (seed - Math.floor(seed))) % 1;
      const angle = (seed - Math.floor(seed)) * Math.PI * 2;
      const travel = phase * (6 + stage * 3);
      g.fillStyle = `rgba(255,226,164,${(1 - phase) * 0.9})`;
      g.fillRect(
        sx + TILE / 2 + Math.cos(angle) * travel,
        sy + TILE / 2 + Math.sin(angle) * travel + phase * phase * 7,
        2 + stage * 0.4,
        2 + stage * 0.4,
      );
    }

    // Three stage pips under the cell: one lights per third of the wind-up.
    for (let i = 0; i < 3; i += 1) {
      const chip = i < stage;
      g.fillStyle = chip ? '#ffe1a3' : 'rgba(255,225,170,0.22)';
      g.beginPath();
      g.arc(sx + TILE / 2 + (i - 1) * 9, sy + TILE + 6, chip ? 2.8 : 2, 0, Math.PI * 2);
      g.fill();
    }

    // A hot spot at the working point, breathing with the charge.
    const glow = 0.28 + Math.sin(t * 18) * 0.08 + stage * 0.13;
    g.fillStyle = `rgba(255,228,170,${glow})`;
    g.beginPath();
    g.arc(sx + 9, sy + 9, 3 + stage * 1.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  /** Sparks, chips and tumbling blocks, each with the fade its kind deserves. */
  function paintParticles(game, cam, ox, oy) {
    for (const p of game.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / (p.max || 1)));
      const sx = p.x * TILE - cam.x + ox;
      const sy = p.y * TILE - cam.y + oy;

      if (p.kind === 'spark') {
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = p.color;
        g.globalAlpha = alpha;
        g.beginPath();
        g.arc(sx, sy, p.size * alpha + 0.6, 0, Math.PI * 2);
        g.fill();
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
      } else if (p.kind === 'text') {
        g.save();
        g.globalAlpha = Math.min(1, alpha * 1.4);
        g.font = `800 ${p.size}px system-ui, sans-serif`;
        g.textAlign = 'center';
        g.lineWidth = 4;
        g.strokeStyle = 'rgba(40,18,20,0.55)';
        g.strokeText(p.label, sx, sy);
        g.fillStyle = p.color;
        g.fillText(p.label, sx, sy);
        g.restore();
      } else if (p.kind === 'block') {
        g.save();
        g.translate(sx, sy);
        g.rotate(p.rot);
        g.globalAlpha = Math.min(1, alpha * 1.6);
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        g.strokeStyle = 'rgba(0,0,0,0.35)';
        g.lineWidth = 1;
        g.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size);
        g.restore();
        g.globalAlpha = 1;
      } else {
        g.save();
        g.translate(sx, sy);
        g.rotate(p.rot);
        g.globalAlpha = Math.min(1, alpha * 1.5);
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        g.restore();
        g.globalAlpha = 1;
      }
    }
  }

  /** A bright pulse over the cell the player just dug, built on, or was refused. */
  function paintMark(game, ox, oy) {
    const { mark } = game.run;
    if (mark.t <= 0 || mark.x < 0) return;
    const fade = Math.min(1, mark.t / MARK_LIFE);
    const sx = mark.x * TILE - game.camera.x + ox;
    const sy = mark.y * TILE - game.camera.y + oy;
    const grow = (1 - fade) * 7;
    const colour =
      mark.kind === 'refused'
        ? `rgba(255,120,150,${fade * 0.9})`
        : mark.kind === 'place'
          ? `rgba(160,255,214,${fade * 0.85})`
          : `rgba(255,255,255,${fade * 0.8})`;

    g.save();
    g.strokeStyle = colour;
    g.lineWidth = 2 + fade * 1.5;
    g.strokeRect(sx + 1 - grow, sy + 1 - grow, TILE - 2 + grow * 2, TILE - 2 + grow * 2);
    if (mark.kind === 'place') {
      g.globalAlpha = fade * 0.18;
      g.fillStyle = '#a7ffd8';
      g.fillRect(sx + 2, sy + 2, TILE - 4, TILE - 4);
    }
    g.restore();
  }

  /** The walker: legs, cloak, scarf, hood and visor, plus a carried shard at the shoulder. */
  function paintWalker(game, t, ox, oy) {
    const { player, camera, run } = game;
    const body = player.body;
    const px = (body.x + 0.5) * TILE - camera.x + ox;
    const feet = (body.y + 1.6) * TILE - camera.y + oy;
    const s = TILE / 24;
    const swing = body.onGround ? Math.sin(body.walk) : 0.35;
    const lean = body.onGround ? Math.min(1, Math.abs(body.vx) / 6) : 0.6;

    g.save();
    g.translate(px, feet);
    g.scale(body.facing, 1);
    // Squash on a landing and stretch in flight, both anchored at the feet so the walker never floats.
    const squash = body.squash ?? 0;
    const stretch = body.stretch ?? 0;
    g.scale(1 + squash * 0.2, 1 - squash * 0.22 + stretch);

    // Legs, striding when grounded.
    g.strokeStyle = '#1f5e68';
    g.lineWidth = 4 * s;
    g.lineCap = 'round';
    for (const dir of [-1, 1]) {
      const stride = swing * 4 * s * dir;
      g.beginPath();
      g.moveTo(dir * 2 * s, -7 * s);
      g.lineTo(dir * 2 * s + stride, 0);
      g.stroke();
    }

    // Cloak, leaning into a run.
    const cloak = g.createLinearGradient(0, -22 * s, 0, -4 * s);
    cloak.addColorStop(0, '#43b7b0');
    cloak.addColorStop(1, '#1f6f78');
    g.fillStyle = cloak;
    g.beginPath();
    g.moveTo(-6.5 * s, -20 * s);
    g.lineTo(6.5 * s, -20 * s);
    g.lineTo(8.5 * s - lean * 2 * s, -7 * s);
    g.quadraticCurveTo(0, -3 * s, -8.5 * s + lean * 2 * s, -7 * s);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(150,242,230,0.8)';
    g.lineWidth = 1.4 * s;
    g.stroke();

    // Scarf, streaming behind.
    g.fillStyle = '#ff9bb4';
    g.beginPath();
    g.moveTo(-1 * s, -21 * s);
    g.quadraticCurveTo(-11 * s - lean * 7 * s, -19 * s + Math.sin(t * 8) * 2, -15 * s - lean * 9 * s, -13 * s);
    g.lineTo(-9 * s, -16 * s);
    g.closePath();
    g.fill();

    // Hood and visor.
    g.fillStyle = '#2a8d8b';
    g.beginPath();
    g.arc(0, -25 * s, 7.4 * s, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#0f2b33';
    g.beginPath();
    g.ellipse(2.2 * s, -25 * s, 4.4 * s, 3.4 * s, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(170,255,246,0.95)';
    g.beginPath();
    g.arc(3.4 * s, -26 * s, 1.2 * s, 0, Math.PI * 2);
    g.fill();

    // The pickaxe swing: a short arc from the shoulder that peaks mid-swing and tucks away cleanly.
    if (body.swing > 0) {
      const progress = 1 - body.swing / PLAYER.swingTime;
      const angle = -1.15 + progress * 1.65;
      const reach = (14 + Math.sin(progress * Math.PI) * 7) * s;
      g.save();
      g.strokeStyle = '#d8c7a8';
      g.lineWidth = 2.2 * s;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(4 * s, -17 * s);
      g.lineTo(4 * s + Math.cos(angle) * reach, -17 * s + Math.sin(angle) * reach);
      g.stroke();
      g.fillStyle = '#b9c7d6';
      g.fillRect(4 * s + Math.cos(angle) * reach - 2 * s, -17 * s + Math.sin(angle) * reach - 2 * s, 5 * s, 4 * s);
      g.restore();
    }

    if (run.carried > 0) {
      const bob = Math.sin(t * 4) * 1.4 * s;
      // A warm halo at the shoulder says plainly that a shard is being carried.
      g.save();
      g.globalCompositeOperation = 'lighter';
      const halo = g.createRadialGradient(-5 * s, -18 * s, 1, -5 * s, -18 * s, 16 * s);
      halo.addColorStop(0, 'rgba(255,226,150,0.5)');
      halo.addColorStop(1, 'rgba(255,180,80,0)');
      g.fillStyle = halo;
      g.beginPath();
      g.arc(-5 * s, -18 * s, 16 * s, 0, Math.PI * 2);
      g.fill();
      g.restore();

      g.save();
      g.translate(-5 * s, -18 * s + bob);
      g.rotate(Math.PI / 4);
      g.fillStyle = '#fff3c4';
      g.strokeStyle = 'rgba(255,186,86,0.95)';
      g.lineWidth = 1.2 * s;
      g.fillRect(-2.4 * s, -2.4 * s, 4.8 * s, 4.8 * s);
      g.strokeRect(-2.4 * s, -2.4 * s, 4.8 * s, 4.8 * s);
      g.restore();
    }
    g.restore();
  }

  /**
   * RetiCle on a minable cell, or the dashed ghost of the block that would be built on an empty one.
   * A shard target turns gold, a cracking cell turns warning pink, and the bracket breathes while the
   * mouse button is held so the dig itself feels continuous.
   */
  function paintAim(game, mouse, t) {
    if (!mouse) return;
    const { world, player, run } = game;
    const cell = game.cellAt(mouse.x, mouse.y);
    const reachable = player.reaches(cell.x, cell.y);
    if (!reachable) return;

    const sx = cell.x * TILE - game.camera.x;
    const sy = cell.y * TILE - game.camera.y;
    const id = world.get(cell.x, cell.y);
    const cracked = world.isCracked(cell.x, cell.y);
    const holding = run.digClock > 0;

    if (id !== AIR && id !== CORE) {
      const accent = id === SHARD ? 'rgba(255,226,142,0.95)' : cracked ? 'rgba(255,150,180,0.95)' : 'rgba(255,255,255,0.85)';
      g.strokeStyle = accent;
      g.lineWidth = id === SHARD ? 2.6 : 2;
      if (holding) g.lineWidth += 0.8 + Math.sin(t * 22) * 0.6;
      const corner = 7;
      const corners = [
        [sx, sy, 1, 1],
        [sx + TILE, sy, -1, 1],
        [sx, sy + TILE, 1, -1],
        [sx + TILE, sy + TILE, -1, -1],
      ];
      for (const [cx, cy, dx, dy] of corners) {
        g.beginPath();
        g.moveTo(cx + dx * corner, cy);
        g.lineTo(cx, cy);
        g.lineTo(cx, cy + dy * corner);
        g.stroke();
      }
    } else {
      g.globalAlpha = 0.35;
      g.fillStyle = faces[HOTBAR[run.slot]][0];
      g.fillRect(sx + 2, sy + 2, TILE - 4, TILE - 4);
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(255,255,255,0.6)';
      g.setLineDash([4, 4]);
      g.lineWidth = 1.5;
      g.strokeRect(sx + 2, sy + 2, TILE - 4, TILE - 4);
      g.setLineDash([]);
    }
  }

  /** The dark below the void line, with streaks of far cloud for depth. */
  function paintVoid(t, cam, ox, oy) {
    const top = WORLD.voidY * TILE - cam.y + oy - TILE * 3;
    if (top > VIEW.height) return;

    const fade = g.createLinearGradient(0, top, 0, VIEW.height);
    fade.addColorStop(0, 'rgba(24,12,42,0)');
    fade.addColorStop(0.55, 'rgba(18,9,34,0.55)');
    fade.addColorStop(1, 'rgba(9,4,20,0.95)');
    g.fillStyle = fade;
    g.fillRect(0, top, VIEW.width, VIEW.height - top);

    g.globalAlpha = 0.18;
    g.fillStyle = '#8a6aa8';
    for (let i = 0; i < 4; i += 1) {
      const y = top + 60 + i * 46;
      const offset = (cam.x * 0.5 + t * 12) % 260;
      for (let x = -offset; x < VIEW.width; x += 260) {
        g.beginPath();
        g.ellipse(x + i * 60, y, 120, 8, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  /** The live safety-net tiles: faint cloudglass links with a slow shimmer along the row. */
  function paintNet(game, t, ox, oy) {
    const { camera } = game;
    const sy = game.world.netRow * TILE - camera.y + oy;
    if (sy < -TILE || sy > VIEW.height + TILE) return;
    g.save();
    for (const cell of game.world.netCells()) {
      const sx = cell.x * TILE - camera.x + ox;
      if (sx < -TILE || sx > VIEW.width + TILE) continue;
      const shimmer = 0.5 + 0.5 * Math.sin(t * 1.7 + cell.x * 0.6);
      g.strokeStyle = `rgba(205,233,247,${0.2 + shimmer * 0.3})`;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(sx + 2, sy + TILE / 2);
      g.lineTo(sx + TILE / 2, sy + 2);
      g.lineTo(sx + TILE - 2, sy + TILE / 2);
      g.lineTo(sx + TILE / 2, sy + TILE - 2);
      g.closePath();
      g.stroke();
      g.fillStyle = `rgba(205,233,247,${0.08 + shimmer * 0.08})`;
      g.fill();
    }
    g.restore();
  }

  /** Soft darkened corners, an inner breathing shade, plus a wash of gold on a win and cold blue on a fall. */
  function paintVignette(mode, t) {
    // `washTint` deliberately shadows nothing: the module-level `tint()` is a colour helper.

    const vignette = g.createRadialGradient(
      VIEW.width / 2,
      VIEW.height / 2,
      VIEW.height * 0.35,
      VIEW.width / 2,
      VIEW.height / 2,
      VIEW.height * 0.95,
    );
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(8,4,18,0.55)');
    g.fillStyle = vignette;
    g.fillRect(0, 0, VIEW.width, VIEW.height);

    // A second, inner vignette that breathes by a few percent, so the corners feel lit rather than painted on.
    const breathe = 0.05 + 0.03 * Math.sin(t * 0.9);
    const inner = g.createRadialGradient(
      VIEW.width / 2,
      VIEW.height / 2,
      VIEW.height * 0.2,
      VIEW.width / 2,
      VIEW.height / 2,
      VIEW.height * 0.8,
    );
    inner.addColorStop(0, 'rgba(0,0,0,0)');
    inner.addColorStop(1, `rgba(10,5,22,${breathe})`);
    g.fillStyle = inner;
    g.fillRect(0, 0, VIEW.width, VIEW.height);

    const washTint = mode === MODE_WON ? [255, 196, 110, 0.22] : mode === MODE_LOST ? [96, 150, 220, 0.24] : null;
    if (!washTint) return;
    const [r, gr, b, a] = washTint;
    const wash = g.createRadialGradient(
      VIEW.width / 2,
      VIEW.height / 2,
      VIEW.height * 0.25,
      VIEW.width / 2,
      VIEW.height / 2,
      VIEW.height * 1.05,
    );
    wash.addColorStop(0, `rgba(${r},${gr},${b},0)`);
    wash.addColorStop(1, `rgba(${r},${gr},${b},${a})`);
    g.fillStyle = wash;
    g.fillRect(0, 0, VIEW.width, VIEW.height);
  }

  /** Paint one whole frame, ending with the HUD callback when one is supplied. */
  function frame(game, mouse, best, hud) {
    const t = performance.now() / 1000;
    const cam = game.camera;
    g.setTransform(1, 0, 0, 1, 0, 0);

    // A fresh shard delivery kicks the camera for a moment; the kick decays on its own, so the renderer
    // needs no help from the simulation to show it.
    const sinceLast = Math.min(0.1, Math.max(0, t - lastFrame));
    if (game.run.delivered > lastDelivered) {
      deliverShake = 0.5;
      deliverRipple = 0;
    }
    lastDelivered = game.run.delivered;
    deliverShake = Math.max(0, deliverShake - sinceLast * 2.6);
    deliverRipple = Math.min(1, deliverRipple + sinceLast * 1.5);
    lastFrame = t;

    paintSky(t, cam);
    paintClouds(t, cam);
    paintDayTint(game);
    const { ox, oy } = paintGrid(game, t, deliverShake);
    paintGlow(game, t, ox, oy);
    paintGoldGlints(game, t, ox, oy);
    paintShardSparkle(game, t, ox, oy);
    paintHeart(game, t, ox, oy);
    paintDeliveryRipple(game, ox, oy);
    paintCracks(game, t, ox, oy);
    paintCharge(game, t, ox, oy);
    paintParticles(game, cam, ox, oy);
    paintWalker(game, t, ox, oy);
    paintMark(game, ox, oy);
    paintNet(game, t, ox, oy);
    paintVoid(t, cam, ox, oy);
    if (game.run.mode === MODE_PLAY) paintAim(game, mouse, t);
    paintVignette(game.run.mode, t);
    if (hud) hud(game, best, t);
  }

  return { draw: frame };
}
