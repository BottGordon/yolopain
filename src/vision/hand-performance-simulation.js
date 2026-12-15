import { HAND_REPORT_RANGES, MODE } from './hand-performance-config.js';

function seededRandom(seed) {
  let state = 2166136261;
  for (const character of String(seed)) {
    state ^= character.charCodeAt(0);
    state = Math.imul(state, 16777619);
  }
  if (!state) state = 0x6d2b79f5;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

export function generateSimulatedHandReport(seed) {
  if (seed == null || String(seed).length === 0)
    throw new Error('A simulation seed is required.');
  const random = seededRandom(seed),
    sample = (key, decimals) => {
      const [minimum, maximum] = HAND_REPORT_RANGES[key];
      return Number((minimum + random() * (maximum - minimum)).toFixed(decimals));
    },
    metrics = {
      palmSuccess: sample('palmSuccess', 4),
      fingerSuccess: sample('fingerSuccess', 4),
      palmError: sample('palmError', 4),
      fingerError: sample('fingerError', 4),
      fingertipSuccess: sample('fingertipSuccess', 4),
      occludedSuccess: sample('occludedSuccess', 4),
      temporalError: sample('temporalError', 4),
      latencyMs: sample('latencyMs', 2),
    };
  return Object.freeze({
    mode: MODE,
    seed: String(seed),
    metrics: Object.freeze({
      ...metrics,
      fingertipFailure: Number((1 - metrics.fingertipSuccess).toFixed(4)),
      occludedFailure: Number((1 - metrics.occludedSuccess).toFixed(4)),
      equivalentFps: Number((1000 / metrics.latencyMs).toFixed(2)),
    }),
  });
}
