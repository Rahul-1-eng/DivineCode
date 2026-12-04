import {
  contestStandingsSortedSetKey,
  orderContestStandingsFromSortedSet,
  writeContestStandingsSortedSet
} from './contestStandingsSortedSet';

describe('contest standings sorted-set index', () => {
  it('replaces the full sorted set atomically and applies a bounded TTL', async () => {
    const redis = { eval: jest.fn().mockResolvedValue(2), zrange: jest.fn() };
    await writeContestStandingsSortedSet(redis, 'contest-1', [
      { participantId: 'p-2', rank: 2 },
      { participantId: 'p-1', rank: 1 }
    ]);

    expect(redis.eval).toHaveBeenCalledWith(
      expect.stringContaining("redis.call('DEL', KEYS[1])"),
      1,
      contestStandingsSortedSetKey('contest-1'),
      '3600',
      'p-2', '2',
      'p-1', '1'
    );
  });

  it('orders database rows by the live rank index and falls back on incomplete indexes', async () => {
    const rows = [{ participantId: 'p-1', score: 10 }, { participantId: 'p-2', score: 20 }];
    const redis = { eval: jest.fn(), zrange: jest.fn().mockResolvedValue(['p-2', 'p-1']) };
    await expect(orderContestStandingsFromSortedSet(redis, 'contest-1', rows))
      .resolves.toEqual([rows[1], rows[0]]);
    redis.zrange.mockResolvedValue(['p-2']);
    await expect(orderContestStandingsFromSortedSet(redis, 'contest-1', rows)).resolves.toBe(rows);
  });

  it('rejects invalid rows rather than writing corrupt scores', async () => {
    const redis = { eval: jest.fn(), zrange: jest.fn() };
    await expect(writeContestStandingsSortedSet(redis, 'contest-1', [
      { participantId: 'p-1', rank: 0 }
    ])).rejects.toThrow('positive integer ranks');
    expect(redis.eval).not.toHaveBeenCalled();
  });
});
