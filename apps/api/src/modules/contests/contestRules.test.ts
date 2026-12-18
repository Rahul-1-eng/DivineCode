jest.mock('../../prisma/client', () => ({
  prisma: { user: { findUnique: jest.fn(), upsert: jest.fn() } }
}));

import { prisma } from '../../prisma/client';
import { resolvedViewerFromRequest } from './contestRules';

describe('request account resolution', () => {
  beforeEach(() => jest.clearAllMocks());

  it('uses the account supplied by authentication without another read or upsert', async () => {
    const viewer = await resolvedViewerFromRequest({
      user: { id: 'verified', email: 'Member@example.test', name: 'Member' },
      headers: { 'x-user-id': 'someone-else' }
    }, true);
    expect(viewer).toEqual({ userId: 'verified', email: 'member@example.test', name: 'Member' });
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.user.upsert).not.toHaveBeenCalled();
  });

  it('ignores client-supplied identities even when account creation is allowed', async () => {
    const viewer = await resolvedViewerFromRequest({
      headers: { 'x-user-id': 'other', 'x-user-email': 'other@example.test' },
      body: { user: { id: 'other', email: 'other@example.test' } }
    }, true);
    expect(viewer.userId).toBeUndefined();
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.user.upsert).not.toHaveBeenCalled();
  });

  it('resolves an email-only identity without loading the account record', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({ id: 'member' });
    const viewer = await resolvedViewerFromRequest({ user: { email: 'Member@example.test' } });
    expect(viewer.userId).toBe('member');
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'member@example.test' }, select: { id: true }
    });
  });
});
