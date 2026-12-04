import {
  GLOBAL_LEADERBOARD_INDEX_KEY,
  readGlobalLeaderboardIndexPage,
  replaceGlobalLeaderboardIndex
} from './leaderboardSortedSet';

describe('global leaderboard sorted-set index', () => {
  it('atomically stores rating-descending scores with bounded expiry', async () => {
    const redis = { eval: jest.fn().mockResolvedValue(2) };
    await replaceGlobalLeaderboardIndex(redis as any, [
      { id: 'user-a', rating: 1800 },
      { id: 'user-b', rating: 1200 }
    ]);

    expect(redis.eval).toHaveBeenCalledWith(
      expect.stringContaining("redis.call('ZADD'"),
      1,
      GLOBAL_LEADERBOARD_INDEX_KEY,
      '30',
      'user-a',
      '-1800',
      'user-b',
      '-1200'
    );
  });

  it('rejects invalid rows instead of creating a malformed index', async () => {
    const redis = { eval: jest.fn() };
    await expect(replaceGlobalLeaderboardIndex(redis as any, [{ id: '', rating: 10 }]))
      .rejects.toThrow('Global leaderboard index rows require an ID and finite rating.');
    expect(redis.eval).not.toHaveBeenCalled();
  });

  it('reads stable rank pages and reports the final row as the continuation cursor', async () => {
    const redis = {
      zcard: jest.fn().mockResolvedValue(4),
      zrange: jest.fn().mockImplementation((_key, start, stop) =>
        ['u1', 'u2', 'u3', 'u4'].slice(start, stop + 1)
      ),
      zrank: jest.fn().mockResolvedValue(0)
    };
    await expect(readGlobalLeaderboardIndexPage(redis as any, 'u1', 2)).resolves.toEqual({
      ids: ['u2', 'u3'],
      nextCursor: 'u3',
      invalidCursor: false
    });
    expect(redis.zrange).toHaveBeenCalledWith(GLOBAL_LEADERBOARD_INDEX_KEY, 1, 3);
  });

  it('rejects cursors that are absent from the current sorted-set snapshot', async () => {
    const redis = {
      zcard: jest.fn().mockResolvedValue(10),
      zrank: jest.fn().mockResolvedValue(null),
      zrange: jest.fn()
    };
    await expect(readGlobalLeaderboardIndexPage(redis as any, 'deleted-user', 20)).resolves.toEqual({
      ids: [],
      nextCursor: null,
      invalidCursor: true
    });
    expect(redis.zrange).not.toHaveBeenCalled();
  });
});
