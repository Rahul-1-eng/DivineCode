/**
 * @file standingService.ts
 * @author Rahul Kumar Sahoo
 * @description Core application logic for the platform feature.
 */

import { SubmissionSource, SubmissionStatus, Verdict, ContestStatus } from '@prisma/client';
import { prisma } from '../../prisma/client';
import { getSharedRedisConnection } from '../../queues/redis';
import { isSubmissionAfterFreeze, isCompetitor, rankEntries } from './standingRules';
import { resolveScoreboardFreezeTime } from './scoreboardFreeze';
import { updateRankIndex } from './contestStandingsSortedSet';

const redis = getSharedRedisConnection();
const PENALTY_PER_WRONG_ATTEMPT = 50;

function isCountableSubmission(contest: any, submission: any) {
  if ((!submission.teamId && !submission.participantId) || !submission.contestProblemId) return false;
  const submittedAt = new Date(submission.createdAt).getTime();
  const startsAt = new Date(contest.startTime).getTime();
  const endsAt = contest.endTime ? new Date(contest.endTime).getTime() : startsAt + contest.durationMinutes * 60000;
  return submittedAt >= startsAt && submittedAt <= endsAt;
}

function acceptedMinute(contest: any, acceptedAt: Date) {
  const diffMs = acceptedAt.getTime() - new Date(contest.startTime).getTime();
  return Math.max(0, Math.floor(diffMs / 60000));
}

function isWrongAttempt(submission: any) {
  if (submission.status !== SubmissionStatus.FINISHED) return false;
  return ![Verdict.ACCEPTED, Verdict.PENDING, Verdict.SKIPPED, Verdict.JUDGE_ERROR, Verdict.COMPILATION_ERROR].includes(submission.verdict);
}

export async function recomputeContestStandings(
  contestId: string,
  options: { forceRefresh?: boolean; participantId?:string|null } = { forceRefresh: true }
) {
 const cacheKey = `contest:standings:${contestId}`;

if (options.forceRefresh) {
  try {
    await redis.del(cacheKey);
  } catch (err) {
    console.error('[STANDINGS] Redis invalidation failed:', err);
  }
}

if (!options.forceRefresh) {
  try {
    const cached = await redis.get(cacheKey);
    if (cached) {
      console.log(`[STANDINGS] Cache hit for contest ${contestId}`);
      const cachedRows = JSON.parse(cached);
      return cachedRows;
    }
  } catch (err) {
    console.error('[STANDINGS] Redis read failed:', err);
  }
}

const snapshot = await prisma.$transaction(async (tx) => {
    // Serialize concurrent verdicts for this contest, keeping unrelated contests independent.
    await tx.$queryRaw`SELECT "id" FROM "Contest" WHERE "id" = ${contestId} FOR UPDATE`;
    const contest = await tx.contest.findUnique({
      where: { id: contestId },
      include: {
        participants: { 
          where: { isOfficial: true },
          include: { standing: true } 
        },
        problems: { select: { id: true, points: true } },

      }
    });

    if (!contest) throw new Error('Contest not found');

    const manualFreezeControlsEnabled = process.env.CONTEST_SCOREBOARD_CONTROLS_ENABLED === 'true';
    const effectiveFreezeTime = manualFreezeControlsEnabled
      ? resolveScoreboardFreezeTime(
          contest.freezeTime,
          contest.scoreboardFreezeOverride,
          contest.scoreboardFrozenAt,
          contest.status === ContestStatus.ENDED
        )
      : contest.freezeTime;
    const freezeTime = effectiveFreezeTime ? new Date(effectiveFreezeTime).getTime() : null;
    const freezeEnabled = contest.status !== ContestStatus.ENDED;
    const pointsMap = new Map<string, number>();
    contest.problems.forEach(p => pointsMap.set(p.id, p.points));

    const teamState = new Map<string, Map<string, { wrongAttempts: number, acceptedAt?: Date, manualPoints: number | null, isFrozen: boolean }>>();
    const individualState = new Map<string, Map<string, { wrongAttempts: number, acceptedAt?: Date, manualPoints: number | null }>>();

    const competitors = contest.participants.filter(isCompetitor);
    const teams = new Map(competitors.map(p => [p.id, p.teamId]));
    const hintCosts = new Map<string, number>();
    for (const p of competitors) {
      if (p.teamId) hintCosts.set(p.teamId, (hintCosts.get(p.teamId) ?? 0) + (p.standing?.testcasePenalty ?? 0));
    }

    const previous = new Map(competitors.map(p=>[p.id,p.standing]));
    const changed = options.participantId && competitors.find(p=>p.id===options.participantId);
    const partial = process.env.CONTEST_INCREMENTAL_ENABLED==='true' && contest.status==='RUNNING' &&
      !effectiveFreezeTime && changed && competitors.every(p=>p.standing?.rank);
    const affected = new Set(competitors.filter(p=>!partial || p.id===changed.id ||
      (!!changed.teamId && changed.teamId===p.teamId)).map(p=>p.id));
    const participants=[...affected];
    const submissions=await tx.submission.findMany({
      where:{contestId,...(partial ? {OR:[{participantId:{in:participants}},...(changed.teamId?[{teamId:changed.teamId}]:[])]}:{})},
      orderBy:[{createdAt:'asc'},{id:'asc'}],
      select:{id:true,teamId:true,participantId:true,contestProblemId:true,createdAt:true,verdict:true,status:true,manualPoints:true}
    });
    for (const sub of submissions) {
      if (sub.participantId && !teams.has(sub.participantId)) continue;
      if ((!sub.teamId && !sub.participantId) || !sub.contestProblemId) continue;
      const teamKey = sub.teamId || (sub.participantId && teams.get(sub.participantId)) || "solo:" + sub.participantId;
      if (!isCountableSubmission(contest, sub)) continue;

      const pId = String(sub.contestProblemId);
      const submissionTime = new Date(sub.createdAt).getTime();
      const isSubmissionFrozen = isSubmissionAfterFreeze(freezeTime, submissionTime, freezeEnabled);
      const isAccepted = (sub.verdict === Verdict.ACCEPTED || String(sub.verdict) === 'OK') && sub.status === SubmissionStatus.FINISHED;

      // --- TEAM LOGIC ---
      if (!teamState.has(teamKey)) teamState.set(teamKey, new Map());
      const tMap = teamState.get(teamKey)!;
      const tState = tMap.get(pId) || { wrongAttempts: 0, acceptedAt: undefined, manualPoints: null, isFrozen: false };
      
     if (!tState.acceptedAt) {
        if (isAccepted && !isSubmissionFrozen) {
          tState.acceptedAt = sub.createdAt;
          tState.isFrozen = false;
        } else if (isWrongAttempt(sub) && !isSubmissionFrozen) tState.wrongAttempts += 1;
        
        if (!isSubmissionFrozen && sub.manualPoints !== null) tState.manualPoints = sub.manualPoints;
        tMap.set(pId, tState);
      }

      // --- INDIVIDUAL LOGIC ---
      if (!sub.participantId) continue;
      if (!individualState.has(sub.participantId)) individualState.set(sub.participantId, new Map());
      const iMap = individualState.get(sub.participantId)!;
      const iState = iMap.get(pId) || { wrongAttempts: 0, acceptedAt: undefined, manualPoints: null };
      
      if (!iState.acceptedAt) {
        if (isAccepted && !isSubmissionFrozen) { iState.acceptedAt = sub.createdAt; }
        else if (isWrongAttempt(sub) && !isSubmissionFrozen) { iState.wrongAttempts += 1; }
        
        if (!isSubmissionFrozen && sub.manualPoints !== null) iState.manualPoints = sub.manualPoints;
        iMap.set(pId, iState);
      }
    }

    const standingRows = competitors.map((participant) => {
      const old=participant.standing;
      if(old && !affected.has(participant.id)){
        const {id,updatedAt,...fields}=old;
        return {...fields,rank:old.rank!,individualPenalty:old.individualPenalty??0};
      }
      const tMap = teamState.get(participant.teamId || "solo:" + participant.id) || new Map();
      const solvedEntries = [...tMap.entries()].filter(([, state]) => state.acceptedAt && !state.isFrozen);
      
      let teamPenalty = solvedEntries.reduce((sum, [, state]) => sum + acceptedMinute(contest, state.acceptedAt!) + (state.wrongAttempts * PENALTY_PER_WRONG_ATTEMPT), 0);
      const testcasePenalty = participant.standing?.testcasePenalty || 0;
      const teamHintCost = participant.teamId ? hintCosts.get(participant.teamId) ?? 0 : testcasePenalty;
      const teamScore = solvedEntries.reduce((sum, [id, state]) => sum + (state.manualPoints !== null ? state.manualPoints : (pointsMap.get(id) ?? 1000)), 0) - teamPenalty - teamHintCost;

      const iMap = individualState.has(participant.id) ? individualState.get(participant.id)! : new Map();
      const iSolved = [...iMap.entries()].filter(([, state]) => state.acceptedAt);
      
      let individualPenalty = iSolved.reduce((sum, [, state]) => sum + acceptedMinute(contest, state.acceptedAt!) + (state.wrongAttempts * PENALTY_PER_WRONG_ATTEMPT), 0);
      const iScore = iSolved.reduce((sum, [id, state]) => sum + (state.manualPoints !== null ? state.manualPoints : (pointsMap.get(id) ?? 1000)), 0) - individualPenalty - testcasePenalty;

      return {
        participantId: participant.id,
        contestId,
        rank: 0,
        solved: solvedEntries.length,
        penalty: teamPenalty,
        score: teamScore,
        individualScore: iScore,
        individualPenalty,
        individualSolved: iSolved.length,
        testcasePenalty: testcasePenalty,
        solvedProblemIds: solvedEntries.map(([id]) => id),
        lastAcceptedAt: solvedEntries.length > 0 ? solvedEntries.map(([, state]) => state.acceptedAt!).sort((a, b) => b.getTime() - a.getTime())[0] : null
      };
    });

    rankEntries(standingRows, teams);

  await Promise.all(
  standingRows.filter(row=>affected.has(row.participantId) || previous.get(row.participantId)?.rank!==row.rank).map(row =>
    tx.contestStanding.upsert({
      where: { participantId: row.participantId },
      create: row,
      update: {
        rank: row.rank,
        solved: row.solved,
        penalty: row.penalty,
        score: row.score,
        individualScore: row.individualScore,
        individualSolved: row.individualSolved,
        individualPenalty: row.individualPenalty,
        testcasePenalty: row.testcasePenalty,
        solvedProblemIds: row.solvedProblemIds,
        lastAcceptedAt: row.lastAcceptedAt
      }
    })
  )
);

 return {rows:standingRows,previous:new Map(competitors.map(p=>[p.id,p.standing?.rank??null])),partial:!!partial};
  }, {
    maxWait: 10000, // 10 seconds max wait to acquire a connection
    timeout: 30000  // 30 seconds max duration for the heavy calculation
  });

  const resultRows=snapshot.rows;
  // Execute caching outside the DB lock to prevent unnecessary timeouts
  try {
    const cacheKey = `contest:standings:${contestId}`;
    await redis.set(cacheKey, JSON.stringify(resultRows), 'EX', 60);
  } catch (redisErr) {
    console.error("Redis Cache write failed:", redisErr);
  }
  if (process.env.CONTEST_STANDINGS_SORTED_SET_ENABLED === 'true') {
    try {
      await updateRankIndex(redis,contestId,resultRows,snapshot.partial?snapshot.previous:new Map());
    } catch (redisErr) {
      console.error('[STANDINGS] Redis sorted-set write failed:', redisErr);
    }
  }

  return resultRows;
}