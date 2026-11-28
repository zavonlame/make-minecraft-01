// Skyfall Isle — voxel world: generation, block map, raycast.
// Classic script. The world is a Map of "x,y,z" -> block objects.
// A block: { type, crack, placed, islet, fixed }.
// type is a Config.BLOCK id. crack is 0..1 (crumble progress, edge blocks only).
(function () {
  'use strict';
  window.Skyfall = window.Skyfall || {};
  var S = window.Skyfall;
  var C = S.Config;

  function World() {
    this.map = new Map();
    this.seed = C.SEED_DEFAULT;
    this.initialCount = 0;
    this.edgeKeys = [];      // rim block keys that may crumble
    this.crystalSpots = [];  // buried crystal block coords {x,y,z}
    this.isletCenters = [];  // {x, z, topY} per islet
    this.beacon = null;      // {x, y, z, platformTop}
    this.spawn = null;       // {x, y, z, yaw}
    this.rng = null;
  }

  World.prototype.key = function (x, y, z) { return x + ',' + y + ',' + z; };

  World.prototype.get = function (x, y, z) {
    return this.map.get(x + ',' + y + ',' + z);
  };

  World.prototype.set = function (x, y, z, block) {
    this.map.set(x + ',' + y + ',' + z, block);
  };

  World.prototype.remove = function (x, y, z) {
    this.map.delete(x + ',' + y + ',' + z);
  };

  World.prototype.isSolid = function (x, y, z) {
    return this.map.has(x + ',' + y + ',' + z);
  };

  World.prototype.topAt = function (x, z) {
    for (var y = 40; y >= -5; y--) {
      if (this.isSolid(x, y, z)) return y;
    }
    return -1;
  };

  // Island top height at (x, z): stepped terrain, tapered rim.
  World.prototype.heightAt = function (x, z) {
    var n = S.noise2(x * 0.11, z * 0.11, this.seed);
    var n2 = S.noise2(x * 0.031 + 7.3, z * 0.031 + 2.9, this.seed + 5);
    var h = C.ISLAND_TOP_BASE + Math.round(n * 2 + n2 * 1.5);
    var d = Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5)) / C.ISLAND_HALF;
    if (d > 0.8) h -= Math.floor((d - 0.8) * 22);
    return Math.max(2, Math.min(9, h));
  };

  World.prototype._addBlock = function (x, y, z, type, opts) {
    var b = { type: type, crack: 0, placed: false, islet: false, fixed: false };
    if (opts) {
      if (opts.islet) b.islet = true;
      if (opts.fixed) b.fixed = true;
      if (opts.placed) b.placed = true;
    }
    this.set(x, y, z, b);
    return b;
  };

  World.prototype.generate = function (seed) {
    this.seed = (seed === undefined ? C.SEED_DEFAULT : seed) >>> 0;
    this.rng = S.mulberry32(this.seed);
    this.map = new Map();
    this.edgeKeys = [];
    this.crystalSpots = [];
    this.isletCenters = [];
    var rng = this.rng;
    var half = C.ISLAND_HALF;

    // --- Main island: 64 x 64, layered grass / dirt / stone / deeprock.
    for (var x = -half; x < half; x++) {
      for (var z = -half; z < half; z++) {
        var h = this.heightAt(x, z);
        for (var y = 0; y <= h; y++) {
          var type;
          if (y === h) type = C.BLOCK.grass;
          else if (y >= h - 2) type = C.BLOCK.dirt;
          else if (y <= 1) type = C.BLOCK.deeprock;
          else type = C.BLOCK.stone;
          this._addBlock(x, y, z, type);
        }
      }
    }

    // --- Trees: wood trunks with leaf crowns (own shapes, no copied assets).
    var trees = 0, guard = 0;
    var treeSpots = [];
    while (trees < 5 && guard++ < 200) {
      var tx = Math.floor(rng() * 52) - 26;
      var tz = Math.floor(rng() * 52) - 26;
      if (Math.abs(tx) < 6 && Math.abs(tz) < 6) continue;
      var ok = true;
      for (var i = 0; i < treeSpots.length; i++) {
        if (Math.abs(treeSpots[i].x - tx) < 7 && Math.abs(treeSpots[i].z - tz) < 7) { ok = false; break; }
      }
      if (!ok) continue;
      treeSpots.push({ x: tx, z: tz });
      var th = this.heightAt(tx, tz);
      for (var ty = th + 1; ty <= th + 3; ty++) this._addBlock(tx, ty, tz, C.BLOCK.wood);
      for (var dx = -1; dx <= 1; dx++) {
        for (var dz = -1; dz <= 1; dz++) {
          this._addBlock(tx + dx, th + 4, tz + dz, C.BLOCK.leaves);
        }
      }
      this._addBlock(tx, th + 5, tz, C.BLOCK.leaves);
      this._addBlock(tx + 1, th + 5, tz, C.BLOCK.leaves);
      this._addBlock(tx - 1, th + 5, tz, C.BLOCK.leaves);
      this._addBlock(tx, th + 5, tz + 1, C.BLOCK.leaves);
      this._addBlock(tx, th + 5, tz - 1, C.BLOCK.leaves);
      this._addBlock(tx, th + 6, tz, C.BLOCK.leaves);
      trees++;
    }

    // --- Beacon platform at the centre: 3x3 fixed stone, one layer up.
    var centreTop = this.heightAt(0, 0);
    for (var px = -1; px <= 1; px++) {
      for (var pz = -1; pz <= 1; pz++) {
        this._addBlock(px, centreTop + 1, pz, C.BLOCK.stone, { fixed: true });
      }
    }
    this.beacon = { x: 0.5, y: centreTop + 2, z: 0.5, platformTop: centreTop + 1 };

    // --- Buried crystals: 3, hidden inside the island (must be mined out).
    var buried = 0; guard = 0;
    while (buried < 3 && guard++ < 300) {
      var ang = rng() * Math.PI * 2;
      var rad = 12 + rng() * 11;
      var bx = Math.round(Math.cos(ang) * rad);
      var bz = Math.round(Math.sin(ang) * rad);
      if (Math.abs(bx) < 6 && Math.abs(bz) < 6) continue;
      var by = this.heightAt(bx, bz) - 2;
      var dup = false;
      for (var j = 0; j < this.crystalSpots.length; j++) {
        var s = this.crystalSpots[j];
        if (Math.abs(s.x - bx) < 6 && Math.abs(s.z - bz) < 6) { dup = true; break; }
      }
      if (dup) continue;
      this.crystalSpots.push({ x: bx, y: by, z: bz });
      buried++;
    }

    // --- Outer islets: 3 small floating islands, 6-10 blocks of void away.
    // Each carries one sky crystal on top (reachable only by building a bridge).
    var angles = [35, 155, 275];
    for (var k = 0; k < 3; k++) {
      var a = (angles[k] + (rng() - 0.5) * 14) * Math.PI / 180;
      var gap = 6 + Math.floor(rng() * 5); // 6..10 empty cells of void
      var dist = half + gap + 3.5;
      var cx = Math.round(Math.sin(a) * dist);
      var cz = Math.round(Math.cos(a) * dist);
      var topY = 7;
      for (var ix = -3; ix <= 3; ix++) {
        for (var iz = -3; iz <= 3; iz++) {
          if (Math.abs(ix) === 3 && Math.abs(iz) === 3) continue; // cut corners
          for (var iy = 2; iy <= topY; iy++) {
            var t;
            if (iy === topY) t = C.BLOCK.grass;
            else if (iy >= topY - 2) t = C.BLOCK.dirt;
            else if (iy === 2) t = C.BLOCK.deeprock;
            else t = C.BLOCK.stone;
            this._addBlock(cx + ix, iy, cz + iz, t, { islet: true });
          }
        }
      }
      this.isletCenters.push({ x: cx, z: cz, topY: topY });
    }

    // --- Rim blocks that may crumble (outer rings, not deeprock/islet/fixed).
    var rim = C.CRUMBLE.RIM_DEPTH;
    for (var ex = -half; ex < half; ex++) {
      for (var ez = -half; ez < half; ez++) {
        if (Math.max(Math.abs(ex), Math.abs(ez)) < half - rim) continue;
        for (var ey = 0; ey <= this.heightAt(ex, ez); ey++) {
          var b = this.get(ex, ey, ez);
          if (!b || b.type === C.BLOCK.deeprock || b.fixed || b.islet) continue;
          this.edgeKeys.push(this.key(ex, ey, ez));
        }
      }
    }

    // --- Spawn: centre of the island, facing the first islet.
    var first = this.isletCenters[0];
    var dx = first.x - 0.5, dz = first.z - 0.5;
    var yaw = Math.atan2(-dx, -dz);
    this.spawn = { x: 0.5, y: centreTop + 1.01, z: 0.5, yaw: yaw };

    this.initialCount = this.map.size;
  };

  // Voxel raycast (Amanatides & Woo DDA). Returns null or
  // { x, y, z, nx, ny, nz, type, dist } of the first solid block hit.
  World.prototype.raycast = function (ox, oy, oz, dx, dy, dz, maxDist) {
    var x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    var stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    var tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    var tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    var tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    var tMaxX = dx !== 0 ? (dx > 0 ? (x + 1 - ox) : (ox - x)) * tDeltaX : Infinity;
    var tMaxY = dy !== 0 ? (dy > 0 ? (y + 1 - oy) : (oy - y)) * tDeltaY : Infinity;
    var tMaxZ = dz !== 0 ? (dz > 0 ? (z + 1 - oz) : (oz - z)) * tDeltaZ : Infinity;
    var nx = 0, ny = 0, nz = 0, t = 0;
    for (var i = 0; i < 256; i++) {
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
      } else {
        z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
      }
      if (t > maxDist) return null;
      var b = this.get(x, y, z);
      if (b) return { x: x, y: y, z: z, nx: nx, ny: ny, nz: nz, type: b.type, dist: t };
    }
    return null;
  };

  S.World = World;
})();
