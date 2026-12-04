import {
  invalidatePublicProfileCache,
  publicProfileCacheKey,
  readPublicProfileCache,
  writePublicProfileCache
} from './publicProfileCache';

describe('public profile cache', () => {
  it('uses a normalized, namespaced key', () => {
    expect(publicProfileCacheKey('  Example_User ')).toBe('divinecode:public-profile:v1:example_user');
    expect(publicProfileCacheKey('a/b')).toBe('divinecode:public-profile:v1:a%2Fb');
  });

  it('reads and writes cached profile payloads with a short TTL', async () => {
    const redis = {
      get: jest.fn().mockResolvedValue(JSON.stringify({ username: 'coder' })),
      set: jest.fn().mockResolvedValue('OK'),
      del: jest.fn().mockResolvedValue(1)
    };

    await expect(readPublicProfileCache(redis, 'Coder')).resolves.toEqual({ username: 'coder' });
    await writePublicProfileCache(redis, 'Coder', { username: 'coder' });

    expect(redis.get).toHaveBeenCalledWith('divinecode:public-profile:v1:coder');
    expect(redis.set).toHaveBeenCalledWith(
      'divinecode:public-profile:v1:coder',
      JSON.stringify({ username: 'coder' }),
      'EX',
      30
    );
  });

  it('returns a miss for absent data and invalidates one normalized profile key', async () => {
    const redis = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn(),
      del: jest.fn().mockResolvedValue(1)
    };

    await expect(readPublicProfileCache(redis, 'Coder')).resolves.toBeNull();
    await invalidatePublicProfileCache(redis, ' CODER ');
    expect(redis.del).toHaveBeenCalledWith('divinecode:public-profile:v1:coder');
  });
});
