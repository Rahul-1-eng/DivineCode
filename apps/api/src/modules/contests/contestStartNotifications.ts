import { ContestParticipantRole, ContestStatus } from '@prisma/client';
import { prisma } from '../../prisma/client';

type ContestNotificationInput = {
  id: string;
  title: string;
  participants: Array<{ userId: string | null }>;
};

type ContestNotificationTransaction = {
  contest: {
    updateMany(args: unknown): Promise<{ count: number }>;
  };
  notification: {
    createMany(args: { data: ReturnType<typeof buildContestStartNotifications> }): Promise<unknown>;
  };
};

export function buildContestStartNotifications(contest: ContestNotificationInput) {
  const userIds = [...new Set(
    contest.participants
      .map((participant) => participant.userId)
      .filter((userId): userId is string => Boolean(userId))
  )];

  return userIds.map((userId) => ({
    userId,
    title: 'Contest is starting',
    message: `${contest.title} has started.`,
    type: 'INFO',
    link: `/contests/${contest.id}`
  }));
}

export async function claimAndCreateContestStartNotifications(
  transaction: ContestNotificationTransaction,
  contest: ContestNotificationInput,
  now: Date
) {
  const claim = await transaction.contest.updateMany({
    where: {
      id: contest.id,
      startNotificationsSentAt: null,
      startTime: { lte: now },
      status: { in: [ContestStatus.SCHEDULED, ContestStatus.RUNNING, ContestStatus.FROZEN] }
    },
    data: { startNotificationsSentAt: now }
  });
  if (!claim.count) return false;

  const notifications = buildContestStartNotifications(contest);
  if (notifications.length) {
    await transaction.notification.createMany({ data: notifications });
  }
  return true;
}

export async function notifyParticipantsOfStartedContests(now = new Date()) {
  if (process.env.CONTEST_START_NOTIFICATIONS_ENABLED !== 'true') return 0;

  const dueContests = await prisma.contest.findMany({
    where: {
      status: { in: [ContestStatus.SCHEDULED, ContestStatus.RUNNING, ContestStatus.FROZEN] },
      startTime: { lte: now },
      startNotificationsSentAt: null
    },
    select: {
      id: true,
      title: true,
      participants: {
        where: {
          isOfficial: true,
          role: { in: [ContestParticipantRole.PARTICIPANT, ContestParticipantRole.MANAGER, ContestParticipantRole.OWNER] },
          userId: { not: null }
        },
        select: { userId: true }
      }
    },
    orderBy: { startTime: 'asc' },
    take: 100
  });

  let notifiedContests = 0;
  for (const contest of dueContests) {
    const claimed = await prisma.$transaction((transaction) =>
      claimAndCreateContestStartNotifications(transaction, contest, now)
    );

    if (claimed) notifiedContests += 1;
  }

  return notifiedContests;
}
