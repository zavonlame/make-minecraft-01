// Skyfall Isle — the crumble system (the twist).
// Rim blocks crack in stages, then fall into the void. Mining near the rim
// accelerates neighbours; placed blocks never crumble and stabilise theirs.
// Only a few blocks are actively cracking at any moment, so cracks stay
// readable and the island survives ~15-25 minutes of inactivity.
(function () {
  'use strict';
  window.Skyfall = window.Skyfall || {};
  var S = window.Skyfall;
  var C = S.Config;

  function Crumble() {
    this.world = null;
    this.hooks = null;
    this.rng = S.mulberry32(1234);
    this.active = new Map();   // key -> crack progress 0..1
    this.integrity = 100;
    this.fallen = 0;
    this.elapsed = 0;
    this._activationAcc = 0;
    this._rateBoost = 1;       // debug hook: multiply crack rate (tests)
  }

  Crumble.prototype.init = function (world, hooks) {
    this.world = world;
    this._rimSet = new Set(world.edgeKeys); // only rim blocks may ever crack
    this.hooks = hooks || {};
    this.active = new Map();
    this.integrity = 100;
    this.fallen = 0;
    this.elapsed = 0;
    this._activationAcc = 0;
  };

  Crumble.prototype.stageOf = function (key) {
    var p = this.active.get(key);
    if (p === undefined) return 0;
    if (p >= C.CRUMBLE.STAGE2) return 2;
    if (p >= C.CRUMBLE.STAGE1) return 1;
    return 0;
  };

  Crumble.prototype._parseKey = function (key) {
    var parts = key.split(',');
    return { x: +parts[0], y: +parts[1], z: +parts[2] };
  };

  Crumble.prototype._hasPlacedNeighbour = function (x, y, z) {
    var w = this.world;
    var dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (var i = 0; i < dirs.length; i++) {
      var b = w.get(x + dirs[i][0], y + dirs[i][1], z + dirs[i][2]);
      if (b && b.placed) return true;
    }
    return false;
  };

  Crumble.prototype._tryActivate = function (key, chance) {
    if (this.active.has(key)) return false;
    var c = this._parseKey(key);
    var b = this.world.get(c.x, c.y, c.z);
    if (!b || b.placed || b.fixed || b.islet) return false;
    if (this._hasPlacedNeighbour(c.x, c.y, c.z)) chance *= C.CRUMBLE.PLACED_ACTIVATION_FACTOR;
    if (this.rng() < chance) {
      this.active.set(key, this.rng() * 0.15);
      return true;
    }
    return false;
  };

  Crumble.prototype.update = function (dt, elapsed) {
    this.elapsed = elapsed;
    var cfg = C.CRUMBLE;
    var world = this.world;
    var keys = world.edgeKeys;
    if (!keys.length) return;

    // Start new cracks: a few random rim blocks per second, ramping up.
    this._activationAcc += dt * cfg.ACTIVATION_PER_SECOND;
    var ramp = Math.min(cfg.RAMP_MAX, 1 + elapsed * cfg.RAMP_PER_SECOND);
    while (this._activationAcc >= 1) {
      this._activationAcc -= 1;
      var key = keys[Math.floor(this.rng() * keys.length)];
      this._tryActivate(key, cfg.ACTIVATION_CHANCE * ramp);
    }

    // Advance active cracks.
    var self = this;
    this.active.forEach(function (progress, key) {
      var c = self._parseKey(key);
      var b = world.get(c.x, c.y, c.z);
      if (!b || b.placed) { self.active.delete(key); return; }
      var prevStage = self.stageOf(key);
      var rate = cfg.ACTIVE_RATE * self._rateBoost;
      if (self._hasPlacedNeighbour(c.x, c.y, c.z)) rate *= cfg.PLACED_RATE_FACTOR;
      progress += rate * dt;
      if (progress >= 1) {
        // The block gives way and falls into the void.
        world.remove(c.x, c.y, c.z);
        self.active.delete(key);
        self.fallen++;
        self.integrity = Math.max(0, self.integrity - cfg.INTEGRITY_PER_FALL);
        if (self.hooks.onFall) self.hooks.onFall(c.x, c.y, c.z, b.type);
      } else {
        self.active.set(key, progress);
        var stage = self.stageOf(key);
        if (stage > prevStage && self.hooks.onStageChange) {
          self.hooks.onStageChange(c.x, c.y, c.z, stage);
        }
      }
    });
  };

  // Mining near the rim makes neighbours crack faster (the twist's risk).
  Crumble.prototype.accelerateAt = function (x, y, z, radius, amount) {
    var cfg = C.CRUMBLE;
    var self = this;
    this.active.forEach(function (progress, key) {
      var c = self._parseKey(key);
      if (Math.max(Math.abs(c.x - x), Math.abs(c.y - y), Math.abs(c.z - z)) <= radius) {
        self.active.set(key, Math.min(0.999, progress + amount));
      }
    });
    // And wake up a couple of nearby rim blocks (rim only — mining deep
    // inside the island must never start a crack there).
    var woken = 0;
    for (var i = 0; i < 6 && woken < 2; i++) {
      var dx = Math.floor(this.rng() * (radius * 2 + 1)) - radius;
      var dy = Math.floor(this.rng() * 3) - 1;
      var dz = Math.floor(this.rng() * (radius * 2 + 1)) - radius;
      var key = this.world.key(x + dx, y + dy, z + dz);
      if (!this._rimSet.has(key)) continue;
      if (this._tryActivate(key, 0.8)) woken++;
    }
  };

  // Placing a block stabilises its neighbours a little.
  Crumble.prototype.stabilizeAt = function (x, y, z) {
    var self = this;
    this.active.forEach(function (progress, key) {
      var c = self._parseKey(key);
      if (Math.max(Math.abs(c.x - x), Math.abs(c.y - y), Math.abs(c.z - z)) <= 1) {
        self.active.set(key, Math.max(0, progress - 0.15));
      }
    });
  };

  // Test hook: force a rim block to a crack stage right now.
  Crumble.prototype.crackAt = function (x, y, z, progress) {
    var b = this.world.get(x, y, z);
    if (!b || b.placed || b.fixed || b.islet) return false;
    this.active.set(this.world.key(x, y, z), progress === undefined ? 0.8 : progress);
    return true;
  };

  // Test hook: run the real crumble simulation forward by N seconds.
  Crumble.prototype.advance = function (seconds) {
    var step = 0.1;
    var t = this.elapsed;
    for (var s = 0; s < seconds; s += step) {
      t += step;
      this.update(step, t);
    }
    this.elapsed = t;
  };

  S.Crumble = Crumble;
})();
