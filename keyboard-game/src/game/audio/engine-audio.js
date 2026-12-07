/* Web Audio synthesis, impacts and base engine voices.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeAudio(runtime) {
  runtime.audioInit = function () {
    if (runtime.A.ctx) {
      if (runtime.A.ctx.state === 'suspended') runtime.A.ctx.resume();
      return;
    }
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      const x = (runtime.A.ctx = new C());
      runtime.A.master = x.createGain();
      runtime.A.master.gain.value =
        0.5 * runtime.clamp(runtime.S.opts.volume === undefined ? 1 : runtime.S.opts.volume, 0, 1);
      runtime.A.master.connect(x.destination);
      runtime.A.o1 = x.createOscillator();
      runtime.A.o1.type = 'sawtooth';
      runtime.A.o2 = x.createOscillator();
      runtime.A.o2.type = 'square';
      runtime.A.filt = x.createBiquadFilter();
      runtime.A.filt.type = 'lowpass';
      runtime.A.filt.frequency.value = 600;
      runtime.A.engG = x.createGain();
      runtime.A.engG.gain.value = 0;
      runtime.A.o1.connect(runtime.A.filt);
      runtime.A.o2.connect(runtime.A.filt);
      runtime.A.filt.connect(runtime.A.engG);
      runtime.A.engG.connect(runtime.A.master);
      runtime.A.o1.start();
      runtime.A.o2.start();
      const len = x.sampleRate;
      runtime.A.noise = x.createBuffer(1, len, x.sampleRate);
      const d = runtime.A.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) {
      runtime.A.ctx = null;
    }
  };
  /* ---------- Audio ---------- */
  runtime.A = {
    ctx: null,
  };
  runtime.sfx = {
    beep(f, d, type, v) {
      if (!runtime.A.ctx || !runtime.S.opts.sound) return;
      const t = runtime.A.ctx.currentTime,
        o = runtime.A.ctx.createOscillator(),
        g = runtime.A.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(v || 0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g);
      g.connect(runtime.A.master);
      o.start(t);
      o.stop(t + d + 0.02);
    },
    whoosh(dur, f0, f1, v) {
      if (!runtime.A.ctx || !runtime.S.opts.sound) return;
      const t = runtime.A.ctx.currentTime,
        s = runtime.A.ctx.createBufferSource();
      s.buffer = runtime.A.noise;
      const b = runtime.A.ctx.createBiquadFilter();
      b.type = 'bandpass';
      b.Q.value = 1.2;
      b.frequency.setValueAtTime(f0, t);
      b.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = runtime.A.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(v, t + dur * 0.25);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      s.connect(b);
      b.connect(g);
      g.connect(runtime.A.master);
      s.start(t);
      s.stop(t + dur + 0.05);
    },
    bump() {
      this.beep(110, 0.16, 'square', 0.25);
      this.whoosh(0.18, 900, 300, 0.25);
    },
    hit(force) {
      const f = runtime.clamp(force / 20, 0.15, 1);
      this.beep(90 + 40 * (1 - f), 0.12 + 0.2 * f, 'square', 0.12 + 0.22 * f);
      this.whoosh(0.15 + 0.3 * f, 1400, 200, 0.15 + 0.25 * f);
    },
    crash() {
      this.beep(70, 0.35, 'sawtooth', 0.3);
      this.whoosh(0.55, 1400, 120, 0.4);
    },
    driftStart() {
      this.whoosh(0.35, 1800, 900, 0.16);
    },
    driftLevel(l) {
      this.beep(520 + l * 180, 0.12, 'triangle', 0.2);
    },
    engine(norm, on) {
      if (!runtime.A.ctx) return;
      const t = runtime.A.ctx.currentTime,
        f = 55 + norm * 170;
      runtime.A.o1.frequency.setTargetAtTime(f, t, 0.05);
      runtime.A.o2.frequency.setTargetAtTime(f * 1.503, t, 0.05);
      runtime.A.filt.frequency.setTargetAtTime(300 + norm * 1500, t, 0.08);
      runtime.A.engG.gain.setTargetAtTime(
        on && runtime.S.opts.sound ? 0.04 + norm * 0.08 : 0,
        t,
        0.1,
      );
    },
  };
}
