import { test, expect } from '@playwright/test';
import { mockHandDetector, stopRaceGraphics } from './vision-fixture.js';

test('calibration gates each race and restart; gameplay images persist and export', async ({
  page,
}, info) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockHandDetector(page);
  await page.goto('/');
  await expect(page).toHaveURL(/research\.html/);
  await expect(page.locator('#gameShell')).toBeVisible();
  await expect(page.locator('#rawCount')).toHaveText('42 raw landmarks');
  const app = page.frameLocator('#gameFrame');
  await app.locator('#landing [data-route="difficulty"]').click();
  await app.locator('#difficulty [data-route="tracks"]').click();
  await app.locator('#tracks [data-route="racers"]').click();
  await app.locator('#confirmRacer').click();
  await expect(page.locator('#raceCalibration')).toBeVisible();
  const game = await (await app.locator('#hoverlineGame').elementHandle()).contentFrame();
  await game.waitForFunction(() => window.HoverlineDebug?.G.phase === 'calibrating');
  await stopRaceGraphics(game);
  const firstId = await game.evaluate(() => {
    const r = window.HoverlineDebug;
    r.Race.go();
    return { id: r.GestureGate.raceId, phase: r.G.phase };
  });
  expect(firstId.phase).toBe('calibrating');
  await expect(page.locator('#raceCalibration')).toBeHidden();
  await game.evaluate(() => HoverlineDebug.Race.go());
  await page.waitForFunction(() =>
    [...HoverlineVisionLab.collector.sessions.values()].some((s) => s.frameCount >= 3),
  );
  const firstSaved = await page.evaluate(async () => {
    const c = HoverlineVisionLab.collector;
    await c.queue;
    const frames = await c.store.frames(c.current.id);
    return frames.map((f) => ({
      timestamp: f.timestampMs,
      measurementTimestamp: f.measurements.timestampMs,
      imageSize: f.image.size,
      rawHands: f.rawHands.length,
      phase: f.game.phase,
      groundTruth: f.groundTruth,
    }));
  });
  expect(firstSaved.length).toBeGreaterThanOrEqual(3);
  for (const f of firstSaved) {
    expect(f.timestamp).toBe(f.measurementTimestamp);
    expect(f.imageSize).toBeGreaterThan(100);
    expect(f.rawHands).toBe(2);
    expect(f.phase).toBe('racing');
    expect(f.groundTruth).toBe(false);
  }
  await page.locator('button[data-workspace="tests"]').click();
  await game.waitForFunction(() => HoverlineDebug.G.phase === 'paused');
  await page.locator('button[data-workspace="play"]').click();
  expect(await game.evaluate(() => HoverlineDebug.G.phase)).toBe('paused');
  await page.waitForFunction(() => HoverlineVisionLab.collector.phase === 'paused');
  const pausedCount = await page.evaluate(async () => {
    const c = HoverlineVisionLab.collector;
    await c.queue;
    return c.sessions.get(c.current.id).frameCount;
  });
  await page.waitForTimeout(1200);
  expect(
    await page.evaluate(() => {
      const c = HoverlineVisionLab.collector;
      return c.sessions.get(c.current.id).frameCount;
    }),
  ).toBe(pausedCount);
  await app.locator('#pauseRestart').click();
  await expect(page.locator('#raceCalibration')).toBeVisible();
  expect(await game.evaluate(() => HoverlineDebug.GestureGate.raceId)).not.toBe(firstId.id);
  await expect(page.locator('#raceCalibration')).toBeHidden();
  await game.evaluate(() => HoverlineDebug.Race.go());
  await page.waitForFunction(
    () =>
      HoverlineVisionLab.collector.sessions.size === 2 &&
      [...HoverlineVisionLab.collector.sessions.values()].every((s) => s.frameCount >= 2),
  );
  await app.locator('#raceIntro').evaluate(() => window.FN1Race.pause());
  await page.waitForFunction(() => HoverlineVisionLab.collector.phase === 'paused');
  await page.locator('#workspaceSetup').click();
  await page.locator('#openPhotoReview').click();
  await page.locator('#datasetDialog > details > summary').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#exportDataset').click(),
  ]);
  await download.saveAs(info.outputPath('training-data.zip'));
  await page.reload();
  await page.waitForFunction(() => HoverlineVisionLab.collector.sessions.size === 2);
  await expect(page.locator('#exportDataset')).toBeEnabled();
  expect(errors).toEqual([]);
});
