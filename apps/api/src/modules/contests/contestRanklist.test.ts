import { contestRanklistQuerySchema, serializeContestRanklist } from './contestRanklist';

describe('finalized contest ranklist', () => {
  it('validates bounded ranklist pagination', () => {
    expect(contestRanklistQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(contestRanklistQuerySchema.parse({ cursor: 'participant-1', limit: '50' }))
      .toEqual({ cursor: 'participant-1', limit: 50 });
    expect(contestRanklistQuerySchema.safeParse({ limit: 51 }).success).toBe(false);
  });

  it('projects only public ranklist fields and paginates by participant ID', () => {
    const contest = {
      id: 'contest-1',
      title: 'Finalized contest',
      startTime: new Date('2026-01-01T00:00:00Z'),
      durationMinutes: 120,
      type: 'SOLO',
      isRated: true,
      privateSecret: 'not exposed'
    };
    const rows = [
      {
        participantId: 'p-1',
        rank: 1,
        score: 100,
        solved: 2,
        penalty: 20,
        participant: {
          displayName: 'Winner',
          teamName: null,
          ratingBefore: 1200,
          ratingAfter: 1220,
          contestGlickoRatingBefore: 1500,
          contestGlickoRatingAfter: 1510,
          email: 'private@example.com'
        }
      },
      {
        participantId: 'p-2',
        rank: 2,
        score: 80,
        solved: 1,
        penalty: 30,
        participant: {
          displayName: 'Runner up',
          teamName: 'Team B',
          ratingBefore: null,
          ratingAfter: null,
          contestGlickoRatingBefore: null,
          contestGlickoRatingAfter: null
        }
      }
    ];

    expect(serializeContestRanklist(contest, rows, 1)).toEqual({
      contest: {
        id: 'contest-1',
        title: 'Finalized contest',
        startTime: contest.startTime,
        durationMinutes: 120,
        type: 'SOLO',
        isRated: true
      },
      items: [{
        participantId: 'p-1',
        rank: 1,
        displayName: 'Winner',
        teamName: null,
        score: 100,
        solved: 2,
        penalty: 20,
        ratingBefore: 1200,
        ratingAfter: 1220,
        contestGlickoRatingBefore: 1500,
        contestGlickoRatingAfter: 1510
      }],
      nextCursor: 'p-1'
    });
  });
});
