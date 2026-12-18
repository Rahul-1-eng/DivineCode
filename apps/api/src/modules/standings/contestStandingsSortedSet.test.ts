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

import {updateRankIndex} from './contestStandingsSortedSet';
it('updates only the changed ranks and rebuilds an evicted index',async()=>{
  const redis={eval:jest.fn().mockResolvedValueOnce(1).mockResolvedValue(0),zrange:jest.fn()};
  const previous=new Map([['red',1],['blue',2],['green',3]]);
  const rows=[{participantId:'blue',rank:1},{participantId:'red',rank:2},{participantId:'green',rank:3}];
  expect(await updateRankIndex(redis,'round',rows,previous)).toBe('incremental');
  expect(redis.eval.mock.calls[0]).not.toContain('green');
  expect(await updateRankIndex(redis,'round',rows,previous)).toBe('rebuilt');
  expect(redis.eval.mock.calls[2]).toContain('green');
});
it('falls back to the authoritative ranks when Redis returns stale order',async()=>{
  const redis={eval:jest.fn(),zrange:jest.fn().mockResolvedValue(['red','blue'])};
  const rows=[{participantId:'blue',rank:1},{participantId:'red',rank:2}];
  await expect(orderContestStandingsFromSortedSet(redis,'test',rows)).resolves.toEqual(rows);
});
