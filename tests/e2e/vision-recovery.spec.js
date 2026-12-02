import { test, expect } from '@playwright/test';
import { mockHandDetector, stopRaceGraphics } from './vision-fixture.js';

test('tracking loss pauses, recalibrates, waits five seconds, and supports drift and pilot ability', async ({
  page,
}, info) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockHandDetector(page);
  await page.goto('/');
  await expect(page.locator('#rawCount')).toHaveText('42 detected');
  const app = page.frameLocator('#gameFrame');
  await app.locator('#landing [data-route="difficulty"]').click();
  await app.locator('#difficulty [data-route="tracks"]').click();
  await app.locator('#tracks [data-route="racers"]').click();
  await app.locator('#confirmRacer').click();
  await expect(page.locator('#raceCalibration')).toBeVisible();
  const game = await (await app.locator('#hoverlineGame').elementHandle()).contentFrame();
  await game.waitForFunction(() => window.HoverlineDebug?.G.phase === 'calibrating');
  await stopRaceGraphics(game);
  await expect(page.locator('#raceCalibration')).toBeHidden();
  await game.evaluate(() => HoverlineDebug.Race.go());
  await page.waitForFunction(() =>
    [...HoverlineVisionLab.collector.sessions.values()].some((s) => s.frameCount >= 2),
  );
  const setMode = (mode) =>
    page.evaluate(
      (mode) => HoverlineVisionLab.detectorWorker.postMessage({ type: 'fixture-mode', mode }),
      mode,
    );
  await setMode('one');
  await game.waitForFunction(
    () => HoverlineDebug.G.phase === 'paused' && HoverlineDebug.GestureGate.blocked,
  );
  await expect(page.locator('#calibrationTitle')).toContainText('Tracking lost');
  const paused = await game.evaluate(() => ({
    time: HoverlineDebug.G.raceTime,
    dist: HoverlineDebug.player.dist,
    id: HoverlineDebug.GestureGate.raceId,
  }));
  await game.evaluate(() => {
    HoverlineDebug.Game.togglePause();
    HoverlineDebug.Race.go();
  });
  expect(await game.evaluate(() => HoverlineDebug.G.phase)).toBe('paused');
  await page.screenshot({ path: info.outputPath('tracking-lost.png') });
  await setMode('open');
  await expect(page.locator('#calibrationProgress')).toContainText('Resuming in');
  await page.waitForTimeout(1200);
  await setMode('one');
  await expect(page.locator('#calibrationProgress')).toContainText('Show BOTH hands');
  expect(await game.evaluate(() => HoverlineDebug.G.phase)).toBe('paused');
  const recoveryStartedAt = Date.now();
  await setMode('open');
  await expect(page.locator('#calibrationProgress')).toContainText('Resuming in');
  await page.screenshot({ path: info.outputPath('resume-countdown.png') });
  await page.waitForTimeout(3800);
  expect(await game.evaluate(() => HoverlineDebug.G.phase)).toBe('paused');
  expect(await game.evaluate(() => HoverlineDebug.G.raceTime)).toBe(paused.time);
  expect(await game.evaluate(() => HoverlineDebug.player.dist)).toBe(paused.dist);
  await expect(page.locator('#raceCalibration')).toBeHidden();
  // Start the clock before restoring detections. A polled UI assertion can see
  // the countdown partway through its first second. Recovery still requires
  // 500 ms of fresh hands followed by the full five-second countdown.
  expect(Date.now() - recoveryStartedAt).toBeGreaterThanOrEqual(5400);
  expect(await game.evaluate(() => HoverlineDebug.GestureGate.raceId)).toBe(paused.id);
  expect(await page.evaluate(() => HoverlineVisionLab.collector.sessions.size)).toBe(1);
  await game.waitForFunction(() => HoverlineDebug.G.phase === 'racing');
  await page.waitForFunction(() => HoverlineVisionLab.collector.phase === 'racing');
  const usedBefore = await game.evaluate(() => {
    HoverlineDebug.player.ability.cooldown = 0;
    return HoverlineDebug.player.stats.abilities || 0;
  });
  await setMode('ability');
  await game.waitForFunction(
    (before) => (HoverlineDebug.player.stats.abilities || 0) === before + 1,
    usedBefore,
  );
  await page.waitForTimeout(500);
  expect(await game.evaluate(() => HoverlineDebug.player.stats.abilities || 0)).toBe(
    usedBefore + 1,
  );
  await setMode('open');
  await page.waitForTimeout(300);
  await setMode('ability');
  await page.waitForTimeout(500);
  expect(await game.evaluate(() => HoverlineDebug.player.stats.abilities || 0)).toBe(
    usedBefore + 1,
  );
  await setMode('open');
  await page.waitForTimeout(300);
  await setMode('drift');
  await game.evaluate(() => {
    HoverlineDebug.player.spd = 60;
    HoverlineDebug.player.stun = 0;
    HoverlineDebug.player.slick = 0;
  });
  await game.waitForFunction(
    () => HoverlineDebug.Input.cur.drift && HoverlineDebug.player.drift.on,
  );
  await setMode('open');
  await game.waitForFunction(() => !HoverlineDebug.player.drift.on);
  await page.locator('#stop').click();
  await game.waitForFunction(
    () => HoverlineDebug.G.phase === 'paused' && HoverlineDebug.GestureGate.blocked,
  );
  await expect(page.locator('#calibrationProgress')).toContainText('Camera is off');
  await page.locator('#retryCalibration').click();
  await expect(page.locator('#calibrationProgress')).toContainText('Resuming in');
  await expect(page.locator('#raceCalibration')).toBeHidden();
  await game.waitForFunction(() => HoverlineDebug.G.phase === 'racing');
  expect(await game.evaluate(() => HoverlineDebug.GestureGate.raceId)).toBe(paused.id);
  expect(errors).toEqual([]);
});
