interface BucketRecord {
  attempts: number;
  windowStart: number;
  lockedUntil: number;
}

const buckets = new Map<string, BucketRecord>();

// Periodic cleanup of stale rate-limit records
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of buckets.entries()) {
    if (entry.lockedUntil < now && now - entry.windowStart > 60 * 60 * 1000) {
      buckets.delete(key);
    }
  }
}, 5 * 60 * 1000);
cleanupTimer.unref?.();

export interface RateCheckResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkSlidingLimit(
  key: string,
  maxAttempts: number,
  windowMs: number
): RateCheckResult {
  const now = Date.now();
  const entry = buckets.get(key);

  if (!entry) {
    return { allowed: true, remaining: maxAttempts, retryAfterSeconds: 0 };
  }

  if (entry.lockedUntil > now) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil((entry.lockedUntil - now) / 1000),
    };
  }

  if (now - entry.windowStart > windowMs) {
    buckets.delete(key);
    return { allowed: true, remaining: maxAttempts, retryAfterSeconds: 0 };
  }

  if (entry.attempts >= maxAttempts) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.windowStart + windowMs - now) / 1000)),
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - entry.attempts),
    retryAfterSeconds: 0,
  };
}

export function recordAttemptFailure(
  key: string,
  maxAttempts: number,
  windowMs: number,
  lockoutMs: number
): { locked: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  let entry = buckets.get(key);

  if (!entry || (now - entry.windowStart > windowMs && entry.lockedUntil <= now)) {
    entry = { attempts: 0, windowStart: now, lockedUntil: 0 };
  }

  entry.attempts += 1;
  if (entry.attempts >= maxAttempts) {
    entry.lockedUntil = now + lockoutMs;
  }

  buckets.set(key, entry);

  const locked = entry.lockedUntil > now;
  return {
    locked,
    remaining: Math.max(0, maxAttempts - entry.attempts),
    retryAfterSeconds: locked ? Math.ceil((entry.lockedUntil - now) / 1000) : 0,
  };
}

export function consumeAttemptSlot(key: string, windowMs: number): void {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || now - entry.windowStart > windowMs) {
    buckets.set(key, { attempts: 1, windowStart: now, lockedUntil: 0 });
    return;
  }
  entry.attempts += 1;
  buckets.set(key, entry);
}

export function clearAttemptFailures(key: string): void {
  buckets.delete(key);
}
