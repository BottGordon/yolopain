import { test, expect } from '@playwright/test';
import { mockHandDetector, stopRaceGraphics } from './vision-fixture.js';

test('garage choices and challenges persist across a reload', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockHandDetector(page);
  await page.goto('/');
  await expect(page).toHaveURL(/research\.html/);
  await expect(page.locator('#gameShell')).toBeVisible();
  const app = page.frameLocator('#gameFrame');
  await app.locator('#welcomeGarage').click();
  await app.locator('[data-garage-pilot="dom"]').click();
  await app.locator('[data-kind="paint"][data-value="carbon"]').click();
  await app.locator('[data-kind="trail"][data-value="cyan"]').click();
  await app.locator('#shipNumber').fill('42');
  await app.locator('#shipNumber').press('Tab');
  await page.reload();
  await app.locator('#welcomeGarage').click();
  await app.locator('[data-garage-pilot="dom"]').click();
  await expect(app.locator('#shipNumber')).toHaveValue('42');
  await expect(app.locator('[data-kind="paint"][data-value="carbon"]')).toHaveClass(/active/);
  await app.locator('#garageBack').click();
  await app.locator('#landing [data-route="challenges"]').click();
  await expect(app.locator('.challenge-card')).toHaveCount(8);
  expect(errors).toEqual([]);
});

test('short game view keeps the full main menu and music control visible', async ({ page }) => {
  await mockHandDetector(page);
  await page.goto('/');
  await page.locator('#gameFrame').evaluate((frame) => {
    frame.style.width = '420px';
    frame.style.height = '243px';
  });
  const game = page.frames().find((frame) => frame.name() === 'gameFrame');
  const controls = await game.evaluate(() => {
    const rect = (selector) => {
      const { top, bottom } = document.querySelector(selector).getBoundingClientRect();
      return { top, bottom };
    };
    return {
      height: innerHeight,
      options: rect('#openOptions'),
      music: rect('#welcomeSound'),
    };
  });
  expect(controls.options.top).toBeGreaterThanOrEqual(0);
  expect(controls.options.bottom).toBeLessThanOrEqual(controls.height);
  expect(controls.music.top).toBeGreaterThanOrEqual(0);
  expect(controls.music.bottom).toBeLessThanOrEqual(controls.height);
});

test('native menus launch the selected ship and its ability, then pause and return', async ({
  page,
}) => {
  const errors = [],
    missing = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) missing.push(r.url());
  });
  await mockHandDetector(page);
  await page.goto('/');
  const app = page.frameLocator('#gameFrame');
  await app.locator('#landing [data-route="difficulty"]').click();
  await app.locator('#difficulty [data-route="tracks"]').click();
  await app.locator('[data-track-id="cloudline"]').click();
  await app.locator('#tracks [data-route="racers"]').click();
  await app.locator('[data-racer="dom"]').click();
  await app.locator('#confirmRacer').click();
  await expect(page.locator('#raceCalibration')).toBeVisible();
  const frame = await (await app.locator('#hoverlineGame').elementHandle()).contentFrame();
  await frame.waitForFunction(() => window.HoverlineDebug?.player?.ability);
  // Keep logic deterministic on CI machines that emulate WebGL in software.
  // Rendering performance is not measured by this test.
  await stopRaceGraphics(frame);
  await expect(page.locator('#raceCalibration')).toBeHidden();
  // Start the race through its real controller, skipping the cinematic wait in this automated check.
  await frame.evaluate(() => window.HoverlineDebug.Race.go());
  await expect(app.locator('#useAbility')).toBeEnabled();
  await app.locator('#useAbility').click();
  await frame.waitForFunction(() => window.HoverlineFeatureState().ability.active > 0);
  const state = await frame.evaluate(() => ({
    race: window.HoverlineRaceState(),
    features: window.HoverlineFeatureState(),
  }));
  expect(state.race.pilot).toBe('dom');
  expect(state.race.ships.find((s) => s.pilot === 'dom').style).toBe('twinpod');
  expect(state.features.ability.name).toBe('Bulwark');
  expect(new Set(state.race.ships.map((s) => s.style)).size).toBe(5);
  await frame.locator('body').press('Escape');
  await expect(app.locator('#raceIntro')).toHaveClass(/paused/);
  await app.locator('#pauseContinue').click();
  await expect(app.locator('#raceIntro')).not.toHaveClass(/paused/);
  await frame.locator('body').press('Escape');
  await expect(app.locator('#raceIntro')).toHaveClass(/paused/);
  await app.locator('#pauseMainMenu').click();
  await expect(app.locator('#landing')).toBeVisible();
  await expect(app.locator('#hoverlineGame')).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(missing).toEqual([]);
});
