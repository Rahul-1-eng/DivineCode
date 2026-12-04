const REPLACE_STANDINGS = `
  redis.call('DEL', KEYS[1])
  for index = 2, #ARGV, 2 do
    redis.call('ZADD', KEYS[1], ARGV[index + 1], ARGV[index])
  end
  if #ARGV > 1 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
  end
  return math.floor((#ARGV - 1) / 2)
`;

const STANDINGS_TTL_SECONDS = 3600;

export interface ContestStandingsSortedSetClient {
  eval(script: string, keyCount: number, ...args: string[]): Promise<unknown>;
  zrange(key: string, start: number, stop: number): Promise<string[]>;
}

export function contestStandingsSortedSetKey(contestId: string) {
  return `divinecode:contest-standings:v1:${contestId}`;
}

export async function writeContestStandingsSortedSet(
  redis: ContestStandingsSortedSetClient,
  contestId: string,
  rows: Array<{ participantId: string; rank: number }>
): Promise<void> {
  if (!contestId) throw new Error('Contest ID is required for standings index');
  const args = rows.flatMap((row) => {
    if (!row.participantId || !Number.isInteger(row.rank) || row.rank < 1) {
      throw new Error('Contest standings index rows require participant IDs and positive integer ranks');
    }
    return [row.participantId, String(row.rank)];
  });
  await redis.eval(
    REPLACE_STANDINGS,
    1,
    contestStandingsSortedSetKey(contestId),
    String(STANDINGS_TTL_SECONDS),
    ...args
  );
}

export async function orderContestStandingsFromSortedSet<T extends { participantId: string }>(
  redis: ContestStandingsSortedSetClient,
  contestId: string,
  rows: T[]
): Promise<T[]> {
  if (!rows.length) return rows;
  const orderedIds = await redis.zrange(contestStandingsSortedSetKey(contestId), 0, -1);
  if (orderedIds.length !== rows.length) return rows;
  const rowsById = new Map(rows.map((row) => [row.participantId, row]));
  if (orderedIds.some((id) => !rowsById.has(id))) return rows;
  return orderedIds.map((id) => rowsById.get(id)!);
}
