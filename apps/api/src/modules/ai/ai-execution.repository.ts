import type { AiExecutionRecord, AiOperation } from 'shared-types';

export interface AiExecutionQuery {
  documentId?: string;
  operation?: AiOperation;
  limit: number;
  offset: number;
}

export interface AiExecutionRepository {
  create(record: AiExecutionRecord): Promise<AiExecutionRecord>;
  list(query: AiExecutionQuery): Promise<{ items: AiExecutionRecord[]; total: number }>;
}
