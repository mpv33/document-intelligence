import { randomUUID } from 'node:crypto';
import { AiEngine, AiEngineError, MockAiProvider, OpenAiAgentsProvider, PROMPT_REGISTRY } from 'ai-engine';
import type {
  AiExecutionRecord,
  AiOperation,
  AiResult,
  AnalysisResult,
  ClassificationResult,
  ComparisonResult,
  ExtractionFieldSchema,
  ExtractionResult,
  NormalizedDocument,
  QaResult,
  SummaryResult,
} from 'shared-types';
import { apiConfig } from '../../config';
import type { DocumentsService } from '../documents/documents.service';
import { HttpError } from '../../core/http-error';
import { logger } from '../../core/logger';
import type { AiExecutionQuery, AiExecutionRepository } from './ai-execution.repository';

export function createConfiguredAiEngine(): AiEngine {
  const provider = apiConfig.openaiApiKey
    ? new OpenAiAgentsProvider({
        apiKey: apiConfig.openaiApiKey,
        defaultModel: apiConfig.aiModel,
      })
    : new MockAiProvider();

  logger.info('ai_engine_initialized', {
    provider: provider.name,
    model: provider.defaultModel,
  });

  return new AiEngine(provider, {
    model: provider.defaultModel,
    maxRetries: apiConfig.aiMaxRetries,
  });
}

export class AiService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly executions: AiExecutionRepository,
    private readonly engine: AiEngine = createConfiguredAiEngine(),
  ) {}

  get info(): { provider: string; model: string } {
    return {
      provider: this.engine.providerName,
      model: this.engine.modelName,
    };
  }

  async listExecutions(query: AiExecutionQuery): Promise<{ items: AiExecutionRecord[]; total: number }> {
    return this.executions.list(query);
  }

  async classify(
    documentId: string,
    options: { candidateLabels?: string[]; model?: string } = {},
  ): Promise<AiResult<ClassificationResult>> {
    const doc = await this.requireNormalizedDocument(documentId);
    return this.runAndRecord('classify', [documentId], () => this.engine.classify(doc, options));
  }

  async extract(
    documentId: string,
    schema: ExtractionFieldSchema[],
    options: { model?: string } = {},
  ): Promise<AiResult<ExtractionResult>> {
    const doc = await this.requireNormalizedDocument(documentId);
    return this.runAndRecord('extract', [documentId], () => this.engine.extract(doc, schema, options));
  }

  async summarize(
    documentId: string,
    options: { focus?: string; model?: string } = {},
  ): Promise<AiResult<SummaryResult>> {
    const doc = await this.requireNormalizedDocument(documentId);
    return this.runAndRecord('summarize', [documentId], () => this.engine.summarize(doc, options));
  }

  async qa(
    documentId: string,
    question: string,
    options: { model?: string } = {},
  ): Promise<AiResult<QaResult>> {
    const doc = await this.requireNormalizedDocument(documentId);
    return this.runAndRecord('qa', [documentId], () => this.engine.qa(doc, question, options));
  }

  async compare(
    documentIds: string[],
    options: { focus?: string; model?: string } = {},
  ): Promise<AiResult<ComparisonResult>> {
    const uniqueIds = Array.from(new Set(documentIds));
    if (uniqueIds.length < 2) {
      throw new HttpError(400, 'COMPARE_MIN_DOCUMENTS', 'At least two distinct documentIds are required.');
    }
    const docs = await Promise.all(uniqueIds.map((id) => this.requireNormalizedDocument(id)));
    return this.runAndRecord('compare', uniqueIds, () => this.engine.compare(docs, options));
  }

  async analyze(
    documentId: string,
    options: { instructions?: string; model?: string } = {},
  ): Promise<AiResult<AnalysisResult>> {
    const doc = await this.requireNormalizedDocument(documentId);
    return this.runAndRecord('analyze', [documentId], () => this.engine.analyze(doc, options));
  }

  private async requireNormalizedDocument(documentId: string): Promise<NormalizedDocument> {
    const record = await this.documents.get(documentId);
    if (!record) {
      throw new HttpError(404, 'DOCUMENT_NOT_FOUND', `Document ${documentId} was not found.`);
    }
    if (!record.result) {
      throw new HttpError(
        409,
        'RESULT_NOT_READY',
        `Document ${documentId} is currently ${record.status} and has no normalized result yet.`,
      );
    }
    return record.result;
  }

  private async runAndRecord<T>(
    operation: AiOperation,
    documentIds: string[],
    fn: () => Promise<AiResult<T>>,
  ): Promise<AiResult<T>> {
    const startedAt = Date.now();
    try {
      const result = await fn();
      await this.executions.create({
        id: result.execution.executionId,
        documentIds,
        operation,
        provider: result.execution.provider,
        model: result.execution.model,
        promptName: result.execution.promptName,
        promptVersion: result.execution.promptVersion,
        status: 'succeeded',
        durationMs: result.execution.durationMs,
        attempts: result.execution.attempts,
        usage: result.execution.usage,
        createdAt: result.execution.createdAt,
      });
      logger.info('ai_execution_succeeded', {
        executionId: result.execution.executionId,
        operation,
        provider: result.execution.provider,
        model: result.execution.model,
        durationMs: result.execution.durationMs,
      });
      return result;
    } catch (error) {
      const code = error instanceof AiEngineError ? error.code : 'AI_EXECUTION_FAILED';
      const message = error instanceof Error ? error.message : 'AI execution failed.';
      const template = PROMPT_REGISTRY[operation];
      await this.executions
        .create({
          id: `ai_${randomUUID()}`,
          documentIds,
          operation,
          provider: this.engine.providerName,
          model: this.engine.modelName,
          promptName: template.name,
          promptVersion: template.version,
          status: 'failed',
          durationMs: Date.now() - startedAt,
          attempts: error instanceof AiEngineError ? error.attempts : 1,
          error: { code, message },
          createdAt: new Date().toISOString(),
        })
        .catch(() => undefined);

      logger.error('ai_execution_failed', { operation, documentIds, code, message });
      if (error instanceof HttpError) throw error;
      throw new HttpError(502, code, message, error instanceof AiEngineError ? error.details : undefined);
    }
  }
}
