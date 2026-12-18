/**
 * @file profileRoutes.ts
 * @author Rahul Kumar Sahoo
 * @description Route handlers for the platform API.
 */

import { Router } from 'express';
import { prisma } from '../prisma/client';
import { Platform } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { resolvedViewerFromRequest, viewerFromRequest } from '../modules/contests/contestRules';
import { syncUserRatings } from '../modules/external-sync/profileSyncService';
import { getSharedRedisConnection } from '../queues/redis';
import {
  invalidatePublicProfileCache,
  readPublicProfileCache,
  writePublicProfileCache
} from '../modules/profiles/publicProfileCache';

export const profileRouter = Router();

async function invalidatePublicProfile(username: string) {
  if (process.env.PROFILE_CACHE_ENABLED !== 'true' || !username) return;
  try {
    await invalidatePublicProfileCache(getSharedRedisConnection(), username);
  } catch (error) {
    console.warn('[Public profile cache] Invalidation failed:', error);
  }
}

async function ensureTopicMasterySnapshot(userId: string) {
  const existing = await prisma.topicMastery.findMany({
    where: { userId },
    include: { topic: true }
  });

  if (existing.length > 0) return existing;

  const solvedSubmissions = await prisma.submission.findMany({
    where: { userId, verdict: 'ACCEPTED', status: 'FINISHED' },
    select: { problemId: true },
    distinct: ['problemId']
  });

  const problemIds = solvedSubmissions.map((item) => item.problemId).filter(Boolean) as string[];
  if (problemIds.length === 0) return [];

  const problems = await prisma.problem.findMany({
    where: { id: { in: problemIds } },
    include: { problemTopics: { include: { topic: true } } }
  });

  const aggregate = new Map<string, { topicId: string; name: string; score: number; solved: number }>();
  for (const problem of problems) {
    for (const relation of problem.problemTopics) {
      const current = aggregate.get(relation.topic.id) || { topicId: relation.topic.id, name: relation.topic.name, score: 0, solved: 0 };
      current.score += 1;
      current.solved += 1;
      aggregate.set(relation.topic.id, current);
    }
  }

  if (aggregate.size === 0) return [];

  await prisma.$transaction(
    Array.from(aggregate.values()).map((entry) => prisma.topicMastery.upsert({
      where: { userId_topicId: { userId, topicId: entry.topicId } },
      update: {
        ability: Math.min(100, Math.round(entry.score * 20)),
        attempts: { increment: 1 },
        solved: { increment: entry.solved }
      },
      create: {
        userId,
        topicId: entry.topicId,
        ability: Math.min(100, Math.round(entry.score * 20)),
        attempts: 1,
        solved: entry.solved
      }
    }))
  );

  return prisma.topicMastery.findMany({ where: { userId }, include: { topic: true } });
}

profileRouter.get('/me', async (req, res) => {
  try {
    // The home heatmap only needs UTC day totals. Keep the full profile opt-in
    // at its existing URL, including for clients on the previous release.
    if (req.query.view === 'home') {
      res.set('Cache-Control', 'private, no-store');
      const { email } = viewerFromRequest(req);
      if (!email) return res.status(401).json({ error: 'Sign in to see your activity.' });
      const summary = await prisma.user.findUnique({
        where: { email }, select: { id: true, username: true, rating: true, coins: true }
      });
      if (!summary) return res.status(404).json({ error: 'Profile unavailable.' });
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const start = new Date(today.getTime() - 364 * 86400000);
      const until = new Date(today.getTime() + 86400000);
      const activity = await prisma.$queryRaw<Array<{ date: string; count: number }>>`
        SELECT to_char("createdAt"::date, 'YYYY-MM-DD') AS date, COUNT(*)::int AS count
        FROM "Submission"
        WHERE "userId" = ${summary.id} AND "createdAt" >= ${start} AND "createdAt" < ${until}
        GROUP BY "createdAt"::date ORDER BY "createdAt"::date
      `;
      return res.json({ username: summary.username, rating: summary.rating, coins: summary.coins, activity });
    }

    let viewer;
    try {
      viewer = await resolvedViewerFromRequest(req, true);
    } catch (authError) {
      console.error('❌ [AUTH] Viewer resolution failed:', authError);
      return res.status(401).json({ error: 'Authentication failed' });
    }
    const email = viewer?.email;
    
    
    if (!email) {
      console.error('❌ [PROFILE] Unauthorized: No email found');
      return res.status(401).json({ error: 'Unauthorized' });
    }

    
    let user = await prisma.user.findUnique({
      where: { email },
      include: { 
        externalHandles: true,
        // Explicitly include the topic relations for the Radar Chart
        topicMastery: { include: { topic: true } }, 
        activityLog: {
          orderBy: { date: 'desc' }
        },
        ratingHistory: { 
          orderBy: { createdAt: 'asc' }, 
          include: { contest: { select: { title: true, communityRated:true } } } 
        },
        submissions: { 
          select: { id: true, verdict: true, createdAt: true },
          orderBy: { createdAt: 'desc' }
        },
        contestParticipants: {
          where: { standing: { isNot: null }, contest:{ status:'ENDED',rewardsProcessedAt:{not:null} } },
          include: { 
            contest: { select: { id: true, title: true, startTime: true, isRated: true, communityRated:true } }, 
            standing: true 
          },
          orderBy: { contest: { startTime: 'desc' } }
        }
      }
    });
    
    if (!user) {
      console.warn(`⚠️ [PROFILE] User not found for email: ${email}`);
      return res.status(404).json({ error: 'User not found' });
    }


    let topicMasteryRecords = user.topicMastery || [];
    if (topicMasteryRecords.length === 0) {
      topicMasteryRecords = await ensureTopicMasterySnapshot(user.id);
    }

    const [totalAttempts, totalAccepted] = await Promise.all([
      prisma.submission.count({ where: { userId: user.id } }),
      prisma.submission.count({
        where: {
          userId: user.id,
          verdict: 'ACCEPTED',
          status: 'FINISHED'
        }
      })
    ]);

    const accuracy = totalAttempts > 0 ? Math.round((totalAccepted / totalAttempts) * 100) : 0;

    const matchHistory = user.contestParticipants.map(p => {
      const rBefore = p.ratingBefore;
      const rAfter = p.ratingAfter;
      return {
        contestId: p.contest.id, 
        contestName: p.contest.title, 
        date: p.contest.startTime,
        isRated: p.contest.isRated, communityRated:p.contest.communityRated, 
        rank: p.standing?.rank || '-', 
        score: p.standing?.score || 0,
        solved: p.standing?.solved || 0, 
        ratingDelta: rBefore != null && rAfter != null ? rAfter - rBefore : null,
        ratingAfter: rAfter,
        coinsEarned: rAfter != null ? p.score : null
      };
    });

    const formattedTopicMastery = topicMasteryRecords.map((tm: any) => ({
      subject: tm.topic.name,
      score: tm.ability
    }));

    const {passwordHash, resetPasswordToken, resetPasswordExpires, phoneOtpHash, phoneOtpExpiresAt, ...account} = user;
    res.set('Cache-Control','private, no-store');
    const responseData = {
      ...account,
      topicMastery: formattedTopicMastery, 
      submissions: user.submissions || [],
      stats: { totalAttempts, totalAccepted, accuracy }, 
      matchHistory 
    };

    return res.json(responseData);
    
  } catch (err: any) {
    console.error('❌ [PROFILE] GET /me error:', err);
    return res.status(500).json({ error: `Internal server error: ${err.message}` });
  }
});

profileRouter.post('/claim-username', async (req, res) => {
  try {
    let viewer;
    try {
      viewer = await resolvedViewerFromRequest(req, true);
    } catch (authError) {
      return res.status(401).json({ error: 'Authentication failed' });
    }
    const email = viewer?.email;
    const name = viewer.name; 
    const { username } = req.body;
    
    if (!email) return res.status(401).json({ error: 'Unauthorized: No email provided.' });
    if (!username || username.trim().length < 3) {
      return res.status(400).json({ error: 'Username must be at least 3 characters long.' });
    }

    const targetUsername = username.trim();

    let currentUser = await prisma.user.findUnique({ where: { email } });
    
    if (!currentUser) {
      currentUser = await prisma.user.create({
        data: {
          email,
          username: `user_${Date.now()}`,
          name: name || email.split('@')[0],
        }
      });
    }

    const existingUser = await prisma.user.findUnique({ where: { username: targetUsername } });
    if (existingUser && existingUser.id !== currentUser.id) {
      return res.status(400).json({ error: `The username "${targetUsername}" is already taken.` });
    }

    const updatedUser = await prisma.user.update({
      where: { id: currentUser.id },
      data: { username: targetUsername }
    });
    await Promise.all([
      invalidatePublicProfile(currentUser.username),
      invalidatePublicProfile(updatedUser.username)
    ]);

    return res.json({ success: true, username: updatedUser.username });
  } catch (err: any) {
    return res.status(500).json({ error: `Database Error: ${err.message}` });
  }
});

profileRouter.post('/update-password', async (req, res) => {
  try {
    let viewer;
    try {
      viewer = await resolvedViewerFromRequest(req, true);
    } catch (authError) {
      return res.status(401).json({ error: 'Authentication failed' });
    }
    const email = viewer?.email;
    const { currentPassword, newPassword } = req.body;
    
    if (!email) return res.status(401).json({ error: 'Unauthorized' });
    if (!newPassword || newPassword.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters.' });

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (user.passwordHash) {
      if (!currentPassword) return res.status(400).json({ error: 'Current password is required to change it.' });
      const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!isValid) return res.status(400).json({ error: 'Incorrect current password.' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: hashedPassword }
    });

    return res.json({ success: true, message: 'Password updated successfully!' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

profileRouter.post('/save-handles', async (req, res) => {
  try {
    let viewer;
    try {
      viewer = await resolvedViewerFromRequest(req, true);
    } catch (authError) {
      return res.status(401).json({ error: 'Authentication failed' });
    }
    const email = viewer?.email;
    const { codeforcesHandle, leetcodeHandle } = req.body;
    if (!email) return res.status(401).json({ error: 'Unauthorized' });

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (codeforcesHandle) {
      const existing = await prisma.externalHandle.findFirst({
        where: { platform: Platform.CODEFORCES, handle: { equals: codeforcesHandle, mode: 'insensitive' } }
      });
      if (existing && existing.userId !== user.id) return res.status(400).json({ error: `Codeforces handle linked to another user.` });

      await prisma.externalHandle.upsert({
        where: { userId_platform: { userId: user.id, platform: Platform.CODEFORCES } },
        create: { userId: user.id, platform: Platform.CODEFORCES, handle: codeforcesHandle },
        update: { handle: codeforcesHandle }
      });
    }

    if (leetcodeHandle) {
      await prisma.externalHandle.upsert({
        where: { userId_platform: { userId: user.id, platform: Platform.LEETCODE } },
        create: { userId: user.id, platform: Platform.LEETCODE, handle: leetcodeHandle },
        update: { handle: leetcodeHandle }
      });
    }

    // Pull live ratings for the freshly linked handles right away. Best-effort:
    // the handles are already saved, so a platform API hiccup must not fail the request.
    let globalRating: number | null = null;
    try {
      globalRating = await syncUserRatings(user.id);
    } catch (syncErr: any) {
      console.error(`[ProfileSync] Post-link rating sync failed for ${user.id}:`, syncErr?.message);
    }
    await invalidatePublicProfile(user.username);

    return res.json({ success: true, message: 'Handles linked successfully!', globalRating });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Manual "Refresh stats" — re-fetches ratings from every linked platform.
profileRouter.post('/sync-ratings', async (req, res) => {
  try {
    let viewer;
    try {
      viewer = await resolvedViewerFromRequest(req, true);
    } catch (authError) {
      return res.status(401).json({ error: 'Authentication failed' });
    }
    const email = viewer?.email;
    if (!email) return res.status(401).json({ error: 'Unauthorized' });

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const globalRating = await syncUserRatings(user.id);
    const handles = await prisma.externalHandle.findMany({ where: { userId: user.id } });
    await invalidatePublicProfile(user.username);
    return res.json({ success: true, globalRating, handles });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Rating sync failed.' });
  }
});

profileRouter.delete('/handles/:platform/:handle', async (req, res) => {
  try {
    let viewer;
    try {
      viewer = await resolvedViewerFromRequest(req, true);
    } catch (authError) {
      return res.status(401).json({ error: 'Authentication failed' });
    }
    const email = viewer?.email;
    const { platform, handle } = req.params;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(404).json({ error: 'User not found' });

    await prisma.externalHandle.deleteMany({
      where: { userId: user.id, platform: platform as Platform, handle }
    });
    await invalidatePublicProfile(user.username);
    
    return res.json({ success: true });
  } catch (err: any) { 
    return res.status(500).json({ error: err.message }); 
  }
});

profileRouter.get('/u/:username', async (req, res) => {
  try {
    const { username } = req.params;
    const cacheEnabled = process.env.PROFILE_CACHE_ENABLED === 'true';
    const redis = cacheEnabled ? getSharedRedisConnection() : null;
    if (redis) {
      try {
        const cached = await readPublicProfileCache<unknown>(redis, username);
        if (cached) return res.json(cached);
      } catch (cacheError) {
        console.warn('[Public profile cache] Read failed; querying database:', cacheError);
      }
    }
    
    const user = await prisma.user.findFirst({
      where: { username: { equals: username, mode: 'insensitive' } },
      include: { 
        externalHandles: true,
        // Map relations for public profiles too
        topicMastery: { include: { topic: true } }, 
        activityLog: {
          orderBy: { date: 'desc' }
        },
        submissions: { 
          select: { id: true, verdict: true, createdAt: true },
          orderBy: { createdAt: 'desc' }
        },
        contestParticipants: {
          where: { standing: { isNot: null }, contest:{ status:'ENDED',rewardsProcessedAt:{not:null} } },
          include: { 
            contest: { select: { id: true, title: true, startTime: true, isRated: true, communityRated:true } }, 
            standing: true 
          },
          orderBy: { contest: { startTime: 'desc' } }
        }
      }
    });
    
    if (!user) {
      return res.status(404).json({ error: 'Coder not found in the DivineCode database.' });
    }

    let topicMasteryRecords = user.topicMastery || [];
    if (topicMasteryRecords.length === 0) {
      topicMasteryRecords = await ensureTopicMasterySnapshot(user.id);
    }

    const [totalAttempts, totalAccepted] = await Promise.all([
      prisma.submission.count({ where: { userId: user.id } }),
      prisma.submission.count({
        where: {
          userId: user.id,
          verdict: 'ACCEPTED',
          status: 'FINISHED'
        }
      })
    ]);

    const accuracy = totalAttempts > 0 ? Math.round((totalAccepted / totalAttempts) * 100) : 0;

    const matchHistory = user.contestParticipants.map(p => {
      const rBefore = p.ratingBefore;
      const rAfter = p.ratingAfter;
      return {
        contestId: p.contest.id, 
        contestName: p.contest.title, 
        date: p.contest.startTime,
        isRated: p.contest.isRated, communityRated:p.contest.communityRated, 
        rank: p.standing?.rank || '-', 
        score: p.standing?.score || 0,
        solved: p.standing?.solved || 0, 
        ratingDelta: rBefore != null && rAfter != null ? rAfter - rBefore : null,
        ratingAfter: rAfter,
        coinsEarned: rAfter != null ? p.score : null
      };
    });

    const formattedTopicMastery = topicMasteryRecords.map((tm: any) => ({
      subject: tm.topic.name,
      score: tm.ability
    }));

    const { passwordHash, email, resetPasswordToken, resetPasswordExpires, phoneOtpHash, phoneOtpExpiresAt, phone, pendingPhone, ...safeProfile } = user;

    const responseData = {
      ...safeProfile,
      topicMastery: formattedTopicMastery,
      submissions: user.submissions || [],
      stats: { totalAttempts, totalAccepted, accuracy },
      matchHistory
    };
    if (redis) {
      try {
        await writePublicProfileCache(redis, user.username, responseData);
      } catch (cacheError) {
        console.warn('[Public profile cache] Write failed:', cacheError);
      }
    }
    return res.json(responseData);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});