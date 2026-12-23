import {
  invalidateCommunityProblemCache,
  readCommunityProblemCache,
  writeCommunityProblemCache
} from './communityProblemCache';

describe('community problem cache', () => {
  it('reads serialized problem lists', async () => {
    const redis = { get: jest.fn().mockResolvedValue('[{"id":"problem-1"}]') } as any;
    await expect(readCommunityProblemCache(redis)).resolves.toEqual([{ id: 'problem-1' }]);
    expect(redis.get).toHaveBeenCalledWith('divinecode:community-problems:v2');
  });

  it('writes with a one-minute TTL and supports invalidation', async () => {
    const redis = {
      set: jest.fn().mockResolvedValue('OK'),
      del: jest.fn().mockResolvedValue(1)
    } as any;
    const rows = [{ id: 'problem-1' }];
    await writeCommunityProblemCache(redis, rows);
    expect(redis.set).toHaveBeenCalledWith(
      'divinecode:community-problems:v2',
      JSON.stringify(rows),
      'EX',
      60
    );
    await invalidateCommunityProblemCache(redis);
    expect(redis.del).toHaveBeenCalledWith('divinecode:community-problems:v2');
  });
});
