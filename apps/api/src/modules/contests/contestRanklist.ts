import { z } from 'zod';

export const contestRanklistQuerySchema = z.object({
  cursor: z.string().min(1).max(128).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20)
});

type RanklistContest = {
  id: string;
  title: string;
  startTime: Date;
  durationMinutes: number;
  type: string;
  isRated: boolean;
};

type RanklistRow = {
  participantId: string;
  rank: number | null;
  score: number;
  solved: number;
  penalty: number;
  participant: {
    displayName: string;
    teamName: string | null;
    ratingBefore: number | null;
    ratingAfter: number | null;
    contestGlickoRatingBefore: number | null;
    contestGlickoRatingAfter: number | null;
  };
};

export function serializeContestRanklist(contest: RanklistContest, rows: RanklistRow[], limit: number) {
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return {
    contest: {
      id: contest.id,
      title: contest.title,
      startTime: contest.startTime,
      durationMinutes: contest.durationMinutes,
      type: contest.type,
      isRated: contest.isRated
    },
    items: page.map((row) => ({
      participantId: row.participantId,
      rank: row.rank,
      displayName: row.participant.displayName || 'Contestant',
      teamName: row.participant.teamName || null,
      score: row.score,
      solved: row.solved,
      penalty: row.penalty,
      ratingBefore: row.participant.ratingBefore ?? null,
      ratingAfter: row.participant.ratingAfter ?? null,
      contestGlickoRatingBefore: row.participant.contestGlickoRatingBefore ?? null,
      contestGlickoRatingAfter: row.participant.contestGlickoRatingAfter
    })),
    nextCursor: hasMore ? page[page.length - 1].participantId : null
  };
}
