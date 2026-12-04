export const GLOBAL_LEADERBOARD_INDEX_KEY = 'divinecode:leaderboard:rating-index:v1';
const LEADERBOARD_INDEX_TTL_SECONDS = 30;

const REPLACE_INDEX_SCRIPT = `
  redis.call('DEL', KEYS[1])
  for index = 2, #ARGV, 2 do
    redis.call('ZADD', KEYS[1], ARGV[index + 1], ARGV[index])
  end
  if #ARGV > 1 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
  end
  return math.floor((#ARGV - 1) / 2)
`;

export interface GlobalLeaderboardIndexClient {
  eval(script: string, keyCount: number, ...args: string[]): Promise<unknown>;
  zcard(key: string): Promise<number>;
  zrange(key: string, start: number, stop: number): Promise<string[]>;
  zrank(key: string, member: string): Promise<number | null>;
}

export type GlobalLeaderboardIndexEntry = { id: string; rating: number };

export async function replaceGlobalLeaderboardIndex(
  redis: GlobalLeaderboardIndexClient,
  users: GlobalLeaderboardIndexEntry[]
): Promise<void> {
  const args = users.flatMap(({ id, rating }) => {
    if (!id || !Number.isFinite(rating)) {
      throw new Error('Global leaderboard index rows require an ID and finite rating.');
    }
    return [id, String(-rating)];
  });
  await redis.eval(
    REPLACE_INDEX_SCRIPT,
    1,
    GLOBAL_LEADERBOARD_INDEX_KEY,
    String(LEADERBOARD_INDEX_TTL_SECONDS),
    ...args
  );
}

export async function readGlobalLeaderboardIndexPage(
  redis: GlobalLeaderboardIndexClient,
  cursor: string | undefined,
  limit: number
): Promise<{ ids: string[]; nextCursor: string | null; invalidCursor: boolean }> {
  const total = await redis.zcard(GLOBAL_LEADERBOARD_INDEX_KEY);
  let start = 0;
  if (cursor) {
    const cursorRank = await redis.zrank(GLOBAL_LEADERBOARD_INDEX_KEY, cursor);
    if (cursorRank === null) return { ids: [], nextCursor: null, invalidCursor: true };
    start = cursorRank + 1;
  }

  const ids = await redis.zrange(GLOBAL_LEADERBOARD_INDEX_KEY, start, start + limit);
  const hasMore = ids.length > limit;
  const page = hasMore ? ids.slice(0, limit) : ids;
  return {
    ids: page,
    nextCursor: hasMore ? page[page.length - 1] : null,
    invalidCursor: false
  };
}
