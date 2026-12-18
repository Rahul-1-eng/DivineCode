import {randomBytes,randomInt} from 'node:crypto';
import type {Server,Socket} from 'socket.io';
import {prisma} from '../../prisma/client';
import {getSharedRedisConnection} from '../../queues/redis';

type Player={id:string;userId?:string;name:string;score:number;attempts:number;rating:number;away?:number};
type Ticket={player:Player;time:number;custom?:string[];invite?:string};
type Question={id:string;concept:string;prompt:string;options:string[];correctIndex:number};
type Room={roomId:string;players:Player[];started:number;deadline:number;index:number;questions:Question[];finished:boolean};
type Resolve=(socket:Socket,name:unknown)=>Promise<Player>;
const prefix='dc:{duels}:v1:';
const waiting=prefix+'queue',deadlines=prefix+'deadlines';
const playerKey=(p:Player)=>prefix+(p.userId?'u:'+p.userId:'s:'+p.id);
const roomKey=(id:string)=>prefix+'room:'+id;
const inviteKey=(code:string)=>prefix+'invite:'+code;
const questionTime=21000,grace=20000;
const toPlayer=(p:Player):Player=>({id:p.id,userId:p.userId,name:p.name,score:0,attempts:0,rating:p.rating});
const due=(room:Room)=>Math.min(room.deadline,...room.players.map(p=>p.away?p.away+grace:Infinity));

async function chooseQuestions(ids?:string[]):Promise<Question[]>{
  const fields={id:true,prompt:true,options:true,correctIndices:true,correctIndex:true,track:{select:{title:true}}} as const;
  const list=await prisma.interviewQuestion.findMany({
    where:{isApproved:true,isMultiple:false,...(ids?{id:{in:ids}}:{})},select:fields,orderBy:{createdAt:'desc'},take:ids?7:180
  });
  const valid:Question[]=[];
  for(const q of list){
    const answer=q.correctIndices[0]??q.correctIndex;
    if(answer==null || !Array.isArray(q.options)||q.options.length<2||answer<0||answer>=q.options.length||!q.options.every(v=>typeof v==='string'))continue;
    valid.push({id:q.id,concept:q.track.title,prompt:q.prompt,options:q.options as string[],correctIndex:answer});
  }
  if(ids)return ids.map(id=>valid.find(q=>q.id===id)).filter(Boolean);
  for(let i=valid.length-1;i>0;i--){const j=randomInt(i+1);[valid[i],valid[j]]=[valid[j],valid[i]];}
  return valid.slice(0,7);
}

export function publicDuel(room:Room){
  const q=room.questions[room.index];
  return {roomId:room.roomId,players:room.players.map(p=>({id:p.id,name:p.name,score:p.score,attempts:p.attempts,online:!p.away})),
    finished:room.finished,deadline:room.deadline,question:room.finished?null:{
      id:q.id,number:room.index+1,total:room.questions.length,concept:q.concept,question:q.prompt,options:q.options
    }};
}

export function setupDistributedDuels(io:Server,resolve:Resolve,save:(room:Room)=>Promise<void>){
  const db=getSharedRedisConnection();
  function send(room:Room,event:string,data:unknown){io.to(room.players.map(p=>p.id)).emit(event,data);}
  async function withdraw(key:string,ticket:string){
    return db.eval("if redis.call('GET',KEYS[1])==ARGV[1] then redis.call('DEL',KEYS[1]); redis.call('ZREM',KEYS[2],KEYS[1]); return 1 end return 0",2,key,waiting,ticket);
  }
  async function match(left:string,right:string,code?:string){
    const a:Ticket=JSON.parse(left),b:Ticket=JSON.parse(right);
    if(playerKey(a.player)===playerKey(b.player))throw new Error('Choose a different opponent.');
    const questions=await chooseQuestions(a.custom);
    if(!questions.length || (a.custom && questions.length!==7)){
      await Promise.all([withdraw(playerKey(a.player),left),withdraw(playerKey(b.player),right)]);
      io.to([a.player.id,b.player.id]).emit('duel:error',{message:'No eligible questions for this match.'});
      return;
    }
    const roomId='duel_'+randomBytes(12).toString('hex');
    const room:Room={roomId,players:[a.player,b.player],started:Date.now(),deadline:Date.now()+questionTime,index:0,questions,finished:false};
    const ok=await db.eval(`
      if redis.call('GET',KEYS[1])~=ARGV[1] or redis.call('GET',KEYS[2])~=ARGV[2] then return 0 end
      if ARGV[6]~='' and redis.call('GET',KEYS[6])~=KEYS[1] then return 0 end
      redis.call('ZREM',KEYS[3],KEYS[1],KEYS[2])
      if ARGV[6]~='' then redis.call('DEL',KEYS[6]) end
      redis.call('SET',KEYS[1],ARGV[3],'EX',900)
      redis.call('SET',KEYS[2],ARGV[3],'EX',900)
      redis.call('SET',KEYS[4],ARGV[4],'EX',900)
      redis.call('ZADD',KEYS[5],ARGV[5],ARGV[3])
      return 1`,6,playerKey(a.player),playerKey(b.player),waiting,roomKey(roomId),deadlines,inviteKey(code||'-'),
      left,right,roomId,JSON.stringify(room),room.deadline,code||'');
    if(!ok){if(code)throw new Error('Invite no longer available.');return;}
    send(room,'duel:start',{roomId,players:publicDuel(room).players});
    send(room,'duel:state',publicDuel(room));
  }
  async function pair(){
    if(!await db.set(prefix+'pairing','1','PX',950,'NX'))return;
    const keys=await db.zrange(waiting,0,127);
    if(!keys.length)return;
    const values=await db.mget(...keys);
    const tickets=values.map(raw=>raw?.startsWith('{')?JSON.parse(raw) as Ticket:null);
    const matches:Promise<void>[]=[];
    for(let i=0;i<tickets.length;i++){
      const first=tickets[i];
      if(!first){if(!values[i]) await db.eval("if redis.call('EXISTS',KEYS[1])==0 then redis.call('ZREM',KEYS[2],KEYS[1]) end",2,keys[i],waiting); continue;}
      const tolerance=Math.max(100,(Date.now()-first.time)/20);
      const next=tickets.findIndex((t,j)=>j>i && t && Math.abs(t.player.rating-first.player.rating)<=tolerance);
      if(next<0)continue;
      tickets[next]=null;
      matches.push(match(values[i]!,values[next]!));
      if(matches.length>=12)break;
    }
    await Promise.all(matches);
  }

  async function complete(room:Room){
    // The database transaction has a unique room id. Keep failed results scheduled for retry.
    await save(room);
    await db.eval(`
      for i=1,2 do if redis.call('GET',KEYS[i])==ARGV[1] then redis.call('DEL',KEYS[i]) end end
      redis.call('ZREM',KEYS[3],ARGV[1]);redis.call('EXPIRE',KEYS[4],60)`,
      4,playerKey(room.players[0]),playerKey(room.players[1]),deadlines,roomKey(room.roomId),room.roomId);
  }
  type Transition=(room:Room)=>false|(()=>void);
  async function change(id:string,edit:Transition){
    for(let attempt=0;attempt<6;attempt++){
      const before=await db.get(roomKey(id));
      if(!before)return false;
      const room:Room=JSON.parse(before);
      if(room.finished)return false;
      const notify=edit(room);
      if(!notify)return false;
      const ok=await db.eval(`
        if redis.call('GET',KEYS[1])~=ARGV[1] then return 0 end
        redis.call('SET',KEYS[1],ARGV[2],'EX',900)
        redis.call('ZADD',KEYS[2],ARGV[3],ARGV[4]);return 1`,
        2,roomKey(id),deadlines,before,JSON.stringify(room),room.finished?Date.now()+10000:due(room),id);
      if(!ok)continue;
      notify();send(room,'duel:state',publicDuel(room));
      if(room.finished)await complete(room);
      return true;
    }
    throw new Error('Room busy. Retry.');
  }
  function advance(room:Room){
    room.index++;room.finished=room.index>=room.questions.length;
    room.deadline=Date.now()+questionTime;
    room.players.forEach(p=>p.attempts=0);
  }
  async function expire(id:string){
    const raw=await db.get(roomKey(id));
    if(!raw){await db.zrem(deadlines,id);return;}
    const current:Room=JSON.parse(raw);
    if(current.finished){
      if(await db.zadd(deadlines,'XX','CH',Date.now()+10000,id))await complete(current);
      return;
    }
    await change(id,room=>{
      if(due(room)>Date.now())return false;
      const lost=room.players.find(p=>p.away && Date.now()-p.away>=grace);
      if(lost){lost.score=-9999;room.finished=true;}
      else advance(room);
      return ()=>{};
    });
  }
  let ticking=false;
  const timer=setInterval(async()=>{
    if(ticking)return;
    ticking=true;
    try{
      const expired=await db.zrangebyscore(deadlines,0,Date.now(),'LIMIT',0,64);
      await Promise.all([pair(),...expired.map(expire)]);
    }catch{console.warn('[Duels] Retrying queue or deadline processing.');}
    finally{ticking=false;}
  },1000);
  timer.unref();
  io.on('connection',socket=>{
    let key='',ticket='',pending=false;
    let expiry:ReturnType<typeof setTimeout>|undefined;
    function on(event:string,run:(p:any)=>Promise<void>){
      socket.on(event,(data:any)=>void run(data||{}).catch(()=>socket.emit(event==='duel:resume'?'duel:resumeError':'duel:error',{message:'Could not complete this action. Check your invite or active match and retry.'})));
    }
    async function join(data:any,mode:'random'|'host'|'join'){
      if(pending)return;
      pending=true;
      try{
        const player=toPlayer(await resolve(socket,data.name));
        if(!socket.connected)return;
        const proposed=playerKey(player);
        const custom=mode==='host'?data.questionIds:undefined;
        if(custom && (!Array.isArray(custom)||custom.length!==7||new Set(custom).size!==7||!custom.every(v=>typeof v==='string' && v.length<=128)))throw new Error();
        const code=mode==='host'?randomBytes(3).toString('hex').toUpperCase():undefined;
        const raw=JSON.stringify({player,time:Date.now(),custom,invite:code});
        if(!await db.set(proposed,raw,'EX',195,'NX'))throw new Error();
        key=proposed;ticket=raw;
        try{
          if(!socket.connected)throw new Error();
          if(mode==='random'){
            await db.zadd(waiting,Date.now(),key);
            socket.emit('duel:waiting',{message:'Looking for an opponent near your rating…'});
          }else if(code){
            if(!await db.set(inviteKey(code),key,'EX',180,'NX'))throw new Error();
            socket.emit('duel:customCreated',{roomCode:code});
          }else{
            const joinCode=String(data.roomCode).trim().toUpperCase();
            if(!/^[0-9A-F]{6}$/.test(joinCode))throw new Error();
            const host=await db.get(inviteKey(joinCode));
            const left=host && await db.get(host);
            if(!left?.startsWith('{') || JSON.parse(left).invite!==joinCode)throw new Error();
            await match(left,raw,joinCode);
          }
          clearTimeout(expiry);
          if(mode!=='join')expiry=setTimeout(()=>{
            if(!socket.connected || ticket!==raw)return;
            void withdraw(proposed,raw).then(expired=>{
              if(expired && ticket===raw && socket.connected)
                socket.emit('duel:error',{message:'The three-minute wait ended. Start a new search or create a fresh invite.'});
            }).catch(()=>{});
          },180000);
        }catch(e){await withdraw(proposed,raw);throw e;}
      }finally{pending=false;}
    }
    on('duel:join',p=>join(p,'random'));
    on('duel:createCustom',p=>join(p,'host'));
    on('duel:joinCustom',p=>join(p,'join'));
    on('duel:resume',async p=>{
      if(!/^duel_[0-9a-f]{24}$/.test(p.roomId))throw new Error();
      const player=toPlayer(await resolve(socket,''));
      if(!player.userId || await db.get(playerKey(player))!==p.roomId)throw new Error();
      if(!await change(p.roomId,room=>{
        const prior=room.players.find(v=>v.userId===player.userId);
        if(!prior || (!prior.away && prior.id!==socket.id) || (prior.away && Date.now()-prior.away>=grace))return false;
        prior.id=socket.id;delete prior.away;
        return ()=>{key=playerKey(player);socket.emit('duel:resumed',{roomId:room.roomId});};
      }))throw new Error();
    });
    on('duel:answer',async p=>{
      if(!key || typeof p.roomId!=='string' || !Number.isInteger(p.answerIndex) || (await db.get(key))!==p.roomId)return;
      await change(p.roomId,room=>{
        const player=room.players.find(v=>v.id===socket.id);
        const q=room.questions[room.index];
        if(!player || player.away || player.attempts>=2 || Date.now()>=room.deadline || p.questionId!==q.id || p.answerIndex<0 || p.answerIndex>=q.options.length)return false;
        const correct=p.answerIndex===q.correctIndex;
        player.score+=correct?100:-20;
        if(correct)advance(room);else player.attempts++;
        return ()=>send(room,'duel:feedback',{playerId:player.id,playerName:player.name,correct,attemptsLeft:2-player.attempts,concept:q.concept});
      });
    });
    for(const event of ['chat:message','chat:image','webrtc:offer','webrtc:answer','webrtc:ice-candidate','webrtc:leave']){
      on(event,async p=>{
        if(!key || typeof p.roomId!=='string'||await db.get(key)!==p.roomId)return;
        const raw=await db.get(roomKey(p.roomId));
        if(!raw)return;
        const room:Room=JSON.parse(raw);
        const player=room.players.find(v=>v.id===socket.id);
        if(!player || room.finished)return;
        if(event.startsWith('chat:')){
          const field=event==='chat:message'?'message':'imageUrl';
          if(typeof p[field]!=='string'||p[field].length>(field==='message'?3000:500000))return;
          send(room,event,{senderId:player.id,senderName:player.name,[field]:p[field],timestamp:new Date().toISOString()});
        }else{
          const other=room.players.find(v=>v.id!==socket.id)!;
          io.to(other.id).emit(event,{senderId:socket.id,offer:p.offer,answer:p.answer,candidate:p.candidate});
        }
      });
    }
    on('disconnect',async()=>{
      clearTimeout(expiry);
      if(!key)return;
      await withdraw(key,ticket);
      const id=await db.get(key);
      if(id?.startsWith('duel_'))await change(id,room=>{
        const player=room.players.find(v=>v.id===socket.id);
        if(!player)return false;
        player.away=Date.now();
        return ()=>send(room,'duel:connection',{playerId:player.id,online:false,graceSeconds:grace/1000});
      });
    });
  });
}
