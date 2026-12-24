import { randomUUID } from 'node:crypto';
import { describePromptVersions } from 'ai-engine';
import type { DocumentSuggestions, FieldReviewStatus, FieldRun, PromptFieldValue } from 'shared-types';
import { notFound } from '../../core/http-error';
import type { Caller } from '../../core/tenancy';
import type { AiService } from '../ai/ai.service';
import type { DocumentsService } from '../documents/documents.service';
import { requireExtractedDocument } from '../documents/require-document';
import type { FieldRunRepository } from './field-run.repository';

const MAX_CACHED_SUGGESTIONS = 500;

export class FieldsService {
  private readonly suggestionCache = new Map<string, DocumentSuggestions>();

  constructor(
    private readonly documents: DocumentsService,
    private readonly ai: AiService,
    private readonly runs: FieldRunRepository,
  ) {}

  async run(documentId: string, prompt: string, caller: Caller): Promise<FieldRun> {
    const { record, result } = await requireExtractedDocument(this.documents, documentId, caller.orgId);
    const startedAt = Date.now();
    const output = await this.ai.promptFields(result, prompt, caller.orgId);
    const last = output.executions.at(-1);

    return this.runs.create({
      id: `fld_${randomUUID()}`,
      documentId: record.id,
      orgId: record.orgId,
      createdBy: caller.userId,
      prompt,
      fields: output.fields,
      values: output.values,
      provider: last?.provider ?? this.ai.info.provider,
      model: last?.model ?? this.ai.info.model,
      promptVersion: describePromptVersions(output.executions),
      contextTrimmed: output.contextTrimmed,
      durationMs: Date.now() - startedAt,
      createdAt: new Date(startedAt).toISOString(),
    });
  }

  async list(documentId: string, caller: Caller, limit = 20): Promise<FieldRun[]> {
    const record = await this.documents.get(documentId, caller.orgId);
    if (!record) throw notFound();
    return this.runs.listForDocument(record.id, limit);
  }

  async reviewValue(
    documentId: string,
    runId: string,
    fieldName: string,
    input: { status: FieldReviewStatus; editedValue?: PromptFieldValue['value']; note?: string },
    caller: Caller,
  ): Promise<FieldRun> {
    const record = await this.documents.get(documentId, caller.orgId);
    if (!record) throw notFound();

    const run = await this.runs.get(runId);
    if (!run || run.documentId !== record.id) throw notFound('Field run not found.');

    if (!run.fields.some((f) => f.name === fieldName)) {
      throw notFound(`Field "${fieldName}" not found in run.`);
    }
    const existing = Object.hasOwn(run.values, fieldName) ? run.values[fieldName] : undefined;

    const base: PromptFieldValue = existing ?? { value: null, evidenceIds: [] };
    const updated: PromptFieldValue = {
      ...base,
      ...(input.status === 'edited' && input.editedValue !== undefined ? { value: input.editedValue } : {}),
      review: {
        status: input.status,
        ...(input.status === 'edited' && input.editedValue !== undefined ? { editedValue: input.editedValue } : {}),
        ...(caller.userId ? { reviewedBy: caller.userId } : {}),
        ...(input.note ? { note: input.note } : {}),
        reviewedAt: new Date().toISOString(),
      },
    };

    const nextRun: FieldRun = {
      ...run,
      values: { ...run.values, [fieldName]: updated },
    };
    return this.runs.update(nextRun);
  }

  async suggest(documentId: string, caller: Caller): Promise<DocumentSuggestions> {
    const { record, result } = await requireExtractedDocument(this.documents, documentId, caller.orgId);
    const cacheKey = `${record.id}:${record.updatedAt}`;
    const cached = this.suggestionCache.get(cacheKey);
    if (cached) {
      this.suggestionCache.delete(cacheKey);
      this.suggestionCache.set(cacheKey, cached);
      return cached;
    }

    const output = await this.ai.suggest(result, caller.orgId);
    const suggestions: DocumentSuggestions = {
      documentId: record.id,
      documentType: output.documentType,
      fieldsPlaceholder: output.fieldsPlaceholder,
      fieldsSuggestions: output.fieldsSuggestions,
      auditPlaceholder: output.auditPlaceholder,
      auditSuggestions: output.auditSuggestions,
      provider: output.execution.provider,
      model: output.execution.model,
      generatedAt: output.execution.createdAt,
    };
    this.suggestionCache.set(cacheKey, suggestions);
    if (this.suggestionCache.size > MAX_CACHED_SUGGESTIONS) {
      const oldest = this.suggestionCache.keys().next().value;
      if (oldest !== undefined) this.suggestionCache.delete(oldest);
    }
    return suggestions;
  }
}
