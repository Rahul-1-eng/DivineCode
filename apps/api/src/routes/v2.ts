import {incidentRouter} from './incidentRoutes';
import { resumeRouter } from './resumeRoutes';
import { learningRouter } from './learningRoutes';
import { competitionRouter } from './competitionRoutes';
import { trainingRouter } from './trainingRoutes';
import { upcomingContests } from '../modules/external-sync/contestSchedule';
import { catalogQuery, filterCatalog, getCodeforcesCatalog, resolveCatalogProblems, catalogContestInput, cachedCodeforcesRatings } from '../modules/external-sync/codeforcesCatalog';
import rateLimit from 'express-rate-limit';
import { projectMentorRouter } from './projectMentorRoutes';
import { questionImageRouter } from './questionImageRoutes';
import {contestCoverRouter} from './contestCoverRoutes';
import {coverMember,parseContestCoverInput} from '../modules/contests/contestCoverService';
import {problemDifficulty} from '../modules/ratings/problemDifficulty';
// apps/api/src/routes/v2.ts
import { Express, NextFunction, Request, Response, Router } from 'express';
import { Server } from 'socket.io';
import { prisma } from '../prisma/client';
import { enqueueJudgeSubmission, getJudgeSubmissionJobState } from '../queues/queues';
import { isJudgeSubmissionInFlight, isJudgeSubmissionTerminal } from '../queues/judgeJobState';
import { loadSubmissionReceipt } from '../modules/judge/submissionReceipt';
import { consumeSubmissionQuota, SubmissionRateLimitError } from '../modules/judge/submissionRateLimit';
import { getSharedRedisConnection } from '../queues/redis';
import { canManageContest, sanitizeContestForViewer, viewerFromRequest } from '../modules/contests/contestRules';
import { revokeContestChat } from '../modules/contests/contestSocketService';
import { discoverVideos, videoDiscoveryKey } from '../modules/problems/videoDiscoveryCache';
import { officialVideoSearch, videoSearchEnabled } from '../modules/problems/officialVideoSearch';
import { recruiterRouter } from './recruiterRoutes';
import { randomUUID } from 'crypto';
import { 
  createContestV2, listContestsV2, loadContestForViewer, reorderContestProblemV2, 
  addContestProblemV2, removeContestProblemV2, replaceContestProblemV2, registerForContestV2, approveParticipant,
  createTeamForContest, joinTeamWithInviteCode, requestToJoinTeam,
  updateContestSettingsV2, deleteContestV2, extendContestV2, getContestSubmissionsV2, overrideSubmissionPoints,
  setContestScoreboardFreeze
} from '../modules/contests/contestService';
import { syncCodeforcesContest } from '../modules/external-sync/codeforcesSyncService';
import { createQueuedContestSubmission, unlockHiddenTestCase } from '../modules/contests/submissionService';
import { judgeQueuedSubmission, executeSubmission } from '../modules/judge/judge0Service';
import { validExecutionInput } from '../modules/judge/judgeProtocol';
import { recomputeContestStandings } from '../modules/standings/standingService';
import { processContestRewards } from '../modules/ratings/ratingService';
import { previewGlicko2Placement } from '../modules/ratings/glicko2';
import {
  parseContestAnnouncementInput,
  parseContestClarificationAnswer,
  parseContestClarificationQuestion
} from '../modules/contests/contestAnnouncement';
import { contestHistoryQuerySchema, serializeContestHistory } from '../modules/contests/contestHistory';
import { contestRanklistQuerySchema, serializeContestRanklist } from '../modules/contests/contestRanklist';
import { scrapeProblemFromUrl } from '../modules/external-sync/problemScraper'; 
import { generateToughTestCases } from '../modules/ai/aiService';
import { ContestStatus } from '@prisma/client';
import axios from 'axios';
import { validateExternalProblemUrl, externalFetchOptions } from '../utils/externalProblemUrl';
import { publicTestcases } from '../utils/publicProblemData';
import { safeProblemHtml } from '../utils/safeProblemHtml';
import {validateAuthoredProblemImage} from '../utils/authoredProblemImage';
import { z } from 'zod';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import express from 'express';
import { submissionRouter } from './submissionRoutes';
import { profileRouter } from './profileRoutes';
import { interviewRouter } from './interviewRoutes'; 
import { mcqQuestions } from '../data/mcq'; 
import { searchRouter } from './searchRoutes';
import { leaderboardRouter } from '../routes/leaderboardRoutes';
import { adminRouter } from '../routes/adminRoutes';
import { notificationRouter } from './notificationRoutes';
import { authRouter } from './authRoutes';
import { aiRouter } from './aiRoutes';
import communityRoutes from './communityRoutes';
import { liveRouter } from './liveRoutes';
import { coinRouter } from './coinRoutes';
import { feedbackRouter } from './feedbackRoutes';
import { mailContestRegistered, broadcastContestCreated, emailHealth, adminEmail } from '../modules/email/emailService';

const PLATFORM_OWNER_EMAIL = (process.env.PLATFORM_OWNER_EMAIL || '').trim().toLowerCase();

async function ensurePlatformOwnerRole(user: { id: string; email: string; role?: string }) {
  if (!PLATFORM_OWNER_EMAIL) return;
  if (user.email.toLowerCase() !== PLATFORM_OWNER_EMAIL) return;
  if (user.role === 'ADMIN') return;
  await prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
}

const uploadDir = path.join(process.cwd(), 'public', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage,
  fileFilter: (_req, file, cb) => cb(null, /\.(png|jpe?g|webp|gif)$/i.test(file.originalname) && /^image\/(png|jpeg|webp|gif)$/.test(file.mimetype)),
  limits: { fileSize: 5 * 1024 * 1024 } 
});

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<any>;

function asyncRoute(handler: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res, next).catch(next);
  };
}

function statusFromError(error: Error) {
  console.error("API Error Log:", error);
  if (/not found/i.test(error.message)) return 404;
  if (/only|owner|permission|registered contest players|unauthorized|forbidden/i.test(error.message)) return 403;
  if (/required|needs|cannot|at least|already/i.test(error.message)) return 400;
  return 500;
}

function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'user';
}

async function resolveViewerUserId(viewer: ReturnType<typeof viewerFromRequest>, createIfMissing = false) {
  if (viewer.userId) {
    const byId = await prisma.user.findUnique({ where: { id: viewer.userId }, select: { id: true, email: true, role: true } });
    if (byId) { await ensurePlatformOwnerRole(byId); return byId.id; }
  }

  const email = viewer.email?.trim().toLowerCase();
  if (!email) return undefined;

  const byEmail = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, role: true } });
  if (byEmail) { await ensurePlatformOwnerRole(byEmail); return byEmail.id; }
  if (!createIfMissing) return undefined;

  const usernameSeed = slugify(viewer.name || email.split('@')[0] || 'user');
  const created = await prisma.user.upsert({
    where: { email },
    update: { name: viewer.name || undefined },
    create: {
      email,
      name: viewer.name || email.split('@')[0],
      username: `${usernameSeed}_${randomUUID().slice(0,8)}`
    }
  });
  await ensurePlatformOwnerRole(created);
  return created.id;
}

async function resolvedViewerFromRequest(req: Request, createIfMissing = false) {
  const viewer = viewerFromRequest(req);
  // Only the owner path needs the additional role synchronisation below.
  const resolvedUserId = viewer.userId && viewer.email !== PLATFORM_OWNER_EMAIL
    ? viewer.userId
    : await resolveViewerUserId(viewer, createIfMissing);
  return { ...viewer, userId: resolvedUserId };
}

async function requireContestOwner(req: Request) {
  const viewer = await resolvedViewerFromRequest(req);
  const contest = await prisma.contest.findUnique({
    where: { id: req.params.id },
    include: { createdBy: true, participants: { include: { user: true, externalHandle: true } } }
  });
  if (!contest) throw new Error('Contest not found');
  if (!canManageContest(contest, viewer)) throw new Error('Only the contest owner can perform this action');
  if (!viewer.userId) throw new Error('Unauthorized');
  return viewer;
}

async function requireJudgeAccess(submissionId: string, req: Request) {
  const workerSecret = process.env.JUDGE_WORKER_SECRET;
  const providedSecret = String(req.headers['x-worker-secret'] || '').trim();
  if (workerSecret && providedSecret && workerSecret === providedSecret) return;

  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: { 
      user: true, 
      contest: { include: { createdBy: true, participants: { include: { user: true, externalHandle: true } } } } 
    }
  });

  if (!submission) throw new Error('Submission not found');
  const viewer = viewerFromRequest(req);
  if (viewer.email && submission.user?.email === viewer.email) return;
  if (viewer.userId && submission.userId === viewer.userId) return;
  
  if (submission.contest && canManageContest(submission.contest, viewer)) return;
  throw new Error('Unauthorized to judge this submission');
}

export function mountV2Routes(app: Express, io: Server) {
  const router = Router();
  const contestAnnouncementsEnabled = process.env.CONTEST_ANNOUNCEMENTS_ENABLED === 'true';

  router.use('/training', trainingRouter);
  router.use('/incidents', incidentRouter);
  router.use('/resume', resumeRouter);
  router.use('/question-image', questionImageRouter);
  router.use('/learning', learningRouter);
  router.use('/competition', competitionRouter);
  router.get('/proxy/live-contests', asyncRoute(async (_req, res) => {
    res.set('Cache-Control','public, max-age=60');
    return res.json(await upcomingContests());
  }));

  // Chat, code and voice are registered once by setupContestSockets in index.ts.
  const publicGames = mcqQuestions.map(({id,question,options,type,concept}) =>
    ({id,question,options,type,concept}));
  router.get('/mcqs', (_req,res) => res.json(publicGames));

  // Unrated practice only. Competitive grading stays separate.
  const logicalAnswers = z.array(z.object({
    id:z.number().int(), choice:z.number().int().nonnegative()
  }).strict()).min(1).max(5);
  router.post('/mcqs/check', (req,res) => {
    res.set('Cache-Control','private, no-store');
    const input = logicalAnswers.safeParse(req.body);
    if(!input.success) return res.status(400).json({error:'Choose an option for each puzzle.'});
    const answers:Record<number,number> = {};
    let score = 0;
    for(const {id,choice} of input.data){
      const puzzle = mcqQuestions.find(q=>q.id===id && q.type==='logical');
      if(!puzzle || choice>=puzzle.options.length || id in answers)
        return res.status(400).json({error:'Check the puzzle selection and try again.'});
      answers[id]=puzzle.correctIndex;
      if(choice===puzzle.correctIndex) score++;
    }
    return res.json({score,answers});
  });

  router.post('/contests/:id/register', asyncRoute(async (req, res) => {
    // Explicitly resolve identity to guarantee ID linkage during registration
    const viewer = await resolvedViewerFromRequest(req, true);
    const contest = await registerForContestV2(req.params.id, {
      ...req.body,
      userId: viewer.userId,
      email: viewer.email,
      name: viewer.name
    });
    if (viewer.email && contest) {
      mailContestRegistered(viewer.email, { id: contest.id, title: contest.title, startTime: contest.startTime });
    }
    res.json(sanitizeContestForViewer(contest!, viewer));
  }));

  router.post('/contests/:id/scoreboard/freeze', asyncRoute(async (req, res) => {
    if (process.env.CONTEST_SCOREBOARD_CONTROLS_ENABLED !== 'true') {
      return res.status(404).json({ error: 'Manual scoreboard controls are disabled.' });
    }
    const viewer = await requireContestOwner(req);
    const result = await setContestScoreboardFreeze(req.params.id, true, viewer.userId);
    return res.json({ success: true, ...result });
  }));

  router.post('/contests/:id/scoreboard/unfreeze', asyncRoute(async (req, res) => {
    if (process.env.CONTEST_SCOREBOARD_CONTROLS_ENABLED !== 'true') {
      return res.status(404).json({ error: 'Manual scoreboard controls are disabled.' });
    }
    const viewer = await requireContestOwner(req);
    const result = await setContestScoreboardFreeze(req.params.id, false, viewer.userId);
    return res.json({ success: true, ...result });
  }));

  router.get('/contests/history', asyncRoute(async (req, res) => {
    if (process.env.CONTEST_HISTORY_ENABLED !== 'true') {
      return res.status(404).json({ error: 'Contest history is disabled' });
    }
    const viewer = await resolvedViewerFromRequest(req);
    if (!viewer.userId) return res.status(401).json({ error: 'Sign in to view your contest history.' });
    const parsed = contestHistoryQuerySchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid contest history cursor or page size.' });

    const contests = await prisma.contest.findMany({
      where: {
        status: ContestStatus.ENDED,
        participants: { some: { userId: viewer.userId, isOfficial: true } }
      },
      orderBy: [{ startTime: 'desc' }, { id: 'desc' }],
      ...(parsed.data.cursor ? { cursor: { id: parsed.data.cursor }, skip: 1 } : {}),
      take: parsed.data.limit + 1,
      select: {
        id: true,
        title: true,
        startTime: true,
        durationMinutes: true,
        type: true,
        isRated: true,
        participants: {
          where: { userId: viewer.userId, isOfficial: true },
          take: 1,
          select: {
            score: true,
            ratingBefore: true,
            ratingAfter: true,
            contestGlickoRatingBefore: true,
            contestGlickoRatingAfter: true,
            standing: { select: { rank: true, score: true, solved: true } }
          }
        }
      }
    });
    const result = serializeContestHistory(contests, parsed.data.limit);
    if (result.nextCursor) res.setHeader('X-Next-Cursor', result.nextCursor);
    return res.json(result);
  }));

  router.get('/contests/:id/ranklist', asyncRoute(async (req, res) => {
    if (process.env.CONTEST_RANKLIST_ENABLED !== 'true') {
      return res.status(404).json({ error: 'Contest ranklists are disabled' });
    }
    const parsed = contestRanklistQuerySchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid ranklist cursor or page size.' });
    const contest = await prisma.contest.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        title: true,
        startTime: true,
        durationMinutes: true,
        type: true,
        isRated: true,
        status: true
      }
    });
    if (!contest) return res.status(404).json({ error: 'Contest not found' });
    if (contest.status !== ContestStatus.ENDED) {
      return res.status(409).json({ error: 'The public ranklist is available after the contest is finalized.' });
    }
    if (parsed.data.cursor) {
      const cursorStanding = await prisma.contestStanding.findFirst({
        where: {
          participantId: parsed.data.cursor,
          contestId: contest.id,
          participant: { isOfficial: true }
        },
        select: { participantId: true }
      });
      if (!cursorStanding) return res.status(400).json({ error: 'Invalid ranklist cursor.' });
    }

    const rows = await prisma.contestStanding.findMany({
      where: { contestId: contest.id, participant: { isOfficial: true } },
      orderBy: [{ rank: 'asc' }, { participantId: 'asc' }],
      ...(parsed.data.cursor ? { cursor: { participantId: parsed.data.cursor }, skip: 1 } : {}),
      take: parsed.data.limit + 1,
      select: {
        participantId: true,
        rank: true,
        score: true,
        solved: true,
        penalty: true,
        participant: {
          select: {
            displayName: true,
            teamName: true,
            ratingBefore: true,
            ratingAfter: true,
            contestGlickoRatingBefore: true,
            contestGlickoRatingAfter: true
          }
        }
      }
    });
    const result = serializeContestRanklist(contest, rows, parsed.data.limit);
    if (result.nextCursor) res.setHeader('X-Next-Cursor', result.nextCursor);
    return res.json(result);
  }));

  router.get('/contests/:id/rating-preview', asyncRoute(async (req, res) => {
    if (process.env.CONTEST_GLICKO2_ENABLED !== 'true' || process.env.CONTEST_GLICKO2_PREVIEW_ENABLED !== 'true') {
      return res.status(404).json({ error: 'Contest rating previews are disabled' });
    }

    const viewer = await resolvedViewerFromRequest(req);
    if (!viewer.userId) return res.status(401).json({ error: 'Unauthorized' });
    const parsedRank = z.coerce.number().int().min(1).max(10000).safeParse(req.query.predictedRank);
    if (!parsedRank.success) return res.status(400).json({ error: 'Choose a valid predicted finishing rank.' });

    const contest = await prisma.contest.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        isRated: true, communityRated: true,
        status: true,
        startTime: true,
        participants: {
          where: { isOfficial: true, userId: { not: null } },
          select: {
            userId: true,
            teamId: true,
            user: {
              select: {
                id: true,
                contestGlickoRating: true,
                contestGlickoDeviation: true,
                contestGlickoVolatility: true
              }
            }
          }
        }
      }
    });
    if (!contest) return res.status(404).json({ error: 'Contest not found' });
    if (!contest.isRated || contest.communityRated || contest.status !== ContestStatus.SCHEDULED || contest.startTime <= new Date()) {
      return res.status(409).json({ error: 'Rating previews are available only before a scheduled rated contest.' });
    }
    if (contest.participants.some((participant) => participant.teamId)) {
      return res.status(409).json({ error: 'Rating previews are not available for team contests yet.' });
    }

    const userParticipant = contest.participants.find((participant) => participant.userId === viewer.userId);
    if (!userParticipant?.user) return res.status(403).json({ error: 'Official contest registration is required.' });
    const participantCount = contest.participants.length;
    if (parsedRank.data > participantCount) {
      return res.status(400).json({ error: 'Predicted rank cannot exceed the current official participant count.' });
    }

    const entries = contest.participants.flatMap((participant) => participant.user ? [{
      userId: participant.user.id,
      rating: participant.user.contestGlickoRating,
      deviation: participant.user.contestGlickoDeviation,
      volatility: participant.user.contestGlickoVolatility,
      rank: participant.user.id === viewer.userId ? parsedRank.data : participantCount
    }] : []);
    const update = previewGlicko2Placement(entries, viewer.userId, parsedRank.data);
    return res.json({
      success: true,
      preview: {
        ratingBefore: update.ratingBefore,
        estimatedRatingAfter: update.ratingAfter,
        estimatedChange: update.ratingAfter - update.ratingBefore,
        deviationBefore: update.deviationBefore,
        estimatedDeviationAfter: update.deviationAfter,
        predictedRank: parsedRank.data,
        participantCount,
        assumptions: 'Other official participants are ordered by current contest rating; actual ranks, ties, withdrawals, and team results will change the official update.'
      }
    });
  }));

  router.get('/contests/:id/announcements', asyncRoute(async (req, res) => {
    if (!contestAnnouncementsEnabled) return res.status(404).json({ error: 'Contest announcements are disabled' });
    if (!req.user || typeof req.user === 'string' || typeof req.user.id !== 'string') return res.status(401).json({ error: 'Unauthorized' });
    const viewer = await resolvedViewerFromRequest(req);
    if (!viewer.userId) return res.status(401).json({ error: 'Unauthorized' });

    const contest = await prisma.contest.findUnique({
      where: { id: req.params.id },
      include: { createdBy: true, participants: { select: { userId: true } } }
    });
    if (!contest) return res.status(404).json({ error: 'Contest not found' });
    const isOwner = canManageContest(contest, viewer);
    const isParticipant = contest.participants.some(participant => participant.userId === viewer.userId);
    if (!isOwner && !isParticipant) return res.status(403).json({ error: 'Contest registration required' });

    const announcements = await prisma.contestAnnouncement.findMany({
      where: { contestId: contest.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
      select: {
        id: true,
        title: true,
        message: true,
        createdAt: true,
        author: { select: { name: true, username: true } }
      }
    });
    const clarifications = await prisma.contestClarification.findMany({
      where: {
        contestId: contest.id,
        ...(isOwner ? {} : { OR: [{ answeredAt: { not: null } }, { askedById: viewer.userId }] })
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
      select: {
        id: true,
        question: true,
        answer: true,
        createdAt: true,
        answeredAt: true,
        askedBy: { select: { name: true, username: true } },
        answeredBy: { select: { name: true, username: true } }
      }
    });
    res.json({ announcements, clarifications });
  }));

  router.post('/contests/:id/announcements', asyncRoute(async (req, res) => {
    if (!contestAnnouncementsEnabled) return res.status(404).json({ error: 'Contest announcements are disabled' });
    if (!req.user || typeof req.user === 'string' || typeof req.user.id !== 'string') return res.status(401).json({ error: 'Unauthorized' });
    const viewer = await requireContestOwner(req);
    if (!viewer.userId) return res.status(401).json({ error: 'Unauthorized' });
    const parsedInput = parseContestAnnouncementInput(req.body);
    if (!parsedInput.success) return res.status(400).json({ error: 'Announcement title or message is invalid' });

    const announcement = await prisma.contestAnnouncement.create({
      data: { ...parsedInput.data, contestId: req.params.id, authorId: viewer.userId },
      select: {
        id: true,
        title: true,
        message: true,
        createdAt: true,
        author: { select: { name: true, username: true } }
      }
    });
    res.status(201).json({ announcement });
  }));

  router.post('/contests/:id/clarifications', asyncRoute(async (req, res) => {
    if (!contestAnnouncementsEnabled) return res.status(404).json({ error: 'Contest communications are disabled' });
    if (!req.user || typeof req.user === 'string' || typeof req.user.id !== 'string') return res.status(401).json({ error: 'Unauthorized' });
    const viewer = await resolvedViewerFromRequest(req);
    if (!viewer.userId) return res.status(401).json({ error: 'Unauthorized' });
    const parsedInput = parseContestClarificationQuestion(req.body);
    if (!parsedInput.success) return res.status(400).json({ error: 'Clarification question is invalid' });

    const contest = await prisma.contest.findUnique({
      where: { id: req.params.id },
      include: { createdBy: true, participants: { select: { userId: true } } }
    });
    if (!contest) return res.status(404).json({ error: 'Contest not found' });
    const isParticipant = contest.participants.some(participant => participant.userId === viewer.userId);
    if (!canManageContest(contest, viewer) && !isParticipant) return res.status(403).json({ error: 'Contest registration required' });

    const clarification = await prisma.contestClarification.create({
      data: { ...parsedInput.data, contestId: contest.id, askedById: viewer.userId },
      select: {
        id: true,
        question: true,
        answer: true,
        createdAt: true,
        answeredAt: true,
        askedBy: { select: { name: true, username: true } },
        answeredBy: { select: { name: true, username: true } }
      }
    });
    res.status(201).json({ clarification });
  }));

  router.post('/contests/:id/clarifications/:clarificationId/answer', asyncRoute(async (req, res) => {
    if (!contestAnnouncementsEnabled) return res.status(404).json({ error: 'Contest communications are disabled' });
    if (!req.user || typeof req.user === 'string' || typeof req.user.id !== 'string') return res.status(401).json({ error: 'Unauthorized' });
    const viewer = await requireContestOwner(req);
    if (!viewer.userId) return res.status(401).json({ error: 'Unauthorized' });
    const parsedInput = parseContestClarificationAnswer(req.body);
    if (!parsedInput.success) return res.status(400).json({ error: 'Clarification answer is invalid' });

    const updated = await prisma.contestClarification.updateMany({
      where: { id: req.params.clarificationId, contestId: req.params.id, answeredAt: null },
      data: { ...parsedInput.data, answeredById: viewer.userId, answeredAt: new Date() }
    });
    if (updated.count !== 1) return res.status(409).json({ error: 'Clarification is unavailable or already answered' });
    const clarification = await prisma.contestClarification.findUnique({
      where: { id: req.params.clarificationId },
      select: {
        id: true,
        question: true,
        answer: true,
        createdAt: true,
        answeredAt: true,
        askedBy: { select: { name: true, username: true } },
        answeredBy: { select: { name: true, username: true } }
      }
    });
    res.json({ clarification });
  }));
  
  router.post('/contests/:id/participants/:participantId/approve', asyncRoute(async (req, res) => {
    const viewer = await resolvedViewerFromRequest(req);
    if (!viewer.userId) throw new Error("Unauthorized");
    const updated = await approveParticipant(req.params.id, req.params.participantId, viewer.userId);
    res.json({ success: true, participant: updated });
  }));

  router.post('/contests/:id/team/create', asyncRoute(async (req, res) => {
    const viewer = await resolvedViewerFromRequest(req, true);
    if (!viewer.userId) throw new Error("Unauthorized");
    const { teamName, codeforcesHandle, isOfficial } = req.body;
    if (!teamName || !teamName.trim()) throw new Error("Team name is required");
    
    await createTeamForContest(req.params.id, teamName.trim(), viewer.userId, codeforcesHandle, Boolean(isOfficial));
    const contest = await loadContestForViewer(req.params.id);
    res.json(sanitizeContestForViewer(contest!, viewer));
  }));

  router.post('/contests/:id/team/join-invite', asyncRoute(async (req, res) => {
    const viewer = await resolvedViewerFromRequest(req, true);
    if (!viewer.userId) throw new Error("Unauthorized");
    const { inviteCode, codeforcesHandle, isOfficial } = req.body;
    if (!inviteCode) throw new Error("Invite code is required");
    
    await joinTeamWithInviteCode(req.params.id, inviteCode, viewer.userId, codeforcesHandle, Boolean(isOfficial));
    const contest = await loadContestForViewer(req.params.id);
    res.json(sanitizeContestForViewer(contest!, viewer));
  }));

  router.post('/contests/:id/team/request-join', asyncRoute(async (req, res) => {
    const viewer = await resolvedViewerFromRequest(req, true);
    if (!viewer.userId) throw new Error("Unauthorized");
    const { teamName, teamId, codeforcesHandle } = req.body;
    const teamTarget = teamId || teamName;
    if (!teamTarget) throw new Error("Team is required");
    
    await requestToJoinTeam(req.params.id, teamTarget, viewer.userId, codeforcesHandle);
    const contest = await loadContestForViewer(req.params.id);
    res.json(sanitizeContestForViewer(contest!, viewer));
  }));

  router.post('/contests/:id/unregister', asyncRoute(async (req, res) => {
    const viewer = await resolvedViewerFromRequest(req, true);
    if (!viewer.userId) throw new Error("Unauthorized to unregister. User ID missing.");
    const contestId = req.params.id;
    
    const participant = await prisma.contestParticipant.findFirst({
        where: { contestId, userId: viewer.userId }
    });

    if (participant) {
        await prisma.contestParticipant.delete({ where: { id: participant.id } });
        revokeContestChat(req.app.get('io'),viewer.userId,contestId,participant.teamId);
        await recomputeContestStandings(contestId);
    }
    
    const updatedContest = await loadContestForViewer(contestId);
    res.json(sanitizeContestForViewer(updatedContest!, viewer));
  }));

  router.post('/contests/:id/virtual', asyncRoute(async (req, res) => {
    const { id } = req.params;
    const viewer = await resolvedViewerFromRequest(req, true);
    
    if (!viewer.userId) {
      throw new Error('You must be logged in to start a virtual contest.');
    }

    const original = await prisma.contest.findUnique({
      where: { id },
      include: { problems: true }
    });

    if (!original) throw new Error('Contest not found');
    if (original.status !== 'ENDED') {
      throw new Error('You can only run a virtual match on a contest that has already ended.');
    }

    const virtualContest = await prisma.contest.create({
      data: {
        title: `[Virtual] ${original.title}`,
        inviteCode: Math.random().toString(36).substring(2, 8).toUpperCase(), 
        type: 'SOLO',
        status: 'RUNNING',
        startTime: new Date(),
        endTime: new Date(Date.now() + (original.durationMinutes * 60000)),
        durationMinutes: original.durationMinutes,
        isRated: false, 
        createdBy: { connect: { id: viewer.userId } }, 
        allowTeamSubmissionView: false,
        hideProblemMetaDuringContest: true,
        
        problems: {
          create: original.problems.map(p => ({
            problemId: p.problemId,
            interviewQuestionId: p.interviewQuestionId,
            titleSnapshot: p.titleSnapshot,
            platform: p.platform,
            externalId: p.externalId,
            externalUrl: p.externalUrl,
            index: p.index,
            label: p.label,
            points: p.points,
            isMCQ: p.isMCQ,
            mcqData: p.mcqData ? JSON.parse(JSON.stringify(p.mcqData)) : undefined,
            mcqTimeLimitSeconds: p.mcqTimeLimitSeconds,
            customDescription: p.customDescription,
            imageUrl:validateAuthoredProblemImage(p.imageUrl),
            customTestCases: p.customTestCases ? JSON.parse(JSON.stringify(p.customTestCases)) : undefined,
            order: p.order
          }))
        },
        
        participants: {
          create: {
            userId: viewer.userId,
            displayName: viewer.name || 'Virtual Coder',
            role: 'PARTICIPANT',
            isOfficial: false 
          }
        }
      }
    });

    res.json({ success: true, virtualContestId: virtualContest.id });
  }));

  router.post('/upload-image', (req, res, next) => { if (!req.user) return res.status(401).json({ error: 'Sign in first' }); next(); }, upload.single('image'), asyncRoute(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No image provided' });
    const imageUrl = `/uploads/${req.file.filename}`;
    res.status(200).json({ success: true, url: imageUrl });
  }));

  router.get('/proxy/problem', rateLimit({windowMs:60_000,limit:20,standardHeaders:true,legacyHeaders:false}), async (req, res) => {
    const url = req.query.url;
    if (typeof url !== 'string') return res.status(400).json({error:'URL required'});
    try { validateExternalProblemUrl(url); } catch { return res.status(400).json({error:'Unsupported coding platform URL'}); }
    const result=await scrapeProblemFromUrl(url);
    if(result.requiresRedirect)return res.json({requiresRedirect:true,url:result.originalUrl,testcases:[]});
    return res.json({success:true,title:result.title,html:result.descriptionHtml,testcases:result.testcases,url:result.originalUrl});
  });

  // Deploy debugging: reports whether THIS server can log into Gmail SMTP.
  // Pass ?key=<CRON_SECRET> to also deliver a real test mail to the admin inbox.
  router.get('/email/health', async (req, res) => {
    const withTest = !!process.env.CRON_SECRET && req.query.key === process.env.CRON_SECRET;
    const result = await emailHealth(withTest ? adminEmail() : undefined);
    res.json(result);
  });

  // Only the documented YouTube Data API is used when a dedicated key is
  // configured. Otherwise the UI presents a normal official search link.
  router.get('/proxy/youtube-search', rateLimit({windowMs:60_000,limit:20,standardHeaders:true,legacyHeaders:false}), async (req, res) => {
    const q=req.query.q;
    if(!videoDiscoveryKey(q))return res.status(400).json({error:'A short search query is required'});
    if(!videoSearchEnabled())return res.json({success:false,videos:[],mode:'official-link'});
    const sort=req.query.sort==='recent'?'recent':'relevance';
    const videos=await discoverVideos(q,value=>officialVideoSearch(value,sort),sort);
    res.json({success:videos.length>0,videos,mode:'youtube-data-api'});
  });

  router.get('/problems/catalog', rateLimit({ windowMs: 60_000, limit: 40, standardHeaders: true, legacyHeaders: false }), asyncRoute(async (req, res) => {
    const query = catalogQuery.safeParse(req.query);
    if (!query.success) return res.status(400).json({ error: 'Invalid topic, rating range or pagination.' });
    try {
      const catalog = await getCodeforcesCatalog();
      res.setHeader('Cache-Control', 'public, max-age=60');
      return res.json({ ...filterCatalog(catalog.problems, query.data), source: 'Codeforces', fetchedAt: new Date(catalog.fetchedAt).toISOString(), stale: Date.now() - catalog.fetchedAt >= 15 * 60_000 });
    } catch { return res.status(503).json({ error: 'Codeforces is temporarily unavailable. Try again in one minute.' }); }
  }));

  router.get('/problems/lookup', asyncRoute(async (req, res) => {
    const { platform, code } = req.query;
    const cleanCode = String(code).replace(/\s+/g, '').toUpperCase();
    const cfMatch = cleanCode.match(/^(\d+)([A-Z][0-9]?)$/);
    
    res.json({ 
      title: `${platform} Problem ${cleanCode}`, 
      platform, 
      code: cleanCode, 
      externalId: cleanCode, 
      contestCode: cfMatch?.[1],
      problemIndex: cfMatch?.[2],
      url: platform === 'Codeforces' 
        ? (cfMatch ? `https://codeforces.com/problemset/problem/${cfMatch[1]}/${cfMatch[2]}` : '') 
        : '' 
    });
  }));

  router.post('/contests/:id/problems', asyncRoute(async (req, res) => {
    const viewer = await requireContestOwner(req);
    const contest = await addContestProblemV2(req.params.id, req.body, viewer.userId);
    res.json(sanitizeContestForViewer(contest!, viewer));
  }));

  router.put('/contests/:id/problems/:problemId', asyncRoute(async (req, res) => {
    const viewer = await requireContestOwner(req);
    const contest = await replaceContestProblemV2(req.params.id, req.params.problemId, req.body, viewer.userId);
    res.json(sanitizeContestForViewer(contest!, viewer));
  }));

  router.put('/contests/:id/problems/:problemId/reorder', asyncRoute(async (req, res) => {
    const viewer = await requireContestOwner(req);
    const contest = await reorderContestProblemV2(req.params.id, req.params.problemId, req.body?.direction || 'UP', viewer.userId);
    res.json(sanitizeContestForViewer(contest!, viewer));
  }));

  router.delete('/contests/:id/problems/:problemId', asyncRoute(async (req, res) => {
    const viewer = await requireContestOwner(req);
    const contest = await removeContestProblemV2(req.params.id, req.params.problemId, viewer.userId);
    res.json(sanitizeContestForViewer(contest!, viewer));
  }));

  // Fully resolve Viewer Identity so Owner Controls are enabled on the GET route!
  router.get('/contests', asyncRoute(async (req, res) => {
    const viewer = await resolvedViewerFromRequest(req);
    const contests = await listContestsV2();
    res.json(contests.map(c => sanitizeContestForViewer(c, viewer)));
  }));

  router.post('/contests', asyncRoute(async (req, res) => {
    const viewer = await resolvedViewerFromRequest(req, true);
    if (!viewer.userId) throw new Error("Unauthorized: Must be logged in to create a mashup.");

    if (req.body.isRated !== undefined && typeof req.body.isRated !== 'boolean') {
      return res.status(400).json({error:'Choose rated or unrated.'});
    }
    const payload = { ...req.body, ownerUserId: viewer.userId };
    if(req.body.cover!==undefined){
      if(!coverMember(viewer))return res.status(403).json({error:'A member account is required to publish a custom cover.'});
      const cover=parseContestCoverInput(req.body.cover);
      if(!cover)return res.status(400).json({error:'Choose a valid compact cover and confirm public visibility.'});
      payload.cover=cover;
    }
    if (req.body.catalogProblemIds !== undefined) {
      const ids = z.array(z.string()).min(1).max(26).safeParse(req.body.catalogProblemIds);
      if (!ids.success || new Set(ids.data).size !== ids.data.length) return res.status(400).json({ error: 'Choose 1–26 distinct catalog problems.' });
      try { payload.problems = (await resolveCatalogProblems(ids.data)).map(catalogContestInput); }
      catch { return res.status(400).json({ error: 'Unable to validate the selected catalog problems. Refresh the catalog and try again.' }); }
    }
    const contest = await createContestV2(payload);
    req.app.get('io')?.emit('global_ticker', `⚡ Mashup Room Created: "${contest.title}" by ${viewer.name}`);

    // Everyone hears about the new contest — bell notification + email blast.
    const creatorName = viewer.name || 'A DivineCode user';
    prisma.user.upsert({
      where: { id: 'ALL' },
      update: {},
      create: { id: 'ALL', username: 'system_broadcast', email: 'system@divinecode.local', name: 'System Broadcast' }
    }).then(() => prisma.notification.create({
      data: {
        userId: 'ALL',
        title: '🏆 New Contest Created',
        message: `${creatorName} created "${contest.title}" — register now!`,
        link: `/contests/${contest.id}`,
        type: 'INFO',
        isRead: false
      }
    })).then(notification => {
      req.app.get('io')?.emit('new_notification', notification);
    }).catch(err => console.error('[Contest Broadcast Notification Error]', err?.message));

    broadcastContestCreated({ id: contest.id, title: contest.title, startTime: contest.startTime }, creatorName, viewer.email);

    res.status(201).json(sanitizeContestForViewer(contest, viewer));
  }));

  router.put('/contests/:id', asyncRoute(async (req, res) => {
    const viewer = await requireContestOwner(req);
    const contest = await updateContestSettingsV2(req.params.id, req.body, viewer.userId);
    res.json(sanitizeContestForViewer(contest!, viewer));
  }));

  router.delete('/contests/:id', asyncRoute(async (req, res) => {
    const viewer = await requireContestOwner(req);
    await deleteContestV2(req.params.id, viewer.userId);
    res.json({ success: true });
  }));

  router.post('/contests/:id/extend', asyncRoute(async (req, res) => {
    const viewer = await requireContestOwner(req);
    const minutes = Math.max(1, Number(req.body?.minutes || 0));
    const contest = await extendContestV2(req.params.id, minutes, viewer.userId);
    res.json(sanitizeContestForViewer(contest!, viewer));
  }));

  router.post('/contests/:id/finalize', asyncRoute(async (req, res) => {
    const viewer = await requireContestOwner(req);
    
    const contest = await prisma.contest.findUnique({ where: { id: req.params.id } });
    if (!contest) throw new Error('Contest not found');

    if (contest.status === 'CANCELLED') return res.status(409).json({ error:'Cancelled contests cannot be finalized.' });
    const pending = await prisma.submission.count({where:{contestId:contest.id,status:{in:['QUEUED','RUNNING']}}});
    if (pending) return res.status(409).json({ error:'Submissions are still being judged. Retry when judging is complete.' });
    if (contest.status !== 'ENDED') {
      const now = new Date();
      await prisma.contest.update({
        where: { id: contest.id },
        data: { status: ContestStatus.ENDED, endTime: contest.endTime > now ? now : contest.endTime }
      });
    }

    await recomputeContestStandings(req.params.id, { forceRefresh: true });
    const rewards = await processContestRewards(req.params.id);
    const updatedContest = await loadContestForViewer(req.params.id);
    req.app.get('io')?.to(`contest:${req.params.id}`).emit('standings:update', { contestId: req.params.id });
    
    res.json({ 
      success: true, 
      message: 'Contest results are ready.',
      rewards, 
      contest: sanitizeContestForViewer(updatedContest!, viewer) 
    });
  }));

  router.get('/contests/:id/submissions', asyncRoute(async (req, res) => {
    const viewer = await resolvedViewerFromRequest(req);
    const submissions = await getContestSubmissionsV2(req.params.id, viewer.userId, viewer.email);
    res.json(submissions);
  }));

  router.post('/contests/:id/sync/codeforces', asyncRoute(async (req, res) => {
    const viewer = await resolvedViewerFromRequest(req);
    const contest = await loadContestForViewer(req.params.id);
    if (!contest) throw new Error('Contest not found');
    const sanitized = sanitizeContestForViewer(contest, viewer);
    if (!sanitized?.canManage && !sanitized?.viewerMember) throw new Error('Only registered contest players can sync submissions.');
    const result = await syncCodeforcesContest(req.params.id);
    io.to(`contest:${req.params.id}`).emit('standings:update', { contestId: req.params.id, standings: result.standings });
    res.json(result);
  }));

  router.post('/contests/:id/submissions/:submissionId/override', asyncRoute(async (req, res) => {
    const viewer = await requireContestOwner(req);
    const contest = await overrideSubmissionPoints(req.params.id, req.params.submissionId, Number(req.body.manualPoints), viewer.userId!);
    io.to(`contest:${req.params.id}`).emit('standings:update', { contestId: req.params.id });
    res.json(sanitizeContestForViewer(contest!, viewer));
  }));

  // Fully resolve Viewer Identity so Owner Controls are enabled on the GET route!
  router.get('/contests/:id', asyncRoute(async (req, res) => {
    const viewer = await resolvedViewerFromRequest(req);
    const contest = await loadContestForViewer(req.params.id);
    if (!contest) throw new Error('Contest not found');
    res.json(sanitizeContestForViewer(contest, viewer));
  }));

  router.post('/contests/:id/problems/mashup', asyncRoute(async (req, res) => {
    const viewer = await requireContestOwner(req);
    const { type, url, customData, mcqData, generateAiTests } = req.body;
    const contestId = req.params.id;

    const existingCount = await prisma.contestProblem.count({ where: { contestId } });
    const nextLabel = String.fromCharCode(65 + existingCount);

    if (type === 'URL' && req.body.catalogId) {
      let selected;
      try { [selected] = await resolveCatalogProblems([String(req.body.catalogId)]); }
      catch { return res.status(400).json({ error: 'Catalog problem unavailable. Refresh and retry.' }); }
      const duplicate = await prisma.contestProblem.findFirst({ where: { contestId, OR: [{ externalId: selected.id }, { externalUrl: selected.url }] } });
      if (duplicate) return res.status(409).json({ error: 'Problem already included in this contest.' });
      const contest = await addContestProblemV2(contestId, catalogContestInput(selected), viewer.userId);
      return res.json(sanitizeContestForViewer(contest!, viewer));
    }

    if (type === 'URL' && url) {
      try { validateExternalProblemUrl(url); } catch { return res.status(400).json({ error: "Unsupported coding platform URL" }); }
      let scrapedTitle = 'External Problem Resource';
      let scrapedHtml = `<div style="text-align:center;"><a href="${url}">View Problem Here</a></div>`;
      let platform = 'OTHER';
      let scrapedTestcases: any[] = [];
      let hasNativeStatement=false;

      try {
        const data = await scrapeProblemFromUrl(url);
        if (data && data.title) {
          scrapedTitle = data.title;
          scrapedHtml = data.descriptionHtml;
          platform = data.platform || 'OTHER';
          scrapedTestcases = data.testcases || [];
          hasNativeStatement=!!data.success&&!data.requiresRedirect&&!!data.descriptionHtml;
        }
      } catch (err) {}

      if (generateAiTests && hasNativeStatement && scrapedHtml.length > 50) {
         const aiCases = await generateToughTestCases(scrapedHtml);
         if (aiCases && aiCases.length > 0) {
             const formattedAiCases = aiCases.map((c: any) => ({ ...c, isPublic: false }));
             scrapedTestcases = [...scrapedTestcases, ...formattedAiCases];
         }
      }

      const problem = await prisma.problem.create({
        data: {
          title: scrapedTitle, description: scrapedHtml, platform: platform as any, source: 'EXTERNAL', url, problemCode: `SCRAPED-${Date.now()}`, visibility: 'PUBLIC',
          testcases: {
             create: scrapedTestcases.map((c: any, i: number) => ({
                input: c.input,
                expectedOutput: c.expectedOutput,
                order: i,
                isPublic: c.isPublic !== false,
                type: c.isPublic === false ? 'HIDDEN' : 'SAMPLE'
             }))
          }
        }
      });

      const updatedProblem = await prisma.contestProblem.create({
        data: { contestId, problemId: problem.id, points: 100, titleSnapshot: problem.title, index: existingCount, label: nextLabel, platform: platform as any, externalUrl: url, requiresRedirect: true }
      });
      const contest = await loadContestForViewer(contestId);
      return res.json(sanitizeContestForViewer(contest!, viewer));
    }

    if (type === 'MCQ' && mcqData) {
      let defaultTrack = await prisma.interviewTrack.findFirst();
      if (!defaultTrack) defaultTrack = await prisma.interviewTrack.create({ data: { slug: 'theory', title: 'Theory Track', type: 'DSA' } });

      const newMcqRow = await prisma.interviewQuestion.create({
        data: { 
          title: mcqData.prompt.substring(0, 30) + '...', 
          prompt: mcqData.prompt, 
          trackId: defaultTrack.id, 
          options: mcqData.options, 
          correctIndices: mcqData.correctIndices, 
          isMultiple: mcqData.correctIndices.length > 1, 
          difficulty: 'Medium' 
        }
      });

      await prisma.contestProblem.create({
        data: { 
          contestId, 
          interviewQuestionId: newMcqRow.id, 
          points: 50, 
          titleSnapshot: newMcqRow.title, 
          index: existingCount, 
          label: nextLabel, 
          platform: 'DIVINECODE', 
          isMCQ: true,
          mcqTimeLimitSeconds: Number(mcqData.timeLimit || req.body.mcqTimeLimitSeconds || 0)
        } as any 
      });
      const contest = await loadContestForViewer(contestId);
      return res.json(sanitizeContestForViewer(contest!, viewer));
    }

    if (type === 'CUSTOM' && customData) {
      // Preserve optional authored images in the existing contest-only field.
      // Do not put them in public problem rows, summaries or remote upload storage.
      let authoredImage:string|null=null;
      if(customData.imageUrl!==undefined&&customData.imageUrl!==null&&customData.imageUrl!==''){
        if(!viewer.email||viewer.email.endsWith('@guest.invalid'))return res.status(403).json({error:'A member account is required to attach an image.'});
        authoredImage=validateAuthoredProblemImage(customData.imageUrl);
        if(!authoredImage)return res.status(400).json({error:'Invalid illustration. Choose a bounded PNG or JPEG image.'});
        if(existingCount>=26)return res.status(400).json({error:'This contest already contains 26 problems.'});
      }
      const cleanTitle=typeof customData.title==='string'?customData.title.trim():'';
      const cleanDescription=safeProblemHtml(customData.description);
      if(!cleanTitle||cleanTitle.length>180||typeof customData.description!=='string'||customData.description.length>24000||!cleanDescription.trim())return res.status(400).json({error:'Provide a title and readable statement within the authoring limits.'});
      let customCases = customData.testcases || [];
      
      if (!Array.isArray(customCases) || !customCases.length || customCases.length > 100 || customCases.some((c: any) => typeof c?.input !== 'string' || typeof c?.expectedOutput !== 'string' || c.input.length>64000 || c.expectedOutput.length>64000)) {
        return res.status(400).json({ error: 'Provide 1–100 reviewed test cases with expected outputs before publishing.' });
      }

      const problem = await prisma.problem.create({
        data: {
          title: cleanTitle, description: cleanDescription, platform: 'DIVINECODE', source: 'INTERNAL', problemCode: `CUSTOM-${Date.now()}`, visibility: 'PUBLIC',
          testcases: { 
            create: customCases.map((c: any, i: number) => ({ 
              input: c.input, 
              expectedOutput: c.expectedOutput, 
              order: i, 
              isPublic: c.isPublic !== false, 
              type: c.isPublic === false ? 'HIDDEN' : 'SAMPLE' 
            })) 
          }
        }
      });
      
      await prisma.contestProblem.create({
        data: { 
          contestId, 
          problemId: problem.id, 
          points: 100, 
          titleSnapshot: problem.title, 
          customDescription: cleanDescription,
          imageUrl: authoredImage,
          index: existingCount, 
          label: nextLabel, 
          platform: 'DIVINECODE',
          isMCQ: false,
          mcqTimeLimitSeconds: Number(customData.time || 0)
        } as any
      });
      const contest = await loadContestForViewer(contestId);
      return res.json(sanitizeContestForViewer(contest!, viewer));
    }

    res.status(400).json({ error: 'Bad type parsing' });
  }));

  router.post('/contests/:id/problems/:problemId/unlock-testcase', asyncRoute(async (req, res) => {
    const viewer = await resolvedViewerFromRequest(req);
    const testcase = await unlockHiddenTestCase(req.params.id, req.params.problemId, viewer);
    res.json({ success: true, testcase });
  }));

  router.post('/contests/:id/submissions', asyncRoute(async (req, res) => {
    const viewer = await resolvedViewerFromRequest(req);
    const asyncSubmissionsEnabled = process.env.ASYNC_SUBMISSIONS_ENABLED === 'true';
    if (asyncSubmissionsEnabled) {
      if (!viewer.userId) return res.status(401).json({ error: 'Sign in before submitting.' });
      const configuredLimit = Number(process.env.SUBMISSION_RATE_LIMIT_PER_MINUTE || 10);
      const limit = Number.isInteger(configuredLimit) && configuredLimit > 0 ? configuredLimit : 10;
      try {
        await consumeSubmissionQuota(getSharedRedisConnection(), viewer.userId, limit);
      } catch (error) {
        if (error instanceof SubmissionRateLimitError) return res.status(429).json({ error: error.message });
        console.error('[Submissions] Rate limiter unavailable:', error);
        return res.status(503).json({ error: 'Submission protection is temporarily unavailable. Please retry.' });
      }
    }

    const submission = await createQueuedContestSubmission({
      contestId: req.params.id, contestProblemId: String(req.body.contestProblemId || req.body.problemId || ''),
      viewer: viewer, language: req.body.language, code: req.body.code
    });

    if (!('id' in submission)) return res.status(201).json(submission);

    if (asyncSubmissionsEnabled) {
      try {
        const job = await enqueueJudgeSubmission(submission.id);
        return res.status(201).json({ ...submission, queued: true, jobId: job.id });
      } catch (error) {
        // Keep the existing synchronous /judge?wait=true fallback available to older and current clients.
        console.error(`[Submissions] Queue unavailable for ${submission.id}; using synchronous fallback:`, error);
      }
    }

    return res.status(201).json(submission);
  }));

  router.get('/submissions/:id/receipt', asyncRoute(async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const viewer = viewerFromRequest(req);
    if (!viewer.userId) return res.status(401).json({ error: 'Sign in to check your submission.' });
    const submission = await loadSubmissionReceipt(viewer.userId, req.params.id);
    if (!submission) return res.status(404).json({ error: 'Submission receipt not found.' });
    return res.json({ submission });
  }));

  router.get('/submissions/:id/status', asyncRoute(async (req, res) => {
    if (process.env.ASYNC_SUBMISSIONS_ENABLED !== 'true') return res.sendStatus(404);
    const viewer = await resolvedViewerFromRequest(req);
    const submission = await prisma.submission.findUnique({
      where: { id: req.params.id },
      include: { testResults: { orderBy: { index: 'asc' } } }
    });

    if (!submission) return res.status(404).json({ error: 'Submission not found' });
    if (!viewer.userId || viewer.userId !== submission.userId) return res.status(403).json({ error: 'Forbidden' });
    return res.json({ ok: true, submission, testResults: submission.testResults });
  }));

  router.post('/submissions/:id/judge', asyncRoute(async (req, res) => {
    await requireJudgeAccess(req.params.id, req);
    
    if (String(req.query.wait || req.body?.wait || '') !== 'true') {
      const job = await enqueueJudgeSubmission(req.params.id);
      res.status(202).json({ ok: true, queued: true, job });
      return;
    }

    const persistedSubmission = await prisma.submission.findUnique({
      where: { id: req.params.id },
      include: { testResults: { orderBy: { index: 'asc' } } }
    });
    if (persistedSubmission && isJudgeSubmissionTerminal(persistedSubmission.status)) {
      return res.json({
        ok: true,
        submission: persistedSubmission,
        standings: null,
        testResults: persistedSubmission.testResults
      });
    }

    let state:string|null;
    // A Redis outage must not silently leave a confirmed submission waiting forever.
    // If async judging might already own the job, don't concurrently grade when
    // queue state cannot be verified. The receipt remains recoverable.
    let queueTimer:ReturnType<typeof setTimeout>|undefined;
    try {
      state=await Promise.race([getJudgeSubmissionJobState(req.params.id),new Promise<never>((_,reject)=>{queueTimer=setTimeout(()=>reject(new Error('queue status timeout')),3000);})]);
    }catch{
      if(process.env.ASYNC_SUBMISSIONS_ENABLED==='true')return res.status(202).json({ok:true,queued:true,submission:persistedSubmission,standings:null,error:'Queue status unavailable. Check your saved submission receipt shortly.'});
      state=null;
    }finally{if(queueTimer)clearTimeout(queueTimer);}
    if (isJudgeSubmissionInFlight(state)) {
      const deadline = Date.now() + 20000;
      let submission = null;
      while (Date.now() < deadline) {
        submission = await prisma.submission.findUnique({
          where: { id: req.params.id },
          include: { testResults: { orderBy: { index: 'asc' } } }
        });
        if (!submission || submission.status === 'FINISHED' || submission.status === 'FAILED') break;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      if (!submission) return res.status(404).json({ error: 'Submission not found' });
      const isTerminal = submission.status === 'FINISHED' || submission.status === 'FAILED';
      return res.status(isTerminal ? 200 : 202).json({
        ok: true,
        queued: !isTerminal,
        submission,
        standings: null,
        testResults: submission.testResults
      });
    }

    const result = await judgeQueuedSubmission(req.params.id);
    if (result.submission.contestId && result.standings) {
      io.to(`contest:${result.submission.contestId}`).emit('standings:update', { contestId: result.submission.contestId, standings:result.standings });
    }
    io.to(`submission:${result.submission.id}`).emit('submission:judged', result.submission);
    res.json({ ok: true, ...result });
  }));

  router.post('/contests/:id/mcq-submit', asyncRoute(async (req, res) => {
    const viewer = await resolvedViewerFromRequest(req);
    if (!viewer.userId) throw new Error("Unauthorized");

    const { problemId, answerIndices } = req.body;
    if (typeof problemId !== 'string' || !Array.isArray(answerIndices) || !answerIndices.length || answerIndices.length > 20 || answerIndices.some((n: unknown) => !Number.isInteger(n) || Number(n) < 0)) return res.status(400).json({ error: 'Invalid answer' });
    const problem = await prisma.contestProblem.findUnique({ where: { id: problemId } });
    if (!problem?.isMCQ || problem.contestId !== req.params.id) return res.status(404).json({ error: 'MCQ problem not found' });
    const submission = await createQueuedContestSubmission({ contestId: req.params.id, contestProblemId: problemId, viewer, language: 'mcq', code: JSON.stringify(answerIndices) });
    if (!('id' in submission)) return res.status(400).json({ error: 'Not an internal problem' });
    const result = await judgeQueuedSubmission(submission.id);
    res.json({ success: true, isCorrect: result.submission.verdict === 'ACCEPTED', submission: result.submission });
  }));

  router.post('/execute', asyncRoute(async (req, res) => {
    const { sourceCode, language, input, expectedOutput } = req.body||{};
    if(!validExecutionInput(sourceCode,language,input,expectedOutput))return res.status(400).json({error:'Valid code, a supported language, and bounded input are required.'});
    const result = await executeSubmission(sourceCode, language, input || '', expectedOutput);
    res.json(result);
  }));

  router.get('/problems/:id/redirect', asyncRoute(async (req, res) => {
    const problem = await prisma.contestProblem.findUnique({
      where: { id: req.params.id },
      include: { problem: { include: { testcases: { where: { isPublic: true, type: 'SAMPLE' }, orderBy: {order:'asc'}, take: 30 } } },
        interviewQuestion: true,
        contest: { select: { createdById:true,status:true,startTime:true,endTime:true,hideProblemMetaDuringContest:true,participants:{select:{userId:true,isOfficial:true}} } } }
    });

    if (!problem) {
      const aiProblem = await prisma.aiProblemDataset.findUnique({
        where: { id: req.params.id }
      });

      if (aiProblem) {
        const difficultyEvidence=problemDifficulty({difficulty:aiProblem.difficulty,platform:aiProblem.platform,url:aiProblem.originalUrl},cachedCodeforcesRatings());
        return res.json({
          rating:difficultyEvidence.rating,difficulty:difficultyEvidence.label,difficultyEvidence,
          id: aiProblem.id,
          title: aiProblem.title,
          videoUrl: (aiProblem as any).videoUrl || null,
          type: 'INTERNAL',
          isMCQ: false,
          platform: aiProblem.platform || 'DIVINECODE',
          externalUrl: aiProblem.originalUrl || null,
          customDescription: safeProblemHtml(aiProblem.descriptionHtml),
          customTestCases: publicTestcases(aiProblem.testcases)
        });
      }

      const baseProblem = await prisma.problem.findUnique({
        where: { id: req.params.id },
        include: { testcases: true }
      });

      if (baseProblem) {
        const viewer=viewerFromRequest(req);
        if(baseProblem.visibility!=='PUBLIC'&&viewer.userId!==baseProblem.authorId)return res.status(404).json({error:'Problem not found'});
        const difficultyEvidence=problemDifficulty({rating:baseProblem.rating,platform:baseProblem.platform,url:baseProblem.url},cachedCodeforcesRatings());
        return res.json({
          rating:difficultyEvidence.rating,difficulty:difficultyEvidence.label,difficultyEvidence,
          id: baseProblem.id,
          title: baseProblem.title,
          videoUrl: (baseProblem as any).videoUrl || null,
          type: 'INTERNAL',
          isMCQ: false,
          platform: baseProblem.platform || 'DIVINECODE',
          externalUrl: baseProblem.url || null,
          customDescription: safeProblemHtml(baseProblem.description),
          customTestCases: publicTestcases(baseProblem.testcases)
        });
      }

      return res.status(404).json({ error: 'Problem not found' });
    }

    const viewer=viewerFromRequest(req), owner=!!viewer.userId&&viewer.userId===problem.contest.createdById;
    const now=Date.now(), contest=problem.contest;
    const ended=contest.status==='ENDED'||(contest.status!=='DRAFT'&&contest.status!=='CANCELLED'&&now>=contest.endTime.getTime());
    const started=now>=contest.startTime.getTime()&&['RUNNING','FROZEN','SCHEDULED'].includes(contest.status);
    const joined=!!viewer.userId&&contest.participants.some(p=>p.userId===viewer.userId&&p.isOfficial);
    if(!owner&&(!ended&&(!started||!joined||problem.isLocked)))return res.status(403).json({error:'Contest problem is not available until you have access.'});
    const showDifficulty=owner||ended||!contest.hideProblemMetaDuringContest;
    const difficultyEvidence=problemDifficulty({rating:problem.isMCQ?null:problem.problem?.rating,difficulty:problem.interviewQuestion?.difficulty,platform:problem.platform,url:problem.externalUrl||problem.problem?.url},cachedCodeforcesRatings(),showDifficulty);
    const attachedSamples=publicTestcases(problem.customTestCases);
    const authoredImage=validateAuthoredProblemImage(problem.imageUrl);
    if(authoredImage)res.set('Cache-Control','private, no-store');
    const response: any = {
      rating:difficultyEvidence.rating,difficulty:difficultyEvidence.label,difficultyEvidence,
      id: problem.id,
      title: problem.titleSnapshot,
      type: problem.isMCQ ? 'MCQ' : problem.externalUrl ? 'EXTERNAL' : 'INTERNAL',
      isMCQ: problem.isMCQ,
      platform: problem.platform,
      externalUrl: problem.externalUrl || null,
      customDescription: safeProblemHtml(problem.customDescription || problem.problem?.description),
      ...(authoredImage?{imageUrl:authoredImage}:{}),
      customTestCases: attachedSamples.length?attachedSamples:publicTestcases(problem.problem?.testcases)
    };

    if (problem.isMCQ && problem.interviewQuestion) {
      response.interviewQuestion = {
        id: problem.interviewQuestion.id,
        prompt: problem.interviewQuestion.prompt,
        options: problem.interviewQuestion.options || [],
        isMultiple: problem.interviewQuestion.isMultiple,
        mcqTimeLimitSeconds: problem.mcqTimeLimitSeconds
      };
    }

    if (problem.externalUrl && !problem.isMCQ) {
      // A server-side HEAD request cannot establish browser/account access.
      // The user opens the official site in their own browser, with no proxy.
      try { response.redirectUrl=validateExternalProblemUrl(problem.externalUrl);response.requiresRedirect=true; }
      catch { response.externalUrl=null;response.redirectUrl=null;response.requiresRedirect=false; }
    }

    res.json(response);
  }));

  router.use((error: Error, _req: Request, res: Response, _next: NextFunction) => {
    res.status(statusFromError(error)).json({ ok: false, error: error.message || 'Unexpected V2 API error' });
  });
  
  app.use('/api/v2/community', communityRoutes);
  app.use('/api/v2/auth', authRouter);
  app.use('/api/v2/notifications', notificationRouter);
  app.use('/api/v2/admin', adminRouter);
  app.use('/api/v2/leaderboard', leaderboardRouter);
  app.use('/uploads', express.static(path.join(process.cwd(), 'public', 'uploads')));
  app.use('/api/v2/search', searchRouter);
  app.use('/api/v2/contests',contestCoverRouter);
  app.use('/api/v2', router);
  app.use('/api/v2/submissions', submissionRouter); 
  app.use('/api/v2/interview', interviewRouter);
  app.use('/api/v2/recruiter', recruiterRouter);
  app.use('/api/v2/live', liveRouter);
  app.use('/api/v2/coins', coinRouter);
  app.use('/api/v2/profile', profileRouter);
  app.use('/api/v2/feedback', feedbackRouter);
  app.use('/api/v2', aiRouter);
  app.use('/api/v2/ai/project', projectMentorRouter);

}