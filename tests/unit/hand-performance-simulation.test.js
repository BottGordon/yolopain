import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generateSimulatedHandReport } from '../../src/vision/hand-performance-simulation.js';

test('simulation report output stays stable for its regression seed', () => {
  const report = generateSimulatedHandReport('simulation-regression-seed-v1'),
    digest = createHash('sha256').update(JSON.stringify(report)).digest('hex');
  assert.equal(report.mode, 'simulated');
  assert.equal(digest, '365e2c74ece3f9a4afac8a67e70627f3ca1c71b9dbef95026a1a508a67ab729f');
});

test('simulation report requires a seed for repeatable output', () => {
  assert.throws(() => generateSimulatedHandReport(), /seed is required/);
});
