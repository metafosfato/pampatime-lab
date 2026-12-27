import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LoginRateLimiter } from '../src/server/rate-limit.js';

test('login rate limiter blocks after max failures and computes retry-after accurately', () => {
  let clock = 10_000;
  const limiter = new LoginRateLimiter({ maxFailures: 3, windowMs: 60_000, now: () => clock });

  assert.deepEqual(limiter.check('127.0.0.1'), { allowed: true });
  limiter.recordFailure('127.0.0.1');
  clock += 5_000;
  limiter.recordFailure('127.0.0.1');
  clock += 5_000;
  limiter.recordFailure('127.0.0.1');

  const blocked = limiter.check('127.0.0.1');
  assert.equal(blocked.allowed, false);
  if (!blocked.allowed) assert.equal(blocked.retryAfterSeconds, 50);

  // Advances just past the first failure's sliding window
  clock += 50_000;
  assert.deepEqual(limiter.check('127.0.0.1'), { allowed: true });
});

test('login rate limiter resets on success, isolates clients, and bounds tracked keys', () => {
  let clock = 1_000;
  const limiter = new LoginRateLimiter({ maxFailures: 2, windowMs: 30_000, maxTrackedKeys: 2, now: () => clock });

  limiter.recordFailure('client-a');
  limiter.recordFailure('client-a');
  assert.equal(limiter.check('client-a').allowed, false);
  assert.equal(limiter.check('client-b').allowed, true);

  limiter.reset('client-a');
  assert.equal(limiter.check('client-a').allowed, true);

  // Fill beyond maxTrackedKeys to ensure oldest client key is evicted safely
  limiter.recordFailure('client-1');
  limiter.recordFailure('client-1');
  limiter.recordFailure('client-2');
  limiter.recordFailure('client-3');
  assert.equal(limiter.check('client-1').allowed, true);
});
