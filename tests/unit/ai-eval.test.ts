import { describe, expect, it } from 'vitest';
import { AiEngine, MockAiProvider } from 'ai-engine';
import type { NormalizedDocument } from 'shared-types';

function fixture(id: string, filename: string, text: string): NormalizedDocument {
  const now = '2026-01-01T00:00:00.000Z';
  return {
    id,
    source: { filename, mimeType: 'application/pdf', sizeBytes: 2048, checksum: `chk_${id}` },
    status: 'completed',
    metadata: { title: filename, pageCount: 1, format: 'pdf' },
    pages: [
      {
        pageNumber: 1,
        text,
        isScanned: false,
        ocrApplied: false,
        blocks: [],
        tables: [],
        evidenceIds: [`ev_${id}_p1`],
      },
    ],
    text,
    tables: [],
    evidence: [
      {
        id: `ev_${id}_p1`,
        documentId: id,
        source: 'embedded-text',
        location: { pageNumber: 1 },
        text,
      },
    ],
    warnings: [],
    errors: [],
    processing: { stages: [], startedAt: now, completedAt: now, durationMs: 10 },
  };
}

describe('AI Engine Evaluation Cases', () => {
  const engine = new AiEngine(new MockAiProvider(), { retryBaseMs: 0 });

  const cases = [
    {
      doc: fixture('doc_eval_inv', 'acme-invoice.pdf', 'Invoice #9001 from Acme Corp. Total due: $1,250.00.'),
      expectedLabel: 'invoice',
    },
    {
      doc: fixture('doc_eval_res', 'jane-resume.pdf', 'Jane Doe — Senior Engineer. 7 years experience in TypeScript.'),
      expectedLabel: 'resume',
    },
    {
      doc: fixture('doc_eval_memo', 'q3-memo.pdf', 'Internal memo: Q3 architecture review and latency targets.'),
      expectedLabel: 'memo',
    },
  ];

  it.each(cases)('classifies $doc.source.filename as $expectedLabel with valid evidence', async ({ doc, expectedLabel }) => {
    const res = await engine.classify(doc, { candidateLabels: ['invoice', 'resume', 'memo'] });
    expect(res.data.label).toBe(expectedLabel);
    expect(res.data.confidence).toBeGreaterThan(0.5);
    const validIds = new Set(doc.evidence.map((e) => e.id));
    for (const id of res.data.evidenceIds) {
      expect(validIds.has(id)).toBe(true);
    }
    expect(res.execution.promptVersion).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('distinguishes facts from inferences and grounds every cited evidence ID', async () => {
    const doc = cases[0]!.doc;
    const summary = await engine.summarize(doc);
    const kinds = new Set(summary.data.keyPoints.map((kp) => kp.kind));
    expect(kinds.has('fact')).toBe(true);
    expect(kinds.has('inference')).toBe(true);

    const validIds = new Set(doc.evidence.map((e) => e.id));
    for (const kp of summary.data.keyPoints) {
      for (const id of kp.evidenceIds) {
        expect(validIds.has(id)).toBe(true);
      }
    }
  });
});
