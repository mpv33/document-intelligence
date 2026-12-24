import { randomUUID } from 'node:crypto';
import {
  AiEngine,
  AiEngineError,
  MockAiProvider,
  OpenAiAgentsProvider,
  PROMPT_REGISTRY,
  type AiAuditResult,
  type DocumentSuggestionsResult,
  type PromptFieldsResult,
} from 'ai-engine';
import type {
  AiExecutionMetadata,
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

  /** Custom fields by prompt: interpret the prompt, then answer from the raw extracted JSON. */
  promptFields(doc: NormalizedDocument, prompt: string): Promise<PromptFieldsResult> {
    return this.track('field_interpret', [doc.id], () => this.engine.extractPromptFields(doc, prompt), (r) => r.executions);
  }

  /** AI audit: plan a checklist from the instructions, then evaluate it against the raw extracted JSON. */
  aiAudit(doc: NormalizedDocument, instructions: string): Promise<AiAuditResult> {
    return this.track('audit_plan', [doc.id], () => this.engine.runAudit(doc, instructions), (r) => r.executions);
  }

  /** Document-aware placeholders and suggestions for the Custom fields and AI audit tabs. */
  suggest(doc: NormalizedDocument): Promise<DocumentSuggestionsResult> {
    return this.track('suggest', [doc.id], () => this.engine.suggestForDocument(doc), (r) => [r.execution]);
  }

  private runAndRecord<T>(
    operation: AiOperation,
    documentIds: string[],
    fn: () => Promise<AiResult<T>>,
  ): Promise<AiResult<T>> {
    return this.track(operation, documentIds, fn, (result) => [result.execution]);
  }

  /** Records every model call made by `fn`; on failure records one failed execution for `operation`. */
  private async track<R>(
    operation: AiOperation,
    documentIds: string[],
    fn: () => Promise<R>,
    executionsOf: (result: R) => AiExecutionMetadata[],
  ): Promise<R> {
    const startedAt = Date.now();
    try {
      const result = await fn();
      for (const execution of executionsOf(result)) {
        await this.executions.create({
          id: execution.executionId,
          documentIds,
          operation: execution.operation,
          provider: execution.provider,
          model: execution.model,
          promptName: execution.promptName,
          promptVersion: execution.promptVersion,
          status: 'succeeded',
          durationMs: execution.durationMs,
          attempts: execution.attempts,
          usage: execution.usage,
          createdAt: execution.createdAt,
        });
        logger.info('ai_execution_succeeded', {
          executionId: execution.executionId,
          operation: execution.operation,
          provider: execution.provider,
          model: execution.model,
          durationMs: execution.durationMs,
        });
      }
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
