// Role: draws the whole scene — sky, clouds, blocks, heart, shards, particles, walker and aim cursor.
// Drawing: the twilit sky and its cloud banks, the isle's blocks with their grain and worn rims, the
// Skyheart crystal, hovering sunshards, cracks and falling debris, the walker, and the aim ghost.
// The HUD and the title, win and lost cards live in hud.js.
import { AIR, BLOCKS, CLOUD, CORE, HOTBAR, SHARD, SKY, TILE, VIEW, WORLD } from './config.js';
import { MODE_PLAY } from './game.js';

/** Mix a hex colour toward white (positive) or black (negative) by `amount`. */
function shade(hex, amount) {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const gr = (n >> 8) & 255;
  const b = n & 255;
  const mix = (c) => Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount));
  return `rgb(${mix(r)},${mix(gr)},${mix(b)})`;
}

/** A cheap stable hash of a cell, 0 to 1, so a block's speckles never move. */
function cellNoise(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  const g = canvas.getContext('2d');

  /** Three faces per block: its own colour and two weathered neighbours. */
  const faces = BLOCKS.map((block) => {
    if (!block.solid) return null;
    return [block.color, shade(block.color, -0.07), shade(block.color, 0.06)];
  });

  const stars = Array.from({ length: 110 }, (_, i) => {
    const a = Math.sin(i * 12.9898) * 43758.5453;
    const b = Math.sin(i * 78.233) * 12345.6789;
    return { x: (a - Math.floor(a)) * VIEW.width, y: (b - Math.floor(b)) * VIEW.height * 0.62, r: 0.6 + Math.abs((a * 3) % 1) * 1.6, phase: b * 6 };
  });

  function drawSky(t, cam) {
    const grad = g.createLinearGradient(0, 0, 0, VIEW.height);
    SKY.forEach((colour, i) => grad.addColorStop(i / (SKY.length - 1), colour));
    g.fillStyle = grad;
    g.fillRect(0, 0, VIEW.width, VIEW.height);

    // A low, wide sun behind the isle: the light the whole palette is chosen from.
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
    void cam;
  }

  /** A long, soft cloud: a few flattened blobs in a row, never a circle of bubbles. */
  function puff(cx, cy, r, colour, alpha) {
    g.fillStyle = colour;
    g.globalAlpha = alpha;
    for (let i = 0; i < 6; i += 1) {
      const shift = (i - 2.5) * r * 0.42;
      const lift = Math.sin((i / 5) * Math.PI) * r * 0.16;
      g.beginPath();
      g.ellipse(cx + shift, cy - lift, r * (0.55 + 0.18 * Math.sin(i * 1.7 + cx)), r * 0.34, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  function drawClouds(t, cam) {
    const bands = [
      { y: 0.34, spacing: 460, r: 92, colour: '#ffd9c9', alpha: 0.1, speed: 3, parallax: 0.06 },
      { y: 0.52, spacing: 380, r: 74, colour: '#b58ac4', alpha: 0.12, speed: 6, parallax: 0.12 },
      { y: 0.72, spacing: 520, r: 110, colour: '#2b1c46', alpha: 0.16, speed: 10, parallax: 0.2 },
      { y: 1.02, spacing: 300, r: 78, colour: '#3b2257', alpha: 0.22, speed: 16, parallax: 0.3 },
    ];
    for (const band of bands) {
      const offset = -((cam.x * band.parallax + t * band.speed) % band.spacing);
      for (let x = offset - band.spacing; x < VIEW.width + band.spacing; x += band.spacing) {
        puff(x, VIEW.height * band.y + Math.sin((x + band.spacing) * 0.004) * 18, band.r, band.colour, band.alpha);
      }
    }
  }

  function drawBlock(x, y, id, cam, ox, oy) {
    const sx = Math.round(x * TILE - cam.x + ox);
    const sy = Math.round(y * TILE - cam.y + oy);
    const block = BLOCKS[id];
    const choice = faces[id][Math.floor(cellNoise(x, y) * 3)];
    g.fillStyle = choice;
    g.fillRect(sx, sy, TILE, TILE);

    // Lit top and left, shadowed bottom and right: every block reads as a cube of sky-lit stone.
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
    if (block.grain === 'speck') {
      g.globalAlpha = 0.25;
      for (let i = 0; i < 3; i += 1) {
        const px = sx + 3 + ((noise * 977 + i * 313) % (TILE - 8));
        const py = sy + 4 + ((noise * 613 + i * 197) % (TILE - 9));
        g.fillRect(px, py, 3, 3);
      }
      g.globalAlpha = 1;
    } else if (block.grain === 'brick') {
      g.globalAlpha = 0.35;
      g.fillRect(sx, sy + TILE * 0.46, TILE, 2);
      g.fillRect(sx + (noise > 0.5 ? TILE * 0.3 : TILE * 0.66), sy, 2, TILE * 0.46);
      g.fillRect(sx + (noise > 0.5 ? TILE * 0.66 : TILE * 0.34), sy + TILE * 0.46, 2, TILE * 0.54);
      g.globalAlpha = 1;
    } else if (block.grain === 'glass') {
      g.globalAlpha = 0.5;
      g.strokeStyle = block.light;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(sx + 5, sy + TILE - 6);
      g.lineTo(sx + TILE - 6, sy + 5);
      g.stroke();
      g.globalAlpha = 1;
    } else if (block.grain === 'crystal') {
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
    } else if (block.grain === 'tuft' && cellNoise(x, y - 1) > 0.55) {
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
  }

  function drawTiles(game, t) {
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
        drawBlock(x, y, id, camera, ox, oy);
      }
    }

    // Rim wear: a few crumbs hanging off any block with open sky beneath it.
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

  function drawGlows(game, t, ox, oy) {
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

  function drawShardStars(game, t, ox, oy) {
    const { world, camera } = game;
    for (const shard of world.state.shards) {
      if (world.get(shard.x, shard.y) !== SHARD) continue;
      const sx = (shard.x + 0.5) * TILE - camera.x + ox;
      const sy = (shard.y + 0.5) * TILE - camera.y + oy;
      if (sx < -80 || sx > VIEW.width + 80 || sy < -80 || sy > VIEW.height + 80) continue;
      const spin = t * 0.9;
      g.save();
      g.translate(sx, sy);
      g.rotate(spin);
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

  function drawHeart(game, t, ox, oy) {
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
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.beginPath();
    g.moveTo(0, -TILE * 1.75);
    g.lineTo(TILE * 0.5, -TILE * 0.1);
    g.lineTo(0, TILE * 1.7);
    g.closePath();
    g.fill();

    // One socket per sunshard the heart has taken.
    for (let i = 0; i < 5; i += 1) {
      const filled = i < run.delivered;
      const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
      const px = Math.cos(a) * TILE * 2.4;
      const py = Math.sin(a) * TILE * 1.9;
      g.fillStyle = filled ? 'rgba(255,247,208,0.95)' : 'rgba(90,60,90,0.55)';
      g.beginPath();
      g.arc(px, py, filled ? 3.4 : 2.4, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  function drawCracks(game, t, ox, oy) {
    const { world, camera } = game;
    for (const crack of world.state.cracks) {
      const shake = Math.sin(t * 40) * 1.5;
      const sx = crack.x * TILE - camera.x + ox + shake;
      const sy = crack.y * TILE - camera.y + oy + Math.cos(t * 37) * 1.5;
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

  function drawParticles(game, cam, ox, oy) {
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

  function drawWalker(game, t, ox, oy) {
    const { player, camera, run } = game;
    const b = player.body;
    const px = (b.x + 0.5) * TILE - camera.x + ox;
    const feet = (b.y + 1.6) * TILE - camera.y + oy;
    const scale = TILE / 24;
    const swing = b.onGround ? Math.sin(b.walk) : 0.35;
    const lean = b.onGround ? Math.min(1, Math.abs(b.vx) / 6) : 0.6;

    g.save();
    g.translate(px, feet);
    g.scale(b.facing, 1);

    // Legs.
    g.strokeStyle = '#1f5e68';
    g.lineWidth = 4 * scale;
    g.lineCap = 'round';
    for (const dir of [-1, 1]) {
      const stride = swing * 4 * scale * dir;
      g.beginPath();
      g.moveTo(dir * 2 * scale, -7 * scale);
      g.lineTo(dir * 2 * scale + stride, 0);
      g.stroke();
    }

    // Cloak.
    const cloak = g.createLinearGradient(0, -22 * scale, 0, -4 * scale);
    cloak.addColorStop(0, '#43b7b0');
    cloak.addColorStop(1, '#1f6f78');
    g.fillStyle = cloak;
    g.beginPath();
    g.moveTo(-6.5 * scale, -20 * scale);
    g.lineTo(6.5 * scale, -20 * scale);
    g.lineTo(8.5 * scale - lean * 2 * scale, -7 * scale);
    g.quadraticCurveTo(0, -3 * scale, -8.5 * scale + lean * 2 * scale, -7 * scale);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(150,242,230,0.8)';
    g.lineWidth = 1.4 * scale;
    g.stroke();

    // Scarf, trailing behind the run.
    g.fillStyle = '#ff9bb4';
    g.beginPath();
    g.moveTo(-1 * scale, -21 * scale);
    g.quadraticCurveTo(-11 * scale - lean * 7 * scale, -19 * scale + Math.sin(t * 8) * 2, -15 * scale - lean * 9 * scale, -13 * scale);
    g.lineTo(-9 * scale, -16 * scale);
    g.closePath();
    g.fill();

    // Hood and visor.
    g.fillStyle = '#2a8d8b';
    g.beginPath();
    g.arc(0, -25 * scale, 7.4 * scale, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#0f2b33';
    g.beginPath();
    g.ellipse(2.2 * scale, -25 * scale, 4.4 * scale, 3.4 * scale, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(170,255,246,0.95)';
    g.beginPath();
    g.arc(3.4 * scale, -26 * scale, 1.2 * scale, 0, Math.PI * 2);
    g.fill();

    // A carried sunshard rides in a sling at the shoulder, bobbing as the walker runs.
    if (run.carried > 0) {
      const bob = Math.sin(t * 4) * 1.4 * scale;
      g.save();
      g.translate(-5 * scale, -18 * scale + bob);
      g.rotate(Math.PI / 4);
      g.fillStyle = '#fff3c4';
      g.strokeStyle = 'rgba(255,186,86,0.95)';
      g.lineWidth = 1.2 * scale;
      g.fillRect(-2.4 * scale, -2.4 * scale, 4.8 * scale, 4.8 * scale);
      g.strokeRect(-2.4 * scale, -2.4 * scale, 4.8 * scale, 4.8 * scale);
      g.restore();
    }
    g.restore();
  }

  function drawAim(game, mouse) {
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
      for (const [cx, cy, dx, dy] of [
        [sx, sy, 1, 1],
        [sx + TILE, sy, -1, 1],
        [sx, sy + TILE, 1, -1],
        [sx + TILE, sy + TILE, -1, -1],
      ]) {
        g.beginPath();
        g.moveTo(cx + dx * corner, cy);
        g.lineTo(cx, cy);
        g.lineTo(cx, cy + dy * corner);
        g.stroke();
      }
    } else {
      const block = HOTBAR[run.slot];
      const shades = faces[block];
      g.globalAlpha = 0.35;
      g.fillStyle = shades[0];
      g.fillRect(sx + 2, sy + 2, TILE - 4, TILE - 4);
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(255,255,255,0.6)';
      g.setLineDash([4, 4]);
      g.lineWidth = 1.5;
      g.strokeRect(sx + 2, sy + 2, TILE - 4, TILE - 4);
      g.setLineDash([]);
    }
  }

  function drawAbyss(t, cam, ox, oy) {
    const top = WORLD.voidY * TILE - cam.y + oy - TILE * 3;
    if (top > VIEW.height) return;
    const grad = g.createLinearGradient(0, top, 0, VIEW.height);
    grad.addColorStop(0, 'rgba(24,12,42,0)');
    grad.addColorStop(0.55, 'rgba(18,9,34,0.55)');
    grad.addColorStop(1, 'rgba(9,4,20,0.95)');
    g.fillStyle = grad;
    g.fillRect(0, top, VIEW.width, VIEW.height - top);
    // Light streaks of far cloud, so the drop has a depth to it.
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

  function drawVignette() {
    const grad = g.createRadialGradient(VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.35, VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.95);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(8,4,18,0.55)');
    g.fillStyle = grad;
    g.fillRect(0, 0, VIEW.width, VIEW.height);
  }

  /** Paint a whole frame. */
  function draw(game, mouse, best, hud) {
    const t = performance.now() / 1000;
    const cam = game.camera;
    g.setTransform(1, 0, 0, 1, 0, 0);
    drawSky(t, cam);
    drawClouds(t, cam);
    const { ox, oy } = drawTiles(game, t);
    drawGlows(game, t, ox, oy);
    drawShardStars(game, t, ox, oy);
    drawHeart(game, t, ox, oy);
    drawCracks(game, t, ox, oy);
    drawParticles(game, cam, ox, oy);
    drawWalker(game, t, ox, oy);
    drawAbyss(t, cam, ox, oy);
    if (game.run.mode === MODE_PLAY) drawAim(game, mouse);
    drawVignette();
    if (hud) hud(game, best, t);
  }

  return { draw };
}
