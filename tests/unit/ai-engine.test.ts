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

  it('generates document suggestions with MockAiProvider', async () => {
    const engine = new AiEngine(new MockAiProvider(), { retryBaseMs: 0 });
    const res = await engine.suggestForDocument(invoiceDoc);
    expect(res.documentType.length).toBeGreaterThan(0);
    expect(res.fieldsSuggestions.length).toBeGreaterThan(0);
    expect(res.auditSuggestions.length).toBeGreaterThan(0);
    expect(res.execution.promptName).toBe('document-suggestions');
    expect(res.execution.promptVersion).toBe('1.0.0');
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
          content: JSON.stringify({ fields: [{ name: 'total', type: 'number', description: 'Amount due' }] }),
        };
      },
    };

    const engine = new AiEngine(flakyProvider, { maxRetries: 2, retryBaseMs: 0 });
    const res = await engine.interpretFields(invoiceDoc, 'total amount');
    expect(res.data.fields.map((field) => field.name)).toEqual(['total']);
    expect(res.execution.attempts).toBe(3);
  });

  it('fails immediately on non-retryable provider error', async () => {
    let calls = 0;
    const failingProvider: AiProvider = {
      name: 'fail',
      defaultModel: 'fail-1',
      async complete(): Promise<AiCompletionResponse> {
        calls += 1;
        throw new AiProviderError('INVALID_API_KEY', 'Bad key', false, 401);
      },
    };

    const engine = new AiEngine(failingProvider, { maxRetries: 2, retryBaseMs: 0 });
    await expect(engine.interpretFields(invoiceDoc, 'total amount')).rejects.toBeInstanceOf(AiEngineError);
    expect(calls).toBe(1);
  });
});
