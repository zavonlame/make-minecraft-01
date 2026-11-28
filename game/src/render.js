// Skyfall Isle — rendering: instanced voxel meshes, crack overlays,
// falling blocks, particles, dusk sky, drifting clouds, target highlight.
// Classic script. Uses the vendored global THREE (r149 UMD).
(function () {
  'use strict';
  window.Skyfall = window.Skyfall || {};
  var S = window.Skyfall;
  var C = S.Config;

  var CAPACITY = {
    grass: 5200, dirt: 9500, stone: 13000, deeprock: 9500,
    wood: 256, leaves: 1200, crystalBlock: 1024
  };

  function Render() {
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.meshes = {};       // block type name -> InstancedMesh
    this.crackMesh = null;  // instanced crack overlays
    this.falling = [];      // pool of falling block meshes
    this.fallingMats = {};  // type name -> material
    this.particles = null;
    this._pVel = null; this._pLife = null; this._pMax = 240;
    this.highlight = null;
    this.cloudGroup = null;
    this._dummy = null;
    this._color = null;
  }

  Render.prototype._voxelGeometry = function (top, side, bottom) {
    var geo = new THREE.BoxGeometry(1, 1, 1);
    var pos = geo.attributes.position;
    var nor = geo.attributes.normal;
    var colors = new Float32Array(pos.count * 3);
    var ct = new THREE.Color(top), cs = new THREE.Color(side), cb = new THREE.Color(bottom);
    for (var i = 0; i < pos.count; i++) {
      var ny = nor.getY(i);
      var c = ny > 0.5 ? ct : (ny < -0.5 ? cb : cs);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  };

  Render.prototype._crackTexture = function () {
    var cv = document.createElement('canvas');
    cv.width = 128; cv.height = 128;
    var g = cv.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(18,9,4,0.95)';
    g.lineWidth = 3;
    g.lineCap = 'round';
    var rng = S.mulberry32(99);
    for (var i = 0; i < 9; i++) {
      var x = rng() * 128, y = rng() < 0.5 ? 0 : 128;
      if (rng() < 0.5) { x = rng() < 0.5 ? 0 : 128; y = rng() * 128; }
      g.beginPath();
      g.moveTo(x, y);
      var steps = 4 + Math.floor(rng() * 4);
      for (var s = 0; s < steps; s++) {
        x += (rng() - 0.5) * 46;
        y += (rng() - 0.5) * 46;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    var tex = new THREE.CanvasTexture(cv);
    return tex;
  };

  Render.prototype._skyTexture = function () {
    var cv = document.createElement('canvas');
    cv.width = 16; cv.height = 256;
    var g = cv.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#1c1038');
    grad.addColorStop(0.42, '#4a2560');
    grad.addColorStop(0.60, '#a04a72');
    grad.addColorStop(0.70, '#ff9a5c');
    grad.addColorStop(0.78, '#2a1430');
    grad.addColorStop(1.0, '#120a24');
    g.fillStyle = grad;
    g.fillRect(0, 0, 16, 256);
    return new THREE.CanvasTexture(cv);
  };

  Render.prototype.init = function (canvas) {
    this.renderer = new THREE.WebGLRenderer({
      canvas: canvas, antialias: true, preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x2c1a3e, 60, 240);
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1500);
    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();

    // --- Dusk lighting.
    this.scene.add(new THREE.HemisphereLight(0xffd9b0, 0x3a2a4a, 0.85));
    var sun = new THREE.DirectionalLight(0xffb36b, 0.9);
    sun.position.set(-60, 42, -80);
    this.scene.add(sun);

    // --- Sky dome + low sun disc + dark void floor far below.
    var sky = new THREE.Mesh(
      new THREE.SphereGeometry(700, 24, 16),
      new THREE.MeshBasicMaterial({ map: this._skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false })
    );
    this.scene.add(sky);
    var sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(22, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, fog: false })
    );
    sunDisc.position.set(-0.55, 0.16, -0.8).multiplyScalar(620);
    sunDisc.lookAt(0, 0, 0);
    this.scene.add(sunDisc);
    var voidFloor = new THREE.Mesh(
      new THREE.CircleGeometry(600, 32),
      new THREE.MeshBasicMaterial({ color: 0x0d0618, fog: false })
    );
    voidFloor.rotation.x = -Math.PI / 2;
    voidFloor.position.y = -48;
    this.scene.add(voidFloor);

    // --- Drifting clouds below the island.
    this.cloudGroup = new THREE.Group();
    var cloudMat = new THREE.MeshLambertMaterial({
      color: 0xffffff, transparent: true, opacity: 0.8, emissive: 0x2a1a20
    });
    var crng = S.mulberry32(4242);
    for (var i = 0; i < 44; i++) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), cloudMat);
      m.scale.set(6 + crng() * 9, 1.2 + crng() * 0.9, 4 + crng() * 5);
      m.position.set((crng() - 0.5) * 190, -9 + crng() * 5, (crng() - 0.5) * 190);
      this.cloudGroup.add(m);
    }
    this.scene.add(this.cloudGroup);

    // --- One InstancedMesh per block type (vertex-colored boxes).
    var self = this;
    Object.keys(C.BLOCK).forEach(function (name) {
      var id = C.BLOCK[name];
      var col = C.BLOCK_COLORS[name];
      var geo = self._voxelGeometry(col.top, col.side, col.bottom);
      var mat = new THREE.MeshLambertMaterial({ vertexColors: true });
      if (name === 'crystalBlock') mat.emissive = new THREE.Color(0x1899a3);
      var mesh = new THREE.InstancedMesh(geo, mat, CAPACITY[name]);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      self.scene.add(mesh);
      self.meshes[name] = mesh;
      self.fallingMats[name] = new THREE.MeshLambertMaterial({ color: col.side });
    });

    // --- Crack overlays (jagged dark lines on a slightly larger box).
    var crackGeo = new THREE.BoxGeometry(1.04, 1.04, 1.04);
    var crackMat = new THREE.MeshBasicMaterial({
      map: this._crackTexture(), transparent: true, depthWrite: false, opacity: 0.92
    });
    this.crackMesh = new THREE.InstancedMesh(crackGeo, crackMat, 512);
    this.crackMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.crackMesh.count = 0;
    this.crackMesh.frustumCulled = false;
    this.scene.add(this.crackMesh);

    // --- Falling-block pool.
    var fallGeo = new THREE.BoxGeometry(1, 1, 1);
    for (var f = 0; f < 48; f++) {
      var fm = new THREE.Mesh(fallGeo, this.fallingMats.stone);
      fm.visible = false;
      fm.userData = { active: false, vel: new THREE.Vector3(), rot: new THREE.Vector3() };
      this.scene.add(fm);
      this.falling.push(fm);
    }

    // --- Dust / sparkle particles (single Points pool).
    var pGeo = new THREE.BufferGeometry();
    var pPos = new Float32Array(this._pMax * 3);
    var pCol = new Float32Array(this._pMax * 3);
    for (var p = 0; p < this._pMax; p++) { pPos[p * 3 + 1] = -9999; }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
    this.particles = new THREE.Points(pGeo, new THREE.PointsMaterial({
      size: 0.22, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false
    }));
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);
    this._pVel = new Float32Array(this._pMax * 3);
    this._pLife = new Float32Array(this._pMax);

    // --- Target highlight (white wireframe box).
    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })
    );
    this.highlight.visible = false;
    this.scene.add(this.highlight);

    this.resize();
    window.addEventListener('resize', function () { self.resize(); });
  };

  Render.prototype.resize = function () {
    var w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  // Rebuild every instanced mesh from the voxel map. Called when blocks
  // change or crack stages change (a few ms for ~28k blocks; not per frame).
  // Fully hidden blocks (all 6 neighbours solid) are skipped: they are
  // invisible, and culling them cuts the rendered instances by ~two thirds.
  Render.prototype.syncWorld = function (world, crumble) {
    var perType = {};
    var self = this;
    world.map.forEach(function (block, key) {
      var parts = key.split(',');
      var x = +parts[0], y = +parts[1], z = +parts[2];
      if (world.isSolid(x + 1, y, z) && world.isSolid(x - 1, y, z) &&
          world.isSolid(x, y + 1, z) && world.isSolid(x, y - 1, z) &&
          world.isSolid(x, y, z + 1) && world.isSolid(x, y, z - 1)) return;
      var name = C.BLOCK_NAME[block.type];
      (perType[name] = perType[name] || []).push({ block: block, key: key });
    });
    Object.keys(this.meshes).forEach(function (name) {
      var mesh = self.meshes[name];
      var list = perType[name] || [];
      var n = Math.min(list.length, mesh.instanceMatrix.count);
      for (var i = 0; i < n; i++) {
        var entry = list[i];
        var parts = entry.key.split(',');
        self._dummy.position.set(+parts[0] + 0.5, +parts[1] + 0.5, +parts[2] + 0.5);
        self._dummy.rotation.set(0, 0, 0);
        self._dummy.scale.set(1, 1, 1);
        self._dummy.updateMatrix();
        mesh.setMatrixAt(i, self._dummy.matrix);
        var stage = crumble ? crumble.stageOf(entry.key) : 0;
        var bright = stage === 2 ? 0.45 : (stage === 1 ? 0.7 : 1);
        self._color.setRGB(bright, bright, bright);
        mesh.setColorAt(i, self._color);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  };

  Render.prototype.syncCracks = function (crumble) {
    var self = this;
    var n = 0;
    crumble.active.forEach(function (progress, key) {
      if (n >= 512) return;
      if (crumble.stageOf(key) < 1) return;
      var parts = key.split(',');
      self._dummy.position.set(+parts[0] + 0.5, +parts[1] + 0.5, +parts[2] + 0.5);
      self._dummy.rotation.set(0, 0, 0);
      self._dummy.scale.set(1, 1, 1);
      self._dummy.updateMatrix();
      self.crackMesh.setMatrixAt(n, self._dummy.matrix);
      n++;
    });
    this.crackMesh.count = n;
    this.crackMesh.instanceMatrix.needsUpdate = true;
  };

  Render.prototype.spawnFalling = function (x, y, z, typeName) {
    for (var i = 0; i < this.falling.length; i++) {
      var m = this.falling[i];
      if (m.userData.active) continue;
      m.material = this.fallingMats[typeName] || this.fallingMats.stone;
      m.position.set(x + 0.5, y + 0.5, z + 0.5);
      m.rotation.set(0, 0, 0);
      m.userData.vel.set((Math.random() - 0.5) * 0.8, -0.6, (Math.random() - 0.5) * 0.8);
      m.userData.rot.set((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2);
      m.userData.active = true;
      m.visible = true;
      return;
    }
  };

  Render.prototype.burst = function (x, y, z, hexColor, count, power) {
    var col = new THREE.Color(hexColor);
    var posAttr = this.particles.geometry.attributes.position;
    var colAttr = this.particles.geometry.attributes.color;
    var placed = 0;
    for (var i = 0; i < this._pMax && placed < (count || 14); i++) {
      if (this._pLife[i] > 0) continue;
      posAttr.array[i * 3] = x; posAttr.array[i * 3 + 1] = y; posAttr.array[i * 3 + 2] = z;
      colAttr.array[i * 3] = col.r; colAttr.array[i * 3 + 1] = col.g; colAttr.array[i * 3 + 2] = col.b;
      var a = Math.random() * Math.PI * 2, up = Math.random() * 2 - 0.3;
      var sp = (power || 3) * (0.5 + Math.random() * 0.7);
      this._pVel[i * 3] = Math.cos(a) * sp;
      this._pVel[i * 3 + 1] = up * sp;
      this._pVel[i * 3 + 2] = Math.sin(a) * sp;
      this._pLife[i] = 0.5 + Math.random() * 0.5;
      placed++;
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  };

  Render.prototype.setHighlight = function (block) {
    if (!block) { this.highlight.visible = false; return; }
    this.highlight.visible = true;
    this.highlight.position.set(block.x + 0.5, block.y + 0.5, block.z + 0.5);
  };

  Render.prototype.update = function (dt) {
    var self = this;
    this.cloudGroup.children.forEach(function (c) {
      c.position.x += dt * 0.55;
      if (c.position.x > 110) c.position.x = -110;
    });
    this.falling.forEach(function (m) {
      if (!m.userData.active) return;
      m.userData.vel.y -= 20 * dt;
      m.position.addScaledVector(m.userData.vel, dt);
      m.rotation.x += m.userData.rot.x * dt;
      m.rotation.y += m.userData.rot.y * dt;
      m.rotation.z += m.userData.rot.z * dt;
      if (m.position.y < -50) { m.userData.active = false; m.visible = false; }
    });
    var posAttr = this.particles.geometry.attributes.position;
    for (var i = 0; i < this._pMax; i++) {
      if (this._pLife[i] <= 0) continue;
      this._pLife[i] -= dt;
      if (this._pLife[i] <= 0) { posAttr.array[i * 3 + 1] = -9999; continue; }
      this._pVel[i * 3 + 1] -= 9 * dt;
      posAttr.array[i * 3] += this._pVel[i * 3] * dt;
      posAttr.array[i * 3 + 1] += this._pVel[i * 3 + 1] * dt;
      posAttr.array[i * 3 + 2] += this._pVel[i * 3 + 2] * dt;
    }
    posAttr.needsUpdate = true;
  };

  Render.prototype.render = function () {
    this.renderer.render(this.scene, this.camera);
  };

  S.Render = Render;
})();
