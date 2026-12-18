/**
 * @file ratingService.ts
 * @author Rahul Kumar Sahoo
 * @description Manages Elo calculations and token (coin) allocations post-match/contest.
 * Relies on transactional boundaries to prevent race conditions during updates.
 */
import { Prisma, RatingEventType } from '@prisma/client';
import { prisma } from '../../prisma/client';
import { getSharedRedisConnection } from '../../queues/redis';
import { publicProfileCacheKey } from '../profiles/publicProfileCache';
import { invalidateLeaderboardCache } from './leaderboardCache';
import { contestElo, EloEntry } from './contestElo';
import { isCompetitor } from '../standings/standingRules';
import { claimContestRewards } from './contestRewardClaim';
import { calculateGlicko2Ratings } from './glicko2';
import { calculateDuelEloChanges } from './duelElo';

async function clearLeaderboardCacheAfterRatingChange() {
  if (
    process.env.LEADERBOARD_CACHE_ENABLED !== 'true' &&
    process.env.LEADERBOARD_SORTED_SET_ENABLED !== 'true'
  ) return;
  try {
    await invalidateLeaderboardCache(getSharedRedisConnection());
  } catch (error) {
    console.warn('[Leaderboard cache] Invalidation failed after rating update:', error);
  }
}

// Standardized tuning parameters for rating volatility and economy

const COINS_PER_PERSONAL_SOLVE = 50;
const COINS_PER_GROUP_SOLVE = 20;
const BASE_PARTICIPATION_COINS = 10;

// ==========================================
// 1. CONTEST REWARDS & RATING LOGIC
// ==========================================
export async function processContestRewards(contestId: string) {
  console.info(`[REWARD ENGINE] Initiating payout & Elo calculation for contest: ${contestId}`);

  // Enclose all score and wallet updates in a single transaction.
  // This prevents scenarios where a node crash leaves half the users updated and the rest pending.
  const profileKeys: string[] = [];
  const resultRows = await prisma.$transaction(async (tx) => {
    const claimed = await claimContestRewards(tx, contestId);
    if (!claimed) {
      const existing = await tx.contest.findUnique({ where: { id: contestId }, select: { id: true, status: true } });
      if (!existing) {
        console.warn(`[REWARD ENGINE] Contest ${contestId} not found during processing!`);
        return null;
      }

      if (existing.status !== 'ENDED') throw new Error('Cannot process rewards before contest end');
      console.info(`[REWARD ENGINE] Contest ${contestId} rewards were already processed.`);
      return { success: true, processedCount: 0 };
    }

    const contest = await tx.contest.findUnique({
      where: { id: contestId },
      include: {
        participants: {
          orderBy: { userId:'asc' },
          include: {
            user: { select:{ id:true, username:true, coins:true, rating:true, communityRating:true, contestGlickoRating:true, contestGlickoDeviation:true, contestGlickoVolatility:true } },
            standing: { select:{ rank:true, solved:true, individualSolved:true } }
          }
        }
      }
    });

    if (!contest) {
      console.warn(`[REWARD ENGINE] Contest ${contestId} not found during processing!`);
      return null;
    }

    const participants = contest.participants.filter(p => p.user && isCompetitor(p));
    if (participants.some(p => !p.standing?.rank)) throw new Error('Final standings are incomplete. Retry reward processing.');
    if (participants.length === 0) {
      console.info(`[REWARD ENGINE] No valid participants found for contest ${contestId}.`);
      return null; 
    }

    type GlickoUpdate = ReturnType<typeof calculateGlicko2Ratings>[number];
    const glickoUpdates = contest.isRated && !contest.communityRated && process.env.CONTEST_GLICKO2_ENABLED === 'true'
      ? new Map<string, GlickoUpdate>(calculateGlicko2Ratings(
        participants
          .filter((participant) => participant.user && participant.userId && participant.isOfficial)
          .map((participant) => ({
            userId: participant.userId!,
            rating: participant.user!.contestGlickoRating,
            deviation: participant.user!.contestGlickoDeviation,
            volatility: participant.user!.contestGlickoVolatility,
            rank: participant.standing?.rank || participants.length,
            teamId: participant.teamId
          }))
      ).map((update) => [update.userId, update]))
      : new Map<string, GlickoUpdate>();

    const column = contest.communityRated ? 'communityRating' : 'rating';
    const field:EloEntry[] = participants.map(p=>({
      id:p.id,teamId:p.teamId,rating:p.user![column],rank:p.standing!.rank!
    }));
    const entryById = new Map(field.map(row=>[row.id,row]));
    const histories:Prisma.RatingHistoryCreateManyInput[]=[];
    const notifications:Prisma.NotificationCreateManyInput[]=[];
    const activities:Prisma.ActivityLogCreateManyInput[]=[];
    const payouts:Prisma.Sql[]=[];
    for (const pA of participants) {
      if (!pA.user) continue;

      // 1. Evaluate Statistical Performance
      const groupSolves = pA.standing?.solved || 0;
      const rank = pA.standing?.rank || participants.length;

      // Reuse the same first-acceptance, penalty and time-window rules as standings.
      const personalSolves = pA.standing!.individualSolved;
      profileKeys.push(publicProfileCacheKey(pA.user.username));

      // 2. Token Allocation Logic (Coins)
      let rankBonus = 0;
      if (rank === 1) rankBonus = 150;
      else if (rank === 2) rankBonus = 100;
      else if (rank === 3) rankBonus = 50;

      let earnedCoins = BASE_PARTICIPATION_COINS + rankBonus + (personalSolves * COINS_PER_PERSONAL_SOLVE) + (groupSolves * COINS_PER_GROUP_SOLVE);
      
      // Penalize complete inactivity to discourage farming baseline participation tokens
      if (personalSolves === 0 && groupSolves === 0) {
        earnedCoins = -Math.min(15, Math.max(0,pA.user.coins)); 
      }

      const oldRating = pA.user[column];
      const newRating = contest.isRated ? contestElo(entryById.get(pA.id)!,field).after : oldRating;
      const ratingDelta = newRating-oldRating;

      const userId=pA.user.id;
      if(contest.isRated) histories.push({
        userId,eventType:'CONTEST',oldRating,newRating,delta:ratingDelta,contestId,
        reason:`${contest.communityRated ? 'Community' : 'Official'} • Finished Rank #${rank} in ${contest.title}`
      });
      const g=glickoUpdates.get(userId);
      payouts.push(Prisma.sql`(
        ${userId}::text,${pA.id}::text,${oldRating}::int,${newRating}::int,${earnedCoins}::int,${pA.user.coins}::int,
        ${g?.ratingBefore??null}::float8,${g?.ratingAfter??null}::float8,
        ${g?.deviationBefore??null}::float8,${g?.deviationAfter??null}::float8,
        ${g?.volatilityBefore??null}::float8,${g?.volatilityAfter??null}::float8
      )`);
      const place=rank===1?'1st':rank===2?'2nd':rank===3?'3rd':'#'+rank;
      const coins=(earnedCoins>=0?'+':'')+earnedCoins+' coins';
      const change=(ratingDelta>0?'+':'')+ratingDelta;
      activities.push({
        userId,ratingDelta,coinDelta:earnedCoins,date:new Date(),
        eventDescription:`${contest.title} • ${place} • ${coins}`+(ratingDelta?' • Rating '+change:'')
      });
      notifications.push({
        userId,title:'Contest Finalized!',type:'SUCCESS',link:'/contests/'+contest.id+'/final',
        message:coins+'. '+(contest.isRated
          ? `Your ${contest.communityRated?'community':'official'} rating is ${newRating} (${change}).`
          : 'Unrated contest. Your rating stayed the same.')
      });
    }

    // Use bound values and fixed identifiers only. A stale rating invalidates the
    // entire transaction, including the reward claim, so a retry sees a fresh field.
    const rating=contest.communityRated?Prisma.sql`"communityRating"`:Prisma.sql`"rating"`;
    for(let start=0;start<payouts.length;start+=250){
      const chunk=payouts.slice(start,start+250);
      const batch=Prisma.sql`(VALUES ${Prisma.join(chunk)}) AS p(
        uid,pid,previous,updated,coins,prior_coins,gr0,gr1,gd0,gd1,gv0,gv1)`;
      const users=await tx.$executeRaw`
        UPDATE "User" AS u SET ${rating}=p.updated, "coins"=u."coins"+p.coins, "updatedAt"=NOW(),
          "contestGlickoRating"=COALESCE(p.gr1,u."contestGlickoRating"),
          "contestGlickoDeviation"=COALESCE(p.gd1,u."contestGlickoDeviation"),
          "contestGlickoVolatility"=COALESCE(p.gv1,u."contestGlickoVolatility")
        FROM ${batch}
        WHERE u.id=p.uid AND (p.coins>0 OR u."coins"=p.prior_coins) AND u.${rating}=p.previous AND (p.gr0 IS NULL OR
          (u."contestGlickoRating"=p.gr0 AND u."contestGlickoDeviation"=p.gd0 AND u."contestGlickoVolatility"=p.gv0))`;
      if(users!==chunk.length)throw new Error('Concurrent rating change. Retry contest rewards.');
      const snapshots=await tx.$executeRaw`
        UPDATE "ContestParticipant" AS cp SET "ratingBefore"=p.previous,"ratingAfter"=p.updated,
          "contestGlickoRatingBefore"=p.gr0,"contestGlickoRatingAfter"=p.gr1,
          "contestGlickoDeviationAfter"=p.gd1,"score"=p.coins
        FROM ${batch} WHERE cp.id=p.pid AND cp."contestId"=${contestId} AND cp."userId"=p.uid`;
      if(snapshots!==chunk.length)throw new Error('Contest membership changed. Retry contest rewards.');
    }
    if(histories.length)await tx.ratingHistory.createMany({data:histories});
    await tx.activityLog.createMany({data:activities});
    await tx.notification.createMany({data:notifications});

    console.info(`[REWARD ENGINE] Successfully processed rewards for ${participants.length} users.`);
    return { success: true, processedCount: participants.length };
  }, { timeout: 30000 }); // Extends transaction lock timeout for heavy O(N^2) loops on big contests

  if (resultRows) await clearLeaderboardCacheAfterRatingChange();
  if (process.env.PROFILE_CACHE_ENABLED === 'true' && profileKeys.length) {
    try { await getSharedRedisConnection().del(...profileKeys); }
    catch (error) { console.warn('[Public profile cache] Rating refresh failed', error); }
  }
  return resultRows;
}

// ==========================================
// 2. 1v1 DUEL ELO & REWARD LOGIC
// ==========================================

/**
 * Executes a locked transaction block updating Elo ratings and coin allocations for two players post 1v1 Duel.
 */
export async function processDuelEloUpdate(winnerId: string, loserId: string, duelId: string) {
  try {
    const winner = await prisma.user.findUnique({ where: { id: winnerId } });
    const loser = await prisma.user.findUnique({ where: { id: loserId } });

    if (!winner || !loser) throw new Error("Could not map player IDs to user profiles.");

    const ratingWinner = winner.duelRating || 1200;
    const ratingLoser = loser.duelRating || 1200;

    const { playerA: winnerChange, playerB: loserChange } =
      calculateDuelEloChanges(ratingWinner, ratingLoser, 1);
    const { new: newRatingWinner, delta: winnerDelta } = winnerChange;
    const { new: newRatingLoser, delta: loserDelta } = loserChange;

    await prisma.$transaction([
      // Apply Winner Upside
      prisma.user.update({
        where: { id: winnerId },
        data: { duelRating: newRatingWinner, coins: { increment: 100 } }
      }),
      prisma.ratingHistory.create({
        data: { userId: winnerId, eventType: 'DUEL', oldRating: ratingWinner, newRating: newRatingWinner, delta: winnerDelta, reason: 'Won 1v1 Duel', duelId: duelId }
      }),
      prisma.notification.create({
        data: { userId: winnerId, title: "Duel Victory! 🏆", message: `You crushed it! Duel Rating: ${newRatingWinner} (+${winnerDelta}). Earned 100 coins.`, type: "SUCCESS", link: "/duel" }
      }),

      // Apply Loser Deduction
      prisma.user.update({
        where: { id: loserId },
        data: { duelRating: newRatingLoser }
      }),
      prisma.ratingHistory.create({
        data: { userId: loserId, eventType: 'DUEL', oldRating: ratingLoser, newRating: newRatingLoser, delta: loserDelta, reason: 'Lost 1v1 Duel', duelId: duelId }
      }),
      prisma.notification.create({
        data: { userId: loserId, title: "Duel Defeat ⚔️", message: `You were bested. Duel Rating dropped to ${newRatingLoser} (${loserDelta}). Keep practicing!`, type: "WARNING", link: "/duel" }
      })
    ]);

    await clearLeaderboardCacheAfterRatingChange();

    return {
      winner: { old: ratingWinner, new: newRatingWinner, delta: winnerDelta },
      loser: { old: ratingLoser, new: newRatingLoser, delta: loserDelta }
    };

  } catch (error) {
    console.error("[Duel Elo Engine] Failed transaction:", error);
    throw new Error("Failed to process Elo updates.");
  }
}