import {canReadContestProblem} from './contestRules';
import {contestPublicShareAllowed} from './publicDiscovery';
/**
 * @file contestService.ts
 * @description Core contest state machine and orchestration layer. 
 * Handles problem parsing, strict user authorization, and post-contest transactional rollups.
 */
import { ContestParticipantRole, ContestStatus, ContestType, HandleVerificationStatus, Platform, Prisma } from '@prisma/client';
import { changedHandle } from '../external-sync/handleUpdate';
import { fetchCodeforcesAccepted } from '../../externalSync';
import { prisma } from '../../prisma/client';
import { recomputeContestStandings } from '../standings/standingService';
import { scrapeProblemFromUrl } from '../external-sync/problemScraper';
import { processContestRewards } from '../ratings/ratingService';
import { contestDifficulty } from '../ratings/problemDifficulty';
import { cachedCodeforcesRatings } from '../external-sync/codeforcesCatalog';
import { getSharedRedisConnection } from '../../queues/redis';
import { orderContestStandingsFromSortedSet } from '../standings/contestStandingsSortedSet';
import {coverRevisions,coverMember,parseContestCoverInput,CoverInput} from './contestCoverService';
import {randomUUID} from 'node:crypto';
import {lockReferralRegistration,reserveReferral} from './contestReferral';
import {approveReferralAtCreation,parseReferralPilotProblems} from './contestReferralReview';

export type MemberInput = { 
  username?: string; 
  userId?: string; 
  email?: string; 
  name?: string; 
  displayName?: string; 
  teamName?: string; 
  teamInviteCode?: string; 
  codeforcesHandle?: string; 
  ratingBefore?: number; 
  isOfficial?: boolean; 
  referralToken?: unknown;
  referralConsent?: unknown;
};

export type ProblemInput = { 
  id?: string; 
  problemId?: string; 
  interviewQuestionId?: string; 
  title?: string; 
  description?: string; 
  mcqTimeLimitSeconds?: number; 
  mcqData?: any; 
  platform?: string; 
  code?: string; 
  contestCode?: string; 
  problemIndex?: string; 
  externalId?: string; 
  url?: string; 
  externalUrl?: string; 
  points?: number; 
  testcases?: any[]; 
  imageUrl?: string; 
};

export type CreateContestInput = { 
  title?: string; 
  description?: string; 
  type?: ContestType; 
  startTime?: string; 
  durationMinutes?: number; 
  freezeMinutes?: number; 
  isRated?: boolean; 
  allowLateJoin?: boolean; 
  allowTeamSubmissionView?: boolean; 
  hideProblemMetaDuringContest?: boolean; 
  ownerUserId?: string; 
  ownerEmail?: string; 
  ownerName?: string; 
  members?: MemberInput[]; 
  problems?: ProblemInput[]; 
  requireUnsolvedByAll?: boolean; 
  cover?:CoverInput;
};

const LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function slugify(value: string) { return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); }
function randomSuffix() { return Math.random().toString(36).slice(2, 8); }
function inviteCode(title: string) { return Math.random().toString(36).substring(2, 8).toUpperCase(); }
function displayLabel(index: number) { return LABELS[index] || `Q${index + 1}`; }

export async function resolveAuditActorId(tx: Prisma.TransactionClient, actorId?: string | null) {
  if (!actorId) return null;
  const user = await tx.user.findUnique({ where: { id: actorId } });
  return user ? actorId : null;
}

function toPlatform(value: string | undefined) {
  const normalized = String(value || 'DIVINECODE').trim().toUpperCase();
  if (normalized.includes('CODEFORCES')) return Platform.CODEFORCES;
  if (normalized.includes('LEETCODE')) return Platform.LEETCODE;
  if (normalized.includes('ATCODER')) return Platform.ATCODER;
  if (normalized.includes('CODECHEF')) return Platform.CODECHEF;
  if (normalized.includes('HACKERRANK')) return Platform.HACKERRANK;
  if (normalized.includes('DIVINECODE')) return Platform.DIVINECODE;
  return Platform.OTHER;
}

function parseCodeforcesCode(problem: ProblemInput) {
  const code = String(problem.code || problem.externalId || '').replace(/\s+/g, '').toUpperCase();
  if (problem.contestCode && problem.problemIndex) return { contestCode: String(problem.contestCode).trim(), problemIndex: String(problem.problemIndex).replace(/\s+/g, '').toUpperCase() };
  const match = code.match(/^(\d+)([A-Z][0-9]?)$/);
  if (!match) return { contestCode: String(problem.contestCode || code).trim(), problemIndex: String(problem.problemIndex || '').replace(/\s+/g, '').toUpperCase() };
  return { contestCode: match[1], problemIndex: match[2] };
}

function externalUrl(problem: ProblemInput, platform: Platform) {
  if (problem.url) return problem.url;
  if (problem.externalUrl) return problem.externalUrl;
  if (platform === Platform.CODEFORCES) {
    const parsed = parseCodeforcesCode(problem);
    if (parsed.contestCode && parsed.problemIndex) return `https://codeforces.com/problemset/problem/${parsed.contestCode}/${parsed.problemIndex}`;
  }
  if (platform === Platform.LEETCODE && problem.code) return `https://leetcode.com/problems/${problem.code}`;
  if (platform === Platform.CODECHEF && problem.code) return `https://www.codechef.com/problems/${problem.code}`;
  return '';
}

function normalizedMember(input: MemberInput) {
  const displayName = String(input.displayName || input.name || input.email || input.codeforcesHandle || input.username || '').trim();
  if (!displayName) throw new Error('Each participant needs a displayName, username, email, or Codeforces handle');
  return { ...input, displayName, teamName: String(input.teamName || 'Individuals').trim() || 'Individuals' };
}

async function ensureParticipantUser(tx: Prisma.TransactionClient, input: MemberInput) {
  if (input.userId) { const user = await tx.user.findUnique({ where: { id: input.userId } }); if (user) return user; }
  if (input.username) { const user = await tx.user.findUnique({ where: { username: input.username } }); if (user) return user; }
  if (input.email) { const email = input.email.trim().toLowerCase(); const user = await tx.user.findUnique({ where: { email } }); if (user) return user; }
  const normalizedHandle = String(input.codeforcesHandle || '').trim();
  if (normalizedHandle) {
    const existingHandle = await tx.externalHandle.findUnique({ where: { platform_handle: { platform: Platform.CODEFORCES, handle: normalizedHandle } } });
    if (existingHandle) { const user = await tx.user.findUnique({ where: { id: existingHandle.userId } }); if (user) return user; }
  }
  const ghostEmail = input.email?.trim().toLowerCase() || `ghost_${randomSuffix()}@divinecode.local`;
  const usernameSeed = slugify(input.name || input.displayName || ghostEmail.split('@')[0] || 'user') || 'user';
  return tx.user.upsert({ 
    where: { email: ghostEmail }, 
    update: { name: input.name || undefined }, 
    create: { email: ghostEmail, username: `${usernameSeed}_${randomSuffix()}`, name: input.name || ghostEmail.split('@')[0] } 
  });
}

async function ensureUser(tx: Prisma.TransactionClient, input: { userId?: string; email?: string; name?: string }) {
  if (input.userId) { const user = await tx.user.findUnique({ where: { id: input.userId } }); if (!user) throw new Error(`User not found: ${input.userId}`); return user; }
  if (!input.email) throw new Error('email or userId is required');
  const email = input.email.trim().toLowerCase();
  const usernameSeed = slugify(input.name || email.split('@')[0] || 'user') || 'user';
  return tx.user.upsert({ 
    where: { email }, 
    update: { name: input.name || undefined }, 
    create: { email, username: `${usernameSeed}_${randomSuffix()}`, name: input.name || email.split('@')[0] } 
  });
}

async function ensureCodeforcesHandle(tx: Prisma.TransactionClient, userId: string, handle?: string) {
  const normalizedHandle = String(handle || '').trim();
  if (!normalizedHandle) return null;
  const existingForHandle = await tx.externalHandle.findUnique({ where: { platform_handle: { platform: Platform.CODEFORCES, handle: normalizedHandle } } });
  if (existingForHandle && existingForHandle.userId !== userId) throw new Error(`Codeforces handle "${normalizedHandle}" is already linked to another user`);
  const existingForUser = await tx.externalHandle.findFirst({ where: { userId, platform: Platform.CODEFORCES } });
  if (existingForUser?.handle === normalizedHandle) return existingForUser;
  if (existingForUser) return tx.externalHandle.update({ 
    where: { id: existingForUser.id }, 
    data: changedHandle(normalizedHandle) 
  });
  return tx.externalHandle.create({ 
    data: { userId, platform: Platform.CODEFORCES, handle: normalizedHandle, status: HandleVerificationStatus.PENDING } 
  });
}

async function deleteContestSettingsV2(contestId: string) {
  return await prisma.contest.delete({ where: { id: contestId } });
}

async function assertUnsolvedByAll(members: MemberInput[], problems: ProblemInput[]) {
  for (const problem of problems) {
    const platform = toPlatform(problem.platform);
    if (platform !== Platform.CODEFORCES) continue;
    if (problem.url || problem.id) continue;
    const parsed = parseCodeforcesCode(problem);
    if (!parsed.contestCode || !parsed.problemIndex) continue;
    
    for (const member of members) {
      if (!member.codeforcesHandle) throw new Error(`CF MISSING: Participant ${member.displayName || 'Unnamed'} needs a Codeforces handle to verify problems.`);
      try {
        const _accepted = await fetchCodeforcesAccepted(member.codeforcesHandle, parsed.contestCode, parsed.problemIndex);
        if (_accepted) throw new Error(`Cannot add ${parsed.contestCode}${parsed.problemIndex}. ${member.codeforcesHandle} has already solved it.`);
      } catch (err: any) { 
        if (err.message.includes('Cannot add')) throw err; 
      }
    }
  }
}

// Linking a problem is not permission to view a private library record.
// Use its canonical author identity, never organizer/admin status as a proxy.
export async function assertCanonicalReferenceAllowed(db:Pick<Prisma.TransactionClient,'problem'>,input:ProblemInput,actorId?:string|null){
  const problemId=input.problemId||input.id;
  if(!problemId)return;
  if(typeof problemId!=='string'||problemId.length>160)throw Error('Referenced problem not found or not available to this account.');
  const problem=await db.problem.findUnique({where:{id:problemId},select:{visibility:true,authorId:true}});
  if(!problem||!(problem.visibility==='PUBLIC'||(['PRIVATE','DRAFT'].includes(problem.visibility)&&!!actorId&&problem.authorId===actorId)))
    throw Error('Referenced problem not found or not available to this account.');
}

async function createContestProblemRow(tx: Prisma.TransactionClient, input: { contestId: string; problem: ProblemInput; index: number; addedById?: string | null; }) {
  await assertCanonicalReferenceAllowed(tx,input.problem,input.addedById);
  const platform = toPlatform(input.problem.platform);
  const label = displayLabel(input.index);
  const problemExternalUrl = input.problem.url || externalUrl(input.problem, platform) || '';
  
  const data = {
      contestId: input.contestId,
      problemId: input.problem.problemId || input.problem.id || null,
      interviewQuestionId: input.problem.interviewQuestionId || null,
      titleSnapshot: String(input.problem.title || `Problem ${label}`).trim(),
      customDescription: input.problem.description || null,
      customTestCases: input.problem.testcases || null,
      imageUrl: input.problem.imageUrl || null, 
      platform: platform, 
      externalUrl: problemExternalUrl,
      externalId: input.problem.externalId || input.problem.code || null,
      requiresRedirect: Boolean(problemExternalUrl),
      index: input.index,
      label: label, 
      points: Math.max(1, Number(input.problem.points || 1000)),
      addedById: input.addedById || null,
      isMCQ: !!input.problem.interviewQuestionId || !!input.problem.mcqData,
      mcqTimeLimitSeconds: input.problem.mcqTimeLimitSeconds || 0,
      mcqData: input.problem.mcqData || null
  };
  return tx.contestProblem.create({ data: data as any });
}

export async function loadContestForViewer(contestId: string) {
  try {
    const contest = await prisma.contest.findUnique({
      where: { id: contestId },
      include: {
        createdBy: true,
        participants: { include: { user: true, externalHandle: true, team: true } },
        problems: { include: { problem: { include: { editorial: true, officialSolutions: true, testcases: true } }, interviewQuestion: true }, orderBy: { index: 'asc' } },
        standings: { include: { participant: true } },
        teams: { include: { participants: true } }
      }
    });
    if (contest && process.env.CONTEST_STANDINGS_SORTED_SET_ENABLED === 'true') {
      try {
        contest.standings = await orderContestStandingsFromSortedSet(
          getSharedRedisConnection(),
          contestId,
          contest.standings
        );
      } catch (error) {
        console.warn('[Contest standings] Sorted-set read failed; using database order:', error);
      }
    }
    if(!contest)return null;
    const revisions=await coverRevisions([contest.id]);
    return {...contest,coverRevision:revisions.get(contest.id)||null};
  } catch (error) { throw error; }
}

export async function registerForContestV2(contestId: string, input: MemberInput) {
  const contest = await prisma.contest.findUnique({ where: { id: contestId } });
  if (!contest) throw new Error('Contest not found');
  
  if (['ENDED','CANCELLED'].includes(contest.status) || contest.endTime <= new Date()) throw new Error('Cannot register for a closed contest');
  // Ensure we are working with the unique userId provided from the session
  if (!input.userId) throw new Error('Registration requires a valid userId.');

  await prisma.$transaction(async (tx) => {
    await lockReferralRegistration(tx,contestId);
    // Check if participant already exists for THIS user ID, regardless of name/handle
    const existing = await tx.contestParticipant.findFirst({ 
      where: { contestId, userId: input.userId } 
    });
    
    if (existing) throw new Error('User is already registered for this contest.');

    // Fetch user directly by ID to ensure we aren't creating duplicates
    const user = await tx.user.findUnique({ where: { id: input.userId } });
    if (!user) throw new Error('User account not found.');

    const external = input.codeforcesHandle
      ? await ensureCodeforcesHandle(tx,user.id,input.codeforcesHandle)
      : await tx.externalHandle.findFirst({where:{userId:user.id,platform:Platform.CODEFORCES}});
    // Handle team registration logic
    let teamId: string | null = null;
    let role: ContestParticipantRole = ContestParticipantRole.PARTICIPANT;
    
    if (input.teamInviteCode) {
      const team = await tx.contestTeam.findFirst({ where: { inviteCode: input.teamInviteCode.trim().toUpperCase(), contestId } });
      if (!team) throw new Error("Invalid Team Invite Code");
      teamId = team.id;
    }

    const participant = await tx.contestParticipant.create({
      data: { 
        contestId: contest.id, 
        userId: user.id, 
        externalHandleId: external?.id ?? null,
        displayName: user.name || user.username,
        teamId: teamId, 
        role: role, 
        isOfficial: true 
      }
    });
    if (!teamId) await reserveReferral(tx,contest.id,user.id,participant.id,input.referralToken,input.referralConsent);
  });

  void recomputeContestStandings(contestId).catch(err => console.error("Standings failed:", err));
  return loadContestForViewer(contestId);
}

// Referenced library problems retain their canonical cases. An organizer must
// create a separate custom question to supply different reviewed test cases.
export function assertNoReferencedCaseOverride(problem: ProblemInput) {
  if ((problem.problemId || problem.id) && problem.testcases && (!Array.isArray(problem.testcases) || problem.testcases.length > 0))
    throw new Error('Referenced problem tests cannot be overridden. Create a separate custom problem with reviewed cases.');
}

export async function createContestV2(input: CreateContestInput, referralApproval?:{actorId:string;approval:unknown}) {
  const title = String(input.title || '').trim();
  if (!title) throw new Error('Contest title is required');
  
  const members = (input.members || []).map(normalizedMember);
  const problems = referralApproval?parseReferralPilotProblems(input.problems):input.problems || [];
  problems.forEach(assertNoReferencedCaseOverride);
  for(const problem of problems)await assertCanonicalReferenceAllowed(prisma,problem,input.ownerUserId);
  const startTime = input.startTime ? new Date(input.startTime) : new Date();
  const durationMinutes = Math.max(1, Number(input.durationMinutes || 120));
  const endTime = new Date(startTime.getTime() + durationMinutes * 60000);
  const freezeTime = input.freezeMinutes ? new Date(endTime.getTime() - input.freezeMinutes * 60000) : null;

  if (!input.ownerUserId && !input.ownerEmail) throw new Error('V2 contests require ownerUserId or ownerEmail so edit/delete permissions are deterministic.');
  if (input.requireUnsolvedByAll !== false && problems.length > 0) await assertUnsolvedByAll(members, problems);

  const contest = await prisma.$transaction(async (tx) => {
    const owner = await ensureUser(tx, { userId: input.ownerUserId, email: input.ownerEmail, name: input.ownerName });
    
    const created = await tx.contest.create({
      data: { 
          inviteCode: inviteCode(title), 
          title, 
          description: input.description || null, 
          type: input.type || ContestType.GROUP, 
          status: startTime.getTime() <= Date.now() ? ContestStatus.RUNNING : ContestStatus.SCHEDULED, 
          startTime, 
          endTime, 
          freezeTime, 
          durationMinutes, 
          isRated: Boolean(input.isRated),
          communityRated: !!input.isRated && owner.role !== 'ADMIN' && owner.role !== 'PROBLEM_SETTER', 
          allowLateJoin: Boolean(input.allowLateJoin), 
          hideProblemMetaDuringContest: input.hideProblemMetaDuringContest !== false, 
          allowTeamSubmissionView: input.allowTeamSubmissionView !== false, 
          createdById: owner.id 
      }
    });

    if(referralApproval)await approveReferralAtCreation(tx,created,referralApproval.actorId,referralApproval.approval);

    if(input.cover){
      const cover=parseContestCoverInput(input.cover);
      if(!cover||!coverMember({userId:owner.id,email:owner.email}))throw Error('Invalid or unauthorized contest cover.');
      await tx.contestCover.create({data:{contestId:created.id,imageData:cover.image,revision:randomUUID()}});
    }

    const uniqueTeamNames = [...new Set(members.map(m => m.teamName).filter(n => n && n !== 'Individuals' && n !== 'Solo'))];
    for (const tName of uniqueTeamNames) {
      await tx.contestTeam.create({ data: { contestId: created.id, name: tName!, inviteCode: inviteCode(tName!) } });
    }

    const ownerExternalHandle = await tx.externalHandle.findFirst({ 
        where: { userId: owner.id, platform: Platform.CODEFORCES } 
    });
    
    await tx.contestParticipant.create({
      data: {
        contestId: created.id,
        userId: owner.id,
        externalHandleId: ownerExternalHandle?.id || null,
        displayName: owner.name || owner.email || 'Owner',
        role: ContestParticipantRole.OWNER,
        isOfficial: true
      }
    });

    for (const [index, problem] of problems.entries()) {
      const preparedProblem = { ...problem, description: problem.description || 'No description provided.', imageUrl: problem.imageUrl || null };
      const cpRow = await createContestProblemRow(tx, { contestId: created.id, problem: preparedProblem, index, addedById: owner.id });
      
    }
    return created;
  }, { maxWait: 15000, timeout: 60000 });

  await recomputeContestStandings(contest.id);
  return loadContestForViewer(contest.id);
}

export async function deleteContestV2(contestId: string, actorId?: string) {
  const contest = await prisma.contest.findUnique({ where: { id: contestId } });
  if (!contest) throw new Error('Contest not found');
  
  await prisma.$transaction(async (tx) => {
    await tx.auditLog.create({ data: { actorId: await resolveAuditActorId(tx, actorId), contestId, action: 'CONTEST_DELETE', entityType: 'Contest', entityId: contestId, before: contest as any } });
    await tx.submission.deleteMany({ where: { contestId } });
    await tx.contestParticipant.deleteMany({ where: { contestId } });
    await tx.contestProblem.deleteMany({ where: { contestId } });
    await tx.contestTeam.deleteMany({ where: { contestId } });
    await tx.contest.delete({ where: { id: contestId } });
  });
}

export async function listContestsV2() {
  const contests = await prisma.contest.findMany({ 
    include: { 
      createdBy: true, 
      participants: { select: { id: true, isOfficial: true, role: true, teamId: true, userId: true } },
      problems: { select: { id:true,isMCQ:true,interviewQuestionId:true,platform:true,externalUrl:true,problem:{select:{rating:true,url:true}} } },
      _count: { select: { participants: true, problems: true } } 
    }, 
    orderBy: { createdAt: 'desc' }, 
    take: 40
  });
  
  const revisions=await coverRevisions(contests.map(contest=>contest.id));
  return contests.map((contest) => {
    const mcqCount = contest.problems.filter(p => p.isMCQ).length;
    const codingCount = contest.problems.filter(p => !p.isMCQ).length;
    const totalProblems = contest.problems.length;
    const participantsCount = contest.participants.filter((p) => p.isOfficial && (p.teamId || p.role !== ContestParticipantRole.OWNER)).length;
    
    return { 
      id: contest.id, 
      title: contest.title, 
      description: contest.description || '', 
      startTime: contest.startTime,
      endTime: contest.endTime,
      durationMinutes: contest.durationMinutes, 
      isRated: contest.isRated, communityRated: contest.communityRated,
      difficultyEvidence:contestDifficulty(contest.problems.map(p=>({isMCQ:p.isMCQ||!!p.interviewQuestionId,rating:p.problem?.rating,platform:p.platform,url:p.externalUrl||p.problem?.url})),cachedCodeforcesRatings(),canReadContestProblem(contest,{isLocked:false},{})),
      status: contest.status,
      type: contest.type,
      publicShare: contestPublicShareAllowed(contest),
      coverRevision:revisions.get(contest.id)||null,
      membersCount: participantsCount, 
      participantsCount,
      problemsCount: totalProblems,
      questionCount: totalProblems,
      mcqCount: mcqCount,
      codingProblemsCount: codingCount,
      createdAt: contest.createdAt, 
      ownerEmail: contest.createdBy?.email, 
      createdById: contest.createdById 
    };
  });
}

export async function extendContestV2(contestId: string, minutes: number, actorId?: string) {
  const contest = await prisma.contest.findUnique({ where: { id: contestId } });
  if (!contest) throw new Error('Contest not found');
  
  await prisma.$transaction(async (tx) => {
    await tx.auditLog.create({ 
        data: { actorId: await resolveAuditActorId(tx, actorId), contestId, action: 'CONTEST_EXTEND', entityType: 'Contest', entityId: contestId, before: contest as any, after: { durationMinutes: contest.durationMinutes + Math.max(1, minutes) } } 
    });
    await tx.contest.update({ 
        where: { id: contestId }, 
        data: { durationMinutes: contest.durationMinutes + Math.max(1, minutes), endTime: new Date(contest.startTime.getTime() + (contest.durationMinutes + Math.max(1, minutes)) * 60000) } 
    });
  });
  return loadContestForViewer(contestId);
}

export async function updateContestSettingsV2(contestId: string, input: { title?: string; description?: string; durationMinutes?: number; startTime?: string; openEditing?: boolean }, actorId?: string) {
  const contest = await prisma.contest.findUnique({ where: { id: contestId } });
  if (!contest) throw new Error('Contest not found');
  
  const durationMinutes = input.durationMinutes ? Math.max(1, Number(input.durationMinutes)) : contest.durationMinutes;
  const data: any = {
    title: input.title?.trim() || contest.title,
    description: typeof input.description === 'string' ? input.description : contest.description,
    durationMinutes,
    openEditing: typeof input.openEditing === 'boolean' ? input.openEditing : contest.openEditing
  };
  
  if (input.startTime) { 
      const st = new Date(input.startTime); 
      data.startTime = st; 
      data.endTime = new Date(st.getTime() + durationMinutes * 60000); 
  } else { 
      data.endTime = new Date(contest.startTime.getTime() + durationMinutes * 60000); 
  }

  await prisma.$transaction(async (tx) => {
    const updated = await tx.contest.update({ where: { id: contestId }, data });
    await tx.auditLog.create({ data: { actorId: await resolveAuditActorId(tx, actorId), contestId, action: 'CONTEST_SETTINGS_UPDATE', entityType: 'Contest', entityId: contestId, before: contest as any, after: updated as any } });
  });
  return loadContestForViewer(contestId);
}

export async function setContestScoreboardFreeze(contestId: string, freeze: boolean, actorId?: string) {
  const contest = await prisma.contest.findUnique({ where: { id: contestId } });
  if (!contest) throw new Error('Contest not found');
  if (contest.status !== ContestStatus.RUNNING || contest.endTime <= new Date()) {
    throw new Error('Scoreboard controls are only available while the contest is running.');
  }
  if (freeze && contest.scoreboardFreezeOverride === true) {
    throw new Error('The scoreboard is already manually frozen.');
  }
  if (!freeze && contest.scoreboardFreezeOverride !== true) {
    throw new Error('The scoreboard is not manually frozen.');
  }

  const changedAt = new Date();
  await prisma.$transaction(async (tx) => {
    const updated = await tx.contest.updateMany({
      where: {
        id: contestId,
        status: ContestStatus.RUNNING,
        updatedAt: contest.updatedAt,
        scoreboardFreezeOverride: contest.scoreboardFreezeOverride,
        scoreboardFrozenAt: contest.scoreboardFrozenAt
      },
      data: {
        scoreboardFreezeOverride: freeze,
        scoreboardFrozenAt: freeze ? changedAt : null
      }
    });
    if (updated.count !== 1) {
      throw new Error('Contest settings changed concurrently; refresh and try again.');
    }

    await tx.auditLog.create({
      data: {
        actorId: await resolveAuditActorId(tx, actorId),
        contestId,
        action: freeze ? 'CONTEST_SCOREBOARD_FREEZE' : 'CONTEST_SCOREBOARD_UNFREEZE',
        entityType: 'Contest',
        entityId: contestId,
        before: {
          scoreboardFreezeOverride: contest.scoreboardFreezeOverride,
          scoreboardFrozenAt: contest.scoreboardFrozenAt
        },
        after: {
          scoreboardFreezeOverride: freeze,
          scoreboardFrozenAt: freeze ? changedAt : null
        }
      }
    });
  });

  await recomputeContestStandings(contestId, { forceRefresh: true });
  return { scoreboardFrozen: freeze };
}

export async function reorderContestProblemV2(contestId: string, contestProblemId: string, direction: 'UP' | 'DOWN', actorId?: string) {
  const problem = await prisma.contestProblem.findFirst({ where: { id: contestProblemId, contestId } });
  if (!problem) throw new Error('Problem not found');
  
  await prisma.$transaction(async (tx) => {
    const all = await tx.contestProblem.findMany({ where: { contestId }, orderBy: { index: 'asc' } });
    const currentIndex = all.findIndex(p => p.id === contestProblemId);
    if (currentIndex === -1) return;
    
    if (direction === 'UP' && currentIndex > 0) { 
        const prev = all[currentIndex - 1]; 
        all[currentIndex - 1] = problem; 
        all[currentIndex] = prev; 
    } else if (direction === 'DOWN' && currentIndex < all.length - 1) { 
        const next = all[currentIndex + 1]; 
        all[currentIndex + 1] = problem; 
        all[currentIndex] = next; 
    } else { 
        return; 
    }
    
    for (let i = 0; i < all.length; i++) { 
        await tx.contestProblem.update({ where: { id: all[i].id }, data: { index: i, label: LABELS[i] || `Q${i + 1}` } }); 
    }
    await tx.auditLog.create({ data: { actorId: await resolveAuditActorId(tx, actorId), contestId, action: 'CONTEST_PROBLEM_REORDER', entityType: 'ContestProblem', entityId: contestProblemId, before: { direction } as any } });
  });
  void recomputeContestStandings(contestId).catch(err => console.error("Standings failed:", err));
  return loadContestForViewer(contestId);
}

export async function addContestProblemV2(contestId: string, problem: ProblemInput, actorId?: string) {
  assertNoReferencedCaseOverride(problem);
  await assertCanonicalReferenceAllowed(prisma,problem,actorId);
  const contest = await prisma.contest.findUnique({ where: { id: contestId }, include: { participants: { include: { user: true, externalHandle: true } }, problems: true } });
  if (!contest) throw new Error('Contest not found');
  
  let enrichedProblem = { ...problem };
  let scrapedTestcases: any[] = [];
  let finalImageUrl = problem.imageUrl || null;
  let finalDescription = problem.description || problem.title || 'External Problem';

  if (problem.url && !problem.id && !problem.description) {
    try {
      const scraped = await scrapeProblemFromUrl(problem.url);
      enrichedProblem.title = scraped.title; 
      enrichedProblem.platform = scraped.platform; 
      finalDescription = scraped.descriptionHtml;
      
      scrapedTestcases = (scraped.testcases || []).filter((c:any)=>c.isPublic !== false && !c.isHidden && c.type !== 'HIDDEN').map(c=>({input:c.input,expectedOutput:c.expectedOutput,isPublic:true,type:'SAMPLE'}));
    } catch (err) { 
        finalDescription = `<h3>External Problem</h3><p>View statement at: <a href="${problem.url}" target="_blank">${problem.url}</a></p>`; 
    }
  }

  let finalInterviewQuestionId = problem.interviewQuestionId;
  if (problem.mcqData && !problem.mcqData.generateAiTests) {
    let defaultTrack = await prisma.interviewTrack.findFirst();
    if (!defaultTrack) { 
        defaultTrack = await prisma.interviewTrack.create({ data: { slug: 'theory', title: 'Theory Track', type: 'DSA' } }); 
    }
    const newMcq = await prisma.interviewQuestion.create({
      data: { 
          trackId: defaultTrack.id, 
          title: problem.title || "Contest MCQ", 
          prompt: problem.mcqData.prompt, 
          options: problem.mcqData.options || [], 
          correctIndices: problem.mcqData.correctIndices || [], 
          isMultiple: problem.mcqData.correctIndices?.length > 1, 
          submittedById: actorId 
      }
    });
    finalInterviewQuestionId = newMcq.id;
  }

  await prisma.$transaction(async (tx) => {
    const created = await createContestProblemRow(tx, { 
        contestId, 
        problem: { ...enrichedProblem, testcases: [...(problem.testcases || []), ...scrapedTestcases], description: finalDescription, imageUrl: finalImageUrl, interviewQuestionId: finalInterviewQuestionId, mcqTimeLimitSeconds: problem.mcqTimeLimitSeconds || 0, mcqData: problem.mcqData || null },
        index: contest.problems.length, 
        addedById: actorId || null 
    });
    

  });

  void recomputeContestStandings(contestId).catch(err => console.error("Standings failed:", err));
  return loadContestForViewer(contestId);
}

export async function removeContestProblemV2(contestId: string, contestProblemId: string, actorId?: string) {
  const problem = await prisma.contestProblem.findFirst({ where: { id: contestProblemId, contestId } });
  if (!problem) throw new Error('Problem not found');
  
  await prisma.$transaction(async (tx) => {
    await tx.auditLog.create({ data: { actorId: await resolveAuditActorId(tx, actorId), contestId, action: 'CONTEST_PROBLEM_REMOVE', entityType: 'ContestProblem', entityId: contestProblemId, before: problem as any } });
    await tx.contestProblem.delete({ where: { id: contestProblemId } });
    const remaining = await tx.contestProblem.findMany({ where: { contestId }, orderBy: { index: 'asc' } });
    for (let i = 0; i < remaining.length; i++) { 
        await tx.contestProblem.update({ where: { id: remaining[i].id }, data: { index: i, label: LABELS[i] || `Q${i + 1}` } }); 
    }
  });
  void recomputeContestStandings(contestId).catch(err => console.error("Standings failed:", err));
  return loadContestForViewer(contestId);
}

export async function replaceContestProblemV2(contestId: string, contestProblemId: string, problem: ProblemInput, actorId?: string) {
  assertNoReferencedCaseOverride(problem);
  await assertCanonicalReferenceAllowed(prisma,problem,actorId);
  try {
    const existing = await prisma.contestProblem.findFirst({ where: { id: contestProblemId, contestId } });
    if (!existing) throw new Error('Problem not found');
    const platform = toPlatform(problem.platform);
    const parsedCodeforces = platform === Platform.CODEFORCES ? parseCodeforcesCode(problem) : null;
    const externalId = problem.externalId || problem.code || (parsedCodeforces ? `${parsedCodeforces.contestCode}${parsedCodeforces.problemIndex}` : null);

    await prisma.$transaction(async (tx) => {
      await assertCanonicalReferenceAllowed(tx,problem,actorId);
      const updatedExternalUrl = problem.url || problem.externalUrl || externalUrl(problem, platform);
      const updated = await tx.contestProblem.update({
        where: { id: contestProblemId },
        data: { 
          problemId: problem.problemId || problem.id || null, 
          titleSnapshot: String(problem.title || externalId || existing.titleSnapshot).trim(), 
          platform, 
          externalId, 
          externalUrl: updatedExternalUrl, 
          requiresRedirect: Boolean(updatedExternalUrl),
          points: Math.max(1, Number(problem.points || existing.points)), 
          addedById: actorId || existing.addedById,
          customDescription: problem.description ?? existing.customDescription,
          customTestCases: problem.testcases ?? existing.customTestCases,
          isMCQ: problem.interviewQuestionId ? true : (problem.mcqData ? true : existing.isMCQ),
          mcqTimeLimitSeconds: problem.mcqTimeLimitSeconds ?? existing.mcqTimeLimitSeconds,
          mcqData: problem.mcqData ?? existing.mcqData,
          interviewQuestionId: problem.interviewQuestionId ?? existing.interviewQuestionId
        }
      });
      await tx.auditLog.create({ data: { actorId: await resolveAuditActorId(tx, actorId), contestId, action: 'CONTEST_PROBLEM_REPLACE', entityType: 'ContestProblem', entityId: contestProblemId, before: existing as any, after: updated as any } });
    });
    void recomputeContestStandings(contestId).catch(err => console.error("Standings failed:", err));
    return loadContestForViewer(contestId);
  } catch (err: any) {
    console.error('[Contest Edit Error]', err.message);
    throw new Error(`Failed to update problem: ${err.message}`);
  }
}

export async function overrideSubmissionPoints(contestId: string, submissionId: string, manualPoints: number | null, actorId: string) {
  const contest = await prisma.contest.findUnique({ where: { id: contestId } });
  if (!contest) throw new Error('Contest not found');
  if (contest.createdById !== actorId) throw new Error('Only the contest owner can override submission points.');
  
  await prisma.submission.update({ where: { id: submissionId }, data: { manualPoints } });
  void recomputeContestStandings(contestId).catch(err => console.error("Standings failed:", err));
  return loadContestForViewer(contestId);
}

export async function getContestSubmissionsV2(contestId: string, viewerUserId?: string, viewerEmail?: string) {
  try {
    const contest = await prisma.contest.findUnique({ where: { id: contestId }, include: { participants: { include: { user: true } } } });
    if (!contest) throw new Error('Contest not found');

    const normalizedEmail = viewerEmail?.trim().toLowerCase();
    let resolvedUserId = viewerUserId;

    if (!resolvedUserId && normalizedEmail) {
      const u = await prisma.user.findUnique({ where: { email: normalizedEmail } });
      if (u) resolvedUserId = u.id;
    }

    const isContestOver = Date.now() >= (contest.endTime?.getTime() || 0);
    const isOwner = contest.createdById === resolvedUserId;
    let allowedParticipantIds: string[] | null = null; 

    if (isOwner || isContestOver) {
      allowedParticipantIds = null;
    } else {
      const viewerParticipant = contest.participants.find(
        p => (resolvedUserId && p.userId === resolvedUserId) || (normalizedEmail && p.user?.email?.toLowerCase() === normalizedEmail)
      );

      if (viewerParticipant) {
        if (contest.allowTeamSubmissionView && viewerParticipant.teamId) {
          allowedParticipantIds = contest.participants.filter(p => p.teamId === viewerParticipant.teamId).map(p => p.id);
        } else { allowedParticipantIds = [viewerParticipant.id]; }
      } else { allowedParticipantIds = []; }
    }

    const whereClause: any = { contestId };
    if (allowedParticipantIds !== null) whereClause.participantId = { in: allowedParticipantIds };

    const submissions = await prisma.submission.findMany({
      where: whereClause, include: { participant: { include: { user: true, externalHandle: true } }, contestProblem: true }, orderBy: { judgedAt: 'desc' }, take: 250
    });

  return submissions.map(sub => {
  const contestCode = sub.contestProblem?.externalId?.match(/^\d+/)?.[0];
  const externalSubmissionUrl = sub.externalSubmissionId && contestCode ? `https://codeforces.com/contest/${contestCode}/submission/${sub.externalSubmissionId}` : null;
  
  return { 
    id: sub.id, 
    contestId: sub.contestId, 
    memberId: sub.participantId,
    
    // Use the stable user ID for identity and the display name for presentation.
    userId: sub.participant?.userId || 'unknown-id', 
    userDisplay: sub.participant?.displayName || sub.participant?.user?.name || 'Unknown', 
    
    problemId: sub.contestProblemId, 
    verdict: sub.verdict, 
    language: sub.language, 
    source: sub.source, 
    externalSubmissionId: sub.externalSubmissionId, 
    externalSubmissionUrl, 
    createdAt: sub.externalCreatedAt || sub.judgedAt || sub.createdAt, 
    platform: sub.contestProblem?.platform || 'Codeforces', 
    code: sub.code 
  };
});
  } catch (error) { throw error; }
}

export async function approveParticipant(contestId: string, participantId: string, actorId: string) {
  const contest = await prisma.contest.findUnique({ where: { id: contestId }, include: { participants: true } });
  if (!contest) throw new Error('Contest not found');

  const targetParticipant = await prisma.contestParticipant.findUnique({ where: { id: participantId } });
  if (!targetParticipant || targetParticipant.contestId !== contestId) throw new Error('Target player request not found');

  const isContestOwner = contest.createdById === actorId;
  
  const teamParticipants = contest.participants.filter(p => p.teamId === targetParticipant.teamId && p.isOfficial);
  const firstTeamMember = teamParticipants.sort((a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime())[0];
  const isTeamCreator = firstTeamMember && firstTeamMember.userId === actorId;

  if (!isContestOwner && !isTeamCreator) {
    throw new Error('Unauthorized: Only the first founding member or contest creator can approve.');
  }

  const updated = await prisma.contestParticipant.update({ where: { id: participantId }, data: { isOfficial: true } });
  void recomputeContestStandings(contestId).catch(err => console.error("Standings failed:", err));
  return updated;
}

export async function createTeamForContest(contestId: string, teamName: string, userId: string, codeforcesHandle?: string, isOfficial?: boolean) {
  const officialFlag = isOfficial ?? false;
  try {
    const result = await prisma.$transaction(async (tx) => {
      const contest = await tx.contest.findUnique({ where: { id: contestId }, include: { participants: true } });
      if (!contest) throw new Error('Contest not found');
      
      const existing = await tx.contestParticipant.findFirst({ where: { contestId, userId } });
      if (existing?.teamId) throw new Error('You are already in a team. Leave that team first.');

      const existingTeam = await tx.contestTeam.findFirst({ where: { contestId, name: teamName } });
      if (existingTeam) throw new Error('Team name already exists. Choose a different name.');

      const generatedCode = inviteCode(teamName);
      const team = await tx.contestTeam.create({ data: { contestId, name: teamName, inviteCode: generatedCode } });
      
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new Error('User not found');

      const externalHandle = codeforcesHandle
        ? await ensureCodeforcesHandle(tx, userId, codeforcesHandle)
        : await tx.externalHandle.findFirst({ where: { userId, platform: Platform.CODEFORCES } });

      const participant = existing
        ? await tx.contestParticipant.update({
            where: { id: existing.id },
            data: {
              displayName: user.name || user.email,
              externalHandleId: externalHandle?.id || existing.externalHandleId,
              teamId: team.id,
              teamName,
              // Team creators act as managers so they can approve new members.
              role: ContestParticipantRole.MANAGER,
              isOfficial: officialFlag
            }
          })
        : await tx.contestParticipant.create({
            data: {
              contestId,
              userId,
              externalHandleId: externalHandle?.id || null,
              displayName: user.name || user.email,
              teamId: team.id,
              teamName,
              // Team creators act as managers so they can approve new members.
              role: ContestParticipantRole.MANAGER,
              isOfficial: officialFlag
            }
          });

      return { team, participant, inviteCode: generatedCode };
    });

    void recomputeContestStandings(contestId).catch(err => console.error("Standings failed:", err));
    return { success: true, ...result };
  } catch (err: any) {
    console.error('[Create Team Error]', err.message);
    throw err;
  }
}

export async function joinTeamWithInviteCode(contestId: string, inviteCode: string, userId: string, codeforcesHandle?: string, isOfficial?: boolean) {
  const officialFlag = isOfficial ?? false;
  try {
    const result = await prisma.$transaction(async (tx) => {
      const contest = await tx.contest.findUnique({ where: { id: contestId } });
      if (!contest) throw new Error('Contest not found');

      const team = await tx.contestTeam.findFirst({ where: { inviteCode: inviteCode.trim().toUpperCase(), contestId } });
      if (!team) throw new Error('Invalid or expired invite code');

      const existing = await tx.contestParticipant.findFirst({ where: { contestId, userId } });
      if (existing?.teamId) throw new Error('You are already registered for a team in this contest');

      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new Error('User not found');

      const externalHandle = codeforcesHandle
        ? await ensureCodeforcesHandle(tx, userId, codeforcesHandle)
        : await tx.externalHandle.findFirst({ where: { userId, platform: Platform.CODEFORCES } });

      const participant = existing
        ? await tx.contestParticipant.update({
            where: { id: existing.id },
            data: {
              displayName: user.name || user.email,
              externalHandleId: externalHandle?.id || existing.externalHandleId,
              teamId: team.id,
              teamName: team.name,
              role: ContestParticipantRole.PARTICIPANT,
              isOfficial: officialFlag
            }
          })
        : await tx.contestParticipant.create({
            data: {
              contestId,
              userId,
              externalHandleId: externalHandle?.id || null,
              displayName: user.name || user.email,
              teamId: team.id,
              teamName: team.name,
              role: ContestParticipantRole.PARTICIPANT,
              isOfficial: officialFlag 
            }
          });

      return { team, participant };
    });

    void recomputeContestStandings(contestId).catch(err => console.error("Standings failed:", err));
    return { success: true, ...result };
  } catch (err: any) {
    console.error('[Join Team Error]', err.message);
    throw err;
  }
}

export async function requestToJoinTeam(contestId: string, teamName: string, userId: string, codeforcesHandle?: string) {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const contest = await tx.contest.findUnique({ where: { id: contestId } });
      if (!contest) throw new Error('Contest not found');

      const team = await tx.contestTeam.findFirst({ where: { contestId, OR: [{ id: teamName }, { name: teamName }] } });
      if (!team) throw new Error('Team not found');

      const existing = await tx.contestParticipant.findFirst({ where: { contestId, userId } });
      if (existing?.teamId) {
        if (existing.teamId === team.id && !existing.isOfficial) throw new Error('Your join request is already pending approval');
        throw new Error('You are already registered for this contest');
      }

      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new Error('User not found');

      const externalHandle = codeforcesHandle
        ? await ensureCodeforcesHandle(tx, userId, codeforcesHandle)
        : await tx.externalHandle.findFirst({ where: { userId, platform: Platform.CODEFORCES } });

      const participant = existing
        ? await tx.contestParticipant.update({
            where: { id: existing.id },
            data: {
              displayName: user.name || user.email,
              externalHandleId: externalHandle?.id || existing.externalHandleId,
              teamId: team.id,
              teamName: team.name,
              role: ContestParticipantRole.PARTICIPANT,
              isOfficial: false
            }
          })
        : await tx.contestParticipant.create({
            data: {
              contestId,
              userId,
              externalHandleId: externalHandle?.id || null,
              displayName: user.name || user.email,
              teamId: team.id,
              teamName: team.name,
              role: ContestParticipantRole.PARTICIPANT,
              isOfficial: false 
            }
          });

      return { team, participant };
    });

    void recomputeContestStandings(contestId).catch(err => console.error("Standings failed:", err));
    return { success: true, ...result, status: 'pending_approval' };
  } catch (err: any) {
    console.error('[Join Request Error]', err.message);
    throw err;
  }
}

/**
 * Validates, securely locks, and processes contest completion logic globally.
 * Ensures the match standings are fully settled via `recomputeContestStandings`,
 * and dynamically offloads complex user coin/rating calculations out to `processContestRewards`.
 */
export async function endContestV2(contestId: string, actorId?: string) {
  const contest = await prisma.contest.findUnique({ where: { id: contestId } });
  if (!contest) throw new Error('Contest not found');
  if (contest.status === ContestStatus.ENDED) {
    if (contest.rewardsProcessedAt) return loadContestForViewer(contestId);
    await recomputeContestStandings(contestId, { forceRefresh: true });
    await processContestRewards(contestId);
    return loadContestForViewer(contestId);
  }
  const pending = await prisma.submission.count({ where: { contestId, status: { in: ['QUEUED', 'RUNNING'] } } });
  if (pending) throw new Error('Cannot finalize while submissions are still being judged. Retry shortly.');

  // 1. Lock the contest by ending it safely via a database transaction
  await prisma.$transaction(async (tx) => {
    await tx.contest.update({
      where: { id: contestId },
      data: { status: ContestStatus.ENDED }
    });
    
    await tx.auditLog.create({ 
      data: { 
        actorId: await resolveAuditActorId(tx, actorId), 
        contestId, 
        action: 'CONTEST_END', 
        entityType: 'Contest', 
        entityId: contestId, 
        before: { status: contest.status } as any, 
        after: { status: ContestStatus.ENDED } as any 
      } 
    });
  });

  // 2. Finalize the mathematical standings calculations safely, resolving deadlocks
  await recomputeContestStandings(contestId, { forceRefresh: true });

  // 3. Process and persist Rating Updates and Coins securely via the dedicated Rating engine module
  await processContestRewards(contestId);

  return loadContestForViewer(contestId);
}