import { describe, expect, it } from 'vitest';
import {
  AiEngine,
  AiEngineError,
  AiProviderError,
  MockAiProvider,
  type AiCompletionRequest,
  type AiCompletionResponse,
  type AiProvider,
} from 'ai-engine';
import type { NormalizedDocument } from 'shared-types';

function makeDoc(id: string, filename: string, text: string, evidenceId: string): NormalizedDocument {
  return {
    id,
    source: {
      filename,
      mimeType: 'application/pdf',
      sizeBytes: 1024,
      checksum: 'abc123',
    },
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
        evidenceIds: [evidenceId],
      },
    ],
    text,
    tables: [],
    evidence: [
      {
        id: evidenceId,
        documentId: id,
        source: 'embedded-text',
        location: { pageNumber: 1 },
        text,
      },
    ],
    warnings: [],
    errors: [],
    processing: {
      stages: [{ name: 'parsing', status: 'completed', durationMs: 12 }],
      startedAt: '2026-01-01T00:00:00.000Z',
      completedAt: '2026-01-01T00:00:01.000Z',
      durationMs: 12,
    },
  };
}

describe('AiEngine', () => {
  const invoiceDoc = makeDoc(
    'doc_1',
    'invoice-101.pdf',
    'Invoice #101 from Acme Corp. Total amount due is $450.00 by 2026-02-01.',
    'ev_1111',
  );
  const memoDoc = makeDoc(
    'doc_2',
    'memo-q1.pdf',
    'Internal memo: Q1 engineering roadmap focuses on API reliability.',
    'ev_2222',
  );

  it('runs classify, extract, summarize, qa, analyze, and compare with MockAiProvider', async () => {
    const engine = new AiEngine(new MockAiProvider(), { retryBaseMs: 0 });

    const classified = await engine.classify(invoiceDoc, { candidateLabels: ['invoice', 'memo'] });
    expect(classified.data.label).toBe('invoice');
    expect(classified.data.evidenceIds).toEqual(['ev_1111']);
    expect(classified.execution.promptName).toBe('document-classify');
    expect(classified.execution.promptVersion).toBe('1.0.0');

    const extracted = await engine.extract(invoiceDoc, [
      { name: 'vendor', type: 'string', required: true },
      { name: 'total', type: 'number', required: true },
    ]);
    expect(extracted.data.fields.vendor?.value).toBeTruthy();
    expect(extracted.data.fields.vendor?.kind).toBe('fact');
    expect(extracted.data.missingRequired).toEqual([]);

    const summary = await engine.summarize(invoiceDoc);
    expect(summary.data.summary.length).toBeGreaterThan(0);
    expect(summary.data.keyPoints.some((kp) => kp.kind === 'fact')).toBe(true);
    expect(summary.data.keyPoints.some((kp) => kp.kind === 'inference')).toBe(true);

    const qa = await engine.qa(invoiceDoc, 'What is the total?');
    expect(qa.data.grounded).toBe(true);
    expect(qa.data.evidenceIds).toEqual(['ev_1111']);

    const analysis = await engine.analyze(invoiceDoc);
    expect(analysis.data.findings.length).toBeGreaterThan(0);

    const comparison = await engine.compare([invoiceDoc, memoDoc]);
    expect(comparison.data.documentIds).toEqual(['doc_1', 'doc_2']);
    expect(comparison.data.similarities.length).toBeGreaterThan(0);
    expect(comparison.data.differences.length).toBeGreaterThan(0);
  });

  it('strips hallucinated evidenceIds that do not exist in the document', async () => {
    const provider: AiProvider = {
      name: 'stub',
      defaultModel: 'stub-1',
      async complete(): Promise<AiCompletionResponse> {
        return {
          provider: 'stub',
          model: 'stub-1',
          content: JSON.stringify({
            label: 'invoice',
            confidence: 0.95,
            reasoning: 'Has invoice number.',
            categories: [{ label: 'invoice', confidence: 0.95 }],
            evidenceIds: ['ev_1111', 'ev_hallucinated'],
          }),
        };
      },
    };

    const engine = new AiEngine(provider, { retryBaseMs: 0 });
    const res = await engine.classify(invoiceDoc);
    expect(res.data.evidenceIds).toEqual(['ev_1111']);
  });

  it('retries on transient provider error and invalid JSON, then succeeds', async () => {
    let calls = 0;
    const flakyProvider: AiProvider = {
      name: 'flaky',
      defaultModel: 'flaky-1',
      async complete(_req: AiCompletionRequest): Promise<AiCompletionResponse> {
        calls += 1;
        if (calls === 1) throw new AiProviderError('RATE_LIMITED', '429 too many requests', true, 429);
        if (calls === 2) return { provider: 'flaky', model: 'flaky-1', content: 'not valid json' };
        return {
          provider: 'flaky',
          model: 'flaky-1',
          content: JSON.stringify({ summary: 'Recovered on attempt 3', keyPoints: [] }),
        };
      },
    };

    const engine = new AiEngine(flakyProvider, { maxRetries: 2, retryBaseMs: 0 });
    const res = await engine.summarize(invoiceDoc);
    expect(res.data.summary).toBe('Recovered on attempt 3');
    expect(res.execution.attempts).toBe(3);
  });

  it('fails immediately on non-retryable provider error', async () => {
    const failingProvider: AiProvider = {
      name: 'fail',
      defaultModel: 'fail-1',
      async complete(): Promise<AiCompletionResponse> {
        throw new AiProviderError('INVALID_API_KEY', 'Bad key', false, 401);
      },
    };

    const engine = new AiEngine(failingProvider, { maxRetries: 2, retryBaseMs: 0 });
    await expect(engine.summarize(invoiceDoc)).rejects.toBeInstanceOf(AiEngineError);
  });
});
