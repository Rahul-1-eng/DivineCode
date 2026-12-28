import type { Job } from 'bullmq';
import type { Server } from 'socket.io';
import { SubmissionStatus, Verdict } from '@prisma/client';
import { prisma } from '../prisma/client';
import type { JudgeSubmissionJob } from '../queues/jobTypes';
import { getJudgeDeadLetterQueue } from '../queues/queues';

export async function handleTerminalJudgeFailure(job: Pick<Job<JudgeSubmissionJob>, "id"|"data"|"opts"|"attemptsMade">, error: Error, io: Server|null) {
  const submissionId = job.data.submissionId;
  const attempts = job.opts.attempts || 1;
  if (job.attemptsMade < attempts) return;

  const updated = await prisma.submission.updateMany({
    where: { id: submissionId, status: { in: [SubmissionStatus.QUEUED, SubmissionStatus.RUNNING] } },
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
    }, { jobId: `judge-dead-letter-${submissionId}` });
  } catch (queueError) {
    console.error(`[Judge DLQ] Could not record terminal failure for ${submissionId}:`, queueError);
  }

  const submission = await prisma.submission.findUnique({ where: { id: submissionId } });
  if (!submission || !io) return;
  io.to(`submission:${submissionId}`).emit('submission:judged', submission);
}

