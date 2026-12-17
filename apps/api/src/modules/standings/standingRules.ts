export function isSubmissionAfterFreeze(
  freezeTime: number | null,
  submissionTime: number,
  freezeEnabled = true
): boolean {
  return freezeEnabled && freezeTime !== null && submissionTime > freezeTime;
}

export function isCompetitor(entry: {isOfficial: boolean; role: string; teamId: string | null}) {
  return entry.isOfficial && entry.role !== 'OBSERVER' && (entry.role !== 'OWNER' || !!entry.teamId);
}

// One place per team or solo entrant. Equal scores and penalties share a place.
export function rankEntries<T extends {participantId: string; score: number; penalty: number; rank: number}>(
  rows: T[], teams: Map<string, string | null>
) {
  rows.sort((a,b) => b.score - a.score || a.penalty - b.penalty || a.participantId.localeCompare(b.participantId));
  const teamRanks = new Map<string,number>();
  let places = 0;
  let previous: T | undefined;
  for (const row of rows) {
    const teamId = teams.get(row.participantId);
    const existing = teamId && teamRanks.get(teamId);
    if (existing) {
      row.rank = existing;
      continue;
    }
    places++;
    row.rank = previous && previous.score === row.score && previous.penalty === row.penalty
      ? previous.rank : places;
    if (teamId) teamRanks.set(teamId, row.rank);
    previous = row;
  }
}
