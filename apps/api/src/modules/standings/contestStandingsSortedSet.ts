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

export async function orderContestStandingsFromSortedSet<T extends { participantId: string; rank?:number|null }>(
  redis: ContestStandingsSortedSetClient,
  contestId: string,
  rows: T[]
): Promise<T[]> {
  if (!rows.length) return rows;
  if(rows.every(r=>typeof r.rank==='number') && rows.some((r,i)=>i>0 && r.rank!<rows[i-1].rank!)){
    rows=[...rows].sort((a,b)=>a.rank!-b.rank!);
  }
  const orderedIds = await redis.zrange(contestStandingsSortedSetKey(contestId), 0, -1);
  if (orderedIds.length !== rows.length) return rows;
  const rowsById = new Map(rows.map((row) => [row.participantId, row]));
  if (orderedIds.some((id) => !rowsById.has(id))) return rows;
  const ordered=orderedIds.map((id) => rowsById.get(id)!);
  return ordered.some((row,i)=>i>0 && row.rank!<ordered[i-1].rank!) ? rows : ordered;
}

// Apply rank changes only if Redis has the complete previous index. Rebuild on
// cold start, membership change, eviction or an out-of-order write.
export async function updateRankIndex(redis:ContestStandingsSortedSetClient,contestId:string,
  rows:{participantId:string;rank:number}[],previous:Map<string,number|null>){
  const changes=rows.filter(r=>previous.get(r.participantId)!==r.rank);
  if(rows.length && changes.every(row=>previous.get(row.participantId))){
    const updated=await redis.eval(`
      if redis.call('ZCARD',KEYS[1])~=tonumber(ARGV[1]) then return 0 end
      for i=3,#ARGV,3 do
        if redis.call('ZSCORE',KEYS[1],ARGV[i])~=ARGV[i+1] then return 0 end
      end
      for i=3,#ARGV,3 do redis.call('ZADD',KEYS[1],ARGV[i+2],ARGV[i]) end
      redis.call('EXPIRE',KEYS[1],ARGV[2])
      return 1`,1,contestStandingsSortedSetKey(contestId),String(rows.length),String(STANDINGS_TTL_SECONDS),
      ...changes.flatMap(row=>[row.participantId,String(previous.get(row.participantId)),String(row.rank)]));
    if(Number(updated)===1)return 'incremental';
  }
  await writeContestStandingsSortedSet(redis,contestId,rows);
  return 'rebuilt';
}
