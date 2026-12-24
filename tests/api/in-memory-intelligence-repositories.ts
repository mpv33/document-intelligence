import type { AiAuditRun, AiExecutionRecord, FieldRun, SavedPrompt } from 'shared-types';
import type { AiExecutionRepository } from '../../apps/api/src/modules/ai/ai-execution.repository';
import type { AiQuotaRepository } from '../../apps/api/src/modules/ai/ai-quota.repository';
import type { AiAuditRunRepository } from '../../apps/api/src/modules/ai-audits/ai-audit.repository';
import type { FieldRunRepository } from '../../apps/api/src/modules/fields/field-run.repository';
import type { SavedPromptRepository } from '../../apps/api/src/modules/saved-prompts/saved-prompt.repository';

const newestFirst = <T extends { createdAt: string }>(a: T, b: T) => b.createdAt.localeCompare(a.createdAt);

export class InMemoryFieldRunRepository implements FieldRunRepository {
  readonly runs: FieldRun[] = [];

  async create(run: FieldRun): Promise<FieldRun> {
    this.runs.push(structuredClone(run));
    return run;
  }

  async get(id: string): Promise<FieldRun | undefined> {
    const run = this.runs.find((item) => item.id === id);
    return run ? structuredClone(run) : undefined;
  }

  async update(run: FieldRun): Promise<FieldRun> {
    const index = this.runs.findIndex((item) => item.id === run.id);
    if (index >= 0) this.runs[index] = structuredClone(run);
    else this.runs.push(structuredClone(run));
    return run;
  }

  async listForDocument(documentId: string, limit: number): Promise<FieldRun[]> {
    return this.runs.filter((run) => run.documentId === documentId).sort(newestFirst).slice(0, limit).map((run) => structuredClone(run));
  }
}

export class InMemoryAiAuditRunRepository implements AiAuditRunRepository {
  readonly runs = new Map<string, AiAuditRun>();

  async create(run: AiAuditRun): Promise<AiAuditRun> {
    this.runs.set(run.id, structuredClone(run));
    return run;
  }

  async get(id: string): Promise<AiAuditRun | undefined> {
    const run = this.runs.get(id);
    return run ? structuredClone(run) : undefined;
  }

  async update(run: AiAuditRun): Promise<AiAuditRun> {
    this.runs.set(run.id, structuredClone(run));
    return run;
  }

  async listForDocument(documentId: string, limit: number): Promise<AiAuditRun[]> {
    return [...this.runs.values()].filter((run) => run.documentId === documentId).sort(newestFirst).slice(0, limit).map((run) => structuredClone(run));
  }
}

export class InMemorySavedPromptRepository implements SavedPromptRepository {
  readonly prompts = new Map<string, SavedPrompt>();

  async create(prompt: SavedPrompt): Promise<SavedPrompt> {
    this.prompts.set(prompt.id, { ...prompt });
    return prompt;
  }

  async list(orgId: string | undefined, kind?: SavedPrompt['kind']): Promise<SavedPrompt[]> {
    return [...this.prompts.values()]
      .filter((prompt) => prompt.orgId === orgId && (!kind || prompt.kind === kind))
      .sort(newestFirst);
  }

  async get(id: string): Promise<SavedPrompt | undefined> {
    return this.prompts.get(id);
  }

  async delete(id: string): Promise<boolean> {
    return this.prompts.delete(id);
  }
}

export class InMemoryAiExecutions implements AiExecutionRepository {
  readonly records: AiExecutionRecord[] = [];

  async create(record: AiExecutionRecord): Promise<AiExecutionRecord> {
    this.records.unshift(record);
    return record;
  }
}

export class InMemoryAiQuotaRepository implements AiQuotaRepository {
  readonly counts = new Map<string, number>();

  async tryConsume(orgId: string, day: string, cost: number, limit: number): Promise<number | null> {
    const key = `${orgId}:${day}`;
    const next = (this.counts.get(key) ?? 0) + cost;
    if (next > limit) return null;
    this.counts.set(key, next);
    return next;
  }
}
