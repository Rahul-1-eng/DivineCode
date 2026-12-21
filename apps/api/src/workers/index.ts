/**
 * @file index.ts
 * @author Rahul Kumar Sahoo
 * @description Background processing worker for platform tasks.
 */

import { Job, Worker } from 'bullmq';
import { Server } from 'socket.io';
import { syncCodeforcesContest } from '../modules/external-sync/codeforcesSyncService';
import { syncUserRatings } from '../modules/external-sync/profileSyncService';
import { judgeQueuedSubmission } from '../modules/judge/judge0Service';
import { processContestRewards } from '../modules/ratings/ratingService';
import { endContestV2 } from '../modules/contests/contestService';
import { notifyParticipantsOfStartedContests } from '../modules/contests/contestStartNotifications';
import { CodeforcesContestSyncJob, JudgeDeadLetterJob, JudgeSubmissionJob, ContestRewardsJob, PlagiarismCheckJob, QUEUE_NAMES } from '../queues/jobTypes';
import { getSharedRedisConnection } from '../queues/redis';
import { startCronJobs, enqueuePlagiarismCheck, enqueueCodeforcesContestSync, getJudgeDeadLetterQueue } from '../queues/queues';
import { prisma } from '../prisma/client';
import { ContestStatus, Platform, SubmissionStatus, Verdict } from '@prisma/client';
// apps/api/src/workers/index.ts

import { 
  normalizeCodeForAST as normalize, 
  calculateStructuralSimilarity as calculateSimilarity 
} from '../utils/plagiarism';

type WorkerBundle = {
  judgeWorker: Worker<JudgeSubmissionJob>;
  externalSyncWorker: Worker<CodeforcesContestSyncJob>;
  rewardsWorker: Worker<ContestRewardsJob>;
  autoFinalizeWorker: Worker;
  plagiarismWorker: Worker<PlagiarismCheckJob>; 
};

let startedWorkers: WorkerBundle | null = null;
let activeIoInstance: Server | null = null;

function shouldStartWorkers() {
  return process.env.ENABLE_API_WORKERS === 'true' ||
    (process.env.ENABLE_API_WORKERS === undefined && process.env.NODE_ENV === 'development');
}

async function handlePlagiarismJob(job: Job<PlagiarismCheckJob>) {
  const targetSub = await prisma.submission.findUnique({
    where: { id: job.data.submissionId },
    select: { id: true, code: true, contestProblemId: true, userId: true, isPlagiarized: true }
  });

  if (!targetSub || !targetSub.code || targetSub.isPlagiarized) return;

  // Fetch past successful submissions for the exact same problem
  const historicalSubmissions = await prisma.submission.findMany({
    where: { 
      contestProblemId: targetSub.contestProblemId,
      verdict: 'ACCEPTED',
      userId: { not: targetSub.userId } // Don't flag them against their own past code
    },
    select: { id: true, code: true, userId: true },
    orderBy: { createdAt: 'desc' },
    take: 50 // Limit to last 50 successful subs to save CPU
  });

  const normalizedTarget = normalize(targetSub.code);
  let highestSimilarity = 0;
  let matchedSubId = null;

  for (const hist of historicalSubmissions) {
    if (!hist.code) continue;
    const similarity = calculateSimilarity(normalizedTarget, normalize(hist.code));
    if (similarity > highestSimilarity) {
      highestSimilarity = similarity;
      matchedSubId = hist.id;
    }
  }

  // 85% Structural Match = Highly Suspicious
  if (highestSimilarity > 0.85) {
    // Safely updating the Submission flag without querying a non-existent Report model
    await prisma.submission.update({
      where: { id: targetSub.id },
      data: { isPlagiarized: true }
    });
    
    console.log(`🚨 [Plagiarism] Submission ${targetSub.id} flagged with ${Math.round(highestSimilarity * 100)}% match.`);
  }
}

async function handleJudgeJob(job: Job<JudgeSubmissionJob>) {
  const result = await judgeQueuedSubmission(job.data.submissionId, {
    retryTransientFailures: process.env.ASYNC_SUBMISSIONS_ENABLED === 'true'
  });
  const io = activeIoInstance;

  if (io && result.submission.contestId && result.standings) {
    io.to(`contest:${result.submission.contestId}`).emit('standings:update', {
      contestId: result.submission.contestId,
      standings: result.standings
    });
  }

  if (io) {
    io.to(`submission:${result.submission.id}`).emit('submission:judged', result.submission);
  }

  // If they pass the code execution, asynchronously verify they didn't cheat!
  if (result.submission.verdict === 'ACCEPTED') {
    await enqueuePlagiarismCheck(result.submission.id);
  }

  return {
    submissionId: result.submission.id,
    contestId: result.submission.contestId,
    verdict: result.submission.verdict
  };
}

async function handleTerminalJudgeFailure(job: Job<JudgeSubmissionJob>, error: Error) {
  const submissionId = job.data.submissionId;
  const attempts = job.opts.attempts || 1;
  if (job.attemptsMade < attempts) return;

  const updated = await prisma.submission.updateMany({
    where: { id: submissionId, status: { not: SubmissionStatus.FINISHED } },
    data: {
      status: SubmissionStatus.FINISHED,
      verdict: Verdict.JUDGE_ERROR,
      judgeMessage: 'The judging service failed after retrying. Please resubmit later.',
      judgedAt: new Date()
    }
  });
  if (!updated.count) return;

  const failure = (error.message || 'Unknown judge worker failure').slice(0, 500);
  try {
    await getJudgeDeadLetterQueue().add('judge-dead-letter', {
      submissionId,
      originalJobId: String(job.id || `judge-${submissionId}`),
      attemptsMade: job.attemptsMade,
      failure
    }, { jobId: `judge-dead-letter:${submissionId}` });
  } catch (queueError) {
    console.error(`[Judge DLQ] Could not record terminal failure for ${submissionId}:`, queueError);
  }

  const submission = await prisma.submission.findUnique({ where: { id: submissionId } });
  if (!submission || !activeIoInstance) return;
  activeIoInstance.to(`submission:${submissionId}`).emit('submission:judged', submission);
}

async function handleCodeforcesSyncJob(job: Job<CodeforcesContestSyncJob>) {
  const result = await syncCodeforcesContest(job.data.contestId);
  const io = activeIoInstance;

  if (io && result.standings) {
    io.to(`contest:${job.data.contestId}`).emit('standings:update', {
      contestId: job.data.contestId,
      standings: result.standings
    });
  }

  return {
    contestId: job.data.contestId,
    synced: result.synced.length,
    errors: result.errors.length
  };
}

async function handleRewardsJob(job: Job<ContestRewardsJob>) {
  const result = await processContestRewards(job.data.contestId);
  return result;
}

async function handleAutoFinalizeJob(job: Job) {
  if (job.name === 'check-expired-contests') {
    const now = new Date();
    await prisma.contest.updateMany({ where: { status: ContestStatus.SCHEDULED, startTime: { lte: now }, endTime: { gt: now } }, data: { status: ContestStatus.RUNNING } });
    await notifyParticipantsOfStartedContests().catch(error => {
      console.warn('[Cron] Start notifications failed. Continuing with finalization.',error);
    });

    const expiredContests = await prisma.contest.findMany({
      where: { endTime: { lte: new Date() }, OR: [{ status: { in: [ContestStatus.RUNNING, ContestStatus.SCHEDULED, ContestStatus.FROZEN] } }, { status: ContestStatus.ENDED, rewardsProcessedAt: null }] },
      select: { id: true }
    });

    for (const contest of expiredContests) {
      try {
        await endContestV2(contest.id, 'SYSTEM_CRON');

        if (activeIoInstance) {
          activeIoInstance.to(`contest:${contest.id}`).emit('standings:update', { contestId: contest.id });
        }
        console.log(`[Cron] Auto-finalized contest ${contest.id}`);
      } catch (err: any) {
        console.error(`[Cron] Failed to auto-finalize contest ${contest.id}:`, err.message);
      }
    }
  }

  if (job.name === 'sync-running-cf-contests') {
    // Keep standings live: enqueue a CF sync for every running contest that
    // actually has Codeforces problems. Time-bucketed dedupe key means at
    // most one queued sync per contest per cron window.
    const running = await prisma.contest.findMany({
      where: {
        status: ContestStatus.RUNNING,
        problems: { some: { platform: Platform.CODEFORCES } }
      },
      select: { id: true }
    });

    const bucket = Math.floor(Date.now() / 120000);
    for (const contest of running) {
      await enqueueCodeforcesContestSync(contest.id, `cf-sync-${contest.id}-${bucket}`);
    }
    if (running.length > 0) console.log(`[Cron] Enqueued CF sync for ${running.length} running contest(s).`);
  }

  if (job.name === 'refresh-external-ratings') {
    // Nightly full refresh, sequential on purpose — one user at a time keeps
    // us far under Codeforces/LeetCode rate limits regardless of user count.
    const users = await prisma.externalHandle.findMany({
      distinct: ['userId'],
      select: { userId: true }
    });

    let refreshed = 0;
    for (const { userId } of users) {
      try {
        const result = await syncUserRatings(userId);
        if (result.updated.length) refreshed += 1;
      } catch (err: any) {
        console.error(`[Cron] Rating refresh failed for user ${userId}:`, err.message);
      }
      await new Promise(resolve => setTimeout(resolve, 1500)); // politeness gap between users
    }
    console.log(`[Cron] Nightly ratings refresh complete: ${refreshed}/${users.length} users.`);
  }
}

export function startQueueWorkers(io?: Server) {
  if (io) activeIoInstance = io;

  if (!shouldStartWorkers()) {
    console.log('[Workers] Set ENABLE_API_WORKERS=true to start queue workers.');
    return null;
  }
  
  if (startedWorkers) return startedWorkers;

  const sharedConnection = getSharedRedisConnection();

  const judgeWorker = new Worker<JudgeSubmissionJob>(QUEUE_NAMES.judge, handleJudgeJob, {
    connection: sharedConnection,
    concurrency: Math.max(1, Number(process.env.JUDGE_WORKER_CONCURRENCY || 2)),
    drainDelay: 5 
  });

  const externalSyncWorker = new Worker<CodeforcesContestSyncJob>(QUEUE_NAMES.externalSync, handleCodeforcesSyncJob, {
    connection: sharedConnection,
    concurrency: Math.max(1, Number(process.env.EXTERNAL_SYNC_WORKER_CONCURRENCY || 2)),
    drainDelay: 5 
  });

  const rewardsWorker = new Worker<ContestRewardsJob>(QUEUE_NAMES.contestRewards, handleRewardsJob, {
    connection: sharedConnection,
    concurrency: 1, 
    drainDelay: 5 
  });

  startCronJobs();
  // Concurrency 2: the slow nightly ratings refresh must not block the
  // every-minute expired-contest finalizer sharing this queue.
  const autoFinalizeWorker = new Worker('auto-finalize', handleAutoFinalizeJob, {
    connection: sharedConnection,
    concurrency: 2
  });

  // Plagiarism Worker initialized
  const plagiarismWorker = new Worker<PlagiarismCheckJob>(QUEUE_NAMES.plagiarismCheck, handlePlagiarismJob, {
    connection: sharedConnection,
    concurrency: 1, // CPU bound task, keep concurrency low to avoid blocking Event Loop
    drainDelay: 5
  });

  judgeWorker.on('failed', (job, err) => {
    console.error(`Judge failed: ${job?.id}`, err);
    if (job && process.env.ASYNC_SUBMISSIONS_ENABLED === 'true') {
      void handleTerminalJudgeFailure(job, err).catch((failureError) => {
        console.error(`[Judge] Could not finalize exhausted job ${job.id}:`, failureError);
      });
    }
  });
  externalSyncWorker.on('failed', (job, err) => console.error(`Sync failed: ${job?.id}`, err));
  rewardsWorker.on('failed', (job, err) => console.error(`Rewards failed: ${job?.id}`, err));
  autoFinalizeWorker.on('failed', (job, err) => console.error(`Auto-finalize failed: ${job?.id}`, err));
  plagiarismWorker.on('failed', (job, err) => console.error(`Plagiarism worker failed: ${job?.id}`, err));

  startedWorkers = { judgeWorker, externalSyncWorker, rewardsWorker, autoFinalizeWorker, plagiarismWorker };
  console.log('BullMQ workers initialized successfully (Plagiarism Engine Active).');
  return startedWorkers;
}