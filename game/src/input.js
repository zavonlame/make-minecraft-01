// Skyfall Isle — keyboard / mouse / pointer-lock input.
// Classic script. Pointer lock gives mouse look; arrow keys also turn
// (fallback for testing and for players without a mouse lock).
(function () {
  'use strict';
  window.Skyfall = window.Skyfall || {};
  var S = window.Skyfall;

  function Input() {
    this.keys = new Set();
    this.lookDX = 0;
    this.lookDY = 0;
    this.selected = 0;
    this.locked = false;
    this.cb = null;
    this.canvas = null;
  }

  Input.prototype.init = function (canvas, cb) {
    this.canvas = canvas;
    this.cb = cb;
    var self = this;

    document.addEventListener('keydown', function (e) {
      if (e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      self.keys.add(e.code);
      if (e.code.indexOf('Digit') === 0) {
        var n = parseInt(e.code.slice(5), 10);
        if (n >= 1 && n <= 6 && self.cb.onSelect) self.cb.onSelect(n - 1);
      } else if (e.code === 'KeyE') {
        if (self.cb.onCharge) self.cb.onCharge();
      } else if (e.code === 'KeyR') {
        if (self.cb.onRestart) self.cb.onRestart();
      } else if (e.code === 'KeyP') {
        if (self.cb.onScreenshot) self.cb.onScreenshot();
      } else if (e.code === 'KeyM') {
        if (self.cb.onToggleMute) self.cb.onToggleMute();
      }
    });
    document.addEventListener('keyup', function (e) { self.keys.delete(e.code); });
    window.addEventListener('blur', function () { self.keys.clear(); });

    canvas.addEventListener('mousedown', function (e) {
      if (!self.locked) {
        try { canvas.requestPointerLock(); } catch (err) { /* headless */ }
        if (self.cb.onCanvasClick) self.cb.onCanvasClick();
        return;
      }
      if (e.button === 0 && self.cb.onBreak) self.cb.onBreak();
      if (e.button === 2 && self.cb.onPlace) self.cb.onPlace();
    });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('wheel', function (e) {
      if (self.cb.onSelectCycle) self.cb.onSelectCycle(e.deltaY > 0 ? 1 : -1);
    }, { passive: true });

    document.addEventListener('mousemove', function (e) {
      if (!self.locked) return;
      self.lookDX += e.movementX || 0;
      self.lookDY += e.movementY || 0;
    });
    document.addEventListener('pointerlockchange', function () {
      self.locked = document.pointerLockElement === canvas;
    });
  };

  Input.prototype.consumeLook = function () {
    var out = { dx: this.lookDX, dy: this.lookDY };
    this.lookDX = 0; this.lookDY = 0;
    return out;
  };

  Input.prototype.select = function (i) {
    this.selected = ((i % 6) + 6) % 6;
    return this.selected;
  };

  S.Input = Input;
})();
