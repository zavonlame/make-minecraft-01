// Skyfall Isle — first-person player: movement, gravity, voxel collision.
// Classic script. Position is the player's feet. Yaw 0 faces -Z.
(function () {
  'use strict';
  window.Skyfall = window.Skyfall || {};
  var S = window.Skyfall;
  var C = S.Config;

  function Player() {
    this.pos = new THREE.Vector3(0, 10, 0);
    this.vel = new THREE.Vector3(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
  }

  Player.prototype.spawn = function (world) {
    var s = world.spawn;
    this.pos.set(s.x, s.y, s.z);
    this.vel.set(0, 0, 0);
    this.yaw = s.yaw;
    this.pitch = -0.04;
    this.onGround = false;
  };

  Player.prototype.teleport = function (x, y, z, yaw, pitch) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    if (yaw !== undefined) this.yaw = yaw;
    if (pitch !== undefined) this.pitch = pitch;
    this.onGround = false;
  };

  Player.prototype.eye = function (out) {
    out = out || new THREE.Vector3();
    out.set(this.pos.x, this.pos.y + C.EYE_HEIGHT, this.pos.z);
    return out;
  };

  Player.prototype.forward = function (out) {
    out = out || new THREE.Vector3();
    out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    return out;
  };

  Player.prototype._collides = function (world, x, y, z) {
    var hw = C.PLAYER_HALF, h = C.PLAYER_HEIGHT;
    var x0 = Math.floor(x - hw), x1 = Math.floor(x + hw - 1e-6);
    var y0 = Math.floor(y), y1 = Math.floor(y + h - 1e-6);
    var z0 = Math.floor(z - hw), z1 = Math.floor(z + hw - 1e-6);
    for (var bx = x0; bx <= x1; bx++) {
      for (var by = y0; by <= y1; by++) {
        for (var bz = z0; bz <= z1; bz++) {
          if (world.isSolid(bx, by, bz)) return true;
        }
      }
    }
    return false;
  };

  Player.prototype._moveAxis = function (world, axis, delta) {
    if (delta === 0) return;
    var p = this.pos;
    var hw = C.PLAYER_HALF, h = C.PLAYER_HEIGHT;
    if (axis === 'x') {
      p.x += delta;
      if (this._collides(world, p.x, p.y, p.z)) {
        if (delta > 0) p.x = Math.floor(p.x + hw) - hw - 0.001;
        else p.x = Math.floor(p.x - hw) + 1 + hw + 0.001;
        this.vel.x = 0;
      }
    } else if (axis === 'z') {
      p.z += delta;
      if (this._collides(world, p.x, p.y, p.z)) {
        if (delta > 0) p.z = Math.floor(p.z + hw) - hw - 0.001;
        else p.z = Math.floor(p.z - hw) + 1 + hw + 0.001;
        this.vel.z = 0;
      }
    } else {
      p.y += delta;
      if (this._collides(world, p.x, p.y, p.z)) {
        if (delta < 0) {
          p.y = Math.floor(p.y) + 1;
          this.onGround = true;
        } else {
          p.y = Math.floor(p.y + h) - h - 0.001;
        }
        this.vel.y = 0;
      }
    }
  };

  Player.prototype.update = function (dt, input, world) {
    var fwd = this.forward();
    var right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    var wx = 0, wz = 0;
    if (input.f) { wx += fwd.x; wz += fwd.z; }
    if (input.b) { wx -= fwd.x; wz -= fwd.z; }
    if (input.r) { wx += right.x; wz += right.z; }
    if (input.l) { wx -= right.x; wz -= right.z; }
    var len = Math.hypot(wx, wz);
    if (len > 0) { wx /= len; wz /= len; }
    var accel = this.onGround ? 14 : 5;
    this.vel.x += (wx * C.WALK_SPEED - this.vel.x) * Math.min(1, accel * dt);
    this.vel.z += (wz * C.WALK_SPEED - this.vel.z) * Math.min(1, accel * dt);

    this.vel.y += C.GRAVITY * dt;
    if (this.vel.y < -32) this.vel.y = -32;
    if (input.jump && this.onGround) {
      this.vel.y = C.JUMP_VELOCITY;
      this.onGround = false;
    }

    this.onGround = false;
    this._moveAxis(world, 'x', this.vel.x * dt);
    this._moveAxis(world, 'z', this.vel.z * dt);
    this._moveAxis(world, 'y', this.vel.y * dt);
    // Note: gravity applies a small downward delta every frame, so landing
    // is detected in _moveAxis('y') and keeps onGround true while standing.
  };

  S.Player = Player;
})();
