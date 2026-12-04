const CACHE_KEY = 'divinecode:community-problems:v1';
const CACHE_TTL_SECONDS = 60;

export interface CommunityProblemCacheClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode: 'EX', ttlSeconds: number): Promise<unknown>;
  del(key: string): Promise<number>;
}

export async function readCommunityProblemCache<T>(redis: CommunityProblemCacheClient): Promise<T | null> {
  const cached = await redis.get(CACHE_KEY);
  if (!cached) return null;
  return JSON.parse(cached) as T;
}

export async function writeCommunityProblemCache(
  redis: CommunityProblemCacheClient,
  problems: unknown
): Promise<void> {
  await redis.set(CACHE_KEY, JSON.stringify(problems), 'EX', CACHE_TTL_SECONDS);
}

export async function invalidateCommunityProblemCache(redis: CommunityProblemCacheClient): Promise<void> {
  await redis.del(CACHE_KEY);
}
