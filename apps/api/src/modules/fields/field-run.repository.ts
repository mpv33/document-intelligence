import type { FieldRun } from 'shared-types';

export interface FieldRunRepository {
  create(run: FieldRun): Promise<FieldRun>;
  get(id: string): Promise<FieldRun | undefined>;
  update(run: FieldRun): Promise<FieldRun>;
  /** Newest first. */
  listForDocument(documentId: string, limit: number): Promise<FieldRun[]>;
}
