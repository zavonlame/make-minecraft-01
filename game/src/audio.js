// Role: every sound in Skyfall Isle, synthesised on demand with WebAudio — no files, no requests.
// The context is created lazily on the walker's first key or click, because browsers refuse to start audio
// before a gesture. Two primitives cover the whole palette: a blip (an oscillator with a pitch sweep and a
// short envelope) and a hiss (a decaying noise burst through a closing low-pass). M mutes the output.
export function createAudio() {
  /** Master volume for every cue. */
  const LEVEL = 0.26;

  let engine = null;
  let output = null;
  let muted = false;

  /** The platform's AudioContext constructor, or null where WebAudio is unavailable. */
  function audioCtor() {
    if (typeof window === 'undefined') return null;
    return window.AudioContext || window.webkitAudioContext;
  }

  /** Open the context and master gain on first use. */
  function ready() {
    if (engine) return engine;
    const Ctor = audioCtor();
    if (!Ctor) return null;
    engine = new Ctor();
    output = engine.createGain();
    output.gain.value = muted ? 0 : LEVEL;
    output.connect(engine.destination);
    return engine;
  }

  /** Resume a context the browser started suspended. */
  function unlock() {
    const ctx = ready();
    if (ctx && ctx.state === 'suspended') ctx.resume();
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

  /** One decaying noise burst, filtered downward. */
  function hiss(opts = {}) {
    const { dur = 0.2, gain = 0.3, from = 1600, to = 240, delay = 0, q = 1 } = opts;
    if (muted) return;
    const ctx = ready();
    if (!ctx) return;

    const at = ctx.currentTime + delay;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) samples[i] = (Math.random() * 2 - 1) * (1 - i / frames);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), at + dur);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, at);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);

    source.connect(filter).connect(amp).connect(output);
    source.start(at);
  }

  /** Set the master gain to match the mute flag (no-op until the context exists). */
  function syncVolume() {
    if (output) output.gain.value = muted ? 0 : LEVEL;
  }

  /** The cue sheet: each game event maps to one short combination of blips and hisses. */
  const cues = {
    dig() {
      hiss({ dur: 0.1, gain: 0.3, from: 1700, to: 380 });
      blip({ freq: 150, to: 80, dur: 0.12, type: 'triangle', gain: 0.22 });
    },
    place() {
      blip({ freq: 320, to: 210, dur: 0.07, type: 'square', gain: 0.12 });
      hiss({ dur: 0.05, gain: 0.12, from: 2600, to: 900 });
    },
    rejected() {
      blip({ freq: 190, to: 90, dur: 0.16, type: 'sine', gain: 0.16 });
    },
    shard() {
      blip({ freq: 784, dur: 0.22, type: 'triangle', gain: 0.26 });
      blip({ freq: 1175, dur: 0.3, type: 'triangle', gain: 0.2, delay: 0.06 });
      blip({ freq: 1568, dur: 0.36, type: 'sine', gain: 0.12, delay: 0.12 });
    },
    deliver(count) {
      // Each shard fed lifts the chord a semitone, up to four.
      const base = 392 * 2 ** (Math.min(4, count - 1) / 12);
      blip({ freq: base, dur: 0.6, type: 'triangle', gain: 0.22 });
      blip({ freq: base * 1.25, dur: 0.6, type: 'sine', gain: 0.16, delay: 0.04 });
      blip({ freq: base * 1.5, dur: 0.7, type: 'sine', gain: 0.12, delay: 0.09 });
      hiss({ dur: 0.4, gain: 0.1, from: 4800, to: 1200 });
    },
    warn() {
      blip({ freq: 96, to: 72, dur: 0.5, type: 'sawtooth', gain: 0.1, attack: 0.2 });
    },
    crumble() {
      hiss({ dur: 0.55, gain: 0.26, from: 900, to: 90, q: 3 });
      blip({ freq: 70, to: 40, dur: 0.5, type: 'sine', gain: 0.14 });
    },
    fall() {
      hiss({ dur: 1.2, gain: 0.16, from: 500, to: 60, q: 1 });
      blip({ freq: 420, to: 60, dur: 1.4, type: 'sine', gain: 0.15, curve: 'linear' });
    },
    win() {
      [523, 659, 784, 1046].forEach((freq, i) =>
        blip({ freq, dur: 0.5, type: 'triangle', gain: 0.2, delay: i * 0.12 }),
      );
      blip({ freq: 1568, dur: 1.2, type: 'sine', gain: 0.1, delay: 0.5 });
    },
  };

  return {
    unlock,
    toggle() {
      muted = !muted;
      syncVolume();
      return muted;
    },
    isMuted: () => muted,
    ...cues,
  };
}
