import { claimContestRewards } from './contestRewardClaim';

describe('claimContestRewards', () => {
  it('claims a contest once with an atomic null-marker update', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = { contest: { updateMany } } as any;

    await expect(claimContestRewards(tx, 'contest-1')).resolves.toBe(true);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'contest-1', status: 'ENDED', rewardsProcessedAt: null },
      data: { rewardsProcessedAt: expect.any(Date) }
    });
  });

  it('does not claim a contest that another worker already processed', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const tx = { contest: { updateMany } } as any;

    await expect(claimContestRewards(tx, 'contest-1')).resolves.toBe(false);
  });
});
