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
        if (cached) return res.json(cached);
      } catch (cacheError) {
        console.warn('[Community problem cache] Read failed; querying database:', cacheError);
      }
    }

    const communityProblems = await prisma.problem.findMany({
      where: {
        isCommunity: true,
        approved: true,
      },
      include: { author: true },
      orderBy: { createdAt: 'desc' },
      take: 50
    });

    if (redis) {
      try {
        await writeCommunityProblemCache(redis, communityProblems);
      } catch (cacheError) {
        console.warn('[Community problem cache] Write failed:', cacheError);
      }
    }
    
    res.json(communityProblems);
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

    const user = await prisma.user.findUnique({ where: { id: viewer.userId } });
    if (!user) return res.status(404).json({ error: "User not found" });

    const { title, videoUrl, description } = req.body;
    
    if (!title) {
      return res.status(400).json({ error: "Title is required." });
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
      include: { author: true }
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
      io.emit('new_community_post', newPost);
      io.emit('global_ticker', `🌐 ${user.username || user.name} published a new tutorial: ${title}`);
    } else {
      console.warn("[Community Hub Warning]: Socket.io instance not found.");
    }

    // Email blast so the upload reaches users who are not currently online.
    broadcastCommunityUpload(title, user.name || user.username, user.email);

    res.status(201).json({ success: true, post: newPost });
  } catch (error: any) {
    console.error("[Community Upload Error]:", error);
    res.status(500).json({ error: error.message || "Failed to upload community post." });
  }
});

// PUT /api/v2/community/problems/:id (Edit Post Endpoint)
communityRouter.put('/problems/:id', async (req, res) => {
  try {
    // Secure token validation
    const viewer = await resolvedViewerFromRequest(req, true);
    if (!viewer.userId) return res.status(401).json({ error: "Unauthorized. Invalid session token." });

    const user = await prisma.user.findUnique({ where: { id: viewer.userId } });
    if (!user) return res.status(404).json({ error: "User not found" });

    const problemId = req.params.id;
    const problem = await prisma.problem.findUnique({
      where: { id: problemId }
    });

    if (!problem) return res.status(404).json({ error: "Post not found." });

    if (problem.authorId !== user.id && user.role !== 'ADMIN') {
      return res.status(403).json({ error: "You can only edit your own posts." });
    }

    const { title, videoUrl, description } = req.body;

    const updatedPost = await prisma.problem.update({
      where: { id: problemId },
      data: {
        title: title || problem.title,
        videoUrl: videoUrl !== undefined ? videoUrl : problem.videoUrl,
        description: description || problem.description
      },
      include: { author: true }
    });
    await invalidateCommunityProblemsIfEnabled();

    const io = req.app.get('io');
    if (io) {
      io.emit('new_community_post', updatedPost); 
    }

    res.json({ success: true, post: updatedPost });
  } catch (error: any) {
    console.error("[Community Edit Error]:", error);
    res.status(500).json({ error: error.message || "Failed to update post." });
  }
});

// DELETE /api/v2/community/problems/:id
communityRouter.delete('/problems/:id', async (req, res) => {
  try {
    // Secure token validation
    const viewer = await resolvedViewerFromRequest(req, true);
    if (!viewer.userId) return res.status(401).json({ error: "Unauthorized. Invalid session token." });

    const user = await prisma.user.findUnique({ where: { id: viewer.userId } });
    if (!user) return res.status(404).json({ error: "User not found" });

    const problemId = req.params.id;
    const problem = await prisma.problem.findUnique({
      where: { id: problemId },
      include: { author: true }
    });

    if (!problem) return res.status(404).json({ error: "Post not found." });

    if (problem.authorId !== user.id && user.role !== 'ADMIN') {
      return res.status(403).json({ error: "You can only delete your own posts." });
    }

    await prisma.problem.delete({
      where: { id: problemId }
    });
    await invalidateCommunityProblemsIfEnabled();

    const io = req.app.get('io');
    if (io) {
      io.emit('post_deleted', { id: problemId });
    }

    res.json({ success: true, message: "Post deleted successfully." });
  } catch (error: any) {
    console.error("[Community Delete Error]:", error);
    res.status(500).json({ error: error.message || "Failed to delete post." });
  }
});

export default communityRouter;