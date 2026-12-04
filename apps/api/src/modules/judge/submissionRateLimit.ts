export class SubmissionRateLimitError extends Error {
  constructor() {
    super('Submission rate limit exceeded. Please wait before submitting again.');
    this.name = 'SubmissionRateLimitError';
  }
}

interface RedisRateLimitClient {
  eval(script: string, keyCount: number, ...args: string[]): Promise<unknown>;
}

const INCREMENT_WITH_FIXED_WINDOW = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
  end
  return count
`;

export async function consumeSubmissionQuota(
  redis: RedisRateLimitClient,
  userId: string,
  limit: number,
  windowSeconds = 60
) {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('Submission rate limit must be a positive integer');
  if (!Number.isInteger(windowSeconds) || windowSeconds < 1) throw new Error('Submission rate limit window must be a positive integer');

  const key = `submission-rate-limit:${userId}`;
  const count = Number(await redis.eval(INCREMENT_WITH_FIXED_WINDOW, 1, key, String(windowSeconds)));
  if (!Number.isFinite(count)) throw new Error('Redis returned an invalid submission rate limit count');
  if (count > limit) throw new SubmissionRateLimitError();
  return { count, remaining: limit - count };
}
