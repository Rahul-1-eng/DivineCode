export interface LiveContestSummary {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
}

export function getLiveContestSummaries(
  contests: unknown,
  now = Date.now()
): LiveContestSummary[] {
  if (!Array.isArray(contests)) return [];

  return contests
    .filter((contest): contest is Record<string, unknown> => (
      Boolean(contest) && typeof contest === 'object'
    ))
    .flatMap((contest) => {
      if (typeof contest.id !== 'string' || typeof contest.title !== 'string') return [];
      if (!['SCHEDULED', 'RUNNING', 'FROZEN'].includes(String(contest.status))) return [];

      const start = new Date(String(contest.startTime)).getTime();
      const suppliedEnd = contest.endTime ? new Date(String(contest.endTime)).getTime() : Number.NaN;
      const durationMinutes = Number(contest.durationMinutes);
      const end = Number.isFinite(suppliedEnd)
        ? suppliedEnd
        : start + durationMinutes * 60000;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > now || now >= end) return [];

      return [{
        id: contest.id,
        title: contest.title,
        startTime: new Date(start).toISOString(),
        endTime: new Date(end).toISOString()
      }];
    })
    .slice(0, 3);
}
