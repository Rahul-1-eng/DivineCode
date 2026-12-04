import { createHash } from 'crypto';

const RELEASE_IF_OWNER = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
  end
  return 0
`;

interface InterviewTurnLockRedis {
  set(key: string, value: string, px: 'PX', ttlMilliseconds: number, nx: 'NX'): Promise<string | null>;
  eval(script: string, keyCount: number, ...args: string[]): Promise<unknown>;
}

function lockKey(userId: string, roundId: string, requestId: string) {
  const digest = createHash('sha256')
    .update(`${userId}:${roundId}:${requestId}`)
    .digest('hex');
  return `interview-turn-idempotency:v1:${digest}`;
}

export async function acquireInterviewTurnLock(
  redis: InterviewTurnLockRedis,
  userId: string,
  roundId: string,
  requestId: string,
  token: string,
  ttlMilliseconds = 5 * 60 * 1000
): Promise<boolean> {
  if (!Number.isInteger(ttlMilliseconds) || ttlMilliseconds < 1) {
    throw new Error('Interview turn lock TTL must be a positive integer');
  }
  const result = await redis.set(
    lockKey(userId, roundId, requestId),
    token,
    'PX',
    ttlMilliseconds,
    'NX'
  );
  if (result === 'OK') return true;
  if (result === null) return false;
  throw new Error('Redis returned an invalid interview turn lock result');
}

export async function releaseInterviewTurnLock(
  redis: InterviewTurnLockRedis,
  userId: string,
  roundId: string,
  requestId: string,
  token: string
): Promise<void> {
  const result = Number(await redis.eval(
    RELEASE_IF_OWNER,
    1,
    lockKey(userId, roundId, requestId),
    token
  ));
  if (result !== 0 && result !== 1) {
    throw new Error('Redis returned an invalid interview turn lock release result');
  }
}
