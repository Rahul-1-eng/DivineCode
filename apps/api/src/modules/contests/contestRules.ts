import {contestPublicShareAllowed} from './publicDiscovery';
import { canPreviewContestCases } from '../problems/contestCasePreview';
/**
 * @file contestRules.ts
 * @author Rahul Kumar Sahoo
 * @description Shared contest access, visibility, and viewer-resolution helpers for the DivineCode platform.
 */
import { prisma } from '../../prisma/client';
import { randomUUID } from 'crypto';
import { publicTestcases } from '../../utils/publicProblemData';
import { safeProblemHtml } from '../../utils/safeProblemHtml';
import {coverIsPublic,validCoverRevision} from './contestCoverService';
import {problemDifficulty,contestDifficulty} from '../ratings/problemDifficulty';
import {cachedCodeforcesRatings} from '../external-sync/codeforcesCatalog';

export type ViewerContext = {
  userId?: string;
  email?: string;
  name?: string;
};

function normalize(value: unknown) {
  return String(value || '').trim().toLowerCase();
}

export function viewerFromRequest(req: any): ViewerContext {
  const identity = req.user;
  if (!identity || typeof identity.email !== 'string') return {};
  return { userId: typeof identity.id === 'string' ? identity.id : undefined, email: identity.email.trim().toLowerCase(), name: typeof identity.name === 'string' ? identity.name : undefined };

}
export async function resolveViewerUserId(viewer: any, createIfMissing = false) {
  if (viewer.userId) {
    const byId = await prisma.user.findUnique({ where: { id: viewer.userId }, select: { id: true } });
    if (byId) return byId.id;
  }

  const email = viewer.email?.trim().toLowerCase();
  if (!email) return undefined;

  const byEmail = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (byEmail) return byEmail.id;
  if (!createIfMissing) return undefined;

  const usernameSeed = viewer.name || email.split('@')[0] || 'user';
  return (await prisma.user.upsert({
    where: { email },
    update: { name: viewer.name || undefined },
    create: {
      email,
      name: viewer.name || email.split('@')[0],


username: `${usernameSeed}_${randomUUID().slice(0,8)}`
    }
  })).id;
}

export async function resolvedViewerFromRequest(req: any, createIfMissing = false) {
  const viewer = viewerFromRequest(req);
  // req.user is the account already read and checked by the JWT middleware.
  const resolvedUserId = viewer.userId || await resolveViewerUserId(viewer, createIfMissing);
  return { ...viewer, userId: resolvedUserId };
}
export function contestEndTime(contest: any) {
  if (contest?.endTime) return new Date(contest.endTime);
  if (!contest || !contest.startTime) return new Date();
  return new Date(new Date(contest.startTime).getTime() + (contest.durationMinutes || 0) * 60000);
}

export function contestHasEnded(contest: any, now = new Date()) {
  return contest?.status === 'ENDED' || now.getTime() >= contestEndTime(contest).getTime();
}

export function contestHasStarted(contest: any, now = new Date()) {
  if (!contest || !contest.startTime) return false;
  return now.getTime() >= new Date(contest.startTime).getTime();
}

export function isContestOwner(contest: any, viewer: ViewerContext) {
  if (!contest) return false;
  const viewerUserId = normalize(viewer?.userId);
  const viewerEmail = normalize(viewer?.email);
  return Boolean(
    (viewerUserId && normalize(contest.createdById) === viewerUserId) ||
      (viewerEmail && normalize(contest?.createdBy?.email) === viewerEmail) ||
      (viewerEmail && normalize(contest?.ownerEmail) === viewerEmail)
  );
}

export function findViewerParticipant(contest: any, viewer: ViewerContext) {
  if (!contest || !contest.participants) return undefined;
  
  // Match participants by their stable user identity only.
  const viewerUserId = viewer?.userId;

  return contest.participants.find((p: any) => {
    if (!p) return false;
    return Boolean(viewerUserId && p.userId === viewerUserId);
  });
}

export function canManageContest(contest: any, viewer: ViewerContext) {
  return isContestOwner(contest, viewer);
}

export function canSeeProblemMeta(contest: any, viewer: ViewerContext, now = new Date()) {
  if (canManageContest(contest, viewer)) return true;
  if (!contest?.hideProblemMetaDuringContest) return true;
  return contestHasEnded(contest, now);
}

function sanitizeProblem(problem: any, showMeta: boolean, privileged: boolean, viewer:ViewerContext) {
  if (!problem) return null;
  const difficultyEvidence=problemDifficulty({rating:problem.isMCQ?null:problem.problem?.rating,difficulty:problem.interviewQuestion?.difficulty,platform:problem.platform,url:problem.externalUrl||problem.problem?.url},cachedCodeforcesRatings(),showMeta);
  const base = {
    id: problem.id,
    index: problem.index,
    label: problem.label || 'Q',
    title: problem.titleSnapshot || 'Unknown Problem',
    titleSnapshot: problem.titleSnapshot || 'Unknown Problem',
    platform: problem.platform || 'DIVINECODE',
    externalId: problem.externalId,
    externalUrl: problem.externalUrl,
    url: problem.externalUrl,    
    requiresRedirect: Boolean(problem.requiresRedirect || problem.externalUrl),    
    isLocked: Boolean(problem.isLocked),
    isMCQ: Boolean(problem.isMCQ || problem.interviewQuestionId),
    interviewQuestionId: problem.interviewQuestionId || null,
    mcqTimeLimitSeconds: problem.mcqTimeLimitSeconds || 0,
    customDescription: safeProblemHtml(problem.customDescription),
    customTestCases: publicTestcases(problem.customTestCases, privileged)
  };



  const canonicalAuthor = privileged && !!viewer.userId && problem.problem?.authorId === viewer.userId;
  const problemData = problem.problem
    ? {
        id: problem.problem.id,
        slug: problem.problem.slug,
        title: problem.problem.title,
        statement: problem.problem.statement,
        inputFormat: problem.problem.inputFormat,
        outputFormat: problem.problem.outputFormat,
        constraints: problem.problem.constraints,
        rating:difficultyEvidence.rating,
        difficultyRating:difficultyEvidence.rating,
        difficultyLabel:difficultyEvidence.label,
        difficultyEvidence,
        tags:showMeta?(problem.problem.tags||[]):[],
        timeLimitMs: problem.problem.timeLimitMs,
        memoryLimitMb: problem.problem.memoryLimitMb,
        testcases: publicTestcases(problem.problem.testcases, canonicalAuthor).map(tc=>({
          input:tc.input,expectedOutput:tc.expectedOutput,isPublic:tc.isPublic,type:tc.type
        })),
        editorial: canonicalAuthor ? problem.problem.editorial || null : null,
        officialSolutions: canonicalAuthor ? problem.problem.officialSolutions || [] : []
      }
    : null;

  const result = {
    ...base,
    points: problem.points || 0,
    rating:difficultyEvidence.rating,
    difficulty:difficultyEvidence.label,
    difficultyEvidence,
    tags: showMeta ? problem.problem?.tags || [] : [],
    problem: problemData
  };

  if (problem.interviewQuestion) {
    (result as any).interviewQuestion = {
      id: problem.interviewQuestion.id,
      title: problem.interviewQuestion.title,
      prompt: problem.interviewQuestion.prompt,
      options: problem.interviewQuestion.options || [],
      // Guard correct indices AND expected answer behind showMeta flag
      correctIndices: privileged ? (problem.interviewQuestion.correctIndices || []) : undefined,
      expectedAnswer: privileged ? problem.interviewQuestion.expectedAnswer : undefined,
      isMultiple: Boolean(problem.interviewQuestion.isMultiple),
      difficulty: showMeta?problem.interviewQuestion.difficulty:null
    };
  }

  return result;
}

export function sanitizeContestForViewer(contest: any, viewer: ViewerContext, now = new Date()) {
  if (!contest) return null;
  
  const canManage = canManageContest(contest, viewer);
  const canSeeCover=coverIsPublic(contest.status)||(!!viewer.userId&&viewer.userId===contest.createdById);
  const coverRevision=canSeeCover&&validCoverRevision(contest.coverRevision)?contest.coverRevision:null;
  const participant = findViewerParticipant(contest, viewer) || null;
  const showMeta = canSeeProblemMeta(contest, viewer, now);
  
  const validParticipants = (contest.participants || []).filter(Boolean);
  const participantById = new Map(validParticipants.map((row: any) => [row.id, row]));
  const officialParticipants = validParticipants.filter((p: any) => p.isOfficial !== false);
  const countableParticipants = officialParticipants.filter((p: any) => p.teamId || p.role !== 'OWNER');
  const teams = (contest.teams || []).map((team: any) => {
    const teamParticipants = validParticipants.filter((p: any) => p.teamId === team.id);
    const viewerIsTeamLeader = participant?.teamId === team.id && ['OWNER', 'MANAGER'].includes(String(participant?.role || ''));
    const canSeeInviteCode = canManage;
    return {
      id: team.id,
      name: team.name,
      membersCount: teamParticipants.filter((p: any) => p.isOfficial !== false).length,
      pendingCount: teamParticipants.filter((p: any) => p.isOfficial === false).length,
      inviteCode: canSeeInviteCode ? team.inviteCode : null,
      createdAt: team.createdAt
    };
  });
  
  const members = validParticipants.map((p: any) => ({
    id: p.id,
    userId: p.userId || null,
    name: p.displayName || 'Unknown',
    displayName: p.displayName || 'Unknown',
    team: p.teamName || 'Individuals',
    teamName: p.teamName || 'Individuals',
    teamId: p.teamId || null,
    teamInviteCode: (canManage || (participant?.teamId === p.teamId && ['OWNER', 'MANAGER'].includes(String(participant?.role || '')))) ? p.team?.inviteCode || null : null,
    email: canManage ? p.user?.email || '' : '',
    codeforcesHandle: p.externalHandle?.handle || '',
    handle: p.externalHandle?.handle || '',
    role: p.role || 'PARTICIPANT',
    isOfficial: Boolean(p.isOfficial),
    ratingBefore: p.ratingBefore || null,
    ratingAfter: contestHasEnded(contest, now) || canManage ? p.ratingAfter : null,
    contestGlickoRatingBefore: p.contestGlickoRatingBefore ?? null,
    contestGlickoRatingAfter: contestHasEnded(contest, now) || canManage ? p.contestGlickoRatingAfter ?? null : null,
    contestGlickoDeviationAfter: contestHasEnded(contest, now) || canManage ? p.contestGlickoDeviationAfter ?? null : null
  }));

  return {
    id: contest.id,
    inviteCode: canManage ? contest.inviteCode : null,
    title: contest.title || 'Untitled Contest',
    description: contest.description || '',
    type: contest.type || 'GROUP',
    status: contest.status || 'DRAFT',
    publicShare: contestPublicShareAllowed(contest),
    hasCustomCover:!!coverRevision,
    coverRevision,
    resultsReady: contest.status === 'ENDED' && !!contest.rewardsProcessedAt,
    startTime: contest.startTime,
    endTime: contestEndTime(contest),
    freezeTime: contest.freezeTime,
    scoreboardFrozen: canManage && contest.scoreboardFreezeOverride === true,
    durationMinutes: contest.durationMinutes || 120,
    isRated: Boolean(contest.isRated), communityRated: Boolean(contest.communityRated),
    difficultyEvidence:contestDifficulty((contest.problems||[]).map((p:any)=>({isMCQ:!!p.isMCQ||!!p.interviewQuestionId,rating:p.problem?.rating,platform:p.platform,url:p.externalUrl||p.problem?.url})),cachedCodeforcesRatings(),showMeta),
    allowLateJoin: Boolean(contest.allowLateJoin),
    allowTeamSubmissionView: Boolean(contest.allowTeamSubmissionView),
    createdAt: contest.createdAt,
    membersCount: typeof contest.membersCount === 'number' ? contest.membersCount : countableParticipants.length,
    participantsCount: typeof contest.participantsCount === 'number' ? contest.participantsCount : countableParticipants.length,
    problemsCount: typeof contest.problemsCount === 'number' ? contest.problemsCount : (contest.problems || []).length,
    questionCount: typeof contest.questionCount === 'number' ? contest.questionCount : (contest.problems || []).length,
    mcqCount: typeof contest.mcqCount === 'number' ? contest.mcqCount : (contest.problems || []).filter((p: any) => p?.isMCQ || p?.interviewQuestionId).length,
    codingProblemsCount: typeof contest.codingProblemsCount === 'number' ? contest.codingProblemsCount : (contest.problems || []).filter((p: any) => !p?.isMCQ && !p?.interviewQuestionId).length,
    ownerEmail: contest.ownerEmail || contest.createdBy?.email || '',
    createdById: contest.createdById || null,
    canManage,
    viewerMember: participant
      ? {
          id: participant.id,
          userId: participant.userId || null,
          name: participant.displayName || 'Unknown',
          displayName: participant.displayName || 'Unknown',
          team: participant.teamName || 'Individuals',
          teamName: participant.teamName || 'Individuals',
          teamId: participant.teamId || null,
          role: participant.role || 'PARTICIPANT',
          isOfficial: Boolean(participant.isOfficial),
          ...(contest.status === 'ENDED' && contest.rewardsProcessedAt ? {
            ratingBefore: participant.ratingBefore ?? null,
            ratingAfter: participant.ratingAfter ?? null,
            coinsEarned: participant.ratingAfter == null ? null : participant.score,
            contestGlickoRatingBefore: participant.contestGlickoRatingBefore ?? null,
            contestGlickoRatingAfter: participant.contestGlickoRatingAfter ?? null
          } : {}),
          teamInviteCode: participant.teamId && ['OWNER', 'MANAGER'].includes(String(participant.role || '')) ? participant.team?.inviteCode || null : null,
          email: canManage ? participant.user?.email || '' : '',
          codeforcesHandle: participant.externalHandle?.handle || '',
          handle: participant.externalHandle?.handle || ''
        }
      : null,
    visibility: {
      canSeeProblemMeta: showMeta,
      canViewAllSubmissions: canManage,
      submissionScope: canManage ? 'all' : (participant?.teamName && participant.teamName !== 'Individuals' && contest.allowTeamSubmissionView) ? 'team' : participant ? 'own' : 'none'
    },
    owner: contest.createdBy
      ? { id: contest.createdBy.id, username: contest.createdBy.username, name: contest.createdBy.name }
      : null,
    viewer: {
      canManage,
      participantId: participant?.id || null,
      role: participant?.role || (canManage ? 'OWNER' : null),
      canSeeProblemMeta: showMeta,
      submissionScope: canManage ? 'all' : (participant?.teamName && participant.teamName !== 'Individuals' && contest.allowTeamSubmissionView) ? 'team' : participant ? 'own' : 'none'
    },
    participants: members,
    members,
    teams,
    problems: (contest.problems || []).filter(Boolean).map((problem: any) => ({...sanitizeProblem(problem, showMeta, canManage, viewer),aiCaseDraftAllowed:canPreviewContestCases(viewer,{...problem,contest},now)})),
    standings: (contest.standings || []).map((standing: any) => {
      if (!standing) return null;
      const standingParticipant = standing.participant || participantById.get(standing.participantId) || {};
      return {
        ...standing,
        memberId: standing.participantId,
        name: standingParticipant.displayName || standingParticipant.user?.name || standing.participantId || 'Unknown',
        team: standingParticipant.teamName || 'Individuals'
      };
    }).filter(Boolean)
  };
}

export function sanitizeSubmissionForViewer(submission: any, fullAccess: boolean) {
  if (!submission) return null;
  const base = {
    id: submission.id,
    contestId: submission.contestId,
    contestProblemId: submission.contestProblemId,
    problemId: submission.contestProblemId || submission.problemId,
    participantId: submission.participantId,
    memberId: submission.participantId,
    source: submission.source || 'INTERNAL_JUDGE',
    status: submission.status || 'QUEUED',
    verdict: submission.verdict || 'PENDING',
    language: submission.language || 'cpp',
    timeMs: submission.timeMs,
    memoryKb: submission.memoryKb,
    externalCreatedAt: submission.externalCreatedAt,
    createdAt: submission.createdAt,
    judgedAt: submission.judgedAt
  };

  if (!fullAccess) {
  delete (base as any).judgeMessage;
  return base;
}

  return {
    ...base,
    code: submission.code,
    stdout: submission.stdout,
    stderr: submission.stderr,
    compileOutput: submission.compileOutput,
    judgeMessage: submission.judgeMessage,
    testResults: submission.testResults || []
  };
}