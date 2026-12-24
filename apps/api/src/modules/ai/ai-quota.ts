import { HttpError } from '../../core/http-error';
import type { AiQuotaRepository } from './ai-quota.repository';

/** Daily per-organization budget of model calls, counted before the calls are made. */
export class AiQuota {
  constructor(
    private readonly repo: AiQuotaRepository,
    private readonly dailyLimit: number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Charges `cost` model calls to `orgId`. Unscoped callers (the platform super admin) are not limited. */
  async consume(orgId: string | undefined, cost: number): Promise<void> {
    if (!orgId || this.dailyLimit <= 0) return;
    const now = this.now();
    const day = now.toISOString().slice(0, 10);
    const used = await this.repo.tryConsume(orgId, day, cost, this.dailyLimit);
    if (used !== null) return;

    const resetsAt = new Date(Date.parse(`${day}T00:00:00.000Z`) + 86_400_000).toISOString();
    throw new HttpError(
      429,
      'AI_QUOTA_EXCEEDED',
      `Your organization has used its ${this.dailyLimit} AI calls for today. The quota resets at 00:00 UTC.`,
      { limit: this.dailyLimit, resetsAt },
    );
  }
}
