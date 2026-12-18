import {Router} from 'express';
import {randomBytes} from 'crypto';
import {z} from 'zod';
import {getSharedRedisConnection} from '../queues/redis';
import {consumeInterviewTurnQuota,InterviewTurnRateLimitError} from '../modules/ai/interviewTurnRateLimit';
import {cases} from '../modules/incident/engine';
import {apply,openRoom,publicRoom,Room,RoomError} from '../modules/incident/room';

const joinCode=z.string().regex(/^[a-f0-9]{32}$/);
const ballot={code:joinCode,turn:z.number().int().nonnegative(),choice:z.number().int().min(0).max(2)};
const input=z.discriminatedUnion('action',[
  z.object({action:z.literal('create'),scenario:z.number().int().min(0).max(cases.length-1)}).strict(),
  z.object({action:z.literal('read'),code:joinCode}).strict(),
  z.object({action:z.literal('leave'),code:joinCode}).strict(),
  z.object({action:z.literal('join'),code:joinCode}).strict(),
  z.object({action:z.literal('vote'),...ballot}).strict(),
  z.object({action:z.literal('resolve'),...ballot}).strict()
]);

// Optimistic compare-and-swap across API replicas. Polls never extend the two-hour lifetime.
const commit=`
  if redis.call('GET',KEYS[1]) ~= ARGV[1] then return 0 end
  if ARGV[2] == '' then redis.call('DEL',KEYS[1])
  else redis.call('SET',KEYS[1],ARGV[2],'KEEPTTL') end
  return 1`;

export const incidentRouter=Router();
incidentRouter.post('/',async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const account=req.user;
  if(!account || typeof account==='string'||!account.id)return res.status(401).json({error:'Sign in to join a team.'});
  if(account.email.endsWith('@guest.invalid'))return res.status(403).json({error:'Team drills require a member account. Solo cases are open.'});
  const parsed=input.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Check the invitation or selected response.'});
  const cmd=parsed.data;
  const user=account.id;
  try{
    const redis=getSharedRedisConnection();
    const prefix='incident:v1:';
    await consumeInterviewTurnQuota(redis,'drill:'+user,80);
    if(cmd.action==='create'){
      await consumeInterviewTurnQuota(redis,'drill-host:'+user,10,3600);
      const code=randomBytes(16).toString('hex');
      const room=openRoom(cmd.scenario,user);
      if(!await redis.set(prefix+code,JSON.stringify(room),'EX',7200,'NX'))throw Error();
      return res.status(201).json({code,...publicRoom(room,user)});
    }
    const key=prefix+cmd.code;
    for(let attempt=0;attempt<6;attempt++){
      const before=await redis.get(key);
      if(!before)throw new RoomError(404,'Room expired or closed. Create a new drill.');
      const room:Room=JSON.parse(before);
      apply(room,user,cmd.action,'turn' in cmd?cmd.turn:undefined,'choice' in cmd?cmd.choice:undefined);
      if(cmd.action!=='read' && !(await redis.eval(commit,1,key,before,room.players.length?JSON.stringify(room):'')))continue;
      return res.json(cmd.action==='leave'?{left:true}:{code:cmd.code,...publicRoom(room,user)});
    }
    return res.status(409).json({error:'Several votes arrived together. Please retry.'});
  }catch(e){
    if(e instanceof RoomError)return res.status(e.status).json({error:e.message});
    if(e instanceof InterviewTurnRateLimitError)return res.status(429).json({error:'Please wait before the next team action.'});
    return res.status(503).json({error:'Team sync is unavailable. Try again or play solo.'});
  }
});
