export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Fixed-window counter per identity (API key ID or client IP). Good enough for a single
 * process; a multi-instance deployment should move the counters to Redis.
 */
export class FixedWindowRateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();
  private lastSweep = 0;

  constructor(
    private readonly limit: number,
    private readonly windowMs = 60_000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  hit(identity: string): RateLimitResult {
    const current = this.now();
    this.sweep(current);
    const window = this.windows.get(identity);
    if (!window || current - window.start >= this.windowMs) {
      this.windows.set(identity, { start: current, count: 1 });
      return { allowed: true, limit: this.limit, remaining: this.limit - 1, retryAfterSeconds: 0 };
    }
    window.count += 1;
    const retryAfterSeconds = Math.ceil((window.start + this.windowMs - current) / 1000);
    return {
      allowed: window.count <= this.limit,
      limit: this.limit,
      remaining: Math.max(0, this.limit - window.count),
      retryAfterSeconds,
    };
  }

  private sweep(current: number): void {
    if (current - this.lastSweep < this.windowMs) return;
    this.lastSweep = current;
    for (const [id, w] of this.windows) {
      if (current - w.start >= this.windowMs) this.windows.delete(id);
    }
  }
}
