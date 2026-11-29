// Role: paints a frame of Skyfall Isle — sky, clouds, the block grid, the heart, shards, effects, walker, aim.
// The renderer owns no state beyond the canvas and the palette; it reads the game each frame and draws in a
// fixed order: backdrop, isle, glow and effects, walker, void, aim, vignette, then the HUD callback.
import { AIR, BLOCKS, CLOUD, CORE, HOTBAR, SHARD, SKY, TILE, VIEW, WORLD } from './config.js';
import { MODE_PLAY } from './game.js';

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

  /* ------------------------------------------------------------- backdrop ---- */

  /** Sky gradient, sun and halo, and the drifting star field. */
  function paintSky(t, cam) {
    const gradient = g.createLinearGradient(0, 0, 0, VIEW.height);
    SKY.forEach((colour, i) => gradient.addColorStop(i / (SKY.length - 1), colour));
    g.fillStyle = gradient;
    g.fillRect(0, 0, VIEW.width, VIEW.height);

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
      const drift = -((cam.x * band.parallax + t * band.speed) % band.spacing);
      for (let x = drift - band.spacing; x < VIEW.width + band.spacing; x += band.spacing) {
        const bob = Math.sin((x + band.spacing) * 0.004) * 18;
        cloudPuff(x, VIEW.height * band.y + bob, band.r, band.colour, band.alpha);
      }
    }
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
  function paintGrid(game, t) {
    const { world, camera } = game;
    const ox = Math.sin(t * 47) * game.run.shake * 7;
    const oy = Math.cos(t * 53) * game.run.shake * 6;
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
        const pulse = id === SHARD ? 1.4 + Math.sin(t * 3 + x) * 0.25 : 0.75;
        const glow = g.createRadialGradient(sx, sy, 2, sx, sy, TILE * 2.2 * pulse);
        glow.addColorStop(0, block.glow);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = glow;
        g.fillRect(sx - TILE * 3, sy - TILE * 3, TILE * 6, TILE * 6);
      }
    }
    g.globalCompositeOperation = 'source-over';
  }

  /** Four rotating petals and a hot centre on every shard still in the world. */
  function paintShardSparkle(game, t, ox, oy) {
    const { world, camera } = game;
    for (const shard of world.state.shards) {
      if (world.get(shard.x, shard.y) !== SHARD) continue;
      const sx = (shard.x + 0.5) * TILE - camera.x + ox;
      const sy = (shard.y + 0.5) * TILE - camera.y + oy;
      if (sx < -80 || sx > VIEW.width + 80 || sy < -80 || sy > VIEW.height + 80) continue;

      g.save();
      g.translate(sx, sy);
      g.rotate(t * 0.9);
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

    const beat = 1 + Math.sin(t * 2.1) * 0.05 + run.delivered * 0.03;
    const reach = TILE * (5.2 + run.delivered * 0.4) * beat;
    const glow = g.createRadialGradient(sx, sy, 4, sx, sy, reach);
    glow.addColorStop(0, 'rgba(255,238,186,0.85)');
    glow.addColorStop(0.35, 'rgba(255,178,96,0.35)');
    glow.addColorStop(1, 'rgba(255,140,80,0)');
    g.fillStyle = glow;
    g.fillRect(sx - reach, sy - reach, reach * 2, reach * 2);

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

    if (run.carried > 0) {
      const bob = Math.sin(t * 4) * 1.4 * s;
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

  /** Bracket on a minable cell, dashed ghost of the block that would be built on an empty one. */
  function paintAim(game, mouse) {
    const { world, player, run } = game;
    const cell = game.cellAt(mouse.x, mouse.y);
    if (!player.reaches(cell.x, cell.y)) return;

    const sx = cell.x * TILE - game.camera.x;
    const sy = cell.y * TILE - game.camera.y;
    const id = world.get(cell.x, cell.y);

    if (id !== AIR && id !== CORE) {
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = 2;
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

  /** Soft darkened corners, keeping the eye on the isle. */
  function paintVignette() {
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
  }

  /** Paint one whole frame, ending with the HUD callback when one is supplied. */
  function frame(game, mouse, best, hud) {
    const t = performance.now() / 1000;
    const cam = game.camera;
    g.setTransform(1, 0, 0, 1, 0, 0);

    paintSky(t, cam);
    paintClouds(t, cam);
    const { ox, oy } = paintGrid(game, t);
    paintGlow(game, t, ox, oy);
    paintShardSparkle(game, t, ox, oy);
    paintHeart(game, t, ox, oy);
    paintCracks(game, t, ox, oy);
    paintParticles(game, cam, ox, oy);
    paintWalker(game, t, ox, oy);
    paintVoid(t, cam, ox, oy);
    if (game.run.mode === MODE_PLAY) paintAim(game, mouse);
    paintVignette();
    if (hud) hud(game, best, t);
  }

  return { draw: frame };
}
