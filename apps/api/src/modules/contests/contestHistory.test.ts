import { contestHistoryQuerySchema, serializeContestHistory } from './contestHistory';

describe('contest history pagination and projection', () => {
  it('validates bounded cursor pagination and applies the default page size', () => {
    expect(contestHistoryQuerySchema.parse({})).toEqual({ limit: 10 });
    expect(contestHistoryQuerySchema.parse({ cursor: 'contest-1', limit: '25' }))
      .toEqual({ cursor: 'contest-1', limit: 25 });
    expect(contestHistoryQuerySchema.safeParse({ limit: 51 }).success).toBe(false);
    expect(contestHistoryQuerySchema.safeParse({ cursor: '' }).success).toBe(false);
  });

  it('returns stable participant snapshots with a next cursor only when more rows exist', () => {
    const contests = Array.from({ length: 3 }, (_, index) => ({
      id: `contest-${index + 1}`,
      title: `Contest ${index + 1}`,
      startTime: new Date(`2026-01-0${index + 1}T00:00:00.000Z`),
      durationMinutes: 120,
      type: 'SOLO',
      isRated: true,
      participants: [{
        score: 50,
        standing: { rank: index + 1, score: 100 - index, solved: 2 },
        ratingBefore: 1200,
        ratingAfter: 1220,
        contestGlickoRatingBefore: 1500,
        contestGlickoRatingAfter: 1510
      }]
    }));

    expect(serializeContestHistory(contests, 2)).toEqual({
      items: expect.arrayContaining([
        expect.objectContaining({ id: 'contest-1', rank: 1, ratingAfter: 1220, contestGlickoRatingAfter: 1510 }),
        expect.objectContaining({ id: 'contest-2', rank: 2 })
      ]),
      nextCursor: 'contest-2'
    });
    expect(serializeContestHistory(contests.slice(0, 1), 2).nextCursor).toBeNull();
  });
});
