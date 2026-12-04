import {
  invalidateLeaderboardCache,
  LEADERBOARD_CACHE_KEYS,
  readLeaderboardCache,
  writeLeaderboardCache
} from './leaderboardCache';

describe('leaderboard cache', () => {
  it('reads serialized leaderboard values', async () => {
    const redis = { get: jest.fn().mockResolvedValue('[{"id":"u1"}]') } as any;
    await expect(readLeaderboardCache(redis, LEADERBOARD_CACHE_KEYS.top)).resolves.toEqual([{ id: 'u1' }]);
  });

  it('stores values with a bounded TTL', async () => {
    const redis = { set: jest.fn().mockResolvedValue('OK') } as any;
    await writeLeaderboardCache(redis, LEADERBOARD_CACHE_KEYS.top, [{ id: 'u1' }]);
    expect(redis.set).toHaveBeenCalledWith(
      LEADERBOARD_CACHE_KEYS.top,
      '[{"id":"u1"}]',
      'EX',
      30
    );
  });

  it('invalidates page, homepage, and sorted-set leaderboard snapshots together', async () => {
    const redis = { del: jest.fn().mockResolvedValue(2) } as any;
    await invalidateLeaderboardCache(redis);
    expect(redis.del).toHaveBeenCalledWith(
      LEADERBOARD_CACHE_KEYS.global,
      LEADERBOARD_CACHE_KEYS.top,
      LEADERBOARD_CACHE_KEYS.sortedSet
    );
  });
});
