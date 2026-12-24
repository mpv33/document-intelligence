import { describe, expect, it } from 'vitest';
import { AiEngine, AiProviderError, MockAiProvider, type AiCompletionResponse, type AiProvider } from 'ai-engine';
import type { NormalizedDocument } from 'shared-types';
import { HttpError } from '../../apps/api/src/core/http-error';
import { AiQuota } from '../../apps/api/src/modules/ai/ai-quota';
import { AiService } from '../../apps/api/src/modules/ai/ai.service';
import { InMemoryAiExecutions, InMemoryAiQuotaRepository } from '../api/in-memory-intelligence-repositories';

process.env.LOG_LEVEL = 'silent';

const LINES = ['Invoice Number: INV-1', 'Vendor: Acme', 'Total: $100.00'];

const doc: NormalizedDocument = {
  id: 'doc_q',
  source: { filename: 'invoice.pdf', mimeType: 'application/pdf', sizeBytes: 100, checksum: 'x' },
  status: 'completed',
  metadata: { pageCount: 1 },
  pages: [
    {
      pageNumber: 1,
      text: LINES.join('\n'),
      isScanned: false,
      ocrApplied: false,
      blocks: LINES.map((line, idx) => ({ id: `b${idx}`, type: 'paragraph', text: line, evidenceId: `ev_${idx}` })),
      tables: [],
      evidenceIds: LINES.map((_, idx) => `ev_${idx}`),
    },
  ],
  text: LINES.join('\n'),
  tables: [],
  evidence: LINES.map((line, idx) => ({
    id: `ev_${idx}`,
    documentId: 'doc_q',
    source: 'embedded-text' as const,
    location: { pageNumber: 1 },
    text: line,
  })),
  warnings: [],
  errors: [],
  processing: { stages: [], startedAt: '2026-01-01T00:00:00.000Z' },
};

function service(limit: number, provider: AiProvider = new MockAiProvider()) {
  const quota = new AiQuota(new InMemoryAiQuotaRepository(), limit, () => new Date('2026-05-01T10:00:00.000Z'));
  return new AiService(new InMemoryAiExecutions(), new AiEngine(provider, { retryBaseMs: 0 }), quota);
}

describe('AI quota', () => {
  it('stops an organization once its daily model-call budget is used', async () => {
    const ai = service(3);
    await ai.promptFields(doc, 'vendor', 'org_a');
    await ai.suggest(doc, 'org_a');

    const blocked = await ai.aiAudit(doc, 'Vendor is named.', 'org_a').catch((error: unknown) => error);
    expect(blocked).toBeInstanceOf(HttpError);
    expect(blocked).toMatchObject({
      status: 429,
      code: 'AI_QUOTA_EXCEEDED',
      details: { limit: 3, resetsAt: '2026-05-02T00:00:00.000Z' },
    });

    await expect(ai.promptFields(doc, 'vendor', 'org_b')).resolves.toBeDefined();
    await expect(ai.promptFields(doc, 'vendor')).resolves.toBeDefined();
  });

  it('does not limit anything when the quota is 0', async () => {
    const ai = service(0);
    for (let i = 0; i < 5; i += 1) await ai.promptFields(doc, 'vendor', 'org_a');
  });
});

describe('AI provider errors', () => {
  it('returns the error code without the provider message or validation details', async () => {
    const provider: AiProvider = {
      name: 'broken',
      defaultModel: 'broken-1',
      async complete(): Promise<AiCompletionResponse> {
        throw new AiProviderError('OPENAI_AGENTS_HTTP_401', 'Incorrect API key provided: sk-abc***xyz', false, 401);
      },
    };
    const error = await service(100, provider).promptFields(doc, 'vendor', 'org_a').catch((err: unknown) => err);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 502, code: 'OPENAI_AGENTS_HTTP_401', details: undefined });
    expect((error as HttpError).message).not.toContain('sk-');
  });
});
