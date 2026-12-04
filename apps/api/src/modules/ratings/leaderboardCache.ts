import { GLOBAL_LEADERBOARD_INDEX_KEY } from './leaderboardSortedSet';

const CACHE_KEYS = ['divinecode:leaderboard:global:v1', 'divinecode:leaderboard:top:v1'];
const CACHE_TTL_SECONDS = 30;

export interface LeaderboardCacheClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode: 'EX', ttlSeconds: number): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
}

export async function readLeaderboardCache<T>(redis: LeaderboardCacheClient, key: string): Promise<T | null> {
  const cached = await redis.get(key);
  if (!cached) return null;
  return JSON.parse(cached) as T;
}

export async function writeLeaderboardCache(
  redis: LeaderboardCacheClient,
  key: string,
  value: unknown
): Promise<void> {
  await redis.set(key, JSON.stringify(value), 'EX', CACHE_TTL_SECONDS);
}

export async function invalidateLeaderboardCache(redis: LeaderboardCacheClient): Promise<void> {
  await redis.del(...CACHE_KEYS, GLOBAL_LEADERBOARD_INDEX_KEY);
}

export const LEADERBOARD_CACHE_KEYS = {
  global: CACHE_KEYS[0],
  top: CACHE_KEYS[1],
  sortedSet: GLOBAL_LEADERBOARD_INDEX_KEY
} as const;
