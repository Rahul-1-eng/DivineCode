export class InterviewTurnRateLimitError extends Error {
  constructor() {
    super('Interview turn rate limit exceeded. Please wait before sending another answer.');
    this.name = 'InterviewTurnRateLimitError';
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

export async function consumeInterviewTurnQuota(
  redis: RedisRateLimitClient,
  userId: string,
  limit: number,
  windowSeconds = 60
) {
  if (!userId.trim()) throw new Error('Interview rate limit requires an authenticated user');
  if (!Number.isInteger(limit) || limit < 1) throw new Error('Interview turn rate limit must be a positive integer');
  if (!Number.isInteger(windowSeconds) || windowSeconds < 1) throw new Error('Interview turn rate limit window must be a positive integer');

  const key = `interview-turn-rate-limit:${userId}`;
  const count = Number(await redis.eval(INCREMENT_WITH_FIXED_WINDOW, 1, key, String(windowSeconds)));
  if (!Number.isFinite(count)) throw new Error('Redis returned an invalid interview turn rate limit count');
  if (count > limit) throw new InterviewTurnRateLimitError();
  return { count, remaining: limit - count };
}
