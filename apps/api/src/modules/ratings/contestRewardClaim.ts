import { Prisma } from '@prisma/client';

export async function claimContestRewards(tx: Pick<Prisma.TransactionClient, 'contest'>, contestId: string) {
  const result = await tx.contest.updateMany({
    where: { id: contestId, status: 'ENDED', rewardsProcessedAt: null },
    data: { rewardsProcessedAt: new Date() }
  });
  return result.count === 1;
}
