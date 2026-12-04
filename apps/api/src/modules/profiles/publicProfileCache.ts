const CACHE_TTL_SECONDS = 30;
const CACHE_KEY_PREFIX = 'divinecode:public-profile:v1:';

export interface PublicProfileCacheClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode: 'EX', ttlSeconds: number): Promise<unknown>;
  del(key: string): Promise<number>;
}

export function publicProfileCacheKey(username: string): string {
  return `${CACHE_KEY_PREFIX}${encodeURIComponent(username.trim().toLowerCase())}`;
}

export async function readPublicProfileCache<T>(
  redis: PublicProfileCacheClient,
  username: string
): Promise<T | null> {
  const cached = await redis.get(publicProfileCacheKey(username));
  return cached ? JSON.parse(cached) as T : null;
}

export async function writePublicProfileCache(
  redis: PublicProfileCacheClient,
  username: string,
  profile: unknown
): Promise<void> {
  await redis.set(
    publicProfileCacheKey(username),
    JSON.stringify(profile),
    'EX',
    CACHE_TTL_SECONDS
  );
}

export async function invalidatePublicProfileCache(
  redis: PublicProfileCacheClient,
  username: string
): Promise<void> {
  await redis.del(publicProfileCacheKey(username));
}
