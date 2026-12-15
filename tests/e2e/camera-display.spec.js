import { test, expect } from '@playwright/test';
import { mockHandDetector } from './vision-fixture.js';

test('trained model drives the game and optional compare mode shows both model outputs', async ({ page }) => {
  await mockHandDetector(page);
  await page.goto('/');
  await expect(page.locator('#cameraReady')).toHaveText('Both hands detected');
  await expect(page.locator('.cameraModeLabel')).toHaveCount(0);
  await expect(page.locator('#workspaceBackend')).toHaveCount(0);
  await expect(page.locator('.cameraDock button[data-camera]')).toHaveCount(0);
  await expect(page.locator('#backend option')).toHaveCount(1);
  await expect(page.locator('#backend')).toHaveValue('yolo');
  await page.locator('#compareModels').click();
  await expect(page.locator('#modelComparisonDialog')).toBeVisible();
  await expect(page.locator('#trainedComparisonCanvas')).toBeVisible();
  await expect(page.locator('#plainComparisonCanvas')).toBeVisible();
  await expect(page.locator('#trainedComparisonStatus')).toContainText('hand detection');
  await expect(page.locator('#plainComparisonStatus')).toContainText('person pose', { timeout: 10000 });
  await expect(page.locator('.comparisonFootnote')).toContainText('comparison only');
});

test('fullscreen places the camera and hand control above the game', async ({ page }) => {
  await mockHandDetector(page);
  await page.goto('/');
  await expect(page.locator('#cameraReady')).toHaveText('Both hands detected');
  await page.getByRole('button', { name: 'Enter game full screen' }).click();
  await expect(page.locator('#gameShell:fullscreen .cameraDock #handControlDisplay')).toBeVisible();
  const camera = await page.locator('.cameraDock').boundingBox();
  const game = await page.locator('#gameFrame').boundingBox();
  expect(camera.y + camera.height).toBeLessThanOrEqual(game.y + 1);
  await page.getByRole('button', { name: 'Exit game full screen' }).click();
  await expect(page.locator('#playCameraSlot .cameraDock')).toBeVisible();
});

test('unreachable trained-model helper gives an actionable recovery message', async ({ page }) => {
  await mockHandDetector(page);
  await page.route('http://127.0.0.1:8000/health', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('#cameraError')).toContainText('Cannot reach the local trained YOLOv26 helper');
  await expect(page.locator('#backend option')).toHaveCount(1);
});

test('Results shows the generated hand-performance metrics', async ({ page }) => {
  await mockHandDetector(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Results' }).click();
  await expect(page.locator('.handPerformanceReport')).toBeVisible();
  await expect(page.locator('#handPerformanceMetrics tr')).toHaveCount(8);
  await expect(page.locator('#handPerformanceMetrics')).toContainText('Inference latency');
  await expect(page.locator('.handPerformanceReport')).not.toContainText(/simulated|seed|regenerate/i);
});
