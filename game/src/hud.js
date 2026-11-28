// Skyfall Isle — DOM HUD and title / win / lose overlays.
// Classic script. All numbers shown come from live game state.
(function () {
  'use strict';
  window.Skyfall = window.Skyfall || {};
  var S = window.Skyfall;

  function Hud() {
    this.el = {};
    this._toastTimer = null;
    this._lastText = {};
    this._lastUpdate = 0;
  }

  Hud.prototype._setText = function (id, value) {
    if (this._lastText[id] !== value) {
      this._lastText[id] = value;
      var el = this.el[id];
      if (el) el.textContent = value;
    }
  };

  Hud.prototype.init = function (callbacks) {
    var ids = ['crystals', 'integrityFill', 'integrityText', 'timer', 'score',
      'nearest', 'hotbar', 'toast', 'overlayTitle', 'overlayWin', 'overlayLose',
      'winStats', 'loseStats', 'loseReason', 'btnPlay', 'btnAgainWin',
      'btnAgainLose', 'muteTag'];
    for (var i = 0; i < ids.length; i++) {
      this.el[ids[i]] = document.getElementById(ids[i]);
    }
    var self = this;
    if (this.el.btnPlay) this.el.btnPlay.addEventListener('click', function () { callbacks.onPlay(); });
    if (this.el.btnAgainWin) this.el.btnAgainWin.addEventListener('click', function () { callbacks.onRestart(); });
    if (this.el.btnAgainLose) this.el.btnAgainLose.addEventListener('click', function () { callbacks.onRestart(); });
    // Build the 6 hotbar slots once.
    if (this.el.hotbar) {
      this.el.hotbar.innerHTML = '';
      S.Config.HOTBAR.forEach(function (name, idx) {
        var slot = document.createElement('div');
        slot.className = 'slot';
        slot.id = 'slot-' + idx;
        var swatch = document.createElement('span');
        swatch.className = 'swatch swatch-' + name;
        var label = document.createElement('span');
        label.className = 'slot-label';
        label.textContent = (idx + 1) + ' ' + name;
        slot.appendChild(swatch);
        slot.appendChild(label);
        self.el.hotbar.appendChild(slot);
      });
    }
  };

  Hud.prototype.update = function (s) {
    var now = performance.now();
    if (now - this._lastUpdate < 100) return;
    this._lastUpdate = now;
    this._setText('crystals', 'KRISTAL ' + s.carried + ' dibawa · ' + s.charged + '/6 di beacon');
    this._setText('integrityText', 'INTEGRITAS ' + s.integrity.toFixed(1) + '%');
    if (this.el.integrityFill) {
      this.el.integrityFill.style.width = Math.max(0, s.integrity) + '%';
      this.el.integrityFill.style.background =
        s.integrity > 50 ? '#62d84e' : (s.integrity > 25 ? '#ffb13d' : '#ff4d4d');
    }
    var mm = Math.floor(s.elapsed / 60), ss = Math.floor(s.elapsed % 60);
    this._setText('timer', 'WAKTU ' + (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss);
    this._setText('score', 'SKOR ' + s.score);
    this._setText('nearest', s.nearest === null ? '' : 'Kristal terdekat: ' + Math.round(s.nearest) + 'm');
    this._setText('muteTag', s.muted ? 'BISU (M)' : '');
    for (var i = 0; i < 6; i++) {
      var slot = document.getElementById('slot-' + i);
      if (slot) slot.classList.toggle('selected', i === s.selected);
    }
  };

  Hud.prototype.toast = function (msg) {
    var el = this.el.toast;
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    var self = this;
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  };

  Hud.prototype.hideOverlays = function () {
    ['overlayTitle', 'overlayWin', 'overlayLose'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    });
    var hud = document.getElementById('hud');
    if (hud) hud.style.visibility = 'visible';
  };

  Hud.prototype._hideHud = function () {
    var hud = document.getElementById('hud');
    if (hud) hud.style.visibility = 'hidden';
  };

  Hud.prototype.showTitle = function () {
    this.hideOverlays();
    this._hideHud();
    var el = document.getElementById('overlayTitle');
    if (el) el.classList.remove('hidden');
  };

  Hud.prototype.showWin = function (stats) {
    this.hideOverlays();
    this._hideHud();
    var el = document.getElementById('overlayWin');
    if (this.el.winStats) {
      this.el.winStats.textContent = 'Skor ' + stats.score + ' · Waktu ' +
        Math.floor(stats.time / 60) + ':' + String(Math.floor(stats.time % 60)).padStart(2, '0') +
        ' · 6/6 kristal di beacon';
    }
    if (el) el.classList.remove('hidden');
  };

  Hud.prototype.showLose = function (reason, stats) {
    this.hideOverlays();
    this._hideHud();
    var el = document.getElementById('overlayLose');
    if (this.el.loseReason) {
      this.el.loseReason.textContent = reason === 'void'
        ? 'Kamu jatuh ke jurang.'
        : 'Pulau hancur — integritas mencapai 0%.';
    }
    if (this.el.loseStats) {
      this.el.loseStats.textContent = 'Skor ' + stats.score + ' · Waktu ' +
        Math.floor(stats.time / 60) + ':' + String(Math.floor(stats.time % 60)).padStart(2, '0') +
        ' · Kristal ' + stats.charged + '/6 di beacon · Integritas ' + stats.integrity.toFixed(1) + '%';
    }
    if (el) el.classList.remove('hidden');
  };

  S.Hud = Hud;
})();
