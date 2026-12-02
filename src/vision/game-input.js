export class GestureReceiver {
  constructor(clock = () => Date.now()) {
    this.clock = clock;
    this.message = null;
    this.lastTimestamp = -Infinity;
    this.lastTrackedAt = -Infinity;
  }
  receive(d) {
    const now = this.clock();
    if (
      d?.type !== 'control' ||
      typeof d.enabled !== 'boolean' ||
      !Number.isFinite(d.timestamp) ||
      Math.abs(now - d.timestamp) > 1000 ||
      d.timestamp < this.lastTimestamp
    )
      return false;
    if (d.enabled && !['steer', 'throttle', 'brake'].every((k) => Number.isFinite(d[k])))
      return false;
    if (
      ['drift', 'turbo', 'ability', 'trackingValid'].some(
        (k) => d[k] !== undefined && typeof d[k] !== 'boolean',
      )
    )
      return false;
    this.lastTimestamp = d.timestamp;
    this.message = {
      ...d,
      receivedAt: now,
      steer: Math.max(-1, Math.min(1, d.steer || 0)),
      throttle: Math.max(0, Math.min(1, d.throttle || 0)),
      brake: Math.max(0, Math.min(1, d.brake || 0)),
    };
    if (!d.enabled) this.lastTrackedAt = -Infinity;
    else if (d.trackingValid === true) this.lastTrackedAt = now;
    return true;
  }
  trackingUsable() {
    const now = this.clock();
    return (
      !!this.message?.enabled &&
      now - this.message.receivedAt <= 350 &&
      now - this.lastTrackedAt <= 300
    );
  }
  read() {
    if (!this.message?.enabled) return null;
    if (this.clock() - this.message.receivedAt > 350)
      return { steer: 0, throttle: 0, brake: 1, drift: false, stale: true };
    return {
      steer: this.message.steer,
      throttle: this.message.throttle,
      brake: this.message.brake,
      drift: this.message.drift === true,
      stale: false,
    };
  }
}
export function connectGestureInput(runtime) {
  const receiver = new GestureReceiver(),
    channel = new BroadcastChannel('hoverline-gesture-v1');
  channel.onmessage = ({ data }) => {
    if (
      !receiver.receive(data) ||
      !data.enabled ||
      runtime.G.phase !== 'racing' ||
      runtime.GestureGate?.blocked
    )
      return;
    if (data.turbo === true) runtime.Input.queue.push('turbo');
    if (data.ability === true) runtime.Input.queue.push('ability');
  };
  runtime.Input.gesture = receiver;
  addEventListener('pagehide', () => channel.close(), { once: true });
  return receiver;
}
