import { connectGestureInput } from '../../vision/game-input.js';
/* Keyboard, touch and gamepad input.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeControls(runtime) {
  /* ---------- Input: keyboard, touch, gamepad ---------- */
  runtime.Input = {
    keys: {},
    queue: [],
    padPrev: {},
    cur: {
      steer: 0,
      throttle: 0,
      brake: 0,
      drift: false,
    },
    touch: {
      left: false,
      right: false,
      brake: false,
      drift: false,
      used: runtime.coarse,
    },
    init() {
      connectGestureInput(runtime);
      addEventListener('keydown', (e) => {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code))
          e.preventDefault();
        if (e.repeat || this.keys[e.code]) return;
        this.keys[e.code] = true;
        this.onKey(e.code);
      });
      addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
      });
      addEventListener('blur', () => {
        for (const k in this.keys) this.keys[k] = false;
      });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && ['intro', 'countdown', 'racing'].includes(runtime.G.phase))
          runtime.Game.togglePause();
      });
      const hold = (id, key) => {
        const el = runtime.$(id),
          on = (e) => {
            e.preventDefault();
            this.touch[key] = true;
            this.touch.used = true;
            el.classList.add('down');
          },
          off = (e) => {
            e.preventDefault();
            this.touch[key] = false;
            el.classList.remove('down');
          };
        el.addEventListener('pointerdown', on);
        el.addEventListener('pointerup', off);
        el.addEventListener('pointercancel', off);
        el.addEventListener('pointerleave', off);
      };
      hold('tL', 'left');
      hold('tR', 'right');
      hold('tB', 'brake');
      hold('tD', 'drift');
      runtime.$('tT').addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.touch.used = true;
        this.queue.push('turbo');
      });
      runtime.$('tP').addEventListener('pointerdown', (e) => {
        e.preventDefault();
        runtime.Game.togglePause();
      });
    },
    onKey(code) {
      if (code === 'Space' || code === 'KeyE') this.queue.push('turbo');
      else if (code === 'KeyR') this.queue.push('reset');
      else if (code === 'KeyC') runtime.Cam.cycle();
      else if (code === 'Escape' || code === 'KeyP') runtime.Game.togglePause();
      else if (code === 'Enter' && runtime.G.phase === 'menu') {
        const a = document.activeElement;
        if (!a || !/^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) runtime.Race.begin();
      }
    },
    /* Read the player's controls once per frame. Brake + steer at speed counts as a drift. */
    read(p) {
      const k = this.keys,
        t = this.touch;
      let steer = 0,
        throttle = 0,
        brake = 0,
        drift = false;
      if (k.ArrowLeft || k.KeyA) steer -= 1;
      if (k.ArrowRight || k.KeyD) steer += 1;
      if (k.ArrowUp || k.KeyW) throttle = 1;
      if (k.ArrowDown || k.KeyS) brake = 1;
      if (k.KeyX || k.ShiftLeft || k.ShiftRight) drift = true;
      if (t.left) steer -= 1;
      if (t.right) steer += 1;
      if (t.brake) brake = 1;
      if (t.drift) drift = true;
      if (t.used) throttle = 1;
      const gp = this.pad();
      if (gp) {
        if (Math.abs(gp.steer) > 0.15) steer += gp.steer;
        throttle = Math.max(throttle, gp.thr);
        brake = Math.max(brake, gp.brk);
        if (gp.drift) drift = true;
      }
      const gesture = this.gesture?.read();
      if (gesture) {
        steer = gesture.steer;
        throttle = gesture.throttle;
        brake = gesture.brake;
        drift = gesture.drift;
      }
      steer = runtime.clamp(steer, -1, 1);
      if (brake > 0 && Math.abs(steer) > 0.35 && p && p.spd > runtime.TUNE.driftMin) drift = true;
      return (this.cur = {
        steer,
        throttle,
        brake,
        drift,
      });
    },
    pad() {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      let gp = null;
      for (const g of pads)
        if (g) {
          gp = g;
          break;
        }
      if (!gp) return null;
      const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed),
        edge = (name, on, fn) => {
          if (on && !this.padPrev[name]) fn();
          this.padPrev[name] = on;
        };
      edge('turbo', b(0), () => this.queue.push('turbo'));
      edge('reset', b(3), () => this.queue.push('reset'));
      edge('pause', b(9), () => runtime.Game.togglePause());
      return {
        steer: gp.axes[0] || 0,
        thr: gp.buttons[7] ? gp.buttons[7].value : 0,
        brk: gp.buttons[6] ? gp.buttons[6].value : 0,
        drift: b(2) || b(5),
      };
    },
    /* Discrete actions are applied once per frame, in the simulation. */
    flush() {
      for (const a of this.queue) {
        if (!runtime.player || runtime.G.phase !== 'racing') continue;
        if (a === 'turbo') runtime.Boost.turbo(runtime.player);
        else if (a === 'ability') runtime.Extras?.Ability.use(runtime.player);
        else if (a === 'reset') runtime.Combat.reset(runtime.player);
      }
      this.queue.length = 0;
    },
  };
}
