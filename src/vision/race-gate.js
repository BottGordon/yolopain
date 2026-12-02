/** Every begin/restart needs a fresh, parent-approved calibration nonce. */
export function installRaceCalibrationGate(runtime, host = window) {
  if (!host.__LAUNCH?.gestureRequired) return;
  const begin = runtime.Race.begin.bind(runtime.Race);
  const go = runtime.Race.go.bind(runtime.Race);
  const togglePause = runtime.Game.togglePause.bind(runtime.Game);
  const now = () => (host.Date || Date).now();
  let pending = null,
    approved = false,
    raceId = null,
    graceUntil = 0;
  const activePhases = ['intro', 'countdown', 'racing'];
  function request(mode, reason) {
    const requestId = host.crypto.randomUUID();
    pending = { requestId, mode };
    approved = false;
    if (mode === 'start') {
      raceId = requestId;
      runtime.G.phase = 'calibrating';
      runtime.show('pause', false);
      runtime.show('results', false);
    }
    runtime.sfx.engine(0, false);
    host.parent.postMessage(
      {
        type: 'hoverline:calibration-required',
        requestId,
        raceId,
        mode,
        reason,
        context: {
          pilot: runtime.PILOTS[runtime.S.pilot].id,
          circuit: runtime.CIRCUITS[runtime.S.circuit].id,
          difficulty: runtime.S.diff,
          laps: runtime.S.laps,
        },
      },
      host.location.origin,
    );
  }
  function recover(reason = 'Hand tracking was lost') {
    if (pending) return;
    if (activePhases.includes(runtime.G.phase)) togglePause();
    if (runtime.G.phase !== 'paused' || !activePhases.includes(runtime.G.prev)) return;
    runtime.Input.queue.length = 0;
    if (runtime.player?.drift) runtime.Drift.cancel(runtime.player);
    request('resume', reason);
  }
  runtime.GestureGate = {
    get raceId() {
      return raceId;
    },
    get blocked() {
      return !!pending;
    },
    checkTracking() {
      if (
        !pending &&
        approved &&
        activePhases.includes(runtime.G.phase) &&
        now() >= graceUntil &&
        !runtime.Input.gesture?.trackingUsable()
      )
        recover('A hand is missing or the camera stopped updating');
    },
  };
  runtime.Race.begin = () => {
    if (pending) return;
    runtime.Input.queue.length = 0;
    request('start', 'Calibrate before starting this race');
  };
  runtime.Race.go = () => {
    if (pending) return;
    if (!approved) return runtime.Race.begin();
    return go();
  };
  runtime.Game.togglePause = () => {
    if (pending) return;
    if (
      runtime.G.phase === 'paused' &&
      activePhases.includes(runtime.G.prev) &&
      !runtime.Input.gesture?.trackingUsable()
    )
      return recover('Recalibrate before continuing');
    return togglePause();
  };
  host.addEventListener('message', (event) => {
    if (event.source !== host.parent || event.origin !== host.location.origin) return;
    if (
      event.data?.type !== 'hoverline:calibration-complete' ||
      event.data.requestId !== pending?.requestId ||
      !pending
    )
      return;
    const mode = pending.mode;
    pending = null;
    approved = true;
    runtime.Input.queue.length = 0;
    if (mode === 'start') {
      graceUntil = now() + 400;
      begin();
    } else {
      graceUntil = 0;
      if (runtime.G.phase === 'paused') togglePause();
    }
  });
}
