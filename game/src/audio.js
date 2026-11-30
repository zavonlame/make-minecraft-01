// Role: every sound in Skyfall Isle, synthesised on demand with WebAudio — no files, no requests.
// The context opens lazily on the player's first key or click, because browsers refuse to start audio before
// a gesture. Two primitives cover the palette: a blip (an oscillator with a pitch sweep and a short envelope)
// and a hiss (a decaying noise burst through a closing filter). Each cue is a short combination of those,
// tuned so mining, a shard pick, a delivery, a warning rumble, a win and a fall are each recognisable with
// the screen covered. Every cue layers a different partial, so no two events share a signature.
//
// Module boundary: this is the only file that touches an AudioContext. It reads MUTE_KEY and VOLUME_KEY from
// config and nothing from the game; the page calls the cues and the engine never asks what happened on screen.
//
// Pass 2b adds three things to the sheet: the shard cue now takes the count already gathered and climbs a
// step per shard, so the fifth is audibly the last; `danger()` is a low, slow pulse for an isle that is
// crumbling faster than the player can answer; and a master volume (set/cycle, remembered for the tab) sits
// between every cue and the mute flag.
import { MAX_VOLUME, MUTE_KEY, VOLUME_KEY } from './config.js';

/**
 * Build the audio engine. Nothing is created until the first gesture unlocks the context.
 * @returns {object} `unlock`, the mute controls, and one cue per game event, all safe to call while muted.
 */
export function createAudio() {
  /** Master volume for every cue. Delivery is deliberately the loudest cue in the sheet. */
  const LEVEL = 0.26;
  /** Wind ambience sits under everything at a level you notice only when it stops. */
  const WIND_LEVEL = 0.032;

  let engine = null;
  let output = null;
  /** Noise buffers are generated once per duration bucket and reused; mining is otherwise allocation-heavy. */
  const noiseCache = new Map();
  /** The looping wind source, kept so it is started exactly once per context. */
  let wind = null;

  /** The mute flag survives a reload of this tab via sessionStorage; storage failures just mean no memory. */
  function readMuted() {
    try {
      return typeof window !== 'undefined' && window.sessionStorage.getItem(MUTE_KEY) === '1';
    } catch {
      return false;
    }
  }

  function storeMuted(value) {
    try {
      window.sessionStorage.setItem(MUTE_KEY, value ? '1' : '0');
    } catch {
      // Private-mode storage can refuse writes; the mute still holds for the rest of this page visit.
    }
  }

  /** Clamp a proposed volume into the range the cue sheet is balanced for. */
  const clampVolume = (value) => Math.max(0.15, Math.min(MAX_VOLUME, Number.isFinite(value) ? value : 0.7));

  /** The master volume survives this tab, like the mute flag; a refused read falls back to 0.7. */
  function readVolume() {
    try {
      const stored = Number.parseFloat(window.sessionStorage.getItem(VOLUME_KEY) ?? '');
      return clampVolume(stored);
    } catch {
      return 0.7;
    }
  }

  function storeVolume(value) {
    try {
      window.sessionStorage.setItem(VOLUME_KEY, String(value));
    } catch {
      // Storage can refuse writes; the volume still holds for this page visit.
    }
  }

  let muted = readMuted();
  let masterVolume = readVolume();

  /** The gain every cue is scaled by: zero when muted, otherwise the sheet level times the master volume. */
  // Slightly lowered sheet level so the loudest cues (deliver) remain clear without clipping.
  const outputGain = () => (muted ? 0 : 0.22 * masterVolume);

  /** The platform's AudioContext constructor, or null where WebAudio is unavailable. */
  function audioCtor() {
    if (typeof window === 'undefined') return null;
    return window.AudioContext || window.webkitAudioContext;
  }

  /** Open the context, the master gain and a compressor on first use. */
  function ready() {
    if (engine) return engine;
    const Ctor = audioCtor();
    if (!Ctor) return null;
    engine = new Ctor();
    output = engine.createGain();
    output.gain.value = outputGain();

    // A gentle compressor keeps a fanfare over a crumble from clipping.
    if (typeof engine.createDynamicsCompressor === 'function') {
      const comp = engine.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 24;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;
      output.connect(comp).connect(engine.destination);
    } else {
      output.connect(engine.destination);
    }

    startWind(engine);
    return engine;
  }

  /**
   * A gentle looping wind bed: smoothed noise through a lowpass, with a very slow gain LFO so it breathes.
   * It feeds the same master gain as the cues, so muting silences it with everything else.
   */
  function startWind(ctx) {
    if (wind) return;
    const seconds = 3;
    const frames = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    // A leaky integrator turns white noise into a soft brown hiss; wrapping the average keeps the loop seam quiet.
    let average = 0;
    for (let i = 0; i < frames; i += 1) {
      average = average * 0.985 + (Math.random() * 2 - 1) * 0.015;
      samples[i] = average;
    }
    const seam = average;
    for (let i = 0; i < frames; i += 1) samples[i] -= seam * (1 - i / frames);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const bed = ctx.createGain();
    bed.gain.value = WIND_LEVEL;
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.07;
    const depth = ctx.createGain();
    depth.gain.value = WIND_LEVEL * 0.4;
    swell.connect(depth).connect(bed.gain);

    source.connect(filter).connect(bed).connect(output);
    source.start();
    swell.start();
    wind = { source, swell };
  }

  /** Resume a context the browser started suspended. */
  function unlock() {
    const ctx = ready();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  /** A fresh noise buffer, cached by its length in whole milliseconds. */
  function noiseBuffer(ctx, seconds) {
    const bucket = Math.round(seconds * 1000);
    const cached = noiseCache.get(bucket);
    if (cached) return cached;

    const frames = Math.max(1, Math.floor(ctx.sampleRate * (bucket / 1000)));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) samples[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    noiseCache.set(bucket, buffer);
    return buffer;
  }

  /** One pitch-swept oscillator note. */
  function blip(opts = {}) {
    const {
      freq = 440,
      to = freq,
      dur = 0.18,
      type = 'sine',
      gain = 0.4,
      delay = 0,
      attack = 0.006,
      curve = 'exp',
    } = opts;
    if (muted) return;
    const ctx = ready();
    if (!ctx) return;

    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), at);
    if (to !== freq) {
      const target = Math.max(20, to);
      if (curve === 'exp') osc.frequency.exponentialRampToValueAtTime(target, at + dur);
      else osc.frequency.linearRampToValueAtTime(target, at + dur);
    }
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.001, gain), at + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(amp).connect(output);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  /** One decaying noise burst, filtered downward (or upward with `rising`). */
  function hiss(opts = {}) {
    const { dur = 0.2, gain = 0.3, from = 1600, to = 240, delay = 0, q = 1, type = 'lowpass' } = opts;
    if (muted) return;
    const ctx = ready();
    if (!ctx) return;

    const at = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(ctx, dur);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), at + dur);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(Math.max(0.001, gain), at);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);

    source.connect(filter).connect(amp).connect(output);
    source.start(at);
    source.stop(at + dur + 0.02);
  }

  /** Set the master gain to match the mute flag and the chosen volume (no-op until the context exists). */
  function syncVolume() {
    if (output) output.gain.value = outputGain();
  }

  /** A short random detune, so repeated mining does not sound like a stuck sample. */
  const jitter = (spread) => 1 + (Math.random() - 0.5) * spread;

  /** The cue sheet: each game event maps to one short combination of blips and hisses. */
  const cues = {
    /** A pick into stone: a gritty scuff with a low body, detuned per hit. */
    dig() {
      const pitch = jitter(0.24);
      hiss({ dur: 0.1, gain: 0.24, from: 1700 * pitch, to: 380 });
      blip({ freq: 150 * pitch, to: 80, dur: 0.12, type: 'triangle', gain: 0.18 });
    },
    /** A block set down: a wooden-sounding pair of taps. */
    place() {
      blip({ freq: 320, to: 210, dur: 0.07, type: 'square', gain: 0.1 });
      hiss({ dur: 0.05, gain: 0.1, from: 2600, to: 900 });
      blip({ freq: 210, to: 180, dur: 0.1, type: 'triangle', gain: 0.09, delay: 0.03 });
    },
    /** A refused build: a flat, slightly sad buzz. */
    rejected() {
      blip({ freq: 190, to: 90, dur: 0.16, type: 'sine', gain: 0.16 });
      blip({ freq: 94, to: 70, dur: 0.2, type: 'square', gain: 0.05, delay: 0.02 });
    },
    /**
     * A sunshard in hand: a bright rising arpeggio with a shimmer over it. The count (1..5) lifts the whole
     * chord a semitone per shard, so the fifth find lands an octave above the first and feels like a set.
     */
    shard(count = 1) {
      const step = 2 ** ((Math.max(1, Math.min(5, count)) - 1) / 12);
      blip({ freq: 784 * step, dur: 0.22, type: 'triangle', gain: 0.22 });
      blip({ freq: 1175 * step, dur: 0.3, type: 'triangle', gain: 0.16, delay: 0.06 });
      blip({ freq: 1568 * step, dur: 0.36, type: 'sine', gain: 0.1, delay: 0.12 });
      hiss({ dur: 0.5, gain: 0.06, from: 7000, to: 2600, type: 'highpass' });
    },
    /** The crumble has outrun the player: a low, slow two-note pulse that sits under the wind. */
    danger() {
      blip({ freq: 74, to: 62, dur: 0.7, type: 'sawtooth', gain: 0.04, attack: 0.2 });
      blip({ freq: 55, to: 46, dur: 0.9, type: 'sine', gain: 0.05, attack: 0.25, delay: 0.36 });
      hiss({ dur: 0.7, gain: 0.03, from: 300, to: 70, q: 2, delay: 0.1 });
    },
    /**
     * A shard fed to the heart: a chord that lifts a semitone with every delivery. This is the loudest cue
     * in the sheet, on purpose — a delivery is the one moment the game must be heard across the room.
     */
    deliver(count) {
      const base = 392 * 2 ** (Math.min(4, Math.max(1, count) - 1) / 12);
      blip({ freq: base, dur: 0.65, type: 'triangle', gain: 0.32 });
      blip({ freq: base * 1.25, dur: 0.65, type: 'sine', gain: 0.24, delay: 0.04 });
      blip({ freq: base * 1.5, dur: 0.75, type: 'sine', gain: 0.18, delay: 0.09 });
      blip({ freq: base * 2, dur: 0.95, type: 'sine', gain: 0.1, delay: 0.16 });
      hiss({ dur: 0.4, gain: 0.14, from: 4800, to: 1200 });
    },
    /** Golden puffstone mined: a bright, metallic ping over a shimmer, clearly a find rather than a pick. */
    gold() {
      blip({ freq: 1046, to: 1568, dur: 0.18, type: 'triangle', gain: 0.2 });
      blip({ freq: 2093, dur: 0.32, type: 'sine', gain: 0.09, delay: 0.05 });
      hiss({ dur: 0.24, gain: 0.09, from: 9000, to: 3200, type: 'highpass' });
    },
    /** The run is frozen: a short falling pair that says "held", not "ended". */
    pause() {
      blip({ freq: 392, to: 294, dur: 0.16, type: 'sine', gain: 0.11 });
      blip({ freq: 196, dur: 0.22, type: 'triangle', gain: 0.07, delay: 0.04 });
    },
    /** The run resumes: the same pair, rising, so pause and resume answer each other. */
    resume() {
      blip({ freq: 294, to: 392, dur: 0.16, type: 'sine', gain: 0.11 });
      blip({ freq: 392, dur: 0.22, type: 'triangle', gain: 0.07, delay: 0.04 });
    },
    /** A block starting to crack: two low pulses, not one, so it sounds like a warning. */
    warn() {
      blip({ freq: 96, to: 72, dur: 0.32, type: 'sawtooth', gain: 0.08, attack: 0.15 });
      blip({ freq: 96, to: 60, dur: 0.4, type: 'sawtooth', gain: 0.06, attack: 0.12, delay: 0.18 });
    },
    /** The pause before a delivery's rim burst: a low, growing rumble with no grit in it yet. */
    rumble() {
      blip({ freq: 62, to: 38, dur: 1.0, type: 'sine', gain: 0.16, attack: 0.28 });
      blip({ freq: 47, to: 30, dur: 1.2, type: 'triangle', gain: 0.1, attack: 0.3, delay: 0.14 });
      hiss({ dur: 1.1, gain: 0.16, from: 460, to: 55, q: 4 });
    },
    /** Something giving way: a long low rumble under a scatter of grit. */
    crumble() {
      hiss({ dur: 0.55, gain: 0.2, from: 900, to: 90, q: 3 });
      hiss({ dur: 0.3, gain: 0.08, from: 2400, to: 500, delay: 0.06 });
      blip({ freq: 70, to: 40, dur: 0.5, type: 'sine', gain: 0.12 });
    },
    /** A hard landing: a soft thump with a puff of dust. */
    land() {
      blip({ freq: 84, to: 48, dur: 0.16, type: 'sine', gain: 0.1 });
      hiss({ dur: 0.14, gain: 0.07, from: 700, to: 160 });
    },
    /** Falling into the sky: wind, then a long slide out of hearing. */
    fall() {
      hiss({ dur: 1.4, gain: 0.16, from: 500, to: 60, q: 1 });
      blip({ freq: 420, to: 60, dur: 1.4, type: 'sine', gain: 0.15, curve: 'linear' });
      blip({ freq: 210, to: 40, dur: 1.6, type: 'triangle', gain: 0.08, curve: 'linear', delay: 0.1 });
    },
    /** The run ended: the fall's wind under a sinking minor chord, unmistakable from a mere drop. */
    lose() {
      hiss({ dur: 1.7, gain: 0.16, from: 620, to: 45, q: 1, delay: 0.12 });
      [220, 174.6, 130.8].forEach((freq, i) =>
        blip({
          freq,
          to: freq * 0.68,
          dur: 1.5,
          type: 'triangle',
          gain: 0.12,
          delay: 0.18 + i * 0.2,
          curve: 'linear',
        }),
      );
      blip({ freq: 98, to: 32, dur: 1.5, type: 'sine', gain: 0.14, delay: 0.1, curve: 'linear' });
    },
    /** The heart made whole: an ascending fanfare with a bell on top. */
    win() {
      [523, 659, 784, 1046].forEach((freq, i) =>
        blip({ freq, dur: 0.5, type: 'triangle', gain: 0.16, delay: i * 0.12 }),
      );
      [523, 659, 784, 1046].forEach((freq, i) =>
        blip({ freq: freq * 2, dur: 0.7, type: 'sine', gain: 0.05, delay: i * 0.12 + 0.04 }),
      );
      blip({ freq: 1568, dur: 1.4, type: 'sine', gain: 0.08, delay: 0.5 });
      blip({ freq: 2093, dur: 1.2, type: 'sine', gain: 0.04, delay: 0.62 });
    },
  };

  return {
    unlock,
    /** Flip the mute flag, remember it for this session, and report the new state. */
    toggle() {
      muted = !muted;
      syncVolume();
      storeMuted(muted);
      return muted;
    },
    isMuted: () => muted,
    /** The current master volume, 0.15..1. */
    getVolume: () => masterVolume,
    /** Set the master volume, remember it for the tab, and apply it at once. */
    setVolume(value) {
      masterVolume = clampVolume(value);
      syncVolume();
      storeVolume(masterVolume);
      return masterVolume;
    },
    /** Step the volume through 40%, 70% and 100%, wrapping; returns the new level for the HUD. */
    cycleVolume() {
      const stops = [0.4, 0.7, 1];
      const next = stops.find((stop) => stop > masterVolume + 0.001) ?? stops[0];
      return this.setVolume(next);
    },
    /** A quiet acknowledgement when the player mutes or unmutes. */
    chime(on) {
      blip({ freq: on ? 660 : 440, to: on ? 880 : 330, dur: 0.14, type: 'sine', gain: 0.12 });
    },
    ...cues,
  };
}
