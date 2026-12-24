import type { AiExecutionRecord } from 'shared-types';

export interface AiExecutionRepository {
  create(record: AiExecutionRecord): Promise<AiExecutionRecord>;
}
