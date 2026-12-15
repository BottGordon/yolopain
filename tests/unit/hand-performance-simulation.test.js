import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generateSimulatedHandReport } from '../../src/vision/hand-performance-simulation.js';

test('simulation report output stays stable for its regression seed', () => {
  const report = generateSimulatedHandReport('simulation-regression-seed-v1'),
    digest = createHash('sha256').update(JSON.stringify(report)).digest('hex');
  assert.equal(report.mode, 'simulated');
  assert.equal(digest, '89af3ca6e5b196913b89015ac051c0971bd728c6b485c054366702b19462f677');
});

test('simulation report requires a seed for repeatable output', () => {
  assert.throws(() => generateSimulatedHandReport(), /seed is required/);
});
