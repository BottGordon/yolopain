(() => {
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  const rand = (a, b) => a + Math.random() * (b - a);
  const TAU = Math.PI * 2;
  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem('hoverline-landing:' + k);
        return v === null ? d : JSON.parse(v);
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('hoverline-landing:' + k, JSON.stringify(v));
      } catch (e) {}
    },
  };
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  const prefersReduced =
    window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* Pilot roster shown on the pick-your-ship screen — kept in sync with the
   PILOTS array inside the embedded game. Index here is passed to the game
   as the "pilot" URL parameter. */

  const hexCss = (h) => '#' + (h >>> 0).toString(16).padStart(6, '0');
  /* Circuit roster shown on the pick-your-map screen — kept in sync with the
   CIRCUITS array inside the embedded game. Index here is passed to the game
   as the "circuit" URL parameter. */

  const settings = Object.assign(
    { music: true, vol: 0.7, fx: true, glow: !coarse, reduce: prefersReduced },
    store.get('settings', {}),
  );
  const saveSettings = () => store.set('settings', settings);

  /* =====================================================================
   MUSIC: an original cinematic synthwave score, generated with Web Audio.
   A minor, 96 BPM, 16-bar arrangement that builds from pads to a full groove.
   ===================================================================== */
  const Music = (() => {
    const BPM = 96,
      S16 = 60 / BPM / 4,
      midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
    // chords: bass root, pad voicing. Progression: Am F C G | Am F G E
    const CHORDS = [
      { bass: 45, pad: [57, 60, 64, 69] }, // Am
      { bass: 41, pad: [53, 57, 60, 65] }, // F
      { bass: 48, pad: [55, 60, 64, 67] }, // C
      { bass: 43, pad: [55, 59, 62, 67] }, // G
      { bass: 40, pad: [52, 56, 59, 64] }, // E (harmonic minor lift)
    ];
    const PROG = [0, 1, 2, 3, 0, 1, 3, 4];
    const ARP = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 1, 3, 2];
    // lead melody per bar of the 8-bar cycle: [step, midi note, length in steps]
    const MEL = [
      [
        [0, 76, 6],
        [6, 74, 2],
        [8, 72, 6],
        [14, 74, 2],
      ],
      [
        [0, 72, 6],
        [6, 69, 2],
        [8, 77, 6],
        [14, 76, 2],
      ],
      [
        [0, 79, 6],
        [6, 76, 2],
        [8, 72, 4],
        [12, 76, 4],
      ],
      [
        [0, 74, 6],
        [6, 71, 2],
        [8, 74, 6],
        [14, 76, 2],
      ],
      [
        [0, 81, 8],
        [8, 76, 4],
        [12, 72, 4],
      ],
      [
        [0, 72, 6],
        [6, 77, 2],
        [8, 81, 6],
        [14, 79, 2],
      ],
      [
        [0, 83, 6],
        [6, 81, 2],
        [8, 79, 6],
        [14, 74, 2],
      ],
      [
        [0, 76, 8],
        [8, 80, 4],
        [12, 83, 4],
      ],
    ];
    let ctx = null,
      master = null,
      bus = null,
      revIn = null,
      delayIn = null,
      padBus = null,
      padFilt = null,
      bassFilt = null,
      arpFilt = null,
      noiseBuf = null;
    let timer = null,
      step = 0,
      next = 0,
      lastKick = -9,
      started = false,
      suspended = false,
      fake = false;

    function impulse(seconds) {
      const len = Math.floor(ctx.sampleRate * seconds),
        buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4);
      }
      return buf;
    }
    function init() {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return false;
      ctx = new C();
      master = ctx.createGain();
      master.gain.value = 0;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 3.5;
      comp.attack.value = 0.01;
      comp.release.value = 0.2;
      bus = ctx.createGain();
      bus.connect(comp);
      comp.connect(master);
      master.connect(ctx.destination);
      const conv = ctx.createConvolver();
      conv.buffer = impulse(2.8);
      revIn = ctx.createGain();
      revIn.gain.value = 0.5;
      revIn.connect(conv);
      const revOut = ctx.createGain();
      revOut.gain.value = 0.6;
      conv.connect(revOut);
      revOut.connect(comp);
      const dl = ctx.createDelay(1);
      dl.delayTime.value = S16 * 3;
      const fb = ctx.createGain();
      fb.gain.value = 0.36;
      const dlp = ctx.createBiquadFilter();
      dlp.type = 'lowpass';
      dlp.frequency.value = 2600;
      delayIn = ctx.createGain();
      delayIn.gain.value = 0.4;
      delayIn.connect(dl);
      dl.connect(dlp);
      dlp.connect(fb);
      fb.connect(dl);
      dlp.connect(bus);
      padFilt = ctx.createBiquadFilter();
      padFilt.type = 'lowpass';
      padFilt.frequency.value = 1300;
      padFilt.Q.value = 0.6;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07;
      const lg = ctx.createGain();
      lg.gain.value = 500;
      lfo.connect(lg);
      lg.connect(padFilt.frequency);
      lfo.start();
      padBus = ctx.createGain();
      padFilt.connect(padBus);
      padBus.connect(bus);
      const ps = ctx.createGain();
      ps.gain.value = 0.55;
      padBus.connect(ps);
      ps.connect(revIn);
      bassFilt = ctx.createBiquadFilter();
      bassFilt.type = 'lowpass';
      bassFilt.frequency.value = 420;
      bassFilt.connect(bus);
      arpFilt = ctx.createBiquadFilter();
      arpFilt.type = 'lowpass';
      arpFilt.frequency.value = 2400;
      arpFilt.Q.value = 2;
      arpFilt.connect(bus);
      arpFilt.connect(delayIn);
      const len = ctx.sampleRate * 2;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return true;
    }

    /* ---- voices ---- */
    function tone(type, f, t, dur, g, dest, o) {
      o = o || {};
      const att = o.att === undefined ? 0.005 : o.att,
        rel = o.rel === undefined ? 0.05 : o.rel;
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(f, t);
      if (o.det) osc.detune.value = o.det;
      const gn = ctx.createGain();
      gn.gain.setValueAtTime(0.0001, t);
      gn.gain.linearRampToValueAtTime(g, t + att);
      gn.gain.setValueAtTime(g, t + Math.max(att, dur - rel));
      gn.gain.linearRampToValueAtTime(0.0001, t + dur);
      osc.connect(gn);
      gn.connect(dest);
      if (o.send) {
        const s = ctx.createGain();
        s.gain.value = o.send;
        gn.connect(s);
        s.connect(revIn);
      }
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }
    function noise(t, dur, type, freq, g, dest, q, send) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q || 0.7;
      const gn = ctx.createGain();
      gn.gain.setValueAtTime(g, t);
      gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(f);
      f.connect(gn);
      gn.connect(dest);
      if (send) {
        const s = ctx.createGain();
        s.gain.value = send;
        gn.connect(s);
        s.connect(revIn);
      }
      src.start(t, Math.random() * 0.5);
      src.stop(t + dur + 0.05);
    }
    function kick(t) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.95, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      o.connect(g);
      g.connect(bus);
      o.start(t);
      o.stop(t + 0.45);
      noise(t, 0.02, 'highpass', 3000, 0.25, bus);
      padBus.gain.cancelScheduledValues(t);
      padBus.gain.setValueAtTime(0.45, t);
      padBus.gain.linearRampToValueAtTime(1, t + 0.24); // sidechain-style pump
      lastKick = t;
    }
    function snare(t) {
      noise(t, 0.22, 'bandpass', 1900, 0.55, bus, 0.8, 0.45);
      tone('triangle', 190, t, 0.12, 0.25, bus);
    }
    function hat(t, open, g) {
      noise(t, open ? 0.2 : 0.045, 'highpass', 8200, g, bus);
    }
    function tom(t, f) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.2);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.5, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      o.connect(g);
      g.connect(bus);
      const s = ctx.createGain();
      s.gain.value = 0.3;
      g.connect(s);
      s.connect(revIn);
      o.start(t);
      o.stop(t + 0.3);
    }
    function crash(t) {
      noise(t, 2.2, 'highpass', 5200, 0.3, bus, 0.5, 0.5);
    }
    function riser(t, dur) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 3;
      f.frequency.setValueAtTime(400, t);
      f.frequency.exponentialRampToValueAtTime(7000, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.32, t + dur);
      g.gain.linearRampToValueAtTime(0.001, t + dur + 0.05);
      src.connect(f);
      f.connect(g);
      g.connect(bus);
      const s = ctx.createGain();
      s.gain.value = 0.4;
      g.connect(s);
      s.connect(revIn);
      src.start(t);
      src.stop(t + dur + 0.1);
    }

    /* ---- arrangement ---- */
    function play(st, t) {
      const bar = Math.floor(st / 16) % 16,
        s = st % 16,
        ch = CHORDS[PROG[bar % 8]];
      if (s === 0) {
        // pads sustain a whole bar
        const len = S16 * 16 + 0.9;
        for (const n of ch.pad)
          for (const det of [-8, 0, 8])
            tone('sawtooth', midi(n), t, len, 0.028, padFilt, { att: 0.7, rel: 1, det });
        if (bar === 0 || bar === 8) crash(t);
      }
      const arpLvl = bar < 2 ? 0.45 : 1;
      if (s % 1 === 0)
        tone('sawtooth', midi(ch.pad[ARP[s] % 4] + 12), t, S16 * 0.9, 0.05 * arpLvl, arpFilt, {
          att: 0.002,
          rel: 0.08,
        });
      if (bar >= 2 && s % 2 === 0) {
        // pulsing bass with octave hops
        const hop = s === 6 || s === 14 ? 12 : 0;
        tone('sawtooth', midi(ch.bass + hop), t, S16 * 1.7, 0.13, bassFilt, {
          att: 0.004,
          rel: 0.06,
        });
        tone('sine', midi(ch.bass - 12 + hop), t, S16 * 1.7, 0.3, bus, { att: 0.004, rel: 0.06 });
      }
      // drums
      if (bar >= 2 && bar < 4) {
        if (s === 0 || s === 8) kick(t);
      }
      if (bar >= 4) {
        if (s % 4 === 0) kick(t);
        if (s === 4 || s === 12) snare(t);
      }
      if (bar >= 2) {
        if (s % 2 === 0) hat(t, s % 4 === 2, s % 4 === 2 ? 0.1 : 0.05);
        if (bar >= 12 && s % 2 === 1) hat(t, false, 0.04);
      }
      if (bar >= 4 && bar % 4 === 3 && s >= 12) {
        snare(t);
        if (s === 14) tom(t, 190);
      } // fills
      // lead
      if (bar >= 8) {
        for (const n of MEL[bar % 8])
          if (n[0] === s) {
            const f = midi(n[1]),
              d = n[2] * S16;
            tone('sawtooth', f, t, d, 0.07, arpFilt, { att: 0.02, rel: 0.25, det: 6, send: 0.5 });
            tone('square', f, t, d, 0.03, arpFilt, { att: 0.02, rel: 0.25, det: -6, send: 0.5 });
            tone('sine', f * 2, t, d, 0.02, bus, { att: 0.04, rel: 0.2 });
          }
      }
      if (bar === 15 && s === 8) riser(t, S16 * 8);
    }
    function schedule() {
      if (!ctx || suspended) return;
      while (next < ctx.currentTime + 0.15) {
        play(step, next);
        next += S16;
        step++;
      }
    }
    function applyVolume(fade) {
      if (!ctx) return;
      const target = settings.music ? settings.vol * 0.8 : 0;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(target, ctx.currentTime, fade || 0.15);
    }
    return {
      get started() {
        return started;
      },
      start() {
        if (!ctx && !init()) return false;
        const arm = () => {
          if (!ctx || ctx.state !== 'running') return false;
          if (!started) {
            started = true;
            step = 0;
            next = ctx.currentTime + 0.12;
            applyVolume(1.2);
            timer = setInterval(schedule, 25);
          } else applyVolume(0.2);
          return true;
        };
        if (ctx.state === 'suspended') {
          try {
            const p = ctx.resume();
            if (p && typeof p.then === 'function')
              p.then(() => {
                arm();
                UI && UI.syncSound && UI.syncSound();
              }).catch(() => {});
          } catch (e) {}
        }
        return arm();
      },
      refresh() {
        applyVolume(0.2);
      },
      setSuspended(s) {
        suspended = s;
        if (!ctx) return;
        if (s) ctx.suspend();
        else {
          next = Math.max(next, ctx.currentTime + 0.1);
          ctx.resume();
        }
      },
      /* pulse from the last kick drum, 1 right on the beat */
      beat() {
        if (!ctx || !started || !settings.music) return 0;
        const d = ctx.currentTime - lastKick;
        return d < 0 ? 1 : Math.exp(-d * 7);
      },
      tick() {
        if (!ctx || !settings.fx) return;
        const t = ctx.currentTime;
        tone('sine', 1300, t, 0.05, 0.05, bus, { att: 0.002, rel: 0.03 });
      },
      confirm() {
        if (!ctx || !settings.fx) return;
        const t = ctx.currentTime;
        tone('triangle', 660, t, 0.12, 0.09, bus, { rel: 0.08 });
        tone('triangle', 990, t + 0.07, 0.18, 0.09, bus, { rel: 0.12, send: 0.3 });
      },
      fadeOut(s) {
        if (ctx) master.gain.setTargetAtTime(0, ctx.currentTime, s || 0.2);
      },
      _debug: {
        play,
        schedule,
        S16,
        get step() {
          return step;
        },
        set ctx(c) {
          ctx = c;
        },
      },
    };
  })();

  /* =====================================================================
   BACKGROUND: a cinematic dogfight over a neon city, filmed by a camera director.
   Two squadrons of hover ships chase, dodge, roll and shoot each other.
   ===================================================================== */
  const Scene3D = (() => {
    if (!window.THREE) return null;
    const T = THREE,
      V3 = T.Vector3;
    const canvas = $('gl');
    let renderer;
    try {
      renderer = new T.WebGLRenderer({
        canvas,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch (e) {
      return null;
    }
    renderer.outputEncoding = T.sRGBEncoding;
    const dprMax = coarse ? 1.25 : 1.5;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprMax));
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(55, 1, 0.5, 7000);
    scene.add(camera);
    const col = (hex) => new T.Color(hex).convertSRGBToLinear();
    const SKY = 0x0a1030;
    let composer = null,
      bloom = null,
      gpuLost = false;

    /* WebGL contexts can be lost — a GPU driver hiccup, or the browser
     reclaiming one because too many are open at once (each time the
     embedded game opens it creates its own, separate context, and browsers
     cap how many can exist together). By default a lost context just stops
     rendering with no catchable JS error, which looks exactly like the
     picture silently going dark. preventDefault() tells the browser this
     page wants to recover rather than give up, and once it's restored the
     render pipeline and every ship are rebuilt from scratch. */
    canvas.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault();
        gpuLost = true;
        console.error(
          'Hoverline background: WebGL context lost, will rebuild once it is restored.',
        );
      },
      false,
    );
    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        console.warn('Hoverline background: WebGL context restored, rebuilding the scene.');
        gpuLost = false;
        try {
          setupComposer();
          for (const s of ships) {
            s.alive = false;
            s.respawnT = 0;
            s.trail.clear();
          }
          Director.cut(ships.find((s) => s.alive) || ships[0], 'orbit');
        } catch (e) {
          console.error('Hoverline background: rebuild after context restore failed:', e);
        }
      },
      false,
    );

    /* ---------- post: bloom (falls back to plain rendering if the add-ons are missing) ---------- */
    function setupComposer() {
      composer = null;
      bloom = null;
      applyBackground();
      if (
        !settings.glow ||
        !T.EffectComposer ||
        !T.UnrealBloomPass ||
        !T.GammaCorrectionShader ||
        !T.RenderPass ||
        !T.ShaderPass
      )
        return;
      try {
        const size = renderer.getSize(new T.Vector2()),
          pr = renderer.getPixelRatio();
        let c;
        try {
          if (renderer.capabilities.isWebGL2 && T.WebGLMultisampleRenderTarget)
            c = new T.EffectComposer(
              renderer,
              new T.WebGLMultisampleRenderTarget(size.x * pr, size.y * pr, {
                minFilter: T.LinearFilter,
                magFilter: T.LinearFilter,
                format: T.RGBAFormat,
              }),
            );
          else c = new T.EffectComposer(renderer);
        } catch (e) {
          c = new T.EffectComposer(renderer);
        }
        c.addPass(new T.RenderPass(scene, camera));
        bloom = new T.UnrealBloomPass(new T.Vector2(size.x, size.y), 0.85, 0.6, 0.62);
        c.addPass(bloom);
        c.addPass(new T.ShaderPass(T.GammaCorrectionShader));
        if (c.setPixelRatio) c.setPixelRatio(pr);
        c.setSize(size.x, size.y);
        composer = c;
      } catch (e) {
        composer = null;
      }
      applyBackground();
    }
    function applyBackground() {
      scene.background = composer ? col(SKY) : new T.Color(SKY);
    }
    function resize() {
      const w = innerWidth,
        h = innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (composer) {
        if (composer.setPixelRatio) composer.setPixelRatio(renderer.getPixelRatio());
        composer.setSize(w, h);
      }
    }

    /* ---------- textures ---------- */
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    function ctex(w, h, draw, repeat) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new T.CanvasTexture(c);
      t.encoding = T.sRGBEncoding;
      if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
      t.anisotropy = maxAniso;
      return t;
    }
    const glowTex = ctex(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.25, 'rgba(255,230,210,.55)');
      gr.addColorStop(1, 'rgba(255,150,120,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    const puffTex = ctex(128, 128, (g, w, h) => {
      for (let i = 0; i < 9; i++) {
        const x = 36 + Math.random() * 56,
          y = 40 + Math.random() * 48,
          r = 22 + Math.random() * 28,
          gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,.5)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
      }
    });
    const cloudTex = ctex(
      512,
      512,
      (g, w, h) => {
        for (let i = 0; i < 280; i++) {
          const x = Math.random() * w,
            y = Math.random() * h,
            r = 20 + Math.random() * 60;
          for (const ox of [-w, 0, w])
            for (const oy of [-h, 0, h]) {
              const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
              gr.addColorStop(0, 'rgba(255,255,255,.2)');
              gr.addColorStop(1, 'rgba(255,255,255,0)');
              g.fillStyle = gr;
              g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
            }
        }
      },
      true,
    );
    const winTex = ctex(
      64,
      256,
      (g, w, h) => {
        g.fillStyle = '#000';
        g.fillRect(0, 0, w, h);
        const cs = ['#ffd98a', '#7feaff', '#ff8ac2', '#bfe0ff'];
        for (let y = 6; y < h - 4; y += 10)
          for (let x = 4; x < w - 4; x += 10)
            if (Math.random() < 0.42) {
              g.fillStyle = cs[(Math.random() * cs.length) | 0];
              g.globalAlpha = 0.5 + Math.random() * 0.5;
              g.fillRect(x, y, 5, 6);
            }
        g.globalAlpha = 1;
      },
      true,
    );

    /* ---------- sky, moon, stars ---------- */
    const skyMat = new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: col(0x03051a) },
        mid: { value: col(0x1a1c58) },
        hor: { value: col(0xd9508a) },
      },
      vertexShader:
        'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader:
        'varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 hor; void main(){ float h = clamp(vP.y, -0.2, 1.0); vec3 c = mix(hor, mid, smoothstep(-0.05, 0.28, h)); c = mix(c, top, smoothstep(0.2, 0.9, h)); gl_FragColor = vec4(c, 1.0);\n#include <encodings_fragment>\n}',
    });
    const sky = new T.Mesh(new T.SphereGeometry(4500, 32, 16), skyMat);
    sky.frustumCulled = false;
    scene.add(sky);
    const starPos = new Float32Array(1500 * 3);
    for (let i = 0; i < 1500; i++) {
      const a = rand(0, TAU),
        e = Math.acos(1 - Math.random() * 0.92),
        r = 4200;
      starPos[3 * i] = Math.sin(e) * Math.cos(a) * r;
      starPos[3 * i + 1] = Math.cos(e) * r;
      starPos[3 * i + 2] = Math.sin(e) * Math.sin(a) * r;
    }
    const starGeo = new T.BufferGeometry();
    starGeo.setAttribute('position', new T.BufferAttribute(starPos, 3));
    const stars = new T.Points(
      starGeo,
      new T.PointsMaterial({
        color: 0xffffff,
        size: 1.7,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0.8,
        fog: false,
        depthWrite: false,
      }),
    );
    stars.frustumCulled = false;
    scene.add(stars);
    const MOON_DIR = new V3(-0.55, 0.16, -0.82).normalize();
    const moon = new T.Sprite(
      new T.SpriteMaterial({
        map: glowTex,
        color: col(0xffb59a),
        blending: T.AdditiveBlending,
        fog: false,
        depthWrite: false,
        transparent: true,
      }),
    );
    moon.position.copy(MOON_DIR).multiplyScalar(3800);
    moon.scale.set(2200, 2200, 1);
    scene.add(moon);
    const moonCore = new T.Sprite(
      new T.SpriteMaterial({
        map: glowTex,
        color: col(0xfff3e6),
        blending: T.AdditiveBlending,
        fog: false,
        depthWrite: false,
        transparent: true,
      }),
    );
    moonCore.position.copy(MOON_DIR).multiplyScalar(3790);
    moonCore.scale.set(520, 520, 1);
    scene.add(moonCore);
    scene.fog = new T.FogExp2(col(0x2a2160), 0.00085);

    /* ---------- lights ---------- */
    scene.add(new T.HemisphereLight(col(0x8a86ff), col(0x3a1530), 0.95));
    const key = new T.DirectionalLight(col(0xffb08a), 1.25);
    key.position.copy(MOON_DIR).multiplyScalar(500);
    scene.add(key);
    const rim = new T.DirectionalLight(col(0x5aa8ff), 0.6);
    rim.position.set(300, 200, 400);
    scene.add(rim);
    const boom = new T.PointLight(col(0xffa060), 0, 500);
    scene.add(boom);

    /* ---------- clouds and city below the fight ---------- */
    const layers = [];
    for (const [y, rep, op] of [
      [-70, 8, 0.85],
      [-130, 12, 0.8],
      [230, 6, 0.28],
    ]) {
      const t = cloudTex.clone();
      t.needsUpdate = true;
      t.repeat.set(rep, rep);
      const m = new T.Mesh(
        new T.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2),
        new T.MeshBasicMaterial({
          map: t,
          color: col(0xd08ac8),
          transparent: true,
          opacity: op,
          depthWrite: false,
        }),
      );
      m.position.y = y;
      scene.add(m);
      layers.push(t);
    }
    const floor = new T.Mesh(
      new T.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: col(0x120c30) }),
    );
    floor.position.y = -420;
    scene.add(floor);
    const puffs = [];
    for (let i = 0; i < (coarse ? 30 : 60); i++) {
      const s = new T.Sprite(
        new T.SpriteMaterial({
          map: puffTex,
          color: col(rand(0, 1) < 0.5 ? 0xf0a6cf : 0xa7a4ff),
          transparent: true,
          opacity: rand(0.16, 0.34),
          depthWrite: false,
        }),
      );
      const a = rand(0, TAU),
        r = rand(60, 900);
      s.position.set(Math.cos(a) * r, rand(-70, 70), Math.sin(a) * r);
      const sc = rand(140, 380);
      s.scale.set(sc, sc * 0.5, 1);
      s.userData.v = rand(2, 8);
      scene.add(s);
      puffs.push(s);
    }
    const towers = new T.InstancedMesh(
      new T.BoxGeometry(1, 1, 1),
      new T.MeshStandardMaterial({
        color: 0xffffff,
        emissiveMap: winTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.95,
        roughness: 0.7,
        metalness: 0.3,
      }),
      320,
    );
    {
      const m4 = new T.Matrix4(),
        q = new T.Quaternion(),
        sc = new V3(),
        ps = new V3(),
        c = new T.Color();
      let n = 0;
      for (let i = 0; i < 900 && n < 320; i++) {
        const a = rand(0, TAU),
          r = 140 + Math.pow(Math.random(), 0.6) * 1600,
          x = Math.cos(a) * r,
          z = Math.sin(a) * r;
        const w = rand(16, 44),
          d = rand(16, 44),
          top = -150 + Math.pow(Math.random(), 2.4) * 300,
          bot = -420,
          h = top - bot;
        q.setFromAxisAngle(new V3(0, 1, 0), rand(0, TAU));
        ps.set(x, bot + h / 2, z);
        sc.set(w, h, d);
        m4.compose(ps, q, sc);
        towers.setMatrixAt(n, m4);
        c.setHSL(0.62 + rand(0, 0.1), 0.35, 0.05 + rand(0, 0.07));
        towers.setColorAt(n, c);
        n++;
      }
      towers.count = n;
      towers.instanceMatrix.needsUpdate = true;
      if (towers.instanceColor) towers.instanceColor.needsUpdate = true;
      towers.frustumCulled = false;
      scene.add(towers);
    }

    /* ---------- particles: sparks and explosions ---------- */
    const P = {
      n: 900,
      head: 0,
      pos: null,
      vel: null,
      col: null,
      base: null,
      life: null,
      max: null,
      pts: null,
    };
    {
      const n = P.n;
      P.pos = new Float32Array(n * 3);
      P.vel = new Float32Array(n * 3);
      P.col = new Float32Array(n * 3);
      P.base = new Float32Array(n * 3);
      P.life = new Float32Array(n);
      P.max = new Float32Array(n);
      for (let i = 0; i < n; i++) P.pos[3 * i + 1] = -1e5;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(P.pos, 3));
      g.setAttribute('color', new T.BufferAttribute(P.col, 3));
      P.pts = new T.Points(
        g,
        new T.PointsMaterial({
          size: 3.6,
          sizeAttenuation: false,
          vertexColors: true,
          transparent: true,
          blending: T.AdditiveBlending,
          depthWrite: false,
          fog: false,
        }),
      );
      P.pts.frustumCulled = false;
      scene.add(P.pts);
    }
    function burst(p, count, hex, speed, life) {
      const c = col(hex);
      for (let k = 0; k < count; k++) {
        const i = P.head;
        P.head = (P.head + 1) % P.n;
        const o = i * 3,
          a = rand(0, TAU),
          b = Math.acos(rand(-1, 1)),
          s = rand(0.25, 1) * speed;
        P.pos[o] = p.x;
        P.pos[o + 1] = p.y;
        P.pos[o + 2] = p.z;
        P.vel[o] = Math.sin(b) * Math.cos(a) * s;
        P.vel[o + 1] = Math.cos(b) * s;
        P.vel[o + 2] = Math.sin(b) * Math.sin(a) * s;
        P.base[o] = c.r;
        P.base[o + 1] = c.g;
        P.base[o + 2] = c.b;
        P.life[i] = P.max[i] = rand(0.4, 1) * life;
      }
    }
    function updateParticles(dt) {
      for (let i = 0; i < P.n; i++) {
        if (P.life[i] <= 0) continue;
        const o = i * 3;
        P.life[i] -= dt;
        if (P.life[i] <= 0) {
          P.pos[o + 1] = -1e5;
          P.col[o] = P.col[o + 1] = P.col[o + 2] = 0;
          continue;
        }
        P.pos[o] += P.vel[o] * dt;
        P.pos[o + 1] += P.vel[o + 1] * dt;
        P.pos[o + 2] += P.vel[o + 2] * dt;
        P.vel[o] *= 0.985;
        P.vel[o + 1] *= 0.985;
        P.vel[o + 2] *= 0.985;
        const f = P.life[i] / P.max[i];
        P.col[o] = P.base[o] * f;
        P.col[o + 1] = P.base[o + 1] * f;
        P.col[o + 2] = P.base[o + 2] * f;
      }
      P.pts.geometry.attributes.position.needsUpdate = true;
      P.pts.geometry.attributes.color.needsUpdate = true;
    }
    const flashes = []; // expanding glow sprites for explosions
    for (let i = 0; i < 4; i++) {
      const s = new T.Sprite(
        new T.SpriteMaterial({
          map: glowTex,
          color: col(0xffb070),
          blending: T.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          fog: false,
          opacity: 0,
        }),
      );
      s.userData.t = 9;
      scene.add(s);
      flashes.push(s);
    }
    let flashIdx = 0;
    function flashAt(p, size) {
      const s = flashes[flashIdx++ % flashes.length];
      s.position.copy(p);
      s.userData.t = 0;
      s.userData.size = size;
    }
    function updateFlashes(dt) {
      for (const s of flashes) {
        if (s.userData.t > 1) {
          s.material.opacity = 0;
          continue;
        }
        s.userData.t += dt / 0.7;
        const k = s.userData.t;
        s.material.opacity = Math.max(0, 1 - k);
        const sz = s.userData.size * (0.4 + k * 1.2);
        s.scale.set(sz, sz, 1);
      }
      boom.intensity = Math.max(0, boom.intensity - dt * 9);
    }

    /* ---------- ships ---------- */
    function makeShipMesh(color) {
      const g = new T.Group(),
        m = new T.Group();
      g.add(m);
      /* The dark sky plus the readability scrim over the middle of the screen
       (see .scrim in the CSS) dims a normally-lit matte ship a lot more than
       it dims a bright, additively-blended trail line — a moderately-lit
       ship body was nearly disappearing against that combination. Raising
       the base self-glow and adding a soft colored halo sprite (the same
       additive-blending trick that makes the trails and engine plumes read
       clearly) fixes that regardless of which way the scene's lighting or
       the overlay changes later. */
      const body = new T.MeshStandardMaterial({
        color: col(color),
        metalness: 0.5,
        roughness: 0.3,
        emissive: col(color),
        emissiveIntensity: 0.55,
      });
      const dark = new T.MeshStandardMaterial({
        color: col(0x161d2e),
        metalness: 0.6,
        roughness: 0.4,
      });
      const glass = new T.MeshStandardMaterial({
        color: col(0xa8ecff),
        metalness: 0.9,
        roughness: 0.08,
        emissive: col(color),
        emissiveIntensity: 0.4,
        transparent: true,
        opacity: 0.88,
      });
      const gc = col(color).lerp(new T.Color(1, 1, 1), 0.5);
      const halo = new T.Sprite(
        new T.SpriteMaterial({
          map: glowTex,
          color: gc,
          blending: T.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          fog: false,
          opacity: 0.55,
        }),
      );
      halo.scale.set(10, 10, 1);
      halo.position.set(0, 0.1, 0);
      g.add(halo);
      const fus = new T.Mesh(new T.ConeGeometry(0.85, 5.2, 7), body);
      fus.rotation.x = -Math.PI / 2;
      fus.scale.set(1.15, 1, 0.42);
      fus.position.z = 0.4;
      m.add(fus);
      const sh = new T.Shape();
      sh.moveTo(0, 2.2);
      sh.lineTo(2.4, -1.6);
      sh.lineTo(1, -1.3);
      sh.lineTo(0, -1.9);
      sh.lineTo(-1, -1.3);
      sh.lineTo(-2.4, -1.6);
      sh.closePath();
      const wing = new T.Mesh(
        new T.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: false }).rotateX(-Math.PI / 2),
        body,
      );
      wing.position.set(0, -0.16, 0.5);
      m.add(wing);
      for (const sx of [-1, 1]) {
        const fin = new T.Mesh(new T.BoxGeometry(0.12, 0.9, 1.1), dark);
        fin.position.set(sx * 2.25, 0.3, 2);
        m.add(fin);
        const eng = new T.Mesh(
          new T.CylinderGeometry(0.38, 0.45, 1.5, 12).rotateX(Math.PI / 2),
          dark,
        );
        eng.position.set(sx * 0.85, 0.02, 2);
        m.add(eng);
        const disc = new T.Mesh(
          new T.CircleGeometry(0.34, 14),
          new T.MeshBasicMaterial({ color: gc, side: T.DoubleSide }),
        );
        disc.position.set(sx * 0.85, 0.02, 2.78);
        m.add(disc);
      }
      const can = new T.Mesh(new T.SphereGeometry(0.62, 16, 10, 0, TAU, 0, Math.PI / 2), glass);
      can.scale.set(1, 0.75, 1.9);
      can.position.set(0, 0.12, -0.4);
      m.add(can);
      const plumeMat = new T.MeshBasicMaterial({
        color: gc,
        transparent: true,
        opacity: 0.6,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
      });
      const plumes = [];
      for (const sx of [-1, 1]) {
        const p = new T.Mesh(
          new T.ConeGeometry(0.34, 3.2, 10, 1, true).rotateX(Math.PI / 2),
          plumeMat,
        );
        p.position.set(sx * 0.85, 0.02, 4.3);
        m.add(p);
        plumes.push(p);
      }
      g.scale.setScalar(1.35);
      return { g, m, plumes, body, gc };
    }
    const _m4 = new T.Matrix4(),
      _n = new V3();
    class Trail {
      constructor(color) {
        this.N = 34;
        this.pts = [];
        this.timer = 0;
        this.color = col(color).lerp(new T.Color(1, 1, 1), 0.35);
        const n = this.N,
          geo = new T.BufferGeometry(),
          idx = [];
        this.pos = new Float32Array(n * 2 * 3);
        this.cols = new Float32Array(n * 2 * 3);
        for (let i = 0; i < n - 1; i++) {
          const a = i * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        geo.setAttribute('position', new T.BufferAttribute(this.pos, 3));
        geo.setAttribute('color', new T.BufferAttribute(this.cols, 3));
        geo.setIndex(idx);
        this.mesh = new T.Mesh(
          geo,
          new T.MeshBasicMaterial({
            vertexColors: true,
            transparent: true,
            blending: T.AdditiveBlending,
            depthWrite: false,
            side: T.DoubleSide,
            fog: false,
          }),
        );
        this.mesh.frustumCulled = false;
        scene.add(this.mesh);
      }
      clear() {
        this.pts.length = 0;
      }
      update(dt, head, on) {
        this.timer += dt;
        if (on) {
          if (!this.pts.length) this.pts.push(head.clone());
          this.pts[0].copy(head);
          if (this.timer > 0.028) {
            this.timer = 0;
            this.pts.unshift(head.clone());
            if (this.pts.length > this.N) this.pts.pop();
          }
        } else if (this.pts.length) {
          this.pts.pop();
        }
        const n = this.N,
          p = this.pts,
          cp = camera.position;
        for (let i = 0; i < n; i++) {
          const a = p[Math.min(i, p.length - 1)],
            b = p[Math.min(i + 1, p.length - 1)] || a,
            o = i * 6;
          if (!a) {
            for (let k = 0; k < 6; k++) {
              this.pos[o + k] = 0;
              this.cols[o + k] = 0;
            }
            continue;
          }
          _n.set(b.x - a.x, b.y - a.y, b.z - a.z);
          if (_n.lengthSq() < 1e-6) _n.set(0, 0, 1);
          const tx = _n.x,
            ty = _n.y,
            tz = _n.z,
            vx = cp.x - a.x,
            vy = cp.y - a.y,
            vz = cp.z - a.z;
          let sx = ty * vz - tz * vy,
            sy = tz * vx - tx * vz,
            sz = tx * vy - ty * vx;
          const l = Math.hypot(sx, sy, sz) || 1;
          const w = 0.55 * (1 - i / n) + 0.05;
          sx = (sx / l) * w;
          sy = (sy / l) * w;
          sz = (sz / l) * w;
          this.pos[o] = a.x + sx;
          this.pos[o + 1] = a.y + sy;
          this.pos[o + 2] = a.z + sz;
          this.pos[o + 3] = a.x - sx;
          this.pos[o + 4] = a.y - sy;
          this.pos[o + 5] = a.z - sz;
          const f = i < p.length ? Math.pow(1 - i / n, 1.6) * (on ? 1 : 0.6) : 0;
          for (let k = 0; k < 2; k++) {
            this.cols[o + k * 3] = this.color.r * f;
            this.cols[o + k * 3 + 1] = this.color.g * f;
            this.cols[o + k * 3 + 2] = this.color.b * f;
          }
        }
        this.mesh.geometry.attributes.position.needsUpdate = true;
        this.mesh.geometry.attributes.color.needsUpdate = true;
      }
    }

    /* ---------- laser bolts ---------- */
    const BOLT_COL = [0x4de3ff, 0xff4a7a];
    const bolts = [];
    {
      const geo = new T.BoxGeometry(0.3, 0.3, 18),
        mats = BOLT_COL.map(
          (c) =>
            new T.MeshBasicMaterial({
              color: col(c).multiplyScalar(1.6),
              transparent: true,
              blending: T.AdditiveBlending,
              depthWrite: false,
              fog: false,
            }),
        );
      for (let i = 0; i < 70; i++) {
        const m = new T.Mesh(geo, mats[i % 2]);
        m.visible = false;
        scene.add(m);
        bolts.push({ mesh: m, team: i % 2, live: false, dir: new V3(), life: 0, owner: null });
      }
    }
    const boltFree = (team) => {
      for (const b of bolts) if (!b.live && b.team === team) return b;
      return null;
    };

    /* ---------- squadrons ---------- */
    const TEAM_COLORS = [
      [0x3ee6ff, 0xb58cff, 0x5dffb0],
      [0xff3d8a, 0xffc94a, 0xff7a3c],
    ];
    const ARENA = { r: 250, ymin: -5, ymax: 130, cy: 45 };
    const WORLD_UP = new V3(0, 1, 0),
      _a = new V3(),
      _b = new V3(),
      _c = new V3(),
      _d = new V3();
    const ships = [];
    class Ship {
      constructor(id, team, color) {
        this.id = id;
        this.team = team;
        this.color = color;
        const s = makeShipMesh(color);
        this.mesh = s.g;
        this.inner = s.m;
        this.plumes = s.plumes;
        this.bodyMat = s.body;
        scene.add(this.mesh);
        this.pos = new V3();
        this.fwd = new V3(0, 0, -1);
        this.up = new V3(0, 1, 0);
        this.right = new V3(1, 0, 0);
        this.speed = 80;
        this.roll = 0;
        this.rollAnim = 0;
        this.rollDir = 1;
        this.hp = 100;
        this.alive = false;
        this.respawnT = rand(0, 1.5);
        this.target = null;
        this.retargetT = 0;
        this.cool = rand(0, 1);
        this.jink = rand(0, TAU);
        this.aggr = rand(0.85, 1.2);
        this.hitFlash = 0;
        this.spawnT = 1;
        this.lastFire = -9;
        this.trail = new Trail(color);
        this.threat = 0;
        this.rollT = rand(3, 8);
        this.mesh.visible = false;
      }
      spawn() {
        const a = rand(0, TAU),
          r = ARENA.r * rand(0.7, 0.95);
        this.pos.set(Math.cos(a) * r, ARENA.cy + rand(-30, 40), Math.sin(a) * r);
        this.fwd.set(
          -Math.cos(a) + rand(-0.4, 0.4),
          rand(-0.15, 0.15),
          -Math.sin(a) + rand(-0.4, 0.4),
        );
        if (this.fwd.lengthSq() < 1e-6) this.fwd.set(-Math.cos(a), 0, -Math.sin(a));
        this.fwd.normalize();
        this.speed = rand(75, 95);
        this.hp = 100;
        this.alive = true;
        this.spawnT = 0;
        this.mesh.visible = true;
        this.trail.clear();
        this.target = null;
      }
      pickTarget(all) {
        let best = null,
          bd = 1e9;
        for (const o of all) {
          if (o.team === this.team || !o.alive) continue;
          const d = this.pos.distanceTo(o.pos) * rand(0.8, 1.25);
          if (d < bd) {
            bd = d;
            best = o;
          }
        }
        this.target = best;
      }
      update(dt, t, all) {
        if (!this.alive) {
          this.respawnT -= dt;
          if (this.respawnT <= 0) this.spawn();
          this.trail.update(dt, this.pos, false);
          return;
        }
        this.spawnT = Math.min(1, this.spawnT + dt / 0.8);
        this.retargetT -= dt;
        if (!this.target || !this.target.alive || this.retargetT <= 0) {
          this.pickTarget(all);
          this.retargetT = rand(3, 6);
        }
        const tg = this.target,
          f = this.fwd;
        _a.copy(f);
        // desired heading: pursue a lead point on the target; or head for the arena centre if wandering
        if (tg) {
          const dist = this.pos.distanceTo(tg.pos),
            lead = clamp(dist / 320, 0, 0.8);
          _b.copy(tg.pos)
            .addScaledVector(tg.fwd, tg.speed * lead)
            .sub(this.pos);
        } else _b.set(-this.pos.x, ARENA.cy - this.pos.y, -this.pos.z);
        if (_b.lengthSq() < 1e-8) _b.copy(f);
        else _b.normalize();
        // enemies on my tail: jink and roll
        this.threat = 0;
        for (const o of all) {
          if (!o.alive || o.team === this.team || o.target !== this) continue;
          _c.copy(this.pos).sub(o.pos);
          const d = _c.length();
          if (d > 1e-4 && d < 260 && _c.normalize().dot(o.fwd) > 0.93)
            this.threat = Math.max(this.threat, 1 - d / 260);
        }
        if (this.threat > 0) {
          if (Math.abs(f.y) > 0.99) _c.set(1, 0, 0);
          else _c.crossVectors(f, WORLD_UP).normalize();
          _d.crossVectors(_c, f);
          _b.addScaledVector(_c, Math.sin(t * 2.6 + this.jink) * 0.8 * this.threat).addScaledVector(
            _d,
            Math.cos(t * 2.1 + this.jink) * 0.6 * this.threat,
          );
        }
        // keep apart from other ships
        for (const o of all) {
          if (o === this || !o.alive) continue;
          _c.copy(this.pos).sub(o.pos);
          const d = _c.length();
          if (d < 32 && d > 0.01) _b.addScaledVector(_c.normalize(), (1 - d / 32) * 2.2);
        }
        // arena limits
        const rr = Math.hypot(this.pos.x, this.pos.z);
        if (rr > ARENA.r) {
          _b.x -= ((this.pos.x / rr) * (rr - ARENA.r)) / 40;
          _b.z -= ((this.pos.z / rr) * (rr - ARENA.r)) / 40;
        }
        if (this.pos.y < ARENA.ymin) _b.y += (ARENA.ymin - this.pos.y) / 20;
        if (this.pos.y > ARENA.ymax) _b.y -= (this.pos.y - ARENA.ymax) / 20;
        if (_b.lengthSq() < 1e-8) _b.copy(f);
        else _b.normalize();
        // turn towards it at a limited rate
        const ang = Math.acos(clamp(f.dot(_b), -1, 1));
        let yaw = 0;
        if (ang > 1e-4) {
          const maxTurn = (1.35 + 0.5 * this.aggr + this.threat * 0.5) * dt,
            step = Math.min(ang, maxTurn);
          _c.crossVectors(f, _b);
          if (_c.lengthSq() < 1e-8) _c.set(0, 1, 0);
          else _c.normalize();
          f.applyAxisAngle(_c, step).normalize();
          yaw = (_c.y * step) / dt;
        }
        const want = tg ? clamp(this.pos.distanceTo(tg.pos) / 2, 60, 118) : 85;
        this.speed = damp(this.speed, want, 0.8, dt);
        this.pos.addScaledVector(f, this.speed * dt);
        // orientation: bank into turns, occasional barrel rolls when threatened
        this.rollT -= dt;
        if (this.rollT <= 0 && this.rollAnim <= 0 && (this.threat > 0.25 || Math.random() < 0.15)) {
          this.rollAnim = 1;
          this.rollDir = Math.random() < 0.5 ? 1 : -1;
          this.rollT = rand(4, 9);
        } else if (this.rollT <= 0) this.rollT = rand(2, 5);
        if (this.rollAnim > 0) this.rollAnim = Math.max(0, this.rollAnim - dt / 0.95);
        this.roll = damp(this.roll, clamp(-yaw * 0.55, -1.1, 1.1), 5, dt);
        const rollTotal =
          this.roll +
          this.rollDir * TAU * (1 - Math.pow(this.rollAnim, 1.4)) * (this.rollAnim > 0 ? 1 : 0);
        if (Math.abs(f.y) > 0.985) _c.set(1, 0, 0);
        else _c.crossVectors(f, WORLD_UP).normalize();
        this.right.copy(_c);
        this.up.crossVectors(this.right, f).normalize();
        this.right.applyAxisAngle(f, rollTotal);
        this.up.applyAxisAngle(f, rollTotal);
        _n.copy(f).negate();
        _m4.makeBasis(this.right, this.up, _n);
        this.mesh.quaternion.setFromRotationMatrix(_m4);
        this.mesh.position.copy(this.pos);
        const s = this.spawnT;
        this.mesh.scale.setScalar(1.35 * (0.4 + 0.6 * s));
        this.hitFlash = Math.max(0, this.hitFlash - dt * 4);
        this.bodyMat.emissiveIntensity = 0.55 + this.hitFlash * 2.4;
        const pl = 1 + (this.speed - 80) / 60 + 0.3 * Math.sin(t * 40 + this.id);
        for (const p of this.plumes) {
          p.scale.y = pl;
          p.position.z = 2.78 + 1.6 * pl;
        }
        this.trail.update(dt, _a.copy(this.pos).addScaledVector(this.fwd, -5), true);
        // shooting
        this.cool -= dt;
        if (tg && this.cool <= 0) {
          _c.copy(tg.pos).sub(this.pos);
          const d = _c.length();
          if (d < 260 && d > 25 && _c.normalize().dot(f) > 0.965) {
            this.shoot(t);
            this.cool = rand(0.28, 0.5);
          }
        }
      }
      shoot(t) {
        const side = (this.shots = (this.shots || 0) + 1) % 2 ? 1 : -1,
          b = boltFree(this.team);
        if (!b) return;
        b.live = true;
        b.life = 1.4;
        b.owner = this;
        b.mesh.visible = true;
        b.dir.copy(this.fwd);
        b.dir.x += rand(-0.012, 0.012);
        b.dir.y += rand(-0.012, 0.012);
        b.dir.z += rand(-0.012, 0.012);
        b.dir.normalize();
        b.mesh.position
          .copy(this.pos)
          .addScaledVector(this.right, side * 3.2)
          .addScaledVector(this.fwd, -1.5)
          .addScaledVector(this.up, -0.3);
        _n.copy(b.mesh.position).add(b.dir);
        b.mesh.lookAt(_n);
        this.lastFire = t;
        this.bodyMat.emissiveIntensity = 0.5;
      }
      hit(dmg, at) {
        this.hp -= dmg;
        this.hitFlash = 1;
        burst(at, 14, 0xffe0a0, 42, 0.5);
        if (this.hp <= 0 && this.alive) {
          this.alive = false;
          this.mesh.visible = false;
          this.respawnT = rand(3.5, 6);
          const p = this.pos;
          burst(p, 130, 0xff9a40, 95, 1.3);
          burst(p, 60, 0xffffff, 60, 0.8);
          burst(p, 40, this.color, 70, 1.1);
          flashAt(p, 240);
          boom.position.copy(p);
          boom.intensity = 40;
          Events.explosion(p, this);
        }
      }
    }
    const Events = { explosion() {} };
    TEAM_COLORS.forEach((cols, team) =>
      cols.forEach((c, i) => ships.push(new Ship(team * 3 + i, team, c))),
    );

    function updateBolts(dt) {
      for (const b of bolts) {
        if (!b.live) continue;
        b.life -= dt;
        const step = 330 * dt;
        for (let s = 0; s < 2; s++) {
          b.mesh.position.addScaledVector(b.dir, step / 2);
          for (const sh of ships) {
            if (!sh.alive || sh.team === b.team || sh.spawnT < 0.6) continue;
            if (b.mesh.position.distanceTo(sh.pos) < 4.2) {
              sh.hit(rand(16, 26), b.mesh.position);
              b.live = false;
              b.mesh.visible = false;
              break;
            }
          }
          if (!b.live) break;
        }
        if (b.life <= 0) {
          b.live = false;
          b.mesh.visible = false;
        }
      }
    }

    /* ---------- camera director: chase, orbit, fly-by, cockpit, wing and low shots ---------- */
    const Director = {
      type: 'orbit',
      t: 0,
      dur: 6,
      hero: ships[0],
      foe: null,
      prev: '',
      pos: new V3(),
      look: new V3(),
      up: new V3(0, 1, 0),
      fov: 55,
      fixed: new V3(),
      ang: 0,
      dir: 1,
      side: 1,
      onCut: () => {},
      hidden: null,
      shake: 0,
      pickHero(force) {
        let best = null,
          bs = -1;
        for (const s of ships) {
          if (!s.alive || s === force) continue;
          const tgt = s.target && s.target.alive ? s.target : null;
          const sc =
            (tgt ? 1 / (1 + s.pos.distanceTo(tgt.pos) / 90) : 0.05) +
            Math.random() * 0.5 +
            (t_now - s.lastFire < 1.5 ? 0.4 : 0);
          if (sc > bs) {
            bs = sc;
            best = s;
          }
        }
        return best || ships.find((s) => s.alive) || ships[0];
      },
      cut(hero, forced) {
        if (this.hidden) {
          this.hidden.mesh.visible = this.hidden.alive;
          this.hidden = null;
        }
        this.hero = hero || this.pickHero(this.hero);
        this.foe = this.hero.target && this.hero.target.alive ? this.hero.target : null;
        let type = forced;
        if (!type) {
          const opts = [
            ['chase', 3],
            ['orbit', 2],
            ['flyby', 2.2],
            ['cockpit', 1.4],
            ['wing', 2],
            ['low', 1.5],
          ].filter((o) => o[0] !== this.prev);
          let r = Math.random() * opts.reduce((n, o) => n + o[1], 0);
          type = opts[opts.length - 1][0];
          for (const o of opts) {
            r -= o[1];
            if (r <= 0) {
              type = o[0];
              break;
            }
          }
        }
        this.type = type;
        this.prev = type;
        this.t = 0;
        this.dur = rand(5, 8.5);
        this.dir = Math.random() < 0.5 ? 1 : -1;
        this.side = Math.random() < 0.5 ? 1 : -1;
        this.ang = rand(0, TAU);
        const H = this.hero;
        if (type === 'flyby') {
          this.fixed
            .copy(H.pos)
            .addScaledVector(H.fwd, rand(150, 220))
            .addScaledVector(H.right, this.side * rand(35, 65))
            .addScaledVector(H.up, rand(-6, 16));
          this.pos.copy(this.fixed);
          this.dur = rand(4.2, 6);
        }
        if (type === 'cockpit') {
          this.hidden = H;
          H.mesh.visible = false;
        }
        this.onCut();
      },
      update(dt, time) {
        this.t += dt;
        const H = this.hero;
        if ((!H.alive && this.t > 0.8) || this.t > this.dur) this.cut();
        if (this.foe && !this.foe.alive)
          this.foe = this.hero.target && this.hero.target.alive ? this.hero.target : null;
        const E = this.foe,
          f = H.fwd,
          u = H.up,
          r = H.right,
          mid = _a.copy(H.pos);
        if (E) mid.lerp(E.pos, 0.5);
        else mid.addScaledVector(f, 40);
        let k = 3,
          fovT = 55,
          lk = _b,
          up = WORLD_UP;
        switch (this.type) {
          case 'chase':
            _c.copy(H.pos)
              .addScaledVector(f, -25)
              .addScaledVector(u, 7)
              .addScaledVector(r, Math.sin(time * 0.5) * 6);
            k = 3.4;
            lk.copy(H.pos).addScaledVector(f, 50);
            if (E) lk.lerp(E.pos, 0.45);
            fovT = 58 + (H.speed - 80) * 0.15;
            break;
          case 'orbit':
            this.ang += dt * 0.3 * this.dir;
            {
              const R = 80 + 20 * Math.sin(time * 0.3);
              _c.set(
                mid.x + Math.cos(this.ang) * R,
                mid.y + 14 + Math.sin(time * 0.5) * 12,
                mid.z + Math.sin(this.ang) * R,
              );
            }
            k = 2.6;
            lk.copy(mid);
            fovT = 48;
            break;
          case 'flyby':
            _c.copy(this.fixed);
            k = 999;
            lk.copy(H.pos).addScaledVector(f, 18);
            fovT = lerp(34, 55, clamp(this.t / this.dur, 0, 1));
            break;
          case 'cockpit':
            _c.copy(H.pos).addScaledVector(u, 1.9).addScaledVector(f, 0.8);
            k = 22;
            lk.copy(H.pos).addScaledVector(f, 90);
            if (E) lk.lerp(E.pos, 0.55);
            fovT = 80;
            up = u;
            break;
          case 'wing':
            _c.copy(H.pos)
              .addScaledVector(r, this.side * 24)
              .addScaledVector(u, 3)
              .addScaledVector(f, 3);
            k = 7;
            lk.copy(E ? E.pos : _d.copy(H.pos).addScaledVector(f, 50));
            fovT = 46;
            break;
          default:
            /* low */ this.ang += dt * 0.12 * this.dir;
            _c.set(mid.x + Math.cos(this.ang) * 110, mid.y - 75, mid.z + Math.sin(this.ang) * 110);
            k = 1.8;
            lk.copy(mid).y += 8;
            fovT = 44;
        }
        if (k > 500) this.pos.copy(_c);
        else this.pos.lerp(_c, 1 - Math.exp(-k * dt));
        this.look.lerp(lk, 1 - Math.exp(-(this.type === 'flyby' ? 6 : 10) * dt));
        this.up.lerp(up, 1 - Math.exp(-3 * dt)).normalize();
        this.fov = damp(this.fov, fovT, 2.5, dt);
        camera.position.copy(this.pos);
        camera.up.copy(this.up);
        const amp = settings.reduce ? 0 : 0.05 + this.shake * 0.6 + Music.beat() * 0.05;
        if (amp > 0) {
          camera.position.x += Math.sin(time * 9.1) * amp;
          camera.position.y += Math.sin(time * 7.3 + 1) * amp;
          camera.position.z += Math.sin(time * 8.2 + 2) * amp;
        }
        camera.lookAt(this.look);
        this.shake = Math.max(0, this.shake - dt * 1.5);
        if (Math.abs(camera.fov - this.fov) > 0.02) {
          camera.fov = this.fov;
          camera.updateProjectionMatrix();
        }
      },
    };
    let t_now = 0;
    Events.explosion = (p, victim) => {
      Director.shake = Math.max(
        Director.shake,
        clamp(1 - camera.position.distanceTo(p) / 500, 0.05, 0.7),
      );
      if (Director.hero !== victim && Math.random() < 0.4 && p.distanceTo(camera.position) > 60) {
        const killer = ships.find((s) => s.alive && s.target === victim) || Director.pickHero();
        Director.cut(killer, 'orbit');
      }
    };

    /* ---------- main loop ---------- */
    let last = 0,
      acc = 0,
      slow = 0,
      running = false,
      paused = false,
      errBudget = 0;
    /* Any one of these can, in principle, throw (a stray NaN, a WebGL hiccup on
     some device). Since requestAnimationFrame(frame) is already scheduled by
     the time any of this runs, an uncaught error here wouldn't stop the next
     frame from being *attempted* — but it would skip the render call for
     every frame from then on if the same object keeps throwing at the same
     point, which freezes the picture on whatever was last drawn. Isolating
     each step means one bad ship or effect can't take the whole scene down;
     a repeat offender gets reset back to a safe state instead. */
    function resetShip(s) {
      s.alive = false;
      s.mesh.visible = false;
      s.pos.set(rand(-100, 100), ARENA.cy, rand(-100, 100));
      s.fwd.set(0, 0, -1);
      s.up.set(0, 1, 0);
      s.speed = 85;
      s.respawnT = 1;
      s.trail.clear();
    }
    function safely(fn, onError) {
      try {
        fn();
        return true;
      } catch (e) {
        if (errBudget++ < 20) console.error('Hoverline background:', e);
        if (onError)
          try {
            onError(e);
          } catch (e2) {}
        return false;
      }
    }
    function frame(now) {
      requestAnimationFrame(frame);
      if (paused || window.__hoverlineWorkspaceActive === false) {
        last = now;
        return;
      }
      const dt = clamp((now - last) / 1000, 0, 0.05);
      last = now;
      t_now += dt;
      const time = t_now;
      for (const s of ships) {
        safely(
          () => s.update(dt, time, ships),
          () => resetShip(s),
        );
        if (
          !Number.isFinite(s.pos.x) ||
          !Number.isFinite(s.pos.y) ||
          !Number.isFinite(s.pos.z) ||
          !Number.isFinite(s.speed)
        )
          resetShip(s);
      }
      safely(() => updateBolts(dt));
      safely(() => updateParticles(dt));
      safely(() => updateFlashes(dt));
      safely(
        () => Director.update(dt, time),
        () => Director.cut(ships.find((s) => s.alive) || ships[0], 'orbit'),
      );
      // world motion
      safely(() => {
        layers[0].offset.x += dt * 0.0012;
        layers[1].offset.x += dt * 0.0022;
        layers[2].offset.x -= dt * 0.001;
        for (const p of puffs) {
          p.position.x += p.userData.v * dt;
          if (p.position.x > 950) p.position.x = -950;
        }
      });
      if (bloom) bloom.strength = 0.8 + Music.beat() * 0.35;
      stars.rotation.y += dt * 0.002;
      const rendered = safely(() => {
        if (composer) {
          try {
            composer.render();
          } catch (e) {
            composer = null;
            applyBackground();
            renderer.render(scene, camera);
          }
        } else renderer.render(scene, camera);
      });
      if (!rendered) safely(() => renderer.render(scene, camera)); // last-resort plain render so the frame is never simply skipped
      // if the device struggles, quietly drop to a cheaper look
      if (dt > 0.034) slow++;
      else slow = Math.max(0, slow - 1);
      if (slow > 100 && (composer || renderer.getPixelRatio() > 1)) {
        slow = 0;
        settings.glow = false;
        composer = null;
        applyBackground();
        renderer.setPixelRatio(1);
        resize();
      }
    }
    function start() {
      resize();
      setupComposer();
      for (const s of ships) {
        s.respawnT = rand(0, 0.4);
      }
      for (let i = 0; i < 6; i++) ships[i].spawn();
      for (const s of ships) s.pickTarget(ships);
      Director.onCut = () => {};
      Director.cut(ships[0], 'orbit');
      for (let i = 0; i < 90; i++) {
        const dt = 1 / 30;
        t_now += dt;
        for (const s of ships) s.update(dt, t_now, ships);
        updateBolts(dt);
        Director.update(dt, t_now);
      }
      running = true;
      last = performance.now();
      requestAnimationFrame(frame);
      startWatchdog();
    }
    /* Belt-and-suspenders: independent of *why* the picture might go dark
     (context loss, a bug neither try/catch nor the NaN checks above caught,
     a tab-throttling edge case), this runs on its own timer outside
     requestAnimationFrame and checks whether the scene's clock is actually
     advancing. If it isn't — and the scene isn't deliberately paused because
     the game is open — something is stuck, so it force-rebuilds rather than
     leaving the picture frozen or dark indefinitely. */
    function startWatchdog() {
      let seen = t_now;
      setInterval(() => {
        if (paused || document.hidden || window.__hoverlineWorkspaceActive === false) {
          seen = t_now;
          return;
        }
        if (t_now === seen) {
          console.error('Hoverline background: animation appears stalled, rebuilding.');
          try {
            if (gpuLost) return;
            setupComposer();
            for (const s of ships) {
              s.alive = false;
              s.respawnT = 0;
              s.trail.clear();
            }
            Director.cut(ships.find((s) => s.alive) || ships[0], 'orbit');
            last = performance.now();
          } catch (e) {
            console.error('Hoverline background: watchdog rebuild failed:', e);
          }
        }
        seen = t_now;
      }, 2500);
    }
    function setPaused(p) {
      paused = p;
      if (!p) last = performance.now();
    }
    addEventListener('resize', resize);
    return {
      start,
      Director,
      ships,
      setupComposer,
      setPaused,
      frameOnce: frame,
      cutHook(fn) {
        Director.onCut = fn;
      },
      get composer() {
        return composer;
      },
    };
  })();

  /* =====================================================================
   INTERFACE: menu (hover / keyboard), options, sound button, film grain
   ===================================================================== */

  const UI = {
    syncSound() {
      const b = document.getElementById('welcomeSound');
      if (b) b.textContent = settings.music ? 'Music on' : 'Music off';
    },
  };
  let currentScreen = 'landing';
  window.HoverlineAtmosphere = {
    Music,
    settings,
    setScreen(id) {
      currentScreen = id;
      Scene3D?.setPaused(id !== 'landing');
      const c = $('gl');
      if (c) c.style.opacity = id === 'landing' ? '1' : '.12';
      Music.setSuspended(document.hidden || id === 'raceIntro');
    },
    toggleMusic() {
      settings.music = !settings.music;
      saveSettings();
      if (settings.music) Music.start();
      Music.refresh();
      UI.syncSound();
    },
    get screen() {
      return currentScreen;
    },
  };
  if (Scene3D) {
    try {
      Scene3D.start();
      Scene3D.cutHook(() => {
        if (settings.reduce) return;
        const c = $('cut');
        c.classList.remove('go');
        void c.offsetWidth;
        c.classList.add('go');
      });
    } catch (e) {
      console.error('Welcome scene:', e);
    }
  }
  UI.syncSound();
})();
