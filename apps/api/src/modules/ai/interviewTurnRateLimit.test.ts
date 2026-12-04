import { consumeInterviewTurnQuota, InterviewTurnRateLimitError } from './interviewTurnRateLimit';

describe('consumeInterviewTurnQuota', () => {
  it('uses a per-user Redis fixed window and returns remaining quota', async () => {
    const redis = { eval: jest.fn().mockResolvedValue(3) };
    await expect(consumeInterviewTurnQuota(redis, 'user-123', 5, 60)).resolves.toEqual({
      count: 3,
      remaining: 2
    });
    expect(redis.eval).toHaveBeenCalledWith(expect.stringContaining('INCR'), 1, 'interview-turn-rate-limit:user-123', '60');
  });

  it('rejects users over the configured quota without hiding the rate-limit error', async () => {
    await expect(consumeInterviewTurnQuota({ eval: async () => 6 }, 'user-123', 5)).rejects.toBeInstanceOf(InterviewTurnRateLimitError);
  });

  it('rejects invalid limits and malformed Redis results', async () => {
    await expect(consumeInterviewTurnQuota({ eval: async () => 1 }, 'user-123', 0)).rejects.toThrow('positive integer');
    await expect(consumeInterviewTurnQuota({ eval: async () => 'bad' }, 'user-123', 5)).rejects.toThrow('invalid interview turn rate limit count');
  });
});
