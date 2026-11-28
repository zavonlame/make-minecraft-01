// Skyfall Isle — screenshot stages (?shot=start|play|end|cover&seed=N)
// and the P-key JPEG capture. Sets window.__shotReady once the scene
// has rendered, so automated captures can wait on it.
(function () {
  'use strict';
  window.Skyfall = window.Skyfall || {};
  var S = window.Skyfall;

  function Shots() {
    this.params = new URLSearchParams(window.location.search || '');
    this.shotCount = 0;
  }

  Shots.prototype.seed = function () {
    var s = parseInt(this.params.get('seed'), 10);
    return isNaN(s) ? S.Config.SEED_DEFAULT : s;
  };

  Shots.prototype.mode = function () {
    return this.params.get('shot') || 'none';
  };

  // Apply the requested stage. Called once after the world is generated.
  Shots.prototype.applyMode = function (main) {
    var mode = this.mode();
    if (mode === 'start') {
      main.setOrbit(true, 55, 28, 0.05);
      main.hud.showTitle();
    } else if (mode === 'play') {
      main.start();
    } else if (mode === 'cover') {
      main.start();
      main.setOrbit(true, 52, 36, 0.04);
      // A few honest cracks on the rim so the twist reads in the vista.
      var w = main.world, c = main.crumble;
      [2, 6, 10].forEach(function (z) {
        c.crackAt(30, w.topAt(30, z), z, 0.8);
      });
      c.crackAt(29, w.topAt(29, 4), 4, 0.5);
      main._worldDirty = true;
      main._cracksDirty = true;
    } else if (mode === 'end') {
      main.showWinScene();
    } else {
      main.hud.showTitle();
      main.setOrbit(true, 55, 28, 0.05);
    }
  };

  // Save the current canvas as a JPEG (P key). Returns the data URL.
  Shots.prototype.saveScreenshot = function (main) {
    main.render.render();
    var canvas = main.render.renderer.domElement;
    var url = canvas.toDataURL('image/jpeg', 0.85);
    this.shotCount++;
    try {
      var a = document.createElement('a');
      a.href = url;
      a.download = 'skyfall-shot-' + this.shotCount + '.jpg';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) { /* headless: caller uses the data URL */ }
    return url;
  };

  S.Shots = Shots;
})();
