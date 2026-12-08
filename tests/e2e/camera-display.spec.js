import { test, expect } from '@playwright/test';
import { mockHandDetector } from './vision-fixture.js';

test('live camera shows one output without comparison controls', async ({ page }) => {
  await mockHandDetector(page);
  await page.goto('/');
  await expect(page.locator('#cameraReady')).toHaveText('Both hands detected');
  await expect(page.locator('.cameraModeLabel')).toHaveCount(0);
  await expect(page.locator('#workspaceBackend')).toHaveCount(0);
  await expect(page.locator('.cameraDock button[data-camera]')).toHaveCount(0);
});
