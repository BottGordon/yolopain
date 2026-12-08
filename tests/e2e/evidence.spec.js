import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mockHandDetector } from './vision-fixture.js';

test('SOP check captures paired frames, requires manual references, persists review and exports measured results', async ({
  page,
}, info) => {
  // Synthetic video/predictions verify the workflow and evaluator, not accuracy.
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockHandDetector(page);
  await page.goto('/');
  await expect(page.locator('#rawCount')).toHaveText('42 raw landmarks');
  await expect(page.locator('#sop1State')).toHaveText('ON');
  await expect(page.locator('#sop2State')).toHaveText('OFF for live controls');
  await expect(page.locator('#evidenceBackend')).toContainText('temporary preview provider');
  await expect(page.locator('#evidenceBackend')).toContainText('not YOLOv26 results');
  // Keep real training storage eligible with synthetic race telemetry. Verify
  // capture is withheld during evaluation, then resumes afterward.
  await page.evaluate(async () => {
    const c = HoverlineVisionLab.collector;
    await c.ready;
    c.begin({
      id: 'synthetic-evidence-holdout',
      participantId: 'synthetic',
      frameSize: { width: 160, height: 120 },
    });
    const notify = () => c.telemetry({ raceId: 'synthetic-evidence-holdout', phase: 'racing' });
    notify();
    window.holdoutFixtureTimer = setInterval(notify, 200);
  });
  await page.waitForFunction(() =>
    [...HoverlineVisionLab.collector.sessions.values()].some((s) => s.frameCount >= 1),
  );
  await page.locator('button[data-workspace="tests"]').click();
  await page.locator('[data-scenario="small"]').click();
  await page.locator('#evidenceStart').click();
  await expect(page.locator('#testPromptHelp')).toContainText('starting in');
  await expect(page.locator('#evidenceStatus')).toContainText('Recording');
  await expect(page.locator('#collectionBadge')).toContainText('training capture suspended');
  await expect(page.locator('#evidenceScenario')).toBeDisabled();
  await expect(page.locator('#evidenceStatus')).toContainText('Check saved', { timeout: 30000 });
  await expect(page.locator('#evidenceStatus')).toContainText('No SOP verdict yet');
  await expect(page.locator('#evidenceScenario')).toBeEnabled();
  const storedAfterCheck = await page.evaluate(() =>
    [...HoverlineVisionLab.collector.sessions.values()].reduce((sum, s) => sum + s.frameCount, 0),
  );
  await page.waitForFunction(
    (count) =>
      [...HoverlineVisionLab.collector.sessions.values()].reduce(
        (sum, s) => sum + s.frameCount,
        0,
      ) > count,
    storedAfterCheck,
  );
  const trainingTimes = await page.evaluate(async () => {
    clearInterval(window.holdoutFixtureTimer);
    const c = HoverlineVisionLab.collector;
    await c.queue;
    const frames = await c.store.frames('synthetic-evidence-holdout');
    c.end();
    return frames.map((f) => f.timestampMs);
  });
  await expect(page.locator('body')).toHaveAttribute('data-workspace', 'results');
  const review = await (
    await page.locator('#evidenceWorkspaceFrame').elementHandle()
  ).contentFrame();
  expect(review.url()).toContain('embedded=1');
  await expect(review.locator('#modelBadge')).toContainText('temporary preview provider');
  await expect(review.locator('#reviewFact')).toHaveText('0');
  await expect(review.locator('#precisionState')).toContainText('reference review');
  await expect(review.locator('#smallState')).toContainText('reference tips needed');
  await expect(review.locator('#conditionRows tr')).toHaveCount(5);
  await expect(review.locator('#predictionOverlay')).toBeDisabled();
  await expect(review.locator('#saveReference')).toBeDisabled();
  await review.locator('[data-evidence-tab="compare"]').click();
  await expect(review.locator('#replayNote')).toContainText('Predictions stay hidden');
  await review.locator('[data-evidence-tab="review"]').click();
  await review.locator('#independentReference').check();
  const mark = async (hand, point, x, y) => {
    await review.waitForFunction(
      () => document.getElementById('reviewPhoto').dataset.ready === 'true',
    );
    await review.locator('#referenceHand').selectOption(String(hand));
    await review.locator('#referencePoint').selectOption(String(point));
    const box = await review.locator('#reviewPhoto').boundingBox();
    await review
      .locator('#reviewPhoto')
      .click({ position: { x: x * box.width, y: y * box.height } });
  };
  for (const [h, x] of [
    [0, 0.25],
    [1, 0.75],
  ]) {
    await mark(h, 0, x, 0.62);
    await mark(h, 5, x - 0.0075, 0.482);
    await mark(h, 9, x, 0.5);
    await mark(h, 8, x + 0.04, 0.38);
    await mark(h, 12, x + 0.08, 0.35);
  }
  await expect(review.locator('#saveReference')).toBeEnabled();
  await review.locator('#saveReference').click();
  await expect(review.locator('#reviewFact')).toHaveText('1');
  await expect(review.locator('#referenceSummary')).toContainText(
    '10 manually marked visible points',
  );
  await expect(review.locator('#sourcePhoto')).toHaveValue('1');
  await expect(review.locator('#predictionOverlay')).toBeDisabled();
  await review.locator('#sourcePhoto').selectOption('0');
  await expect(review.locator('#predictionOverlay')).toBeEnabled();
  await review.locator('#predictionOverlay').selectOption('raw');
  await mark(0, 8, 0.5, 0.2);
  await expect(review.locator('#reviewFact')).toHaveText('0');
  await expect(review.locator('#predictionOverlay')).toBeDisabled();
  await expect(review.locator('#predictionOverlay')).toHaveValue('none');
  await review.locator('#saveReference').click();
  await expect(review.locator('#reviewFact')).toHaveText('1');
  await review.locator('[data-evidence-tab="compare"]').click();
  await expect(review.locator('#smallResults')).toContainText('Trained YOLOv26 small-hand ROI upscaling preview (not P2)');
  await expect(review.locator('#replayNote')).toContainText('Blue = baseline');
  await expect(review.locator('.resultCards article:visible')).toHaveCount(1);
  await expect(review.locator('#smallState')).toBeVisible();
  await review.locator('#showAllSops').check();
  await expect(review.locator('.resultCards article:visible')).toHaveCount(3);
  await review.locator('#showAllSops').uncheck();
  await review
    .locator('details')
    .filter({ has: review.locator('summary', { hasText: 'All measurements & export files' }) })
    .locator('summary')
    .click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    review.locator('#exportReport').click(),
  ]);
  const reportPath = info.outputPath('synthetic-sop-report.json');
  await download.saveAs(reportPath);
  const report = JSON.parse(await readFile(reportPath, 'utf8'));
  expect(report.reviewedFrames).toBe(1);
  expect(report.metadata.detector.backend).toBe('temporary preview provider demo provider');
  expect(report.cropPassFrames).toBeGreaterThan(0);
  expect(report.cropInclusiveP95Ms).toBeGreaterThan(report.fullFrameP95Ms);
  expect(report.limitations.join(' ')).toContain('MediaPipe VIDEO mode uses temporal tracking');
  expect(report.results.raw.accuracy.all.visibleReferencePoints).toBe(10);
  expect(report.results.raw.accuracy.all.detectedPCK).toBeCloseTo(0.9);
  expect(report.results.raw.staticMeanStepPx).toBeNull();
  expect(report.limitations.join(' ')).toContain('YOLOv26');
  expect(report).not.toHaveProperty('passed');
  const [checkDownload] = await Promise.all([
    page.waitForEvent('download'),
    review.locator('#exportCheck').click(),
  ]);
  const checkPath = info.outputPath('synthetic-reviewed-check.json');
  await checkDownload.saveAs(checkPath);
  const check = JSON.parse(await readFile(checkPath, 'utf8'));
  expect(check.metadata.detector.backend).toBe('temporary preview provider demo provider');
  expect(check.frames.filter((f) => f.image).length).toBeGreaterThan(1);
  expect(check.frames.filter((f) => f.reference?.reviewed)).toHaveLength(1);
  expect(check.frames[0].cropPasses).toBeGreaterThan(0);
  expect(check.frames[0].rawHands).toHaveLength(2);
  expect(check.frames[0].refinedHands).toHaveLength(2);
  expect(check.frames[0].refinedHands[0].points[8].x).not.toBe(
    check.frames[0].rawHands[0].points[8].x,
  );
  expect(trainingTimes.some((t) => t < check.frames[0].timestampMs)).toBe(true);
  expect(trainingTimes.some((t) => t > check.frames.at(-1).timestampMs)).toBe(true);
  expect(
    trainingTimes.filter(
      (t) => t >= check.frames[0].timestampMs && t <= check.frames.at(-1).timestampMs,
    ),
  ).toEqual([]);
  const [pdfDownload] = await Promise.all([
    page.waitForEvent('download'),
    review.locator('#downloadEvidencePdf').click(),
  ]);
  await pdfDownload.saveAs(info.outputPath('synthetic-sop-report.pdf'));
  const [packDownload] = await Promise.all([
    page.waitForEvent('download'),
    review.locator('#downloadDefensePack').click(),
  ]);
  await packDownload.saveAs(info.outputPath('synthetic-defense-pack.zip'));
  await review.goto(review.url());
  await expect(review.locator('#reviewFact')).toHaveText('1');
  await review.locator('[data-evidence-tab="history"]').click();
  await expect(review.locator('.checkHistoryCard')).toHaveCount(1);
  await review.locator('#checkHistorySearch').fill('not-existing');
  await expect(review.locator('.checkHistoryCard')).toHaveCount(0);
  await review.locator('#checkHistorySearch').fill(report.metadata.participantId);
  await expect(review.locator('.checkHistoryCard')).toHaveCount(1);
  await review.locator('#importCheck').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"schema":"invalid"}'),
  });
  await expect(review.locator('#pageStatus')).toContainText('Could not import check');
  await expect(review.locator('#reviewFact')).toHaveText('1');
  await review.locator('#importCheck').setInputFiles(checkPath);
  await expect(review.locator('#pageStatus')).toContainText('small scenario');
  await expect(review.locator('#reviewFact')).toHaveText('1');
  await review
    .locator('.checkHistoryCard')
    .getByRole('button', { name: 'Open', exact: true })
    .click();
  await page.screenshot({ path: info.outputPath('sop-evidence-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await review.locator('[data-evidence-tab="review"]').click();
  await review.locator('#reviewTitle').scrollIntoViewIfNeeded();
  expect(await review.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: info.outputPath('sop-evidence-phone.png') });
  expect(errors).toEqual([]);
});
