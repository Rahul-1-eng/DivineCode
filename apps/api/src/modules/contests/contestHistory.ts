import { z } from 'zod';

export const contestHistoryQuerySchema = z.object({
  cursor: z.string().min(1).max(128).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10)
});

export function serializeContestHistory(contests: any[], limit: number) {
  const hasMore = contests.length > limit;
  const page = hasMore ? contests.slice(0, limit) : contests;
  return {
    items: page.map((contest) => {
      const participant = contest.participants[0];
      return {
        id: contest.id,
        title: contest.title,
        startTime: contest.startTime,
        durationMinutes: contest.durationMinutes,
        type: contest.type,
        isRated: contest.isRated,
        rank: participant.standing?.rank ?? null,
        score: participant.standing?.score ?? participant.score ?? 0,
        solved: participant.standing?.solved ?? 0,
        ratingBefore: participant.ratingBefore ?? null,
        ratingAfter: participant.ratingAfter ?? null,
        contestGlickoRatingBefore: participant.contestGlickoRatingBefore ?? null,
        contestGlickoRatingAfter: participant.contestGlickoRatingAfter ?? null
      };
    }),
    nextCursor: hasMore ? page[page.length - 1].id : null
  };
}
