/**
 * @file communityRoutes.ts
 * @author Rahul Kumar Sahoo
 * @description Route handlers for the platform API.
 */

import { Router } from 'express';
import { prisma } from '../prisma/client';
// Import the secure JWT verifier
import { resolvedViewerFromRequest } from '../modules/contests/contestRules';
import { broadcastCommunityUpload } from '../modules/email/emailService';
import { getSharedRedisConnection } from '../queues/redis';
import { communityPublicSelect, publicCommunityPost, communityVideoUrl, communityText } from '../modules/problems/communityPublicPost';
import {
  invalidateCommunityProblemCache,
  readCommunityProblemCache,
  writeCommunityProblemCache
} from '../modules/problems/communityProblemCache';

export const communityRouter = Router();

async function invalidateCommunityProblemsIfEnabled() {
  if (process.env.PROBLEM_LIST_CACHE_ENABLED !== 'true') return;
  try {
    await invalidateCommunityProblemCache(getSharedRedisConnection());
  } catch (error) {
    console.warn('[Community problem cache] Invalidation failed:', error);
  }
}

// GET /api/v2/community/problems
communityRouter.get('/problems', async (req, res) => {
  console.log("[Community Hub]: Request received for /problems"); 
  try {
    const redis = process.env.PROBLEM_LIST_CACHE_ENABLED === 'true'
      ? getSharedRedisConnection()
      : null;
    if (redis) {
      try {
        const cached = await readCommunityProblemCache<unknown[]>(redis);
        if (Array.isArray(cached)) return res.json(cached.filter((row: any) => row?.approved && row?.isCommunity && row?.visibility === 'PUBLIC').map((row: any) => publicCommunityPost(row)));
      } catch (cacheError) {
        console.warn('[Community problem cache] Read failed; querying database:', cacheError);
      }
    }

    const communityProblems = await prisma.problem.findMany({
      where: {
        isCommunity: true,
        approved: true,
        visibility: 'PUBLIC',
      },
      select: communityPublicSelect,
      orderBy: { createdAt: 'desc' },
      take: 50
    });

    if (redis) {
      try {
        await writeCommunityProblemCache(redis, communityProblems.map(publicCommunityPost));
      } catch (cacheError) {
        console.warn('[Community problem cache] Write failed:', cacheError);
      }
    }
    
    res.json(communityProblems.map(publicCommunityPost));
  } catch (error) {
    console.error("[Community Hub Error]:", error);
    res.status(500).json({ error: "Internal server error loading community hub." });
  }
});

// POST /api/v2/community/upload
communityRouter.post('/upload', async (req, res) => {
  try {
    // Secure token validation to prevent identity spoofing
    const viewer = await resolvedViewerFromRequest(req, true);
    if (!viewer.userId) return res.status(401).json({ error: "Unauthorized. Invalid session token." });

    const user = await prisma.user.findUnique({ where: { id: viewer.userId }, select: { id: true, role: true, name: true, username: true, email: true } });
    if (!user) return res.status(404).json({ error: "User not found" });

    let title: string, description: string, videoUrl: string | null;
    try {
      title = communityText(req.body?.title, 160, 'Title', true);
      description = communityText(req.body?.description ?? '', 20000, 'Description');
      videoUrl = communityVideoUrl(req.body?.videoUrl ?? null);
    } catch (error: any) {
      return res.status(400).json({ error: error.message || 'Enter valid tutorial details.' });
    }

    const newPost = await prisma.problem.create({
      data: {
        title,
        description: description || "Community submitted video tutorial.",
        videoUrl: videoUrl || null,
        authorId: user.id,
        isCommunity: true,
        approved: true,
        problemCode: `COMM-${Date.now()}-${Math.floor(Math.random()*1000)}`,
        platform: 'DIVINECODE',
        source: 'INTERNAL',
        visibility: 'PUBLIC'
      },
      select: communityPublicSelect
    });

    const systemUser = await prisma.user.upsert({
      where: { id: 'ALL' },
      update: {}, 
      create: {
        id: 'ALL',
        username: 'system_broadcast',
        email: 'system@divinecode.local',
        name: 'System Broadcast'
      }
    });

    const notification = await prisma.notification.create({
      data: {
        userId: 'ALL',
        title: "New Community Tutorial! 🎬",
        message: `${user.name || user.username} just uploaded: ${title}.`,
        link: '/community',
        type: "INFO",
        isRead: false
      }
    });
    await invalidateCommunityProblemsIfEnabled();

    const io = req.app.get('io');
    if (io) {
      console.log("[Community Hub]: Emitting new post to sockets");
      io.emit('new_notification', notification);
      io.emit('new_community_post', publicCommunityPost(newPost));
      io.emit('global_ticker', `🌐 ${user.username || user.name} published a new tutorial: ${title}`);
    } else {
      console.warn("[Community Hub Warning]: Socket.io instance not found.");
    }

    // Email blast so the upload reaches users who are not currently online.
    broadcastCommunityUpload(title, user.name || user.username, user.email);

    res.status(201).json({ success: true, post: publicCommunityPost(newPost) });
  } catch (error: any) {
    console.error("[Community Upload Error]:", error);
    res.status(500).json({ error: "Failed to upload community post." });
  }
});

// PUT /api/v2/community/problems/:id (Edit Post Endpoint)
communityRouter.put('/problems/:id', async (req, res) => {
  try {
    // Secure token validation
    const viewer = await resolvedViewerFromRequest(req, true);
    if (!viewer.userId) return res.status(401).json({ error: "Unauthorized. Invalid session token." });

    const user = await prisma.user.findUnique({ where: { id: viewer.userId }, select: { id: true, role: true, name: true, username: true, email: true } });
    if (!user) return res.status(404).json({ error: "User not found" });

    const problemId = req.params.id;
    const problem = await prisma.problem.findUnique({
      where: { id: problemId }
    });

    if (!problem || !problem.isCommunity) return res.status(404).json({ error: "Post not found." });

    if (problem.authorId !== user.id && user.role !== 'ADMIN') {
      return res.status(403).json({ error: "You can only edit your own posts." });
    }

    let title: string | undefined, description: string | undefined, videoUrl: string | null | undefined;
    try {
      title = req.body?.title === undefined ? undefined : communityText(req.body.title, 160, 'Title', true);
      description = req.body?.description === undefined ? undefined : communityText(req.body.description, 20000, 'Description');
      videoUrl = req.body?.videoUrl === undefined ? undefined : communityVideoUrl(req.body.videoUrl);
    } catch (error: any) {
      return res.status(400).json({ error: error.message || 'Enter valid tutorial details.' });
    }

    const updatedPost = await prisma.problem.update({
      where: { id: problemId },
      data: {
        title: title || problem.title,
        videoUrl: videoUrl !== undefined ? videoUrl : problem.videoUrl,
        description: description || problem.description
      },
      select: communityPublicSelect
    });
    await invalidateCommunityProblemsIfEnabled();

    const io = req.app.get('io');
    if (io && updatedPost.approved && updatedPost.visibility === 'PUBLIC') {
      io.emit('new_community_post', publicCommunityPost(updatedPost));
    }

    res.json({ success: true, post: publicCommunityPost(updatedPost) });
  } catch (error: any) {
    console.error("[Community Edit Error]:", error);
    res.status(500).json({ error: "Failed to update post." });
  }
});

// DELETE /api/v2/community/problems/:id
communityRouter.delete('/problems/:id', async (req, res) => {
  try {
    // Secure token validation
    const viewer = await resolvedViewerFromRequest(req, true);
    if (!viewer.userId) return res.status(401).json({ error: "Unauthorized. Invalid session token." });

    const user = await prisma.user.findUnique({ where: { id: viewer.userId }, select: { id: true, role: true, name: true, username: true, email: true } });
    if (!user) return res.status(404).json({ error: "User not found" });

    const problemId = req.params.id;
    const problem = await prisma.problem.findUnique({
      where: { id: problemId }
    });

    if (!problem || !problem.isCommunity) return res.status(404).json({ error: "Post not found." });

    if (problem.authorId !== user.id && user.role !== 'ADMIN') {
      return res.status(403).json({ error: "You can only delete your own posts." });
    }

    await prisma.problem.delete({
      where: { id: problemId }
    });
    await invalidateCommunityProblemsIfEnabled();

    const io = req.app.get('io');
    if (io && problem.approved && problem.visibility === 'PUBLIC') {
      io.emit('post_deleted', { id: problemId });
    }

    res.json({ success: true, message: "Post deleted successfully." });
  } catch (error: any) {
    console.error("[Community Delete Error]:", error);
    res.status(500).json({ error: "Failed to delete post." });
  }
});

export default communityRouter;