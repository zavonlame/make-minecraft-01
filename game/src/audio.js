// Role: turns game events into short procedural WebAudio cues, from a dig thud to the final win chime.
// Sound: every noise in the isle synthesised on the fly with WebAudio, so the game ships no audio
// files and makes no request. The context is opened on the walker's first key or click, as browsers
// require; M mutes everything.
export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (context) return context;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.26;
    master.connect(context.destination);
    return context;
  }

  function unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume();
  }

  function tone({ freq = 440, to = freq, dur = 0.18, type = 'sine', gain = 0.4, delay = 0, attack = 0.006, curve = 'exp' }) {
    if (muted) return;
    const c = ensure();
    if (!c) return;
    const at = c.currentTime + delay;
    const osc = c.createOscillator();
    const amp = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), at);
    if (to !== freq) {
      if (curve === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + dur);
      else osc.frequency.linearRampToValueAtTime(Math.max(20, to), at + dur);
    }
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.001, gain), at + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(amp).connect(master);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  function noise({ dur = 0.2, gain = 0.3, from = 1600, to = 240, delay = 0, q = 1 }) {
    if (muted) return;
    const c = ensure();
    if (!c) return;
    const at = c.currentTime + delay;
    const frames = Math.max(1, Math.floor(c.sampleRate * dur));
    const buffer = c.createBuffer(1, frames, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const source = c.createBufferSource();
    source.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), at + dur);
    const amp = c.createGain();
    amp.gain.setValueAtTime(gain, at);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    source.connect(filter).connect(amp).connect(master);
    source.start(at);
  }

  return {
    unlock,
    toggle() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.26;
      return muted;
    },
    isMuted: () => muted,
    dig() {
      noise({ dur: 0.1, gain: 0.3, from: 1700, to: 380 });
      tone({ freq: 150, to: 80, dur: 0.12, type: 'triangle', gain: 0.22 });
    },
    place() {
      tone({ freq: 320, to: 210, dur: 0.07, type: 'square', gain: 0.12 });
      noise({ dur: 0.05, gain: 0.12, from: 2600, to: 900 });
    },
    rejected() {
      tone({ freq: 190, to: 90, dur: 0.16, type: 'sine', gain: 0.16 });
    },
    shard() {
      tone({ freq: 784, dur: 0.22, type: 'triangle', gain: 0.26 });
      tone({ freq: 1175, dur: 0.3, type: 'triangle', gain: 0.2, delay: 0.06 });
      tone({ freq: 1568, dur: 0.36, type: 'sine', gain: 0.12, delay: 0.12 });
    },
    deliver(count) {
      const base = 392 * Math.pow(2, Math.min(4, count - 1) / 12);
      tone({ freq: base, dur: 0.6, type: 'triangle', gain: 0.22 });
      tone({ freq: base * 1.25, dur: 0.6, type: 'sine', gain: 0.16, delay: 0.04 });
      tone({ freq: base * 1.5, dur: 0.7, type: 'sine', gain: 0.12, delay: 0.09 });
      noise({ dur: 0.4, gain: 0.1, from: 4800, to: 1200 });
    },
    warn() {
      tone({ freq: 96, to: 72, dur: 0.5, type: 'sawtooth', gain: 0.1, attack: 0.2 });
    },
    crumble() {
      noise({ dur: 0.55, gain: 0.26, from: 900, to: 90, q: 3 });
      tone({ freq: 70, to: 40, dur: 0.5, type: 'sine', gain: 0.14 });
    },
    fall() {
      noise({ dur: 1.2, gain: 0.16, from: 500, to: 60, q: 1 });
      tone({ freq: 420, to: 60, dur: 1.4, type: 'sine', gain: 0.15, curve: 'linear' });
    },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => tone({ freq: f, dur: 0.5, type: 'triangle', gain: 0.2, delay: i * 0.12 }));
      tone({ freq: 1568, dur: 1.2, type: 'sine', gain: 0.1, delay: 0.5 });
    },
  };
}
