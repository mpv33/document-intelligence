/** Error thrown for any non-2xx API response or network failure. */
export class DocumentIntelligenceError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'DocumentIntelligenceError';
  }

  /** True for 429 and 5xx. Safe to retry GET requests; other methods only retry 429. */
  get retryable(): boolean {
    return this.status === 429 || this.status >= 500 || this.status === 0;
  }
}
