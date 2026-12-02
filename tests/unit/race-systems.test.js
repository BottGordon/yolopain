import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeRaceConfig } from '../../src/game/config/race-config.js';
import { initializeBoost } from '../../src/game/systems/boost.js';
import { initializeDrift } from '../../src/game/systems/drift.js';
import { initializeAbilities } from '../../src/game/features/abilities.js';
import { abilities } from '../../src/shared/data/abilities.js';

function runtime() {
  const no = () => {};
  const game = {
    store: { get: (_key, fallback) => fallback },
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    SMALL: false,
    reduceMotion: false,
    G: { phase: 'racing' },
    Combo: { reset: no },
    FX: { sparks: no },
    HUD: { popup: no, banner: no },
    Cam: { add: no },
    sfx: { beep: no, whoosh: no },
    Extras: {
      D: { abilities },
      record: no,
      notice: no,
      active: (v, id) => v.ability.active > 0 && (!id || v.pilot.id === id),
    },
  };
  initializeRaceConfig(game);
  initializeBoost(game);
  initializeDrift(game);
  initializeAbilities(game);
  return game;
}
function vehicle(id = 'lia') {
  return {
    state: 'run',
    finished: false,
    isPlayer: false,
    g: null,
    spd: 65,
    turbo: 2,
    integrity: 70,
    stun: 0,
    pilot: { id, top: 1, accel: 1, grip: 1 },
    basePilot: { top: 1, accel: 1, grip: 1 },
    ability: { active: 0, cooldown: 0 },
    boost: { kind: null, t: 0, dur: 0, cap: 0 },
    stats: { drifts: 0 },
    drift: { on: true, dir: 1, charge: 1.7, level: 2, grace: 0 },
  };
}
test('a running turbo cannot consume another charge', () => {
  const game = runtime(),
    v = vehicle();
  assert.equal(game.Boost.turbo(v), true);
  assert.equal(v.turbo, 1);
  assert.equal(game.Boost.turbo(v), false);
  assert.equal(v.turbo, 1);
  assert.equal(v.boost.kind, 'turbo');
});
test('a turbo and pad combine into overboost', () => {
  const game = runtime(),
    v = vehicle();
  game.Boost.turbo(v);
  assert.equal(game.Boost.apply(v, 'pad'), 'over');
  assert.equal(v.boost.cap, game.BOOSTS.over.cap);
  assert(v.boost.cap > game.BOOSTS.turbo.cap);
});
test('releasing a charged drift awards one boost and clears its charge', () => {
  const game = runtime(),
    v = vehicle();
  game.Drift.end(v, true);
  assert.equal(v.boost.kind, 'drift2');
  assert.equal(v.stats.drifts, 1);
  assert.equal(v.drift.on, false);
  assert.equal(v.drift.charge, 0);
  game.Drift.end(v, true);
  assert.equal(v.stats.drifts, 1);
});
test('Tris can recharge turbo once, then must wait for cooldown', () => {
  const game = runtime(),
    v = vehicle('tris');
  v.turbo = 1;
  assert.equal(game.Extras.Ability.use(v), true);
  assert.equal(v.turbo, 2);
  assert.equal(game.Extras.Ability.use(v), false);
  assert.equal(v.turbo, 2);
  assert.equal(v.ability.cooldown, abilities.tris.cooldown);
});
test('magnetic grip ends cleanly and abilities cannot activate while paused', () => {
  const game = runtime(),
    v = vehicle('geli');
  game.Extras.Ability.use(v);
  game.Extras.Ability.tick(v, 0.1);
  assert(v.pilot.grip > v.basePilot.grip);
  game.Extras.Ability.tick(v, 10);
  assert.equal(v.pilot.grip, v.basePilot.grip);
  v.ability.cooldown = 0;
  game.G.phase = 'paused';
  assert.equal(game.Extras.Ability.use(v), false);
  assert.equal(v.ability.active, 0);
});
