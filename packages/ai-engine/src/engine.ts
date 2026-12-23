import { randomUUID } from 'node:crypto';
import type {
  AiExecutionMetadata,
  AiOperation,
  AiResult,
  AiStatement,
  AnalysisResult,
  ClassificationResult,
  ComparisonResult,
  ExtractionFieldSchema,
  ExtractionResult,
  NormalizedDocument,
  QaResult,
  SummaryResult,
} from 'shared-types';
import type { z } from 'zod';
import {
  PROMPT_REGISTRY,
  buildAnalyzePrompt,
  buildClassifyPrompt,
  buildComparePrompt,
  buildExtractPrompt,
  buildQaPrompt,
  buildSummarizePrompt,
} from './prompts';
import { AiProviderError, type AiProvider } from './providers/types';
import {
  analysisOutputSchema,
  classificationOutputSchema,
  comparisonOutputSchema,
  extractionOutputSchema,
  qaOutputSchema,
  summaryOutputSchema,
} from './schemas';
import { filterEvidenceIds } from 'evidence-engine';

export interface AiEngineOptions {
  model?: string;
  maxRetries?: number;
  retryBaseMs?: number;
}

export class AiEngineError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    public readonly attempts = 1,
  ) {
    super(message);
    this.name = 'AiEngineError';
  }
}

const RETRYABLE_ENGINE_CODES = new Set(['INVALID_AI_JSON', 'AI_SCHEMA_VALIDATION_FAILED']);

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('```')) return trimmed;
  return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function evidenceSet(docs: NormalizedDocument[]): Set<string> {
  return new Set(docs.flatMap((doc) => doc.evidence.map((item) => item.id)));
}

function groundStatements<T extends { evidenceIds: string[] }>(items: T[], allowed: Set<string>): T[] {
  return items.map((item) => ({ ...item, evidenceIds: filterEvidenceIds(item.evidenceIds, allowed) }));
}

function isRetryable(error: unknown): boolean {
  if (error instanceof AiProviderError) return error.retryable;
  return error instanceof AiEngineError && RETRYABLE_ENGINE_CODES.has(error.code);
}

export class AiEngine {
  private readonly defaultModel: string;
  private readonly maxRetries: number;
  private readonly retryBaseMs: number;

  constructor(
    private readonly provider: AiProvider,
    options: AiEngineOptions = {},
  ) {
    this.defaultModel = options.model ?? provider.defaultModel;
    this.maxRetries = Math.max(0, options.maxRetries ?? 2);
    this.retryBaseMs = Math.max(0, options.retryBaseMs ?? 400);
  }

  get providerName(): string {
    return this.provider.name;
  }

  get modelName(): string {
    return this.defaultModel;
  }

  async classify(
    doc: NormalizedDocument,
    options: { candidateLabels?: string[]; model?: string } = {},
  ): Promise<AiResult<ClassificationResult>> {
    const { data, execution } = await this.execute(
      'classify',
      buildClassifyPrompt(doc, options.candidateLabels),
      classificationOutputSchema,
      options.model,
    );
    return {
      data: { ...data, evidenceIds: filterEvidenceIds(data.evidenceIds, evidenceSet([doc])) },
      execution,
    };
  }

  async extract(
    doc: NormalizedDocument,
    schema: ExtractionFieldSchema[],
    options: { model?: string } = {},
  ): Promise<AiResult<ExtractionResult>> {
    if (schema.length === 0) {
      throw new AiEngineError('EMPTY_EXTRACTION_SCHEMA', 'At least one extraction field is required.');
    }
    const { data, execution } = await this.execute(
      'extract',
      buildExtractPrompt(doc, schema),
      extractionOutputSchema,
      options.model,
    );

    const allowed = evidenceSet([doc]);
    const fields: ExtractionResult['fields'] = {};
    for (const [key, entry] of Object.entries(data.fields)) {
      fields[key] = { ...entry, evidenceIds: filterEvidenceIds(entry.evidenceIds, allowed) };
    }

    const missingRequired = new Set(data.missingRequired);
    for (const field of schema) {
      const value = fields[field.name]?.value;
      if (field.required && (value === null || value === undefined || value === '')) {
        missingRequired.add(field.name);
      }
    }

    return { data: { fields, missingRequired: Array.from(missingRequired) }, execution };
  }

  async summarize(
    doc: NormalizedDocument,
    options: { focus?: string; model?: string } = {},
  ): Promise<AiResult<SummaryResult>> {
    const { data, execution } = await this.execute(
      'summarize',
      buildSummarizePrompt(doc, options.focus),
      summaryOutputSchema,
      options.model,
    );
    return {
      data: { summary: data.summary, keyPoints: groundStatements<AiStatement>(data.keyPoints, evidenceSet([doc])) },
      execution,
    };
  }

  async qa(
    doc: NormalizedDocument,
    question: string,
    options: { model?: string } = {},
  ): Promise<AiResult<QaResult>> {
    if (!question.trim()) {
      throw new AiEngineError('EMPTY_QUESTION', 'Question cannot be empty.');
    }
    const { data, execution } = await this.execute(
      'qa',
      buildQaPrompt(doc, question.trim()),
      qaOutputSchema,
      options.model,
    );
    const allowed = evidenceSet([doc]);
    return {
      data: {
        answer: data.answer,
        grounded: data.grounded,
        statements: groundStatements<AiStatement>(data.statements, allowed),
        evidenceIds: filterEvidenceIds(data.evidenceIds, allowed),
      },
      execution,
    };
  }

  async compare(
    docs: NormalizedDocument[],
    options: { focus?: string; model?: string } = {},
  ): Promise<AiResult<ComparisonResult>> {
    if (docs.length < 2) {
      throw new AiEngineError('COMPARE_MIN_DOCUMENTS', 'At least two documents are required for comparison.');
    }
    const { data, execution } = await this.execute(
      'compare',
      buildComparePrompt(docs, options.focus),
      comparisonOutputSchema,
      options.model,
    );
    const allowed = evidenceSet(docs);
    return {
      data: {
        summary: data.summary,
        similarities: groundStatements<AiStatement>(data.similarities, allowed),
        differences: groundStatements<AiStatement>(data.differences, allowed),
        documentIds: docs.map((doc) => doc.id),
      },
      execution,
    };
  }

  async analyze(
    doc: NormalizedDocument,
    options: { instructions?: string; model?: string } = {},
  ): Promise<AiResult<AnalysisResult>> {
    const { data, execution } = await this.execute(
      'analyze',
      buildAnalyzePrompt(doc, options.instructions),
      analysisOutputSchema,
      options.model,
    );
    return {
      data: { overview: data.overview, findings: groundStatements(data.findings, evidenceSet([doc])) },
      execution,
    };
  }

  private async execute<T>(
    operation: AiOperation,
    userPrompt: string,
    schema: z.ZodType<T>,
    modelOverride?: string,
  ): Promise<{ data: T; execution: AiExecutionMetadata }> {
    const template = PROMPT_REGISTRY[operation];
    const startedMs = Date.now();
    const model = modelOverride ?? this.defaultModel;

    let attempts = 0;
    let lastError: unknown;

    while (attempts <= this.maxRetries) {
      attempts += 1;
      try {
        const response = await this.provider.complete({
          operation,
          systemPrompt: template.system,
          userPrompt,
          model,
        });

        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(stripJsonFences(response.content));
        } catch (err) {
          throw new AiEngineError(
            'INVALID_AI_JSON',
            `Provider returned invalid JSON: ${err instanceof Error ? err.message : 'parse error'}`,
          );
        }

        const validated = schema.safeParse(parsedJson);
        if (!validated.success) {
          throw new AiEngineError('AI_SCHEMA_VALIDATION_FAILED', 'Provider output failed schema validation.', {
            issues: validated.error.issues,
          });
        }

        return {
          data: validated.data,
          execution: {
            executionId: `ai_${randomUUID()}`,
            operation,
            provider: response.provider,
            model: response.model,
            promptName: template.name,
            promptVersion: template.version,
            durationMs: Date.now() - startedMs,
            attempts,
            usage: response.usage,
            createdAt: new Date(startedMs).toISOString(),
          },
        };
      } catch (error) {
        lastError = error;
        if (!isRetryable(error) || attempts > this.maxRetries) break;
        if (this.retryBaseMs > 0) await sleep(this.retryBaseMs * 2 ** (attempts - 1));
      }
    }

    if (lastError instanceof AiEngineError) {
      throw new AiEngineError(lastError.code, lastError.message, lastError.details, attempts);
    }
    if (lastError instanceof AiProviderError) {
      throw new AiEngineError(lastError.code, lastError.message, { statusCode: lastError.statusCode }, attempts);
    }
    throw new AiEngineError(
      'AI_EXECUTION_FAILED',
      lastError instanceof Error ? lastError.message : 'AI execution failed.',
      undefined,
      attempts,
    );
  }
}
