export interface AiQuotaRepository {
  /**
   * Atomically adds `cost` to the organization's count for `day` unless the total would exceed `limit`.
   * Returns the new count, or `null` when the quota is exhausted.
   */
  tryConsume(orgId: string, day: string, cost: number, limit: number): Promise<number | null>;
}
