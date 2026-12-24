import { randomUUID } from 'node:crypto';
import type {
  AiAuditCheck,
  AiAuditFinding,
  AiAuditOutcome,
  AiExecutionMetadata,
  AiOperation,
  PromptField,
  PromptFieldValue,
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
  buildAuditEvaluatePrompt,
  buildAuditPlanPrompt,
  buildClassifyPrompt,
  buildComparePrompt,
  buildExtractPrompt,
  buildFieldAnswerPrompt,
  buildFieldInterpretPrompt,
  buildQaPrompt,
  buildSuggestPrompt,
  buildSummarizePrompt,
} from './prompts';
import { AiProviderError, type AiProvider } from './providers/types';
import { deriveAiAuditOutcome, evaluateComparison } from './ai-audit';
import { coerceFieldValue, normalizePromptFields, toFieldName } from './prompt-fields';
import { formatRawContext } from './raw-context';
import {
  analysisOutputSchema,
  auditEvaluateOutputSchema,
  auditPlanOutputSchema,
  fieldAnswerOutputSchema,
  fieldInterpretOutputSchema,
  classificationOutputSchema,
  comparisonOutputSchema,
  extractionOutputSchema,
  qaOutputSchema,
  suggestionsOutputSchema,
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

function groundFieldValues(
  fields: PromptField[],
  raw: Record<string, { value?: unknown; confidence?: number; evidenceIds: string[]; reason?: string }>,
  allowed: Set<string>,
): Record<string, PromptFieldValue> {
  const values: Record<string, PromptFieldValue> = {};
  for (const field of fields) {
    const entry = raw[field.name];
    values[field.name] = coerceFieldValue(
      field.type,
      entry ? { ...entry, evidenceIds: filterEvidenceIds(entry.evidenceIds, allowed) } : undefined,
    );
  }
  return values;
}

export interface PromptFieldsResult {
  fields: PromptField[];
  values: Record<string, PromptFieldValue>;
  contextTrimmed: boolean;
  executions: AiExecutionMetadata[];
}

export interface AiAuditResult {
  checks: AiAuditCheck[];
  findings: AiAuditFinding[];
  outcome: AiAuditOutcome;
  summary: string;
  contextTrimmed: boolean;
  executions: AiExecutionMetadata[];
}

export interface DocumentSuggestionsResult {
  documentType: string;
  fieldsPlaceholder: string;
  fieldsSuggestions: string[];
  auditPlaceholder: string;
  auditSuggestions: string[];
  execution: AiExecutionMetadata;
}

/** "name@version" of every prompt used, e.g. for a field or audit run record. */
export function describePromptVersions(executions: AiExecutionMetadata[]): string {
  return executions.map((execution) => `${execution.promptName}@${execution.promptVersion}`).join(' + ');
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

  /** Step 1 of custom fields: turn the plain-language prompt into typed fields. */
  async interpretFields(
    doc: NormalizedDocument,
    prompt: string,
    options: { model?: string } = {},
  ): Promise<AiResult<{ fields: PromptField[] }>> {
    if (!prompt.trim()) throw new AiEngineError('EMPTY_PROMPT', 'Prompt cannot be empty.');
    const { data, execution } = await this.execute(
      'field_interpret',
      buildFieldInterpretPrompt(prompt.trim(), doc),
      fieldInterpretOutputSchema,
      options.model,
    );
    return { data: { fields: normalizePromptFields(data.fields) }, execution };
  }

  /** Step 2 of custom fields: answer each field only from the raw extracted JSON. */
  async answerFields(
    doc: NormalizedDocument,
    fields: PromptField[],
    options: { model?: string; query?: string; maxContextChars?: number } = {},
  ): Promise<AiResult<{ values: Record<string, PromptFieldValue>; contextTrimmed: boolean }>> {
    const query = options.query ?? fields.map((field) => `${field.name} ${field.description}`).join(' ');
    const context = formatRawContext(doc, query, options.maxContextChars);
    const { data, execution } = await this.execute(
      'field_answer',
      buildFieldAnswerPrompt(fields, context.json),
      fieldAnswerOutputSchema,
      options.model,
    );
    return { data: { values: groundFieldValues(fields, data.values, evidenceSet([doc])), contextTrimmed: context.trimmed }, execution };
  }

  async extractPromptFields(
    doc: NormalizedDocument,
    prompt: string,
    options: { model?: string; maxContextChars?: number } = {},
  ): Promise<PromptFieldsResult> {
    const interpreted = await this.interpretFields(doc, prompt, options);
    const answered = await this.answerFields(doc, interpreted.data.fields, { ...options, query: prompt });
    return {
      fields: interpreted.data.fields,
      values: answered.data.values,
      contextTrimmed: answered.data.contextTrimmed,
      executions: [interpreted.execution, answered.execution],
    };
  }

  /**
   * AI audit: the LLM plans a checklist from the instructions, then reads values and
   * judges the non-numeric checks. Arithmetic and date comparisons are computed in code.
   */
  async runAudit(
    doc: NormalizedDocument,
    instructions: string,
    options: { model?: string; maxContextChars?: number } = {},
  ): Promise<AiAuditResult> {
    if (!instructions.trim()) throw new AiEngineError('EMPTY_INSTRUCTIONS', 'Audit instructions cannot be empty.');

    const plan = await this.execute(
      'audit_plan',
      buildAuditPlanPrompt(instructions.trim(), doc),
      auditPlanOutputSchema,
      options.model,
    );

    const fields = normalizePromptFields(
      plan.data.fields.map((field) => ({ ...field, type: field.type === 'date' ? 'date' : 'number' })),
    );
    const fieldNames = new Set(fields.map((field) => field.name));
    const checks: AiAuditCheck[] = plan.data.checks.map((check, idx) => {
      const id = `chk_${idx + 1}`;
      const comparison = check.comparison
        ? {
            ...check.comparison,
            left: check.comparison.left.map(toFieldName),
            right: check.comparison.right.map(toFieldName),
          }
        : undefined;
      const usable =
        check.kind === 'compare' &&
        comparison &&
        [...comparison.left, ...comparison.right].every((name) => fieldNames.has(name)) &&
        (comparison.valueType === 'number' || (comparison.left.length === 1 && comparison.right.length === 1));
      return usable
        ? { id, description: check.description, severity: check.severity, kind: 'compare', comparison }
        : { id, description: check.description, severity: check.severity, kind: 'judgement' };
    });

    const usedFields = fields.filter((field) =>
      checks.some((check) => check.comparison && [...check.comparison.left, ...check.comparison.right].includes(field.name)),
    );
    const judgementChecks = checks
      .filter((check) => check.kind === 'judgement')
      .map((check) => ({ id: check.id, description: check.description }));
    const query = `${instructions} ${usedFields.map((field) => field.description).join(' ')}`;
    const context = formatRawContext(doc, query, options.maxContextChars);

    const evaluation = await this.execute(
      'audit_evaluate',
      buildAuditEvaluatePrompt(judgementChecks, usedFields, context.json),
      auditEvaluateOutputSchema,
      options.model,
    );

    const allowed = evidenceSet([doc]);
    const values = groundFieldValues(usedFields, evaluation.data.values, allowed);
    const results = new Map(evaluation.data.results.map((item) => [item.checkId, item]));

    const findings: AiAuditFinding[] = checks.map((check, idx) => {
      const base = { id: `fnd_${idx + 1}`, checkId: check.id, description: check.description, severity: check.severity };
      if (check.kind === 'compare' && check.comparison) {
        const outcome = evaluateComparison(check.comparison, values);
        return { ...base, ...outcome };
      }
      const judged = results.get(check.id);
      if (!judged) {
        return {
          ...base,
          result: 'not_applicable',
          explanation: 'The model did not return a result for this check.',
          evidenceIds: [],
        };
      }
      return {
        ...base,
        result: judged.result,
        explanation: judged.explanation || 'No explanation returned.',
        evidenceIds: filterEvidenceIds(judged.evidenceIds, allowed),
      };
    });

    return {
      checks,
      findings,
      outcome: deriveAiAuditOutcome(findings),
      summary: evaluation.data.summary.trim(),
      contextTrimmed: context.trimmed,
      executions: [plan.execution, evaluation.execution],
    };
  }

  async suggestForDocument(doc: NormalizedDocument): Promise<DocumentSuggestionsResult> {
    const context = formatRawContext(doc, '');
    const result = await this.execute(
      'suggest',
      buildSuggestPrompt(context.json),
      suggestionsOutputSchema,
    );
    return {
      ...result.data,
      execution: result.execution,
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
