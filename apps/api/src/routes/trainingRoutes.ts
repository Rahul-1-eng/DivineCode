import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { prisma } from '../prisma/client';
import { isCompetitor } from '../modules/standings/standingRules';
import { viewerFromRequest } from '../modules/contests/contestRules';
import { getCodeforcesCatalog } from '../modules/external-sync/codeforcesCatalog';
import { buildPlan, indexCatalog, missedProblems, planSchema, selectionSchema } from '../modules/training/plan';

import {EVIDENCE_DAYS,EVIDENCE_LIMIT,EVIDENCE_VERDICTS,summarizeSkillEvidence} from '../modules/training/skillEvidence';

export const trainingRouter = Router();
trainingRouter.use(rateLimit({ windowMs:60_000, limit:60, standardHeaders:true, legacyHeaders:false }));
trainingRouter.use((_req,res,next) => {
  res.set('Cache-Control','private, no-store');
  next();
});

// Private, opt-in read. Never query code, answer content, or another user's records.
trainingRouter.get('/evidence',async(req,res)=>{
  const {userId}=viewerFromRequest(req);
  if(!userId)return res.status(401).json({error:'Sign in to view your skill evidence.'});
  const now=new Date(),since=new Date(now.getTime()-EVIDENCE_DAYS*86400000);
  try{
    const rows=await prisma.submission.findMany({
      where:{userId,source:'INTERNAL_JUDGE',status:'FINISHED',language:{not:'mcq'},
        isPlagiarized:false,isFlagged:false,verdict:{in:[...EVIDENCE_VERDICTS]},
        createdAt:{gte:since,lte:now},problem:{platform:'DIVINECODE',source:'INTERNAL'},
        OR:[{contestId:null},{contest:{status:'ENDED'}}]},
      orderBy:[{createdAt:'desc'},{id:'desc'}],take:EVIDENCE_LIMIT+1,
      select:{verdict:true,createdAt:true,problem:{select:{id:true,tags:true,problemTopics:{select:{topic:{select:{name:true}}}}}}}
    });
    return res.json(summarizeSkillEvidence(rows,since,now));
  }catch{return res.status(503).json({error:'Could not load your skill evidence. Try again.'});}
});

trainingRouter.post('/plan', async (req,res) => {
  const input = planSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({error:'Check your practice settings.'});
  const { userId } = viewerFromRequest(req);
  const catalog = await getCodeforcesCatalog().catch(() => null);
  if (!catalog) return res.status(503).json({error:'Codeforces is unavailable. Retry in a minute or open a saved set.'});
  try {
    const attempts = userId ? await prisma.submission.findMany({
      where:{ userId, status:'FINISHED', isPlagiarized:false,
        verdict:{ in:['ACCEPTED','WRONG_ANSWER','TIME_LIMIT_EXCEEDED','RUNTIME_ERROR','MEMORY_LIMIT_EXCEEDED','PRESENTATION_ERROR'] },
        contestProblem:{ platform:'CODEFORCES', contest:{ status:'ENDED' } } },
      select:{ verdict:true, contestProblem:{ select:{externalId:true,externalUrl:true} } },
      orderBy:[{createdAt:'desc'},{id:'desc'}], take:500
    }) : [];
    return res.json({ ...buildPlan(catalog.problems,input.data,attempts), personalized:!!userId,
      fetchedAt:catalog.fetchedAt, stale:Date.now()-catalog.fetchedAt >= 900_000 });
  } catch {
    return res.status(503).json({error:'Could not read your contest history. Please retry.'});
  }
});

trainingRouter.get('/set', async (req,res) => {
  const input = selectionSchema.safeParse(typeof req.query.ids === 'string' ? req.query.ids.split(',') : null);
  if (!input.success) return res.status(400).json({error:'This practice link is invalid.'});
  const catalog = await getCodeforcesCatalog().catch(() => null);
  if (!catalog) return res.status(503).json({error:'Codeforces is unavailable. Try again in a minute.'});
  const byId = indexCatalog(catalog.problems);
  const problems = input.data.map(id => byId.get(id));
  if (problems.some(p => !p)) return res.status(404).json({error:'A problem in this set is no longer in the rated catalog.'});
  return res.json({ problems, fetchedAt:catalog.fetchedAt, stale:Date.now()-catalog.fetchedAt >= 900_000 });
});

trainingRouter.get('/results/:id', async (req,res) => {
  const { userId } = viewerFromRequest(req);
  if (!userId) return res.status(401).json({error:'Sign in to see your contest result.'});
  try {
    const p = await prisma.contestParticipant.findUnique({
      where:{contestId_userId:{contestId:req.params.id,userId}},
      select:{
        ratingBefore:true, ratingAfter:true, score:true, teamId:true, isOfficial:true, role:true,
        standing:{select:{rank:true,solved:true,score:true,penalty:true,solvedProblemIds:true,individualSolved:true}},
        contest:{select:{title:true,startTime:true,endTime:true,status:true,isRated:true,communityRated:true,rewardsProcessedAt:true,
          problems:{where:{platform:'CODEFORCES'},orderBy:{index:'asc'},select:{id:true,externalId:true,externalUrl:true}}}}
      }
    });
    if (!p) return res.status(404).json({error:'No entry for your account in this contest.'});
    if (p.contest.status !== 'ENDED' || !p.contest.rewardsProcessedAt || (!p.standing && isCompetitor(p)))
      return res.status(409).json({error:'The contest has not finished processing results yet.'});
    const rewarded = p.isOfficial && p.ratingBefore != null && p.ratingAfter != null;
    const ratingStatus = !p.contest.isRated ? 'unrated'
      : rewarded ? 'rated'
      : p.role === 'OWNER' && !p.teamId ? 'organizer'
      : !p.isOfficial || p.role === 'OBSERVER' ? 'unofficial'
      : 'missing';
    if (!isCompetitor(p) || !p.standing) {
      return res.json({contestName:p.contest.title, communityRated:p.contest.communityRated, date:p.contest.endTime, team:!!p.teamId,
        ratingStatus, ratingBefore:null, ratingAfter:null, coins:null, rank:null, missed:[]});
    }
    // A private, bounded replay. Omit source, test output and other team members' submissions.
    const attempts=await prisma.submission.findMany({
      where:{contestId:req.params.id,userId,contestProblemId:{not:null},
        createdAt:{gte:p.contest.startTime,lte:p.contest.endTime}},
      orderBy:[{createdAt:'desc'},{id:'desc'}],take:121,
      select:{createdAt:true,verdict:true,contestProblem:{select:{label:true}}}
    });
    const replay=attempts.slice(0,120).reverse().map(a=>({
      minute:Math.floor((a.createdAt.getTime()-p.contest.startTime.getTime())/60000),
      label:a.contestProblem?.label,verdict:a.verdict
    }));
    const {solvedProblemIds, ...standing} = p.standing;
    return res.json({ ...standing, replay, earlierAttempts:attempts.length>120, contestName:p.contest.title, communityRated:p.contest.communityRated, date:p.contest.endTime, team:!!p.teamId,
      ratingStatus,
      ratingBefore:ratingStatus === 'rated' ? p.ratingBefore : null,
      ratingAfter:ratingStatus === 'rated' ? p.ratingAfter : null,
      coins:rewarded ? p.score : null,
      missed:missedProblems(p.contest.problems,solvedProblemIds) });
  } catch { return res.status(503).json({error:'Could not load this result. Try again.'}); }
});
