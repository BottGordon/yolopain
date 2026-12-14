// Small, dependency-free vector PDF. Standard Helvetica keeps exports offline.
// User data/metric strings are escaped; UTF-8 originals remain in the JSON pack.
import { enhancementFinding, evidenceRows } from '../evidence-core.js';
import { toCsv } from '../metrics.js';
import { makeZip } from '../zip.js';

const ascii = (value) =>
  String(value ?? '')
    .normalize('NFKD')
    .replace(/[–—−]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/→/g, ' -> ')
    .replace(/[^\x20-\x7e]/g, ' ');
const escape = (value) =>
  ascii(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const pct = (n) => (n == null ? 'Not measured' : (n * 100).toFixed(1) + '%');
const fixed = (n, unit = '') => (n == null ? 'Not measured' : Number(n).toFixed(2) + unit);
const colors = {
  ink: '0.07 0.13 0.21',
  muted: '0.33 0.41 0.49',
  blue: '0.16 0.37 0.56',
  cyan: '0.04 0.57 0.66',
  pale: '0.91 0.95 0.97',
};
class Pdf {
  constructor() {
    this.pages = [];
    this.page = null;
    this.y = 0;
  }
  rect(x, y, w, h, color) {
    this.page.push(
      `${color} rg ${x.toFixed(2)} ${(842 - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`,
    );
  }
  text(value, x, y, size = 10, bold = false, color = colors.ink) {
    this.page.push(
      `${color} rg BT /${bold ? 'F2' : 'F1'} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${(842 - y).toFixed(2)} Tm (${escape(value)}) Tj ET`,
    );
  }
  pageStart(title, subtitle = 'HOVERLINE / SOP EVIDENCE') {
    this.page = [];
    this.pages.push(this.page);
    this.rect(0, 0, 595, 12, colors.blue);
    this.text(subtitle, 48, 49, 9, true, colors.cyan);
    this.text(title, 48, 88, 25, true);
    this.rect(48, 105, 499, 2, colors.cyan);
    this.y = 135;
  }
  ensure(height) {
    if (this.y + height > 775) this.pageStart('Methods and notes - continued');
  }
  paragraph(value, { size = 10, bold = false, color = colors.muted, gap = 12 } = {}) {
    const words = ascii(value).split(/\s+/),
      max = Math.max(25, Math.floor(499 / (size * 0.53)));
    let line = '';
    const lines = [];
    for (const word of words) {
      if ((line + ' ' + word).trim().length > max && line) {
        lines.push(line);
        line = word;
      } else line += (line ? ' ' : '') + word;
    }
    if (line) lines.push(line);
    for (const text of lines) {
      this.ensure(size * 1.5);
      this.text(text, 48, this.y, size, bold, color);
      this.y += size * 1.5;
    }
    this.y += gap;
  }
  heading(value) {
    this.ensure(45);
    this.y += 8;
    this.paragraph(value, { size: 14, bold: true, color: colors.ink, gap: 9 });
  }
  fact(label, value) {
    this.paragraph(label + ': ' + String(value), { size: 10, gap: 6, color: colors.ink });
  }
  chart(label, a, b, enhancedLabel = 'Enhanced', baselineLabel = 'Raw baseline') {
    this.ensure(138);
    this.paragraph(label, { size: 12, bold: true, color: colors.ink, gap: 5 });
    for (const [name, value, color] of [
      [baselineLabel, a, colors.blue],
      [enhancedLabel, b, colors.cyan],
    ]) {
      this.text(name, 48, this.y, 10, false, colors.muted);
      this.text(pct(value), 447, this.y, 10, true);
      this.y += 9;
      this.rect(48, this.y, 499, 12, colors.pale);
      if (value != null) this.rect(48, this.y, 499 * Math.min(1, Math.max(0, value)), 12, color);
      this.y += 34;
    }
    this.paragraph(
      a == null || b == null
        ? 'Accuracy requires reviewed visible reference points.'
        : `Difference: ${b - a >= 0 ? '+' : ''}${((b - a) * 100).toFixed(1)} percentage points on this recording.`,
      { size: 9, gap: 12 },
    );
  }
  bytes() {
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    ];
    const kids = [];
    this.pages.forEach((commands, i) => {
      this.page = commands;
      this.text(
        'Hoverline research measurements - no automatic SOP verdict',
        48,
        809,
        8,
        false,
        colors.muted,
      );
      this.text(`${i + 1} / ${this.pages.length}`, 503, 809, 8, false, colors.muted);
      const pageId = objects.length + 1,
        streamId = pageId + 1;
      const content = commands.join('\n');
      kids.push(`${pageId} 0 R`);
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>`,
        `<< /Length ${new TextEncoder().encode(content).length} >>\nstream\n${content}\nendstream`,
      );
    });
    objects[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.join(' ')}] >>`;
    let output = '%PDF-1.4\n',
      offsets = [0];
    objects.forEach((object, i) => {
      offsets.push(new TextEncoder().encode(output).length);
      output += `${i + 1} 0 obj\n${object}\nendobj\n`;
    });
    const xref = new TextEncoder().encode(output).length;
    output +=
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
      offsets
        .slice(1)
        .map((o) => String(o).padStart(10, '0') + ' 00000 n \n')
        .join('');
    output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new TextEncoder().encode(output);
  }
}

export function buildEvidencePdf(report) {
  const pdf = new Pdf(),
    r = report.results,
    m = report.metadata,
    capability = report.capabilityComparison,
    backendName = String(m.detector?.backend || ''),
    architectureConfig = String(m.detector?.architectureConfig || ''),
    p2Pose = /p2/i.test(architectureConfig),
    hybrid = backendName.toLowerCase().includes('hand-box-assisted'),
    vanilla = backendName.toLowerCase().includes('vanilla yolov26'),
    backend = vanilla
      ? 'Pretrained YOLOv26 person-box detector'
      : hybrid
        ? 'Legacy hand-box-assisted landmark provider'
        : p2Pose
          ? 'YOLOv26 hand-pose checkpoint with P2'
          : backendName.toLowerCase().includes('mediapipe')
          ? 'Legacy non-YOLOv26 hand-landmark provider'
          : backendName || 'Unknown provider',
    baselineLabel = vanilla
      ? 'Generic pretrained YOLOv26 person boxes (no hand keypoints)'
      : hybrid
        ? 'Legacy full-frame hand-landmark output'
        : backend.toLowerCase().includes('mediapipe')
          ? 'Legacy raw full-frame hand-landmark output'
        : /pose/i.test(architectureConfig)
          ? `Hand model · raw full-frame YOLOv26-Pose${p2Pose ? ' with P2' : ''}`
            : 'Raw full-frame ' + backend,
    cropMethod = vanilla
      ? 'No hand-keypoint output'
      : hybrid
        ? 'Legacy hand-box-assisted crops (not P2)'
        : backend.toLowerCase().includes('mediapipe')
          ? 'Trained YOLOv26 small-hand ROI upscaling comparison (separate from P2)'
          : p2Pose
            ? 'Crop refinement only (separate from model P2)'
            : 'Crop refinement only';
  pdf.pageStart('SOP measurement report');
  pdf.paragraph(
    capability
      ? `Capability control: generic COCO-pretrained YOLOv26 (${capability.controlModel.checkpoint}). Both models were evaluated on the same ${capability.pairedSourcePhotos} saved source photos. The control has no hand-keypoint head, so hand PCK is not applicable to it. Feature variants below compare processing on the hand model only.`
      : vanilla
        ? `Selected control: ${baselineLabel}. This detector is not an untrained/random-weight control. It uses COCO-pretrained weights and has no hand-keypoint head. This report uses one inference provider; it is not a paired comparison between models.`
        : `Within-provider reference: ${baselineLabel}. Processing-feature variants use the same recorded frames. This report uses one inference provider; it is not a paired comparison between models.`,
    { size: 12, color: colors.ink },
  );
  pdf.heading('Recording');
  for (const [label, value] of [
    ['Trial', m.trialId],
    ['Participant', m.participantId],
    ['Scenario', m.scenario],
    ['Started', m.startedAt],
    ['Selected inference provider', backend],
    [vanilla ? 'Control output' : 'Within-provider reference', baselineLabel],
    ['Runtime provider', backend],
    ['Runtime asset/checkpoint', m.detector?.checkpoint || 'No YOLOv26 checkpoint connected'],
    ['Architecture config', architectureConfig || 'Not reported'],
    ['Captured frames', report.recordedFrames],
    ['Reviewed photos', `${report.reviewedFrames} of ${report.referencePhotos}`],
    ['Visible reference points', r.raw.accuracy.all.visibleReferencePoints],
  ])
    pdf.fact(label, value);
  if (vanilla) {
    pdf.fact('Person-box detections across frames', report.personBoxCount);
    pdf.fact('Frames with person boxes', report.personBoxFrames);
  }
  if (m.samplingNote) pdf.paragraph(m.samplingNote);
  pdf.heading('Read this result in context');
  pdf.paragraph(
    report.reviewedFrames
      ? 'Measurements apply to the reviewed visible landmarks in this recording. They do not automatically establish that an SOP is resolved.'
      : 'Reference positions have not been reviewed. Position accuracy is not measured.',
  );
  if (capability) {
    pdf.heading('New hand capability vs generic pretrained control');
    pdf.fact(
      'Control model outputs',
      `${capability.controlModel.checkpoint}: person boxes only; no hand keypoints`,
    );
    pdf.fact(
      'Hand-model output',
      `${m.detector?.keypoints || 0} hand landmarks from ${m.detector?.checkpoint || 'selected checkpoint'}`,
    );
    pdf.fact(
      'Control person boxes on paired photos',
      `${capability.controlPersonBoxCount} across ${capability.controlPersonBoxFrames} photos`,
    );
    pdf.fact('Control hand-keypoint PCK', 'Not applicable - no hand-keypoint output');
    pdf.fact(
      'Hand-model predictions on paired photos',
      `${capability.targetHandInstances} hand instance(s) across ${capability.targetHandOutputFrames} photo(s)`,
    );
    pdf.fact(
      'Hand-model matched reference hands',
      capability.targetHandInstanceRecall == null
        ? 'Not measured - review hand references'
        : `${capability.matchedReferenceHands} / ${capability.reviewedReferenceHands} (${pct(capability.targetHandInstanceRecall)})`,
    );
    pdf.fact(
      'Hand-model PCK / small-hand fingertip PCK',
      `${pct(capability.targetHandPCK)} / ${pct(capability.targetSmallHandFingertipPCK)}`,
    );
    pdf.paragraph(
      'Research purpose: provide 21-point palm/fingertip output for hand localization where a generic COCO-pretrained detector returns only person boxes. This demonstrates added hand-output capability; it is not a PCK improvement delta against an incompatible control. SOP feature results below separately measure smoothing, crop refinement and holding on the hand model.',
      { bold: true, color: colors.blue },
    );
  }
  if (String(m.detector?.backend).toLowerCase().includes('mediapipe'))
    pdf.paragraph(
      'These historical measurements use a legacy non-YOLOv26 landmark provider; do not attribute them to the trained YOLOv26 model.',
      { bold: true, color: colors.blue },
    );
  if (vanilla)
    pdf.paragraph(
      'This generic COCO-pretrained detector predicts person boxes only. It has no hand/fingertip keypoint head, so hand-keypoint PCK is not applicable. Person boxes are reported separately and are not hand detections. This is a pretrained detector, not an untrained/random-weight control.',
      { bold: true, color: colors.blue },
    );
  pdf.paragraph(
    p2Pose
      ? 'The selected checkpoint includes a P2 pose path. This recording measures the selected model against manual references; it does not isolate P2’s contribution without a matched standard YOLOv26-Pose hand-model control. Smoothing, crop refinement and coordinate holding remain separate processing comparisons; the proposed weighted coordinate loss and occlusion training are not implemented.'
      : 'Evaluated features are prototype output smoothing, extra crop inference and bounded coordinate holding. The paper’s weighted coordinate loss, stride-4 P2 path and occlusion-training proposal are not implemented.',
  );
  pdf.pageStart('SOP 1 - palm/finger localization');
  pdf.paragraph(
    'Purpose: add palm and finger localization where the generic control has no hand-keypoint output. This section scores the hand model against manual points; its smoothing comparison is a separate processing test.',
  );
  pdf.chart(
    'Palm landmark PCK',
    r.raw.accuracy.palm.detectedPCK,
    r.smoothing.accuracy.palm.detectedPCK,
    'Smoothing only',
    baselineLabel,
  );
  pdf.chart(
    'Finger landmark PCK',
    r.raw.accuracy.finger.detectedPCK,
    r.smoothing.accuracy.finger.detectedPCK,
    'Smoothing only',
    baselineLabel,
  );
  pdf.fact('Reviewed palm points', r.raw.accuracy.palm.visibleReferencePoints);
  pdf.fact('Reviewed finger points', r.raw.accuracy.finger.visibleReferencePoints);
  pdf.paragraph(
    vanilla
      ? 'The person-box baseline produces no hand landmarks. Every reviewed visible hand point without a matching landmark is counted as a miss; smoothing cannot create missing keypoints.'
      : 'Result: ' +
          enhancementFinding(
            'smoothing detected PCK',
            r.raw.accuracy.all.detectedPCK,
            r.smoothing.accuracy.all.detectedPCK,
            `${r.raw.accuracy.all.visibleReferencePoints} manually marked visible points`,
          ),
    { bold: true, color: colors.blue },
  );
  if (r.raw.staticMeanStepPx != null && r.smoothing.staticMeanStepPx != null)
    pdf.paragraph(
      'Result: ' +
        enhancementFinding(
          'smoothing static point motion',
          r.raw.staticMeanStepPx,
          r.smoothing.staticMeanStepPx,
          `${r.smoothing.staticStepSamples} consecutive point steps`,
          { lowerIsBetter: true, scale: 1, unit: 'px/frame', decimals: 2 },
        ),
      { bold: true, color: colors.blue },
    );
  pdf.fact('Static point motion - ' + baselineLabel, fixed(r.raw.staticMeanStepPx, ' px/frame'));
  pdf.fact('Static point motion - smoothing', fixed(r.smoothing.staticMeanStepPx, ' px/frame'));
  pdf.paragraph(
    'Static point motion is a movement proxy only when the reviewer declares that hands remained still. Smoother output does not by itself demonstrate lower spatial error. Motion response delay needs a separate synchronized measurement.',
  );
  pdf.pageStart('SOP 2 - small visible fingertips');
  pdf.paragraph(
    'Purpose: evaluate small fingertip localization. The generic control has no fingertip output, so its fingertip PCK is not applicable; the chart measures the hand model and its crop-refinement variant.',
  );
  pdf.chart(
    'Fingertip PCK for reference-small hands',
    r.raw.accuracy.smallTips.detectedPCK,
    r.crop.accuracy.smallTips.detectedPCK,
    cropMethod,
    baselineLabel,
  );
  pdf.fact('Reviewed small-hand fingertip points', r.raw.accuracy.smallTips.visibleReferencePoints);
  if (!r.raw.accuracy.smallTips.visibleReferencePoints) {
    const cutoff = (m.protocol.smallPalmWidthRatio * 100).toFixed(1);
    if (report.smallHandReferenceHands) {
      pdf.paragraph(
        `No visible fingertip points were marked on the ${report.smallHandReferenceHands} reviewed hand(s) that met the ${cutoff}% small-hand cutoff. Mark visible fingertips on a qualifying hand, then regenerate this report.`,
        { bold: true, color: colors.blue },
      );
    } else if (report.smallestReferencePalmWidthRatio != null) {
      pdf.paragraph(
        `No reviewed reference hand met the ${cutoff}% small-hand cutoff. The smallest marked palm-anchor span was ${(report.smallestReferencePalmWidthRatio * 100).toFixed(1)}% of frame width. Move hands farther from the camera while keeping fingertips visible, review the photos, then regenerate this report.`,
        { bold: true, color: colors.blue },
      );
    } else {
      pdf.paragraph(
        `No reviewed reference hand had enough visible palm anchors to assess the ${cutoff}% small-hand cutoff. Mark the palm anchors and visible fingertips, then regenerate this report.`,
        { bold: true, color: colors.blue },
      );
    }
  }
  pdf.paragraph(
    vanilla
      ? 'Not applicable to this model: the person-box detector provides no fingertip landmarks for crop refinement.'
      : 'Result: ' +
          enhancementFinding(
            'crop refinement small-hand fingertip PCK',
            r.raw.accuracy.smallTips.detectedPCK,
            r.crop.accuracy.smallTips.detectedPCK,
            `${r.raw.accuracy.smallTips.visibleReferencePoints} reviewed small-hand fingertip points`,
          ),
    { bold: true, color: colors.blue },
  );
  if (vanilla) pdf.fact('Hand-crop inference', 'Not performed by this box-only provider');
  else
    pdf.fact(
      'Frames attempting an extra crop',
      report.cropPassFrames + ' of ' + report.recordedFrames,
    );
  if (hybrid) {
    pdf.fact('YOLO box proposals', report.boxProposalCount);
    pdf.fact('Frames with a YOLO box proposal', report.boxProposalFrames);
    pdf.fact('YOLO box inference p95', fixed(report.boxInferenceP95Ms, ' ms'));
  }
  pdf.fact(
    vanilla
      ? 'Pretrained YOLOv26 detection p95'
      : hybrid
        ? 'Full-frame preview inference p95'
        : 'Full-frame inference p95',
    fixed(report.fullFrameP95Ms, ' ms'),
  );
  if (!vanilla) pdf.fact('Crop-inclusive inference p95', fixed(report.cropInclusiveP95Ms, ' ms'));
  pdf.paragraph(
    'Small-hand definition: maximum span of marked visible palm anchors at most 12.5% of image width. This is an operational pixel-size definition, not an assumed physical distance.',
  );
  pdf.paragraph(
    vanilla
      ? 'This detector returns whole-person boxes only and has no hand-keypoint head. No hand ROI crop is performed or evaluated in this run.'
      : hybrid
        ? `YOLO box proposals and crop-inclusive timings are recorded only on sampled SOP 2 frames. A proposal is not proof of correct localization, and a crop pass is not proof of successful landmark detection. A completely missed hand may remain missed. The crop is separate from the model's P2 architecture.`
        : `The crop needs an initial full-frame hand detection. A completely missed hand may remain missed. These results evaluate an inference-time crop proxy, separate from ${p2Pose ? 'the selected model’s P2 architecture' : 'a YOLO P2 architecture'}.`,
  );
  pdf.pageStart('SOP 3 - occlusion and self-occlusion');
  pdf.paragraph(
    'Purpose: maintain hand output through short detection gaps. The current holding feature is an inference-time prototype, not the paper’s occlusion-training method; the person-box control has no hand coordinates to hold.',
  );
  pdf.chart(
    'Output availability - not coordinate accuracy',
    r.raw.outputAvailability,
    r.continuity.outputAvailability,
    'Holding only',
    baselineLabel,
  );
  pdf.chart(
    'Visible-point output PCK, including held points',
    r.raw.accuracy.all.outputPCK,
    r.continuity.accuracy.all.outputPCK,
    'Holding only',
    baselineLabel,
  );
  pdf.fact('Holding condition - detected availability', pct(r.continuity.detectedAvailability));
  pdf.fact('Holding condition - held availability', pct(r.continuity.heldAvailability));
  pdf.fact(
    'Longest sampled missing-hand span - baseline',
    fixed(r.raw.longestMissingHandSpanMs, ' ms'),
  );
  pdf.fact(
    'Longest sampled missing-hand span - holding',
    fixed(r.continuity.longestMissingHandSpanMs, ' ms'),
  );
  pdf.paragraph(
    vanilla
      ? 'No hand landmarks were available to hold; person-box detections are not hand-coordinate output.'
      : 'Result: ' +
          enhancementFinding(
            'holding output availability',
            r.raw.outputAvailability,
            r.continuity.outputAvailability,
            'declared two-hand task',
          ),
    { bold: true, color: colors.blue },
  );
  pdf.paragraph(
    vanilla
      ? 'Holding cannot improve hand PCK for this detector because it produces no hand landmarks.'
      : 'Result: ' +
          enhancementFinding(
            'holding visible-point output PCK',
            r.raw.accuracy.all.outputPCK,
            r.continuity.accuracy.all.outputPCK,
            `${r.raw.accuracy.all.visibleReferencePoints} manually marked visible points`,
          ),
    { bold: true, color: colors.blue },
  );
  pdf.paragraph(
    'Held points repeat prior positions for at most 300 ms. They are never counted as new detections. Correctness of a genuinely hidden moving finger remains unknown. Longer loss still pauses the game.',
  );
  pdf.pageStart('Methods and limitations');
  pdf.fact('Processed camera throughput', fixed(report.throughputFps, ' frames/s'));
  pdf.fact('Recorded interval', fixed(report.elapsedMs / 1000, ' seconds'));
  pdf.fact(
    'Independent reference declaration',
    report.reviewDeclaration ? 'Declared by reviewer' : 'Not declared',
  );
  if (m.detector?.modelSha256) pdf.fact('Model SHA-256', m.detector.modelSha256);
  pdf.paragraph(
    'Five conditions replay identical frames: raw selected-provider output, smoothing only, crop only, holding only, and all three together. They are within-provider processing comparisons, not a model-capability comparison. PCK is the fraction of marked visible points within 5% of the maximum marked palm-anchor distance. Missing visible points are failures; mean detected error excludes misses.',
  );
  for (const note of report.limitations) pdf.paragraph('- ' + note, { size: 9, gap: 6 });
  return new Blob([pdf.bytes()], { type: 'application/pdf' });
}

export async function buildDefensePack(run, report) {
  return makeZip([
    { name: 'SOP_Measurement_Report.pdf', content: buildEvidencePdf(report) },
    { name: 'results.csv', content: toCsv(evidenceRows(report)) },
    { name: 'report.json', content: JSON.stringify(report, null, 2) },
    { name: 'evaluation/check-and-references.json', content: JSON.stringify(run) },
    {
      name: 'README.txt',
      content:
        'This pack contains the actual selected recording, source camera photos and manual reference marks, a descriptive PDF, CSV and report JSON. Evaluation data is separate from gameplay training data. Legacy non-YOLOv26 recordings retain their historical attribution; their measurements are not trained YOLOv26 results. No SOP is automatically declared resolved. Keep the original model/training configuration and repeat matched tests across participants.',
    },
  ]);
}
