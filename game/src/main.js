// Skyfall Isle — game orchestration: state machine, main loop,
// break/place actions, win/lose paths, and the test API (window.__skyfall).
// Classic script. This is a PROTOTYPE: the test API exists only to let
// automated checks drive the real code paths (no faked outcomes).
(function () {
  'use strict';
  window.Skyfall = window.Skyfall || {};
  var S = window.Skyfall;
  var C = S.Config;

  function Main() {
    this.world = null;
    this.render = null;
    this.player = null;
    this.crumble = null;
    this.crystals = null;
    this.input = null;
    this.hud = null;
    this.sound = null;
    this.shots = null;
    this.state = 'title';
    this.elapsed = 0;
    this.score = 0;
    this.orbit = { on: true, r: 55, y: 28, speed: 0.05, angle: 0.6 };
    this._clock = null;
    this._frames = 0;
    this._lastSurvive = 0;
    this._worldDirty = false;
    this._cracksDirty = false;
    this._target = null;
    this._photoCam = null;   // {x,y,z,tx,ty,tz} — detached camera for shots
  }

  Main.prototype.init = function (canvasId) {
    var canvas = document.getElementById(canvasId);
    this.shots = new S.Shots();
    var seed = this.shots.seed();

    this.sound = new S.Sound();
    this.world = new S.World();
    this.world.generate(seed);

    this.render = new S.Render();
    this.render.init(canvas);

    var self = this;
    this.crumble = new S.Crumble();
    this.crumble.init(this.world, {
      onFall: function (x, y, z, type) {
        self.render.spawnFalling(x, y, z, C.BLOCK_NAME[type]);
        self.render.burst(x + 0.5, y + 0.5, z + 0.5, 0x8a6a4a, 10, 2.5);
        var dx = x + 0.5 - self.player.pos.x;
        var dy = y + 0.5 - self.player.pos.y;
        var dz = z + 0.5 - self.player.pos.z;
        if (dx * dx + dy * dy + dz * dz < 400) self.sound.rumble();
        self._worldDirty = true;
      },
      onStageChange: function () {
        self._worldDirty = true;
        self._cracksDirty = true;
      }
    });

    this.crystals = new S.Crystals();
    this.crystals.init(this.render.scene, this.world, {
      onCollect: function (c) {
        self.score += C.SCORE.crystal;
        self.sound.crystal();
        self.render.burst(c.mesh.position.x, c.mesh.position.y, c.mesh.position.z, 0x59e8f2, 22, 4);
        self.hud.toast('Kristal didapat! Total ' + self.crystals.collectedCount() + '/6');
      },
      onCharge: function (n) {
        self.sound.beacon();
        self.hud.toast('Beacon terisi ' + n + '/6');
      },
      onWin: function () { self.win(); }
    });

    this.player = new S.Player();
    this.player.spawn(this.world);

    this.input = new S.Input();
    this.input.init(canvas, {
      onBreak: function () { self._onBreak(); },
      onPlace: function () { self._onPlace(); },
      onCharge: function () { self._onCharge(); },
      onRestart: function () { self.restart(); },
      onScreenshot: function () { self.shots.saveScreenshot(self); },
      onToggleMute: function () {
        self.sound.setMuted(!self.sound.muted);
        self.hud.toast(self.sound.muted ? 'Suara mati (M untuk nyala)' : 'Suara nyala');
      },
      onSelect: function (i) { self.input.select(i); },
      onSelectCycle: function (d) { self.input.select(self.input.selected + d); },
      onCanvasClick: function () { self.sound.unlock(); }
    });

    this.hud = new S.Hud();
    this.hud.init({
      onPlay: function () { self.start(); },
      onRestart: function () { self.restart(); }
    });

    this.render.syncWorld(this.world, this.crumble);
    this.render.syncCracks(this.crumble);
    this._clock = new THREE.Clock();
    this.shots.applyMode(this);

    // Test API: drives the REAL code paths (break/place/charge/crumble).
    window.__skyfall = this._buildApi();
    window.__skyfallReady = true;

    var loop = function () { self._frame(); };
    this._raf = loop;
    requestAnimationFrame(loop);
  };

  Main.prototype.setOrbit = function (on, r, y, speed) {
    this.orbit.on = !!on;
    if (r !== undefined) this.orbit.r = r;
    if (y !== undefined) this.orbit.y = y;
    if (speed !== undefined) this.orbit.speed = speed;
  };

  Main.prototype.start = function () {
    if (this.state !== 'title') return;
    this.sound.unlock();
    this.state = 'play';
    this.hud.hideOverlays();
    this.setOrbit(false);
    try {
      var p = this.render.renderer.domElement.requestPointerLock();
      if (p && p.catch) p.catch(function () {});
    } catch (e) { /* headless */ }
  };

  Main.prototype.restart = function () {
    var seed = this.world.seed;
    this.world.generate(seed);
    this.crumble.init(this.world, this.crumble.hooks);
    this.crystals.clear();
    this.crystals.init(this.render.scene, this.world, this.crystals.hooks);
    this.player.spawn(this.world);
    this.score = 0;
    this.elapsed = 0;
    this._lastSurvive = 0;
    this.state = 'play';
    this.hud.hideOverlays();
    this.setOrbit(false);
    this.render.syncWorld(this.world, this.crumble);
    this.render.syncCracks(this.crumble);
    this.sound.click();
  };

  Main.prototype.win = function () {
    if (this.state !== 'play') return;
    this.state = 'win';
    this.score += Math.max(0, Math.round(C.PAR_TIME_SECONDS - this.elapsed));
    this.crystals.fireBeam();
    this.sound.win();
    this.setOrbit(true, 58, 32, 0.04);
    this.hud.showWin({ score: this.score, time: this.elapsed });
    if (document.pointerLockElement) document.exitPointerLock();
  };

  Main.prototype.lose = function (reason) {
    if (this.state !== 'play') return;
    this.state = 'lose';
    this.sound.lose();
    this.setOrbit(true, 58, 30, 0.04);
    this.hud.showLose(reason, {
      score: this.score, time: this.elapsed,
      charged: this.crystals.charged, integrity: this.crumble.integrity
    });
    if (document.pointerLockElement) document.exitPointerLock();
  };

  // Win scene for ?shot=end: reach the win through the real charge path.
  Main.prototype.showWinScene = function () {
    this.state = 'play';
    this.hud.hideOverlays();
    this.crystals.carried = 6;
    var b = this.world.beacon;
    this.player.teleport(b.x, b.platformTop + 1.01, b.z + 1.5, 0, -0.1);
    for (var i = 0; i < 6; i++) this.crystals.tryCharge(this.player.pos);
    if (this.state === 'play') this.win();
    this.setOrbit(true, 58, 32, 0.04);
  };

  Main.prototype._eyeDir = function () {
    var cp = Math.cos(this.player.pitch);
    return {
      x: -Math.sin(this.player.yaw) * cp,
      y: Math.sin(this.player.pitch),
      z: -Math.cos(this.player.yaw) * cp
    };
  };

  Main.prototype._updateTarget = function () {
    if (this.state !== 'play') { this._target = null; this.render.setHighlight(null); return; }
    var eye = this.player.eye();
    var dir = this._eyeDir();
    this._target = this.world.raycast(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, C.REACH);
    this.render.setHighlight(this._target);
  };

  Main.prototype._onBreak = function () {
    if (this.state !== 'play' || !this._target) return;
    var t = this._target;
    this._breakBlock(t.x, t.y, t.z);
  };

  Main.prototype._breakBlock = function (x, y, z) {
    var b = this.world.get(x, y, z);
    if (!b || b.fixed || C.UNBREAKABLE[C.BLOCK_NAME[b.type]]) return false;
    this.world.remove(x, y, z);
    this.crumble.accelerateAt(x, y, z, C.CRUMBLE.MINING_RADIUS, C.CRUMBLE.MINING_BOOST);
    this.sound.breakBlock();
    this.render.burst(x + 0.5, y + 0.5, z + 0.5, C.BLOCK_COLORS[C.BLOCK_NAME[b.type]].side, 12, 3);
    this._worldDirty = true;
    return true;
  };

  Main.prototype._onPlace = function () {
    if (this.state !== 'play' || !this._target) return;
    var t = this._target;
    this._placeBlock(t.x + t.nx, t.y + t.ny, t.z + t.nz,
      C.HOTBAR[this.input.selected]);
  };

  Main.prototype._placeBlock = function (x, y, z, typeName) {
    if (this.world.isSolid(x, y, z)) return false;
    if (y < -5 || y > 40 || Math.abs(x) > 80 || Math.abs(z) > 80) return false;
    // Never place inside the player's own body.
    var p = this.player.pos;
    if (x + 1 > p.x - C.PLAYER_HALF && x < p.x + C.PLAYER_HALF &&
        z + 1 > p.z - C.PLAYER_HALF && z < p.z + C.PLAYER_HALF &&
        y + 1 > p.y && y < p.y + C.PLAYER_HEIGHT) return false;
    this.world.set(x, y, z, {
      type: C.BLOCK[typeName], crack: 0, placed: true, islet: false, fixed: false
    });
    this.crumble.stabilizeAt(x, y, z);
    this.score += C.SCORE.place;
    this.sound.placeBlock();
    this.render.burst(x + 0.5, y + 0.5, z + 0.5, C.BLOCK_COLORS[typeName].side, 8, 2);
    this._worldDirty = true;
    return true;
  };

  Main.prototype._onCharge = function () {
    if (this.state !== 'play') return;
    var res = this.crystals.tryCharge(this.player.pos);
    if (res === 'no-crystal') this.hud.toast('Bawa kristal ke beacon dulu — cari yang menyala cyan.');
    else if (res === 'too-far') this.hud.toast('Mendekat ke beacon di tengah pulau.');
    else if (res === 'charged') this.sound.beacon();
  };

  Main.prototype._frame = function () {
    requestAnimationFrame(this._raf);
    var dt = Math.min(this._clock.getDelta(), 0.05);
    var cam = this.render.camera;

    if (this.state === 'play') {
      this.elapsed += dt;
      if (this.elapsed - this._lastSurvive >= 10) {
        this.score += C.SCORE.survivePer10s;
        this._lastSurvive = this.elapsed;
      }
      // Look: pointer-lock mouse + arrow-key fallback.
      var look = this.input.consumeLook();
      this.player.yaw -= look.dx * 0.0022;
      this.player.pitch = S.clamp(this.player.pitch - look.dy * 0.0022, -1.55, 1.55);
      var k = this.input.keys;
      if (k.has('ArrowLeft')) this.player.yaw += 1.9 * dt;
      if (k.has('ArrowRight')) this.player.yaw -= 1.9 * dt;
      if (k.has('ArrowUp')) this.player.pitch = S.clamp(this.player.pitch + 1.4 * dt, -1.55, 1.55);
      if (k.has('ArrowDown')) this.player.pitch = S.clamp(this.player.pitch - 1.4 * dt, -1.55, 1.55);

      this.player.update(dt, {
        f: k.has('KeyW'), b: k.has('KeyS'),
        l: k.has('KeyA'), r: k.has('KeyD'),
        jump: k.has('Space')
      }, this.world);

      this.crumble.update(dt, this.elapsed);
      this.crystals.update(dt, this.player.pos);
      this._updateTarget();

      if (this.player.pos.y < C.VOID_Y) { this.lose('void'); }
      else if (this.crumble.integrity <= 0) { this.lose('crumble'); }

      var nearest = this.crystals.nearestUncollected(this.player.pos);
      this.hud.update({
        carried: this.crystals.carried, charged: this.crystals.charged,
        integrity: this.crumble.integrity, elapsed: this.elapsed,
        score: this.score, nearest: nearest ? nearest.distance : null,
        selected: this.input.selected, muted: this.sound.muted
      });

      var eye = this.player.eye();
      cam.position.set(eye.x, eye.y, eye.z);
      cam.rotation.order = 'YXZ';
      cam.rotation.y = this.player.yaw;
      cam.rotation.x = this.player.pitch;
      cam.rotation.z = 0;
    } else {
      // Title / win / lose: slow orbit around the island.
      this.orbit.angle += dt * this.orbit.speed;
      cam.position.set(
        Math.cos(this.orbit.angle) * this.orbit.r,
        this.orbit.y,
        Math.sin(this.orbit.angle) * this.orbit.r
      );
      cam.lookAt(0, 6, 0);
      this.crystals.update(dt, null);
      this._updateTarget();
    }

    if (this._worldDirty) {
      this.render.syncWorld(this.world, this.crumble);
      this._worldDirty = false;
    }
    if (this._cracksDirty) {
      this.render.syncCracks(this.crumble);
      this._cracksDirty = false;
    }
    // Detached photo camera (screenshots): overrides the player/orbit camera.
    if (this._photoCam) {
      var pc = this._photoCam;
      cam.position.set(pc.x, pc.y, pc.z);
      cam.lookAt(pc.tx, pc.ty, pc.tz);
    }
    this.render.update(dt);
    this.render.render();

    this._frames++;
    if (this._frames === 3 && !window.__shotReady) window.__shotReady = true;
  };

  Main.prototype._buildApi = function () {
    var self = this;
    return {
      status: function () {
        return {
          state: self.state,
          seed: self.world.seed,
          frames: self._frames,
          elapsed: Math.round(self.elapsed * 10) / 10,
          score: self.score,
          integrity: Math.round(self.crumble.integrity * 10) / 10,
          fallen: self.crumble.fallen,
          activeCracks: self.crumble.active.size,
          carried: self.crystals.carried,
          charged: self.crystals.charged,
          collected: self.crystals.collectedCount(),
          blocks: self.world.map.size,
          player: {
            x: Math.round(self.player.pos.x * 100) / 100,
            y: Math.round(self.player.pos.y * 100) / 100,
            z: Math.round(self.player.pos.z * 100) / 100,
            yaw: Math.round(self.player.yaw * 100) / 100,
            pitch: Math.round(self.player.pitch * 100) / 100,
            onGround: self.player.onGround
          },
          selected: S.Config.HOTBAR[self.input.selected],
          beamVisible: !!(self.crystals.beam && self.crystals.beam.visible)
        };
      },
      start: function () { self.start(); },
      restart: function () { self.restart(); },
      teleport: function (x, y, z, yaw, pitch) { self.player.teleport(x, y, z, yaw, pitch); },
      giveCrystals: function (n) {
        self.crystals.carried = Math.min(6, self.crystals.carried + (n || 1));
        return self.crystals.carried;
      },
      setIntegrity: function (v) { self.crumble.integrity = v; return self.crumble.integrity; },
      charge: function () { return self.crystals.tryCharge(self.player.pos); },
      crystalSpots: function () {
        return self.crystals.list.map(function (c, i) {
          return {
            i: i, kind: c.kind, collected: c.collected,
            x: c.pos.x, y: c.pos.y, z: c.pos.z
          };
        });
      },
      islets: function () { return self.world.isletCenters; },
      beacon: function () { return self.world.beacon; },
      blockAt: function (x, y, z) {
        var b = self.world.get(x, y, z);
        return b ? { type: S.Config.BLOCK_NAME[b.type], crack: b.crack, placed: b.placed, islet: b.islet, fixed: b.fixed } : null;
      },
      debug: {
        breakBlock: function (x, y, z) { return self._breakBlock(x, y, z); },
        placeBlock: function (x, y, z, type) { return self._placeBlock(x, y, z, type || 'stone'); },
        advanceCrumble: function (seconds) {
          self.crumble.advance(seconds);
          self._worldDirty = true; self._cracksDirty = true;
          return { integrity: self.crumble.integrity, fallen: self.crumble.fallen, active: self.crumble.active.size };
        },
        crackAt: function (x, y, z, p) {
          var ok = self.crumble.crackAt(x, y, z, p);
          self._worldDirty = true; self._cracksDirty = true;
          return ok;
        },
        setCrumbleBoost: function (v) { self.crumble._rateBoost = v; },
        orbitCamera: function (on, r, y) { self.setOrbit(on, r, y, 0.05); },
        // Detached camera for screenshots: photoCam(x,y,z, tx,ty,tz).
        // Call photoCam(null) to return to the player camera.
        photoCam: function (x, y, z, tx, ty, tz) {
          if (x === null || x === undefined) { self._photoCam = null; return false; }
          self._photoCam = { x: x, y: y, z: z, tx: tx, ty: ty, tz: tz };
          return true;
        },
        teleportToCrystal: function (i) {
          var c = self.crystals.list[i];
          if (!c) return false;
          if (c.kind === 'buried') {
            var bx = Math.round(c.pos.x - 0.5), bz = Math.round(c.pos.z - 0.5);
            self.player.teleport(bx + 0.5, self.world.topAt(bx, bz) + 1.01, bz + 0.5, 0, -0.6);
          } else {
            self.player.teleport(c.pos.x + 1.6, c.pos.y - 0.4, c.pos.z, 0, 0);
          }
          return true;
        },
        winNow: function () {
          self.crystals.carried = 6;
          var b = self.world.beacon;
          self.player.teleport(b.x, b.platformTop + 1.01, b.z + 1.5, 0, -0.1);
          for (var i = 0; i < 6; i++) self.crystals.tryCharge(self.player.pos);
          return self.state;
        }
      }
    };
  };

  S.Main = new Main();
})();
