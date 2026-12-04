/**
 * @file leaderboardRoutes.ts
 * @author Rahul Kumar Sahoo
 * @description Route handlers for the platform API.
 */

import { Router } from 'express';
import { prisma } from '../prisma/client';
import { getSharedRedisConnection } from '../queues/redis';
import {
  LEADERBOARD_CACHE_KEYS,
  readLeaderboardCache,
  writeLeaderboardCache
} from '../modules/ratings/leaderboardCache';

export const leaderboardRouter = Router();

const DEFAULT_LEADERBOARD_PAGE_SIZE = 100;
const MAX_LEADERBOARD_PAGE_SIZE = 100;

export function parseLeaderboardPagination(
  query: Record<string, unknown>,
  enabled: boolean
): { cursor?: string; limit: number } | null {
  if (!enabled) return { limit: DEFAULT_LEADERBOARD_PAGE_SIZE };

  const rawCursor = query.cursor;
  const rawLimit = query.limit;
  if (rawCursor !== undefined && (typeof rawCursor !== 'string' || rawCursor.length < 1 || rawCursor.length > 128)) {
    return null;
  }
  if (rawLimit !== undefined && (
    typeof rawLimit !== 'string' ||
    !/^\d+$/.test(rawLimit) ||
    Number(rawLimit) < 1 ||
    Number(rawLimit) > MAX_LEADERBOARD_PAGE_SIZE
  )) {
    return null;
  }

  return {
    cursor: rawCursor as string | undefined,
    limit: rawLimit === undefined ? DEFAULT_LEADERBOARD_PAGE_SIZE : Number(rawLimit)
  };
}

// Global Hall of Fame Endpoint (Used by the Homepage)
leaderboardRouter.get('/global', async (req, res) => {
  try {
    const cacheEnabled = process.env.LEADERBOARD_CACHE_ENABLED === 'true';
    const redis = cacheEnabled ? getSharedRedisConnection() : null;
    if (redis) {
      try {
        const cached = await readLeaderboardCache<unknown[]>(redis, LEADERBOARD_CACHE_KEYS.global);
        if (cached) return res.json(cached);
      } catch (cacheError) {
        console.warn('[Leaderboard cache] Read failed; querying database:', cacheError);
      }
    }

    const topUsers = await prisma.user.findMany({
      orderBy: { rating: 'desc' },
      take: 10, // Fetch top 10 users for the homepage
      select: {
        id: true,
        name: true,
        username: true,
        rating: true,
        coins: true,
        avatarUrl: true
      }
    });

    if (redis) {
      try {
        await writeLeaderboardCache(redis, LEADERBOARD_CACHE_KEYS.global, topUsers);
      } catch (cacheError) {
        console.warn('[Leaderboard cache] Write failed:', cacheError);
      }
    }
    
    return res.json(topUsers);
  } catch (err: any) {
    console.error("[Leaderboard API Error /global]:", err);
    return res.status(500).json({ error: "Failed to load global leaderboard." });
  }
});

// Original endpoint (Used for the main Leaderboard page)
leaderboardRouter.get('/', async (req, res) => {
  try {
    const cacheEnabled = process.env.LEADERBOARD_CACHE_ENABLED === 'true';
    const paginationEnabled = process.env.LEADERBOARD_PAGINATION_ENABLED === 'true';
    const redis = cacheEnabled && !paginationEnabled && !req.query.cursor
      ? getSharedRedisConnection()
      : null;
    const pagination = parseLeaderboardPagination(
      req.query,
      paginationEnabled
    );
    if (!pagination) {
      return res.status(400).json({ error: 'Invalid leaderboard cursor or limit.' });
    }

    if (redis && !req.query.limit) {
      try {
        const cached = await readLeaderboardCache<unknown[]>(redis, LEADERBOARD_CACHE_KEYS.top);
        if (cached) return res.json(cached);
      } catch (cacheError) {
        console.warn('[Leaderboard cache] Read failed; querying database:', cacheError);
      }
    }

    // Keep the legacy 100-row response unless cursor pagination is explicitly enabled.
    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        name: true,
        rating: true,
        coins: true,
        _count: {
          select: {
            // Only count ACCEPTED submissions
            submissions: { where: { verdict: 'ACCEPTED' } },
            contestParticipants: true
          }
        }
      },
      orderBy: [{ rating: 'desc' }, { id: 'asc' }],
      ...(pagination.cursor ? { cursor: { id: pagination.cursor }, skip: 1 } : {}),
      take: pagination.limit + (paginationEnabled ? 1 : 0)
    });

    if (!paginationEnabled) return res.json(users);

    const hasNextPage = users.length > pagination.limit;
    const page = hasNextPage ? users.slice(0, pagination.limit) : users;
    if (hasNextPage) res.setHeader('X-Next-Cursor', page[page.length - 1].id);
    if (redis && !req.query.limit) {
      try {
        await writeLeaderboardCache(redis, LEADERBOARD_CACHE_KEYS.top, page);
      } catch (cacheError) {
        console.warn('[Leaderboard cache] Write failed:', cacheError);
      }
    }
    return res.json(page);
  } catch (err: any) {
    console.error('[Leaderboard API Error /]', err);
    return res.status(500).json({ error: 'Failed to fetch leaderboard.' });
  }
});

export default leaderboardRouter;