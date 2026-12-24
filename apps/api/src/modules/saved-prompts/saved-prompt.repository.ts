import type { SavedPrompt } from 'shared-types';

export interface SavedPromptRepository {
  create(prompt: SavedPrompt): Promise<SavedPrompt>;
  /** Prompts for one organization (or the unscoped workspace when orgId is undefined), newest first. */
  list(orgId: string | undefined, kind?: SavedPrompt['kind']): Promise<SavedPrompt[]>;
  get(id: string): Promise<SavedPrompt | undefined>;
  delete(id: string): Promise<boolean>;
}
