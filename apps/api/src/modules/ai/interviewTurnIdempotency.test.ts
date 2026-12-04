import { acquireInterviewTurnLock, releaseInterviewTurnLock } from './interviewTurnIdempotency';

describe('interview turn idempotency lock', () => {
  it('reserves one request and uses a hashed key with an expiry', async () => {
    const redis = {
      set: jest.fn().mockResolvedValue('OK'),
      eval: jest.fn().mockResolvedValue(1)
    };

    await expect(acquireInterviewTurnLock(redis, 'user-1', 'round-1', 'request-1', 'token-1'))
      .resolves.toBe(true);
    const [key, token, mode, ttl, nx] = redis.set.mock.calls[0];
    expect(key).toMatch(/^interview-turn-idempotency:v1:[a-f0-9]{64}$/);
    expect(key).not.toContain('user-1');
    expect([token, mode, ttl, nx]).toEqual(['token-1', 'PX', 300000, 'NX']);
  });

  it('reports an existing reservation without acquiring it again', async () => {
    const redis = { set: jest.fn().mockResolvedValue(null), eval: jest.fn() };
    await expect(acquireInterviewTurnLock(redis, 'u', 'r', 'id', 'token')).resolves.toBe(false);
    expect(redis.set).toHaveBeenCalledTimes(1);
  });

  it('releases only the reservation owned by the supplied token', async () => {
    const redis = { set: jest.fn(), eval: jest.fn().mockResolvedValue(1) };
    await releaseInterviewTurnLock(redis, 'user-1', 'round-1', 'request-1', 'token-1');
    expect(redis.eval).toHaveBeenCalledWith(
      expect.stringContaining("redis.call('GET', KEYS[1])"),
      1,
      expect.stringMatching(/^interview-turn-idempotency:v1:[a-f0-9]{64}$/),
      'token-1'
    );
  });

  it('rejects invalid TTLs and unexpected Redis results', async () => {
    const redis = { set: jest.fn().mockResolvedValue('unexpected'), eval: jest.fn().mockResolvedValue(2) };
    await expect(acquireInterviewTurnLock(redis, 'u', 'r', 'id', 'token', 0))
      .rejects.toThrow('TTL must be a positive integer');
    await expect(acquireInterviewTurnLock(redis, 'u', 'r', 'id', 'token'))
      .rejects.toThrow('invalid interview turn lock result');
    await expect(releaseInterviewTurnLock(redis, 'u', 'r', 'id', 'token'))
      .rejects.toThrow('invalid interview turn lock release result');
  });
});
