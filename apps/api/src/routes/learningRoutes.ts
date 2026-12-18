import {randomBytes} from 'node:crypto';
import {Router,Request,Response} from 'express';
import rateLimit from 'express-rate-limit';
import {z} from 'zod';
import {prisma} from '../prisma/client';
import {viewerFromRequest} from '../modules/contests/contestRules';
import {selectionSchema} from '../modules/training/plan';
import {projectPlanSchema} from './projectMentorRoutes';

export const learningRouter=Router();
learningRouter.use((req,res,next)=>{
  res.set('Cache-Control','private, no-store');
  const id=viewerFromRequest(req).userId;
  if(!id) return res.status(401).json({error:'Sign in to use your workspace.'});
  res.locals.userId=id;
  next();
});
learningRouter.use(rateLimit({windowMs:60_000,limit:60,standardHeaders:true,legacyHeaders:false,keyGenerator:req=>viewerFromRequest(req).userId!}));

function action(fn:(req:Request,res:Response,id:string)=>Promise<unknown>){
  return async (req:Request,res:Response)=>{
    try{await fn(req,res,res.locals.userId);}
    catch(err:any){
      if(err instanceof z.ZodError)return res.status(400).json({error:'Check the required fields and try again.'});
      if(err?.code==='P2002')return res.status(409).json({error:'Your saved copy changed. Load it before writing again.'});
      return res.status(503).json({error:'Workspace unavailable. Please try again.'});
    }
  };
}
const date=z.string().regex(/^\d{4}-\d\d-\d\d$/);
const problemId=z.string().regex(/^[1-9]\d{0,4}[A-Z]\d?$/);
const problem=z.object({id:problemId,title:z.string().max(200),tags:z.array(z.string().max(80)).max(50),
  rating:z.number().int().min(800).max(3500),solvedCount:z.number().int().nonnegative()})
  .transform(p=>({...p,url:'https://codeforces.com/problemset/problem/'+p.id.replace(/^(\d+)/,'$1/')}));
const notebook=z.object({
  choices:z.object({target:z.number().int().min(800).max(3500),size:z.union([z.literal(3),z.literal(5),z.literal(7)]),topic:z.string().max(45),round:z.number().int().min(0).max(9999)}),
  entries:z.record(problemId,z.object({problem,done:date.optional(),saved:z.boolean().optional(),stage:z.number().int().min(0).max(3).optional(),due:date.optional(),note:z.string().max(1000).optional()}))
    .refine(entries=>Object.entries(entries).every(([k,e])=>k===e.problem.id))
});
const project=z.object({topic:z.string().max(250),plan:projectPlanSchema,done:z.array(z.number().int().min(0).max(9)).max(10),
  days:z.number().int().min(1).max(90),mode:z.enum(['krishna','drona','arjun']),level:z.string().max(30)})
  .refine(p=>new Set(p.done).size===p.done.length && p.done.every(i=>i<p.plan.milestones.length));
const kindSchema=z.enum(['notebook','project']);
learningRouter.get('/records/:kind',action(async(req,res,userId)=>{
  const kind=kindSchema.parse(req.params.kind);
  const row=await prisma.learningRecord.findUnique({where:{userId_kind:{userId,kind}},select:{version:true,updatedAt:true,data:true}});
  return res.json(row||{version:0,data:null});
}));
learningRouter.put('/records/:kind',action(async(req,res,userId)=>{
  const kind=kindSchema.parse(req.params.kind);
  const version=z.number().int().min(0).parse(req.body.version);
  const data=(kind==='project'?project:notebook).parse(req.body.data);
  if(Buffer.byteLength(JSON.stringify(data))>360000)return res.status(413).json({error:'This record exceeds the 360 KB sync limit.'});
  if(!version)await prisma.learningRecord.create({data:{userId,kind,data}});
  else{
    const write=await prisma.learningRecord.updateMany({where:{userId,kind,version},data:{data,version:{increment:1}}});
    if(write.count!==1)return res.status(409).json({error:'A newer copy exists. Load it before saving again.'});
  }
  return res.json({version:version+1});
}));

learningRouter.get('/interviews',action(async(_req,res,userId)=>{
  const sessions=await prisma.interviewSession.findMany({where:{userId},orderBy:{createdAt:'desc'},take:20,
    select:{id:true,createdAt:true,status:true,currentRound:true,profile:{select:{field:true,goal:true}},
      rounds:{orderBy:{order:'asc'},select:{type:true,order:true,finalScore:true,passed:true}}}});
  return res.json({sessions});
}));

const invite=()=>randomBytes(12).toString('hex');
const clubFields=z.object({name:z.string().trim().min(2).max(70),campus:z.string().trim().min(2).max(100)});
learningRouter.get('/clubs',action(async(_req,res,userId)=>{
  const memberships=await prisma.clubMember.findMany({where:{userId},orderBy:{joinedAt:'desc'},take:50,
    select:{manager:true,club:{select:{id:true,name:true,campus:true,_count:{select:{members:true}}}}}});
  return res.json({clubs:memberships.map(({club,manager})=>({...club,manager}))});
}));
learningRouter.post('/clubs',action(async(req,res,userId)=>{
  const fields=clubFields.parse(req.body);
  const club=await prisma.codingClub.create({data:{...fields,invite:invite(),members:{create:{userId,manager:true}}},select:{id:true}});
  return res.status(201).json(club);
}));
learningRouter.post('/clubs/join',action(async(req,res,userId)=>{
  const code=z.string().trim().regex(/^[0-9a-f]{24}$/).parse(req.body.invite);
  const club=await prisma.codingClub.findUnique({where:{invite:code},select:{id:true}});
  if(!club)return res.status(404).json({error:'This invite is no longer valid.'});
  await prisma.clubMember.upsert({where:{clubId_userId:{userId,clubId:club.id}},create:{userId,clubId:club.id},update:{}});
  return res.json(club);
}));
const membership=(clubId:string,userId:string)=>prisma.clubMember.findUnique({where:{clubId_userId:{clubId,userId}}});
learningRouter.get('/clubs/:id',action(async(req,res,userId)=>{
  const member=await membership(req.params.id,userId);
  if(!member)return res.status(403).json({error:'Club membership required.'});
  const club=await prisma.codingClub.findUnique({where:{id:member.clubId},select:{
    name:true,id:true,campus:true,invite:member.manager,
    challenges:{orderBy:{createdAt:'desc'},take:12,select:{id:true,title:true,problems:true,endsAt:true}},
    members:{orderBy:[{user:{communityRating:'desc'}},{userId:'asc'}],take:50,
      select:{user:{select:{username:true,communityRating:true}}}},_count:{select:{members:true}}
  }});
  return res.json({...club,manager:member.manager});
}));
learningRouter.post('/clubs/:id/challenges',action(async(req,res,userId)=>{
  const member=await membership(req.params.id,userId);
  if(!member?.manager)return res.status(403).json({error:'Club organizer required.'});
  const input=z.object({title:z.string().trim().min(2).max(95),problems:selectionSchema,days:z.number().int().min(1).max(30)}).parse(req.body);
  const challenge=await prisma.clubChallenge.create({data:{clubId:member.clubId,title:input.title,problems:input.problems,endsAt:new Date(Date.now()+input.days*86400000)}});
  return res.status(201).json({id:challenge.id});
}));
learningRouter.post('/clubs/:id/rotate',action(async(req,res,userId)=>{
  const member=await membership(req.params.id,userId);
  if(!member?.manager)return res.status(403).json({error:'Club organizer required.'});
  await prisma.codingClub.update({where:{id:member.clubId},data:{invite:invite()}});
  return res.json({success:true});
}));
learningRouter.post('/clubs/:id/leave',action(async(req,res,userId)=>{
  await prisma.clubMember.deleteMany({where:{clubId:req.params.id,userId,manager:false}});
  return res.json({success:true});
}));
