/**
 * @file submissionService.ts
 * @author Rahul Kumar Sahoo
 * @description Core application logic for the platform feature.
 */

import { SubmissionSource, SubmissionStatus, Verdict, ContestStatus } from '@prisma/client';
import { prisma } from '../../prisma/client';
import { findViewerParticipant, ViewerContext, contestHasEnded } from './contestRules';
import { normalizedJudgeLanguage,parseMcqSubmission } from '../judge/judgeProtocol';

export async function createQueuedContestSubmission(input: {
  contestId: string;
  contestProblemId: string;
  viewer: ViewerContext;
  language?: string;
  code?: string;
}) {
  const contest = await prisma.contest.findUnique({
    where: { id: input.contestId },
    include: {
      createdBy: true,
      participants: { include: { user: true, externalHandle: true } },
      problems: true
    }
  });

  if (!contest) throw new Error('Contest not found');

  const participant = findViewerParticipant(contest, input.viewer);
  if (!participant) {
    throw new Error('Only registered contest players can submit.');
  }

  const now = Date.now();
  if (now < contest.startTime.getTime() || now >= contest.endTime.getTime() || ![ContestStatus.RUNNING,ContestStatus.SCHEDULED,ContestStatus.FROZEN].includes(contest.status as any)) {
    throw new Error('Submissions are only available during the contest window.');
  }
  if (!participant.isOfficial && contest.createdById !== participant.userId) throw new Error('Only approved contest players can submit.');
  if (typeof input.code !== 'string' || input.code.length > 100000 || typeof input.language !== 'string') throw new Error('Invalid submission payload.');

  const contestProblem = contest.problems.find((problem) => problem.id === input.contestProblemId);
  if (!contestProblem) throw new Error('Contest problem not found');
  if(contestProblem.isLocked && contest.createdById!==participant.userId)throw new Error('This problem is locked.');
  
  if (contestProblem.requiresRedirect && contestProblem.externalUrl) {
    return { redirectUrl: contestProblem.externalUrl, status: 'REDIRECT_REQUIRED' };
  }

  // Improved Validation
  if (!input.code || input.code.trim().length === 0) throw new Error('Submission code cannot be empty');
  if (!input.language || input.language.trim().length === 0) throw new Error('Language must be specified');
  const mcq=Boolean(contestProblem.isMCQ||contestProblem.interviewQuestionId);
  const language=input.language.trim().toLowerCase();
  if(mcq ? language!=='mcq'||parseMcqSubmission(input.code)===null : !normalizedJudgeLanguage(language))
    throw new Error('Use the required question type and a supported execution language.');

  try {
    const submission = await prisma.submission.create({
      data: {
        userId: participant.userId!,
        participantId: participant.id,
        teamId: participant.teamId, 
        problemId: contestProblem.problemId,
        contestId: contest.id,
        contestProblemId: contestProblem.id,
        source: SubmissionSource.INTERNAL_JUDGE,
        status: SubmissionStatus.QUEUED,
        verdict: Verdict.PENDING,
        language,
        code: input.code.trim()
      }
    });
    return submission;
  } catch (error) {
    console.error("Submission creation failed:", error);
    throw new Error("Failed to queue submission to database.");
  }
}

// Hidden testcase unlocking and score adjustment flow.
export async function unlockHiddenTestCase(contestId: string, contestProblemId: string, viewer: ViewerContext) {
  const contest = await prisma.contest.findUnique({
    where: { id: contestId }, include: { participants: true, teams: true }
  });
  if (!contest) throw new Error("Contest not found");
  if (contest.isRated || contest.status !== ContestStatus.RUNNING || contestHasEnded(contest)) throw new Error("Hidden testcase hints are only available in active unrated contests.");

  const participant = findViewerParticipant(contest, viewer);
  if (!participant || (!participant.isOfficial && contest.createdById!==participant.userId)) throw new Error("Approved participant required");

  const contestProblem = await prisma.contestProblem.findUnique({ where: { id: contestProblemId } });
  if (!contestProblem || contestProblem.contestId !== contestId || !contestProblem.problemId || (contestProblem.isLocked && contest.createdById!==participant.userId)) throw new Error("Problem dataset missing");

  const hiddenTest = await prisma.testcase.findFirst({
    where: { problemId: contestProblem.problemId, type: 'HIDDEN' },
    orderBy: { order: 'asc' }
  });

  if (!hiddenTest) throw new Error("No hidden testcases available for this problem");

  // Check if they already unlocked it to prevent double deduction
  const existingUnlock = await prisma.unlockedTestcase.findUnique({
    where: { userId_testcaseId: { userId: participant.userId!, testcaseId: hiddenTest.id } }
  });

  if (!existingUnlock) {
    // 50 point deduction on Standing and Team models
    await prisma.$transaction(async (tx) => {
      await tx.contestStanding.updateMany({
        where: { participantId: participant.id },
        data: { testcasePenalty: { increment: 50 }, score: { decrement: 50 }, individualScore: { decrement: 50 } }
      });
      
      if (participant.teamId) {
        await tx.contestTeam.update({
          where: { id: participant.teamId },
          data: { penalty: { increment: 50 }, score: { decrement: 50 } }
        });
      }

      await tx.unlockedTestcase.create({
        data: {
          userId: participant.userId!,
          teamId: participant.teamId,
          contestProblemId: contestProblemId,
          testcaseId: hiddenTest.id
        }
      });
    });
  }

  return hiddenTest;
}

export async function getContestSubmissions(input: {
  contestId: string;
  viewer: ViewerContext;
}) {
  const contest = await prisma.contest.findUnique({
    where: { id: input.contestId },
    include: { participants: true }
  });

  if (!contest) throw new Error('Contest not found');

  const participant = findViewerParticipant(contest, input.viewer);
  const isOwner = contest.createdById === input.viewer.userId;

  let whereClause: any = { contestId: input.contestId };

  if (!isOwner) {
    if (contest.status === ContestStatus.RUNNING) {
      if (!participant) throw new Error('Only active participants can view submissions during the contest.');
      
      if (contest.allowTeamSubmissionView && participant.teamId) {
        whereClause.teamId = participant.teamId;
      } else {
        whereClause.participantId = participant.id; 
      }
    } else if (contest.status === ContestStatus.ENDED) {
      // Unrestricted reading
    } else {
      throw new Error('Submissions are not visible at this time. Contest is not active.');
    }
  }

  return prisma.submission.findMany({
    where: whereClause,
    include: {
      user: { select: { username: true, avatarUrl: true, name: true } },
      participant: { select: { displayName: true, teamId: true } },
      team: { select: { name: true } },
      reports: isOwner ? true : false, 
    },
    orderBy: { createdAt: 'desc' }
  });
}