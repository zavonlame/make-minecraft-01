// Skyfall Isle — synthesized sound effects (WebAudio only, no audio files).
// Classic script. Every call is guarded: no AudioContext (e.g. headless)
// means silence, never an exception.
(function () {
  'use strict';
  window.Skyfall = window.Skyfall || {};
  var S = window.Skyfall;

  function Sound() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
  }

  Sound.prototype.ensure = function () {
    if (this.ctx || this.muted) return this.ctx;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
    } catch (e) { this.ctx = null; }
    return this.ctx;
  };

  Sound.prototype.unlock = function () {
    var ctx = this.ensure();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
  };

  Sound.prototype.tone = function (freq, dur, type, gain, slideTo, delay) {
    if (this.muted) return;
    var ctx = this.ensure();
    if (!ctx) return;
    try {
      var t0 = ctx.currentTime + (delay || 0);
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain || 0.5, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(this.master);
      osc.start(t0); osc.stop(t0 + dur + 0.05);
    } catch (e) { /* silence */ }
  };

  Sound.prototype.noise = function (dur, gain, filterFreq, delay) {
    if (this.muted) return;
    var ctx = this.ensure();
    if (!ctx) return;
    try {
      var t0 = ctx.currentTime + (delay || 0);
      var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var filt = ctx.createBiquadFilter();
      filt.type = 'lowpass'; filt.frequency.value = filterFreq || 800;
      var g = ctx.createGain();
      g.gain.setValueAtTime(gain || 0.4, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filt); filt.connect(g); g.connect(this.master);
      src.start(t0);
    } catch (e) { /* silence */ }
  };

  Sound.prototype.setMuted = function (m) {
    this.muted = !!m;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.35;
  };

  // Named effects. All synthesized; nothing copied from any game.
  Sound.prototype.click = function () { this.tone(660, 0.06, 'square', 0.25); };
  Sound.prototype.breakBlock = function () { this.noise(0.14, 0.5, 900); this.tone(140, 0.1, 'triangle', 0.3, 70); };
  Sound.prototype.placeBlock = function () { this.tone(220, 0.07, 'square', 0.3, 180); this.noise(0.05, 0.2, 1200); };
  Sound.prototype.crystal = function () {
    this.tone(880, 0.16, 'sine', 0.4);
    this.tone(1318, 0.2, 'sine', 0.35, null, 0.08);
    this.tone(1760, 0.28, 'sine', 0.3, null, 0.16);
  };
  Sound.prototype.rumble = function () { this.noise(0.5, 0.35, 220); this.tone(55, 0.45, 'sine', 0.4, 38); };
  Sound.prototype.beacon = function () { this.tone(392, 0.3, 'sine', 0.35, 784); this.tone(523, 0.4, 'sine', 0.25, null, 0.1); };
  Sound.prototype.win = function () {
    var seq = [523, 659, 784, 1046, 1318];
    for (var i = 0; i < seq.length; i++) this.tone(seq[i], 0.32, 'triangle', 0.4, null, i * 0.13);
  };
  Sound.prototype.lose = function () {
    this.tone(392, 0.35, 'sawtooth', 0.25, 330);
    this.tone(311, 0.4, 'sawtooth', 0.25, 262, 0.3);
    this.tone(233, 0.7, 'sawtooth', 0.25, 175, 0.65);
  };

  S.Sound = Sound;
})();
