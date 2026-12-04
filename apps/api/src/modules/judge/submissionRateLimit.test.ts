import { consumeSubmissionQuota, SubmissionRateLimitError } from './submissionRateLimit';

describe('consumeSubmissionQuota', () => {
  it('uses an atomic per-user fixed-window counter', async () => {
    const evalScript = jest.fn().mockResolvedValue(3);
    const result = await consumeSubmissionQuota({ eval: evalScript }, 'user-123', 10, 60);

    expect(result).toEqual({ count: 3, remaining: 7 });
    expect(evalScript).toHaveBeenCalledWith(expect.stringContaining("redis.call('INCR'"), 1, 'submission-rate-limit:user-123', '60');
    expect(evalScript.mock.calls[0][0]).toContain("redis.call('EXPIRE'");
  });

  it('rejects submissions over the configured limit', async () => {
    const evalScript = jest.fn().mockResolvedValue(11);

    await expect(consumeSubmissionQuota({ eval: evalScript }, 'user-123', 10)).rejects.toBeInstanceOf(SubmissionRateLimitError);
  });
});
