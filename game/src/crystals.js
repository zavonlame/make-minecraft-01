// Skyfall Isle — sky crystals and the central beacon.
// 6 crystals: 3 buried in the island (must be mined out), 3 on outer islets
// (reachable only by building a bridge). Carrying a crystal to the beacon
// and pressing E charges it; 6 charges fire the sky beam and win the game.
(function () {
  'use strict';
  window.Skyfall = window.Skyfall || {};
  var S = window.Skyfall;
  var C = S.Config;

  function Crystals() {
    this.scene = null;
    this.world = null;
    this.hooks = null;
    this.list = [];       // { pos, kind, collected, mesh, light, phase }
    this.carried = 0;
    this.charged = 0;
    this.beaconGroup = null;
    this.beam = null;
    this.beamRing = null;
    this._time = 0;
  }

  Crystals.prototype._crystalMesh = function () {
    var geo = new THREE.OctahedronGeometry(0.5);
    var mat = new THREE.MeshLambertMaterial({
      color: 0x59e8f2, emissive: 0x1d8f9e
    });
    return new THREE.Mesh(geo, mat);
  };

  Crystals.prototype.init = function (scene, world, hooks) {
    this.scene = scene;
    this.world = world;
    this.hooks = hooks || {};
    this.list = [];
    this.carried = 0;
    this.charged = 0;
    this._time = 0;

    // --- Beacon: stone base, golden pillar, glowing orb, sky beam.
    var b = world.beacon;
    var group = new THREE.Group();
    group.position.set(b.x, b.y - 1, b.z); // base sits on the platform
    var base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 1.1, 0.6, 8),
      new THREE.MeshLambertMaterial({ color: 0x8d8d94 })
    );
    base.position.y = 0.3;
    group.add(base);
    var pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.42, 2.2, 8),
      new THREE.MeshLambertMaterial({ color: 0xd8b25a, emissive: 0x6b4d12 })
    );
    pillar.position.y = 1.7;
    group.add(pillar);
    var orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 12, 10),
      new THREE.MeshLambertMaterial({ color: 0xfff2b0, emissive: 0xa8821e })
    );
    orb.position.y = 3.1;
    group.add(orb);
    var beamLight = new THREE.PointLight(0xffdf8a, 0.9, 16);
    beamLight.position.y = 3.1;
    group.add(beamLight);
    // Sky beam: grows with charge, fires fully on win.
    var beamGeo = new THREE.CylinderGeometry(0.85, 1.15, 140, 12, 1, true);
    var beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff2b0, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.beam = new THREE.Mesh(beamGeo, beamMat);
    this.beam.position.set(b.x, b.y + 70, b.z);
    this.beam.visible = false;
    // Ground glow ring around the beacon.
    var ringGeo = new THREE.RingGeometry(1.4, 3.2, 32);
    var ringMat = new THREE.MeshBasicMaterial({
      color: 0xffdf8a, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.beamRing = new THREE.Mesh(ringGeo, ringMat);
    this.beamRing.rotation.x = -Math.PI / 2;
    this.beamRing.position.set(b.x, b.platformTop + 1.02, b.z);

    this.beaconGroup = group;
    scene.add(group);
    scene.add(this.beam);
    scene.add(this.beamRing);

    // --- Crystal entities.
    var self = this;
    function addCrystal(px, py, pz, kind) {
      var mesh = self._crystalMesh();
      var pos = new THREE.Vector3(px, py, pz);
      mesh.position.copy(pos);
      var light = new THREE.PointLight(0x66f0ff, 0.7, 7);
      light.position.copy(pos);
      scene.add(mesh);
      scene.add(light);
      self.list.push({
        pos: pos, kind: kind, collected: false,
        mesh: mesh, light: light, phase: self.list.length * 1.3, baseY: py
      });
    }
    world.crystalSpots.forEach(function (s) {
      addCrystal(s.x + 0.5, s.y + 0.5, s.z + 0.5, 'buried');
    });
    world.isletCenters.forEach(function (isle) {
      addCrystal(isle.x + 0.5, isle.topY + 1.4, isle.z + 0.5, 'islet');
    });
  };

  Crystals.prototype.clear = function () {
    var self = this;
    if (this.beaconGroup) this.scene.remove(this.beaconGroup);
    if (this.beam) this.scene.remove(this.beam);
    if (this.beamRing) this.scene.remove(this.beamRing);
    this.list.forEach(function (c) {
      self.scene.remove(c.mesh);
      self.scene.remove(c.light);
    });
    this.list = [];
    this.beaconGroup = null; this.beam = null; this.beamRing = null;
  };

  Crystals.prototype.update = function (dt, playerPos) {
    this._time += dt;
    var self = this;
    this.list.forEach(function (c) {
      if (c.collected) return;
      c.mesh.rotation.y += dt * 1.2;
      c.mesh.position.y = c.baseY + Math.sin(self._time * 1.6 + c.phase) * 0.15;
      c.light.position.y = c.mesh.position.y;
      // A buried crystal can only be collected once it is exposed:
      // if solid rock still surrounds its cell, the player must mine it out.
      if (self.world.isSolid(Math.floor(c.pos.x), Math.floor(c.pos.y), Math.floor(c.pos.z))) return;
      if (playerPos && playerPos.distanceTo(c.mesh.position) < C.CRYSTAL_COLLECT_RADIUS) {
        c.collected = true;
        c.mesh.visible = false;
        c.light.visible = false;
        self.carried++;
        if (self.hooks.onCollect) self.hooks.onCollect(c);
      }
    });
  };

  Crystals.prototype.collectedCount = function () {
    var n = 0;
    this.list.forEach(function (c) { if (c.collected) n++; });
    return n;
  };

  Crystals.prototype.nearestUncollected = function (playerPos) {
    var best = null, bestD = Infinity;
    this.list.forEach(function (c) {
      if (c.collected) return;
      var d = playerPos.distanceTo(c.mesh.position);
      if (d < bestD) { bestD = d; best = c; }
    });
    return best ? { crystal: best, distance: bestD } : null;
  };

  // Charge the beacon with one carried crystal. Returns a status string.
  Crystals.prototype.tryCharge = function (playerPos) {
    var b = this.world.beacon;
    var dx = playerPos.x - b.x, dz = playerPos.z - b.z;
    var dy = playerPos.y - (b.platformTop + 1);
    if (Math.sqrt(dx * dx + dz * dz) > C.BEACON_CHARGE_RADIUS || Math.abs(dy) > 3.5) {
      return 'too-far';
    }
    if (this.carried <= 0) return 'no-crystal';
    this.carried--;
    this.charged++;
    this._updateBeam();
    if (this.hooks.onCharge) this.hooks.onCharge(this.charged);
    if (this.charged >= 6) {
      if (this.hooks.onWin) this.hooks.onWin();
      return 'win';
    }
    return 'charged';
  };

  Crystals.prototype._updateBeam = function () {
    if (!this.beam) return;
    if (this.charged > 0) {
      this.beam.visible = true;
      this.beam.material.opacity = 0.12 + 0.6 * (this.charged / 6);
      this.beamRing.material.opacity = 0.1 + 0.4 * (this.charged / 6);
    } else {
      this.beam.visible = false;
      this.beamRing.material.opacity = 0;
    }
  };

  Crystals.prototype.fireBeam = function () {
    if (!this.beam) return;
    this.beam.visible = true;
    this.beam.material.opacity = 0.9;
    this.beamRing.material.opacity = 0.6;
  };

  S.Crystals = Crystals;
})();
