import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mockHandDetector } from './vision-fixture.js';

// UI/storage fixtures exercise the workflow. These colored canvases and supplied
// landmarks are synthetic and are never used as research performance evidence.
test('dashboard guides photo review, persists corrections, exports split labels and reads real CSV values', async ({
  page,
}, info) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockHandDetector(page);
  await page.goto('/');
  await expect(page.locator('#cameraReady')).toHaveText('Both hands detected');
  await expect(page.locator('#video')).toBeVisible();
  expect(
    await page
      .locator('#video')
      .evaluate((video) => video.parentElement.contains(document.getElementById('enhCanvas'))),
  ).toBe(true);
  await expect(page.locator('button[data-workspace]')).toHaveText(['Game', 'SOP Tests', 'Results']);
  await page.evaluate(async () => {
    const collector = HoverlineVisionLab.collector;
    await collector.ready;
    for (const [participantId, count, color] of [
      ['synthetic-A', 3, '#30556a'],
      ['synthetic-B', 1, '#603e65'],
    ]) {
      const session = {
        id: 'ui-' + participantId,
        participantId,
        createdAt: new Date().toISOString(),
        frameSize: { width: 160, height: 120 },
        groundTruth: false,
      };
      for (let index = 0; index < count; index++) {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 120;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 160, 120);
        ctx.fillStyle = '#decaaa';
        ctx.fillRect(35 + index * 5, 30, 35, 65);
        const image = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg'));
        const rawHands = [
          {
            points: Array.from({ length: 21 }, (_, i) => ({
              x: 0.25 + (i % 4) * 0.02,
              y: 0.6 - Math.floor(i / 4) * 0.05,
              confidence: 0.9,
            })),
          },
        ];
        const updated = await collector.store.put(session, {
          sessionId: session.id,
          index,
          image,
          rawHands,
          timestampMs: index * 500,
          groundTruth: false,
        });
        collector.sessions.set(session.id, updated);
      }
    }
    collector.notify();
  });
  await page.locator('#workspaceSetup').click();
  await page.locator('#openPhotoReview').click();
  await page.locator('#datasetSession').selectOption('ui-synthetic-A');
  await expect(page.locator('.photoCard')).toHaveCount(3);
  await page.locator('.photoCard').first().click();
  await expect(page.locator('#labelCanvas')).toHaveAttribute('data-ready', 'true');
  await page.locator('#labelPoint').selectOption('8');
  await page.locator('#labelVisibility').selectOption('2');
  const box = await page.locator('#labelCanvas').boundingBox();
  await page
    .locator('#labelCanvas')
    .click({ position: { x: box.width * 0.6, y: box.height * 0.5 } });
  await page.locator('#allPointsVisible').click();
  await page.locator('#confirmPhotoLabels').check();
  await page.locator('#approvePhoto').click();
  await expect(page.locator('#editorTitle')).toContainText('Photo 2');
  await expect(page.locator('#confirmPhotoLabels')).not.toBeChecked();
  await page.locator('#rejectPhoto').click();
  await expect(page.locator('#editorTitle')).toContainText('Photo 3');
  await page.locator('#labelPoint').selectOption('12');
  await page.locator('#labelVisibility').selectOption('0');
  await page.locator('#savePhotoDraft').click();
  await expect(page.locator('#editorStatus')).toContainText('Edits saved');
  await page.locator('#closeDatasetEditor').click();
  await page.locator('#datasetWorkspace details > summary').click();
  await page.locator('#participantSplit').selectOption('train');
  await page.locator('#datasetSession').selectOption('ui-synthetic-B');
  await page.locator('.photoCard').first().click();
  await expect(page.locator('#labelCanvas')).toHaveAttribute('data-ready', 'true');
  await page.locator('#allPointsVisible').click();
  await page.locator('#confirmPhotoLabels').check();
  await page.locator('#approvePhoto').click();
  await expect(page.locator('#datasetEditor')).not.toBeVisible();
  await page.locator('#participantSplit').selectOption('val');
  await expect(page.locator('#datasetReadiness')).toContainText('1 training, 1 validation');
  const [datasetDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#exportReviewedDataset').click(),
  ]);
  const path = info.outputPath('synthetic-reviewed-training.zip');
  await datasetDownload.saveAs(path);
  const zip = await readFile(path);
  expect(zip.subarray(0, 4).toString('hex')).toBe('504b0304');
  const entries = [];
  let offset = 0;
  while (zip.readUInt32LE(offset) === 0x04034b50) {
    const length = zip.readUInt32LE(offset + 18),
      nameLength = zip.readUInt16LE(offset + 26),
      extraLength = zip.readUInt16LE(offset + 28);
    const start = offset + 30 + nameLength + extraLength;
    entries.push({
      name: zip.subarray(offset + 30, offset + 30 + nameLength).toString(),
      content: zip.subarray(start, start + length),
    });
    offset = start + length;
  }
  expect(entries.filter((e) => e.name.startsWith('images/'))).toHaveLength(2);
  const manifest = JSON.parse(
    entries.find((e) => e.name === 'review-manifest.json').content.toString(),
  );
  expect(manifest.map((r) => r.split).sort()).toEqual(['train', 'val']);
  expect(manifest.every((r) => r.imageSha256.length === 64)).toBe(true);
  const train = manifest.find((r) => r.participantId === 'synthetic-A'),
    row = entries
      .find((e) => e.name === train.label)
      .content.toString()
      .trim()
      .split(/\s+/)
      .map(Number);
  expect(row[5 + 8 * 3]).toBeCloseTo(0.6, 4);
  expect(row[5 + 8 * 3 + 2]).toBe(2);
  expect(entries.find((e) => e.name === 'data.yaml').content.toString()).toContain(
    'kpt_shape: [21, 3]',
  );
  await expect(page.locator('#datasetReadiness')).toContainText('Download ready');
  await page.reload();
  await page.locator('#workspaceSetup').click();
  await page.locator('#openPhotoReview').click();
  await expect(page.locator('#datasetApprovedCount')).toHaveText('2 approved');
  await page.locator('#datasetSession').selectOption('ui-synthetic-A');
  await page.locator('#datasetFilter').selectOption('all');
  await expect(page.locator('.photoCard')).toHaveCount(3);
  await expect(page.locator('.photoCard [data-state="approved"]')).toHaveCount(1);
  await expect(page.locator('.photoCard [data-state="rejected"]')).toHaveCount(1);
  await page.screenshot({ path: info.outputPath('dataset-desktop.png'), fullPage: true });
  await page.locator('#datasetDialog').getByRole('button', { name: 'Close Photo review' }).click();
  await page.locator('#workspaceSetup').click();
  await page.locator('#openModelTools').click();
  await page.locator('#importTrainingLog').setInputFiles({
    name: 'results.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'epoch,train/pose_loss,metrics/mAP50(P)\n1,2.4,0.15\n2,1.3,0.24\n3,1.1,0.3\n',
    ),
  });
  await expect(page.locator('#lastTrainingEpoch')).toHaveText('3');
  await expect(page.locator('#trainingEpochRows')).toHaveText('3');
  await expect(page.locator('#lastTrainingMetric')).toHaveText('1.1000');
  await page.locator('#trainingMetric').selectOption('metrics/mAP50(P)');
  await expect(page.locator('#lastTrainingMetric')).toHaveText('0.3000');
  await expect(page.locator('#trainingChart path')).toHaveAttribute('d', /M.+L.+L/);
  await page.locator('#importTrainingLog').setInputFiles({
    name: 'bad.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('value,accuracy\n1,.9'),
  });
  await expect(page.locator('#trainingLogStatus')).toContainText('epoch column is missing');
  await expect(page.locator('#lastTrainingEpoch')).toHaveText('3');
  await page.screenshot({ path: info.outputPath('training-desktop.png'), fullPage: true });
  await page.locator('#trainingDialog').getByRole('button', { name: 'Close YOLOv26 model and logs' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const view of ['play', 'tests', 'results']) {
    await page.locator(`button[data-workspace="${view}"]`).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await page.screenshot({ path: info.outputPath('results-empty-phone.png') });
  const evidence = page.frameLocator('#evidenceWorkspaceFrame');
  await expect(evidence.locator('body')).toHaveClass(/simpleEvidence/);
  await expect(evidence.locator('#emptyState h2')).toHaveText('Your checks will appear here.');
  await expect(page.locator('#resultsLoading')).toBeHidden();
  await page.screenshot({ path: info.outputPath('results-ready-phone.png') });
  expect(errors).toEqual([]);
});
