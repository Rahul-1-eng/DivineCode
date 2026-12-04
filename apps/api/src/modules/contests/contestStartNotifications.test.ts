import {
  buildContestStartNotifications,
  claimAndCreateContestStartNotifications
} from './contestStartNotifications';

describe('buildContestStartNotifications', () => {
  it('creates one linked notification for each distinct registered user', () => {
    expect(buildContestStartNotifications({
      id: 'contest-1',
      title: 'Spring Challenge',
      participants: [{ userId: 'user-1' }, { userId: 'user-2' }, { userId: 'user-1' }, { userId: null }]
    })).toEqual([
      {
        userId: 'user-1',
        title: 'Contest is starting',
        message: 'Spring Challenge has started.',
        type: 'INFO',
        link: '/contests/contest-1'
      },
      {
        userId: 'user-2',
        title: 'Contest is starting',
        message: 'Spring Challenge has started.',
        type: 'INFO',
        link: '/contests/contest-1'
      }
    ]);
  });

  it('creates notifications only when the atomic marker claim succeeds', async () => {
    const createMany = jest.fn().mockResolvedValue({ count: 2 });
    const transaction = {
      contest: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      notification: { createMany }
    };
    const now = new Date('2026-12-04T10:00:00.000Z');
    const contest = {
      id: 'contest-1',
      title: 'Spring Challenge',
      participants: [{ userId: 'user-1' }, { userId: 'user-2' }]
    };

    await expect(claimAndCreateContestStartNotifications(transaction, contest, now)).resolves.toBe(true);
    expect(transaction.contest.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'contest-1', startNotificationsSentAt: null }),
      data: { startNotificationsSentAt: now }
    }));
    expect(createMany).toHaveBeenCalledWith({ data: expect.arrayContaining([
      expect.objectContaining({ userId: 'user-1' }),
      expect.objectContaining({ userId: 'user-2' })
    ]) });

    const alreadyClaimed = {
      contest: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      notification: { createMany: jest.fn() }
    };
    await expect(claimAndCreateContestStartNotifications(alreadyClaimed, contest, now)).resolves.toBe(false);
    expect(alreadyClaimed.notification.createMany).not.toHaveBeenCalled();
  });
});
