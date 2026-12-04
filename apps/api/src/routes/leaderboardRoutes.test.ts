import { parseLeaderboardPagination } from './leaderboardRoutes';

describe('parseLeaderboardPagination', () => {
  it('keeps the existing page size and ignores pagination while the flag is off', () => {
    expect(parseLeaderboardPagination({ cursor: 'ignored', limit: '1' }, false)).toEqual({ limit: 100 });
  });

  it('accepts a bounded cursor page when enabled', () => {
    expect(parseLeaderboardPagination({ cursor: 'user-cursor', limit: '25' }, true)).toEqual({
      cursor: 'user-cursor',
      limit: 25
    });
  });

  it('rejects malformed or oversized page requests', () => {
    expect(parseLeaderboardPagination({ limit: '0' }, true)).toBeNull();
    expect(parseLeaderboardPagination({ limit: '101' }, true)).toBeNull();
    expect(parseLeaderboardPagination({ cursor: ['bad'] }, true)).toBeNull();
  });
});
