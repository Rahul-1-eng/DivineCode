// Run only against the disposable test stack. No external judging, mail, or payments.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');

if (process.env.DIVINECODE_TEST_DATABASE !== 'disposable' ||
    !['127.0.0.1','localhost'].includes(new URL(process.env.DATABASE_URL).hostname)) {
  throw new Error('Use an isolated local PostgreSQL database and set DIVINECODE_TEST_DATABASE=disposable.');
}
const db = new PrismaClient();
const base = 'http://127.0.0.1:4000';
const api = base+'/api/v2';
const json = async (path,token,body,status=200) => {
  const res = await fetch(api+path,{
    method:body ? 'POST' : 'GET',
    headers:{'Content-Type':'application/json',...(token ? {Authorization:'Bearer '+token} : {})},
    body:body && JSON.stringify(body)
  });
  assert.equal(res.status,status,path+' returned '+res.status);
  return res.json();
};

async function check() {
  const health = await (await fetch(base+'/health')).json();
  assert.equal(health.status,'ok');
  console.log('Local database, Redis and queue healthy');
  const ids=[], scheduled=[];
  let contest;
  try {
    const players=[];
    async function registerPlayer(){
      const username='dc'+randomUUID().slice(0,8), password=randomUUID();
      const {userId} = await json('/auth/register',null,{username,password,email:username+'@example.test'},201);
      ids.push(userId);
      players.push(await json('/auth/login',null,{handle:username,password}));
    }
    await registerPlayer();
    await registerPlayer();
    const start = Date.now()-600000;
    contest=await db.contest.create({data:{
      title:'Practice integration',createdById:ids[0],inviteCode:randomUUID(),type:'SOLO',status:'RUNNING',
      startTime:new Date(start),endTime:new Date(start+3600000),durationMinutes:60,isRated:true,
      participants:{create:ids.map((userId,i)=>({userId,displayName:'Participant '+i,isOfficial:true}))},
      problems:{create:['2000A','2001B'].map((externalId,i)=>({index:i+1,label:'AB'[i],titleSnapshot:externalId,externalId,platform:'CODEFORCES',points:1000}))}
    },include:{participants:true,problems:{orderBy:{index:'asc'}}}});
    const submit = (i,minute,verdict,problem=0)=>db.submission.create({data:{
      userId:ids[i],participantId:contest.participants.find(p=>p.userId===ids[i]).id,contestId:contest.id,
      contestProblemId:contest.problems[problem].id,language:'cpp',code:'',createdAt:new Date(start+minute*60000),
      verdict,status:verdict==='PENDING'?'QUEUED':'FINISHED'
    }});
    await submit(0,1,'WRONG_ANSWER');
    await submit(0,4,'ACCEPTED');
    await submit(0,5,'ACCEPTED');
    const pending=await submit(1,6,'PENDING',1);
    const token=players[0].token;
    const result='/training/results/'+contest.id;
    const finish='/contests/'+contest.id+'/finalize';
    await json(result,token,null,409);
    await json(finish,token,{},409);
    await db.submission.update({where:{id:pending.id},data:{status:'FINISHED',verdict:'WRONG_ANSWER'}});
    await json(finish,token,{});
    await json(finish,token,{});
    const first=await json(result,token);
    const last=await json(result,players[1].token);
    assert.deepEqual([first.rank,first.solved,first.penalty,first.score,first.coins,first.ratingBefore,first.ratingAfter],[1,1,54,946,230,1200,1216]);
    assert.deepEqual(first.missed,['2001B']);
    assert.deepEqual([last.rank,last.solved,last.coins,last.ratingAfter],[2,0,-15,1184]);
    assert.equal(await db.ratingHistory.count({where:{contestId:contest.id}}),2);
    assert.equal((await db.user.findUnique({where:{id:ids[0]}})).coins,530);
    console.log('Two authenticated users, pending judge, duplicate acceptance, repeat finalization, standings, coins, rating and missed problems passed');
    const samples=[];
    await Promise.all(Array.from({length:4},async()=>{
      for(let n=0;n<8;n++){
        const start=performance.now();
        const response=await json(result,token);
        assert.equal(response.score,946);
        samples.push(performance.now()-start);
      }
    }));
    samples.sort((a,b)=>a-b);
    console.log('32 local reads, concurrency 4. Median '+samples[15].toFixed(1)+' ms, p95 '+samples[30].toFixed(1)+' ms');

    if (process.env.TEST_CONTEST_WORKER==='true') {
      const redisUrl=new URL(process.env.REDIS_URL);
      assert.ok(['127.0.0.1','localhost'].includes(redisUrl.hostname));
      const {Queue,QueueEvents}=require('bullmq');
      const connection = {host:redisUrl.hostname,port:Number(redisUrl.port)};
      const queue=new Queue('auto-finalize',{connection});
      const events=new QueueEvents('auto-finalize',{connection});
      const tick=async()=>{
        const job=await queue.add('check-expired-contests',{}, {removeOnComplete:100});
        await job.waitUntilFinished(events,15000);
      };
      try {
        await events.waitUntilReady();
        for(const rated of [true,false]) {
          const round=await db.contest.create({data:{
            title:'Scheduled integration',inviteCode:randomUUID(),type:'SOLO',status:'SCHEDULED',
            startTime:new Date(start),endTime:new Date(start+3600000),durationMinutes:60,isRated:rated,
            participants:{create:ids.map((userId,i)=>({userId,displayName:'Participant '+i,isOfficial:true}))},
            problems:{create:[{titleSnapshot:'Test problem',index:1,label:'A',points:100}]}
          },include:{participants:true,problems:true}});
          scheduled.push(round.id);
          await tick();
          const where={id:round.id};
          assert.equal((await db.contest.findUnique({where})).status,'RUNNING');
          await db.submission.create({data:{userId:ids[1],participantId:round.participants.find(p=>p.userId===ids[1]).id,
            contestId:round.id,contestProblemId:round.problems[0].id,language:'cpp',code:'',createdAt:new Date(start+50000),
            verdict:'ACCEPTED',status:'FINISHED'}});
          await db.contest.update({where,data:{endTime:new Date(Date.now()-500)}});
          await tick();
          await tick();
          assert.equal((await db.contest.findUnique({where})).status,'ENDED');
          const history=await db.ratingHistory.findMany({where:{contestId:round.id}});
          assert.equal(history.length,rated?2:0);
          const result=await json('/training/results/'+round.id,players[1].token);
          const profile=await json('/profile/me',players[1].token);
          const room=await json('/contests/'+round.id,players[1].token);
          assert.equal(room.resultsReady,true);
          assert.equal(room.viewerMember.ratingAfter,profile.rating);
          assert.equal(room.viewerMember.coinsEarned,result.coins);
          assert.equal(profile.ratingHistory.filter(h=>h.eventType==='CONTEST').length,2);
          if(rated) {
            assert.equal(result.ratingStatus,'rated');
            assert.equal(result.ratingBefore,1184);
            assert.ok(result.ratingAfter>1184);
            assert.equal(result.ratingAfter,profile.rating);
          } else {
            assert.equal(result.ratingStatus,'unrated');
            assert.equal(result.ratingAfter,null);
            assert.equal(profile.rating,profile.ratingHistory.at(-1).newRating);
          }
          console.log('BullMQ scheduled '+(rated?'rated':'unrated')+' round, result, room and profile agree');
        }
      } finally {await events.close();await queue.close();}
    }
    await registerPlayer();
    await registerPlayer();
    const match = await db.contest.create({data:{
      title:'Team ranking',createdById:ids[3],inviteCode:randomUUID(),type:'GROUP',status:'RUNNING',
      startTime:new Date(start),endTime:new Date(start+3600000),durationMinutes:60,isRated:true,
      teams:{create:[{name:'Red'},{name:'Blue'}]},
      problems:{create:[{titleSnapshot:'Team task',index:1,label:'A',points:100}]}
    },include:{teams:{orderBy:{name:'desc'}},problems:true}});
    scheduled.push(match.id);
    const members=[];
    for (let i=0; i<4; i++){
      const team = i===3 ? null : match.teams[i<2?0:1];
      members.push(await db.contestParticipant.create({data:{
        contestId:match.id,userId:ids[i],displayName:'User '+i,role:i===3?'OWNER':'PARTICIPANT',
        teamId:team?.id,teamName:team?.name
      }}));
    }
    await db.submission.create({data:{
      userId:ids[0],participantId:members[0].id,teamId:members[0].teamId,contestId:match.id,
      contestProblemId:match.problems[0].id,language:'cpp',code:'',createdAt:new Date(start+60000),
      verdict:'ACCEPTED',status:'FINISHED'
    }});
    await json('/contests/'+match.id+'/finalize',players[3].token,{});
    const results=await Promise.all(players.map(p=>json('/training/results/'+match.id,p.token)));
    assert.deepEqual(results.map(r=>r.rank),[1,1,2,null]);
    assert.deepEqual(results.slice(0,3).map(r=>r.score),[99,99,0]);
    assert.deepEqual(results.slice(0,3).map(r=>r.individualSolved),[1,0,0]);
    assert.equal(results[3].ratingStatus,'organizer');
    assert.equal(results[3].ratingAfter,null);
    assert.equal(await db.ratingHistory.count({where:{contestId:match.id}}),3);
    console.log('Team ranks, personal solves and organizer exclusion passed');
  } finally {
    for (const id of scheduled) await db.contest.delete({where:{id}});
    if (contest) await db.contest.delete({where:{id:contest.id}});
    if (ids.length) await db.activityLog.deleteMany({where:{userId:{in:ids}}});
    if (ids.length) await db.user.deleteMany({where:{id:{in:ids}}});
  }
}
check().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>db.$disconnect());
