import type { AiCompletionRequest, AiCompletionResponse, AiProvider } from './types';
import { mockAnswer, mockAuditEvaluate, mockAuditPlan, mockInterpret, mockSuggest } from './mock-fields';

function extractEvidenceIds(prompt: string): string[] {
  const matches = prompt.match(/ev_[a-zA-Z0-9-]+/g) ?? [];
  return Array.from(new Set(matches)).slice(0, 3);
}

function extractFirstSentence(prompt: string): string {
  const marker = 'TEXT:\n';
  const start = prompt.indexOf(marker);
  const body = start >= 0 ? prompt.slice(start + marker.length) : prompt;
  const cleaned = body.replace(/\s+/g, ' ').trim();
  const sentence = cleaned.split(/(?<=[.!?])\s+/)[0] ?? cleaned;
  return sentence.slice(0, 180) || 'Document content extracted.';
}

function extractFieldNames(prompt: string): Array<{ name: string; type: string }> {
  const match = prompt.match(/SCHEMA_JSON:\n([\s\S]*?)\n\nDOCUMENT:/);
  const raw = match?.[1];
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Array<{ name: string; type: string }>;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export class MockAiProvider implements AiProvider {
  readonly name = 'mock';
  readonly defaultModel = 'mock-deterministic-v1';

  async complete(request: AiCompletionRequest): Promise<AiCompletionResponse> {
    const prompt = request.userPrompt;
    const evidenceIds = extractEvidenceIds(prompt);
    const snippet = extractFirstSentence(prompt);
    const { operation } = request;

    let payload: unknown;

    if (operation === 'field_interpret') {
      payload = mockInterpret(prompt);
    } else if (operation === 'field_answer') {
      payload = mockAnswer(prompt);
    } else if (operation === 'audit_plan') {
      payload = mockAuditPlan(prompt);
    } else if (operation === 'audit_evaluate') {
      payload = mockAuditEvaluate(prompt);
    } else if (operation === 'suggest') {
      payload = mockSuggest(prompt);
    } else if (operation === 'classify') {
      const docMarker = 'DOCUMENT:\n';
      const docIdx = prompt.indexOf(docMarker);
      const lower = (docIdx >= 0 ? prompt.slice(docIdx + docMarker.length) : prompt).toLowerCase();
      const label = lower.includes('invoice')
        ? 'invoice'
        : lower.includes('resume') || lower.includes('experience')
          ? 'resume'
          : lower.includes('memo')
            ? 'memo'
            : 'general-document';
      payload = {
        label,
        confidence: 0.88,
        reasoning: `Classified as "${label}" based on document terminology and structure.`,
        categories: [
          { label, confidence: 0.88 },
          { label: 'general-document', confidence: 0.12 },
        ],
        evidenceIds,
      };
    } else if (operation === 'extract') {
      const fieldsSchema = extractFieldNames(prompt);
      const fields: Record<string, unknown> = {};
      for (const field of fieldsSchema) {
        const value =
          field.type === 'number'
            ? 1
            : field.type === 'boolean'
              ? true
              : field.type === 'string[]'
                ? [snippet.slice(0, 40)]
                : field.type === 'date'
                  ? '2026-01-01'
                  : snippet.slice(0, 60);
        fields[field.name] = {
          value,
          kind: 'fact',
          confidence: 0.82,
          evidenceIds,
        };
      }
      payload = { fields, missingRequired: [] };
    } else if (operation === 'summarize') {
      payload = {
        summary: snippet,
        keyPoints: [
          { text: snippet, kind: 'fact', confidence: 0.9, evidenceIds },
          {
            text: 'Structured layout and text were normalized for downstream analysis.',
            kind: 'inference',
            confidence: 0.78,
            evidenceIds,
          },
        ],
      };
    } else if (operation === 'qa') {
      payload = {
        answer: `Based on the document: ${snippet}`,
        grounded: evidenceIds.length > 0,
        statements: [{ text: snippet, kind: 'fact', confidence: 0.85, evidenceIds }],
        evidenceIds,
      };
    } else if (operation === 'compare') {
      payload = {
        summary: 'Compared the normalized content and structure across the selected documents.',
        similarities: [
          {
            text: 'All documents were normalized into the canonical page and evidence model.',
            kind: 'fact',
            confidence: 0.9,
            evidenceIds,
          },
        ],
        differences: [
          {
            text: 'Documents differ in length, wording, and extracted metadata.',
            kind: 'inference',
            confidence: 0.8,
            evidenceIds,
          },
        ],
      };
    } else {
      payload = {
        overview: `Analysis of document content: ${snippet}`,
        findings: [
          {
            title: 'Extracted primary content',
            detail: snippet,
            kind: 'fact',
            severity: 'info',
            evidenceIds,
          },
          {
            title: 'Review recommended for domain-specific rules',
            detail: 'Deterministic audit rules can be applied on top of extracted fields.',
            kind: 'inference',
            severity: 'low',
            evidenceIds,
          },
        ],
      };
    }

    const content = JSON.stringify(payload);
    return {
      content,
      model: request.model ?? this.defaultModel,
      provider: this.name,
      usage: {
        promptTokens: Math.ceil(prompt.length / 4),
        completionTokens: Math.ceil(content.length / 4),
        totalTokens: Math.ceil((prompt.length + content.length) / 4),
      },
    };
  }
}
