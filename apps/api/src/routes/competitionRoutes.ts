import {createHmac} from 'node:crypto';
import {Router} from 'express';
import rateLimit from 'express-rate-limit';
import {prisma} from '../prisma/client';
import {viewerFromRequest} from '../modules/contests/contestRules';
import {contestElo, EloEntry, placementCurve} from '../modules/ratings/contestElo';
import {resolveScoreboardFreezeTime} from '../modules/standings/scoreboardFreeze';
import {isCompetitor} from '../modules/standings/standingRules';

export const competitionRouter=Router();
competitionRouter.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
competitionRouter.use(rateLimit({windowMs:60_000,limit:100,standardHeaders:true,legacyHeaders:false,
  keyGenerator:req=>viewerFromRequest(req).userId || 'anonymous'}));

// A short shared read absorbs bursts from standings events. Recheck membership,
// contest status and freeze on every request. Never cache a viewer response.
async function standings(contestId:string,community:boolean) {
  const rows=await prisma.contestParticipant.findMany({where:{contestId,isOfficial:true,userId:{not:null}},
    select:{id:true,teamId:true,role:true,isOfficial:true,user:{select:{rating:true,communityRating:true}},standing:{select:{rank:true}}}
  });
  const entries:EloEntry[]=[];
  for(const p of rows.filter(isCompetitor)){
    if(!p.standing?.rank || !p.user) return null;
    entries.push({id:p.id,teamId:p.teamId,rank:p.standing.rank,rating:community?p.user.communityRating:p.user.rating});
  }
  return entries;
}

const reads=new Map<string,{until:number;data:ReturnType<typeof standings>}>();
function readField(id:string,community:boolean){
  const current=reads.get(id);
  if (current && current.until>Date.now()) return current.data;
  if(reads.size>=128) reads.delete(reads.keys().next().value!);
  const data=standings(id,community);
  reads.set(id,{until:Date.now()+1500,data});
  return data;
}

competitionRouter.get('/:id/live-rating',async(req,res)=>{
  const {userId}=viewerFromRequest(req);
  if(!userId) return res.status(401).json({error:'Sign in required.'});
  try {
    const p=await prisma.contestParticipant.findUnique({where:{contestId_userId:{contestId:req.params.id,userId}},
      select:{id:true,role:true,isOfficial:true,teamId:true,contest:{select:{status:true,isRated:true,communityRated:true,
        startTime:true,endTime:true,freezeTime:true,scoreboardFreezeOverride:true,scoreboardFrozenAt:true,rewardsProcessedAt:true}}}});
    if(!p || !isCompetitor(p)) return res.status(403).json({error:'Official entry required.'});
    const c=p.contest;
    if(!c.isRated) return res.json({state:'unrated'});
    if(c.rewardsProcessedAt) return res.json({state:'final'});
    const now=new Date();
    if(c.status==='ENDED'||c.endTime<=now) return res.json({state:'judging'});
    const freeze=process.env.CONTEST_SCOREBOARD_CONTROLS_ENABLED==='true'
      ? resolveScoreboardFreezeTime(c.freezeTime,c.scoreboardFreezeOverride,c.scoreboardFrozenAt,false) : c.freezeTime;
    if(c.status==='FROZEN'||(freeze && freeze<=now)) return res.json({state:'frozen'});
    if(c.status!=='RUNNING'||c.startTime>now) return res.json({state:'waiting'});
    const field=await readField(req.params.id,c.communityRated);
    const me=field?.find(row=>row.id===p.id);
    if(!field||!me) return res.json({state:'waiting'});
    const result=contestElo(me,field);
    return res.json({state:'live',community:c.communityRated,asOf:now,rank:me.rank,...result,
      curve:placementCurve(me,field,result)});
  }catch{return res.status(503).json({error:'Rating estimate unavailable. Try again shortly.'});}
});

competitionRouter.get('/:id/editor/:problem',async(req,res)=>{
  const {userId}=viewerFromRequest(req);
  if(!userId)return res.status(401).json({error:'Sign in required.'});
  try{
    const p=await prisma.contestParticipant.findUnique({
      where:{contestId_userId:{contestId:req.params.id,userId}},
      select:{teamId:true,role:true,isOfficial:true,contest:{select:{startTime:true,endTime:true,status:true,
        problems:{where:{id:req.params.problem},select:{id:true}}}}}
    });
    if(!p?.teamId || !isCompetitor(p) || !p.contest.problems.length ||
      !['RUNNING','FROZEN'].includes(p.contest.status) || p.contest.startTime>new Date() || p.contest.endTime<=new Date())
      return res.status(403).json({error:'Team editing requires an active team entry.'});
    const secret=process.env.NEXTAUTH_SECRET;
    if(!secret) return res.status(503).json({error:'Team editor is not configured.'});
    const key=createHmac('sha256',secret).update(JSON.stringify(['editor-v1',req.params.id,req.params.problem,p.teamId])).digest('hex');
    return res.json({key});
  }catch{return res.status(503).json({error:'Cannot connect to the team editor.'});}
});
