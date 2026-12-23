import type { OriginalFileStorage, StoredOriginal } from '../../apps/api/src/modules/documents/file.storage';

/** Test double for GridFS-backed original storage. */
export class InMemoryFileStorage implements OriginalFileStorage {
  readonly objects = new Map<string, StoredOriginal>();

  async put(id: string, file: StoredOriginal): Promise<void> {
    this.objects.set(id, { ...file });
  }

  async get(id: string): Promise<StoredOriginal | undefined> {
    return this.objects.get(id);
  }

  async delete(id: string): Promise<void> {
    this.objects.delete(id);
  }
}
