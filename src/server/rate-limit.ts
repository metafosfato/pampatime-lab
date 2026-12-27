export type LoginRateLimitOptions = {
  maxFailures?: number;
  windowMs?: number;
  maxTrackedKeys?: number;
  now?: () => number;
};

export type RateLimitDecision =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

export class LoginRateLimiter {
  private readonly maxFailures: number;
  private readonly windowMs: number;
  private readonly maxTrackedKeys: number;
  private readonly now: () => number;
  private readonly failures = new Map<string, number[]>();

  constructor(options: LoginRateLimitOptions = {}) {
    this.maxFailures = options.maxFailures ?? 5;
    this.windowMs = options.windowMs ?? 60_000;
    this.maxTrackedKeys = options.maxTrackedKeys ?? 1024;
    this.now = options.now ?? (() => Date.now());
  }

  private prune(key: string, currentTime: number): number[] {
    const cutoff = currentTime - this.windowMs;
    const recent = (this.failures.get(key) ?? []).filter(timestamp => timestamp > cutoff);
    if (recent.length) this.failures.set(key, recent);
    else this.failures.delete(key);
    return recent;
  }

  check(key: string): RateLimitDecision {
    const currentTime = this.now();
    const recent = this.prune(key, currentTime);
    if (recent.length < this.maxFailures) return { allowed: true };
    const retryAfterMs = recent[0] + this.windowMs - currentTime;
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
  }

  recordFailure(key: string): void {
    const currentTime = this.now();
    const recent = this.prune(key, currentTime);
    if (!this.failures.has(key) && this.failures.size >= this.maxTrackedKeys) {
      const oldestKey = this.failures.keys().next().value;
      if (oldestKey !== undefined) this.failures.delete(oldestKey);
    }
    recent.push(currentTime);
    this.failures.set(key, recent);
  }

  reset(key: string): void {
    this.failures.delete(key);
  }
}
