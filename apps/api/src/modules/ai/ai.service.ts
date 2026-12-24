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
import type { AiExecutionMetadata, AiOperation, NormalizedDocument } from 'shared-types';
import { apiConfig } from '../../config';
import { HttpError } from '../../core/http-error';
import { logger } from '../../core/logger';
import type { AiExecutionRepository } from './ai-execution.repository';
import type { AiQuota } from './ai-quota';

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
    maxOutputTokens: apiConfig.aiMaxOutputTokens,
  });
}

export class AiService {
  constructor(
    private readonly executions: AiExecutionRepository,
    private readonly engine: AiEngine = createConfiguredAiEngine(),
    private readonly quota?: AiQuota,
  ) {}

  get info(): { provider: string; model: string } {
    return {
      provider: this.engine.providerName,
      model: this.engine.modelName,
    };
  }

  /** Custom fields by prompt: interpret the prompt, then answer from the raw extracted JSON. */
  async promptFields(doc: NormalizedDocument, prompt: string, orgId?: string): Promise<PromptFieldsResult> {
    await this.quota?.consume(orgId, 2);
    return this.track('field_interpret', [doc.id], () => this.engine.extractPromptFields(doc, prompt), (r) => r.executions);
  }

  /** AI audit: plan a checklist from the instructions, then evaluate it against the raw extracted JSON. */
  async aiAudit(doc: NormalizedDocument, instructions: string, orgId?: string): Promise<AiAuditResult> {
    await this.quota?.consume(orgId, 2);
    return this.track('audit_plan', [doc.id], () => this.engine.runAudit(doc, instructions), (r) => r.executions);
  }

  /** Document-aware placeholders and suggestions for the Custom fields and AI audit tabs. */
  async suggest(doc: NormalizedDocument, orgId?: string): Promise<DocumentSuggestionsResult> {
    await this.quota?.consume(orgId, 1);
    return this.track('suggest', [doc.id], () => this.engine.suggestForDocument(doc), (r) => [r.execution]);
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

      logger.error('ai_execution_failed', {
        operation,
        documentIds,
        code,
        message,
        details: error instanceof AiEngineError ? error.details : undefined,
      });
      if (error instanceof HttpError) throw error;
      // Provider messages and validation issues stay in the server log; clients get the code only.
      throw new HttpError(502, code, 'The AI provider could not complete this request. Try again shortly.');
    }
  }
}
