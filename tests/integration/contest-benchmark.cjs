// Requires an API build and a disposable loopback database. No outbound judge or model traffic.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const local=url=>['localhost','127.0.0.1'].includes(new URL(url).hostname);
if(process.env.DIVINECODE_TEST_DATABASE!=='disposable' || !local(process.env.DATABASE_URL) || !local(process.env.REDIS_URL))
  throw new Error('A disposable local database and Redis are required.');
const {prisma:db}=require('../../apps/api/dist/prisma/client');
const {processContestRewards}=require('../../apps/api/dist/modules/ratings/ratingService');
const {getSharedRedisConnection}=require('../../apps/api/dist/queues/redis');

async function measure(){
  const total=500;
  const id=randomUUID(),title='Benchmark '+id;
  const users=Array.from({length:total},(_,i)=>({id:randomUUID(),coins:300,username:id.slice(0,10)+'_'+i,email:id+i+'@example.test'}));
  const ids=users.map(u=>u.id);
  const entries=users.map(u=>({id:randomUUID(),userId:u.id,displayName:u.username,contestId:id}));
  try{
    await db.user.createMany({data:users});
    await db.contest.create({data:{id,title,createdById:ids[0],inviteCode:randomUUID(),type:'SOLO',status:'ENDED',
      startTime:new Date(Date.now()-7200000),endTime:new Date(Date.now()-3600000),durationMinutes:60,isRated:true}});
    await db.contestParticipant.createMany({data:entries});
    await db.contestStanding.createMany({data:entries.map((p,i)=>({participantId:p.id,contestId:id,rank:i+1,
      solved:1,individualSolved:1,score:1000-i,penalty:i,solvedProblemIds:[]}))});
    const start=performance.now();
    const results=await Promise.all([processContestRewards(id),processContestRewards(id)]);
    const elapsed=performance.now()-start;
    assert.deepEqual(results.map(r=>r.processedCount).sort((a,b)=>a-b),[0,total]);
    assert.equal(await db.ratingHistory.count({where:{contestId:id}}),total);
    assert.equal(await db.notification.count({where:{userId:{in:ids}}}),total);
    assert.equal(await db.activityLog.count({where:{userId:{in:ids}}}),total);
    const winner=await db.user.findUniqueOrThrow({where:{id:ids[0]}});
    assert.deepEqual([winner.rating,winner.communityRating,winner.coins],[1216,1200,530]);
    assert.equal((await db.user.findUniqueOrThrow({where:{id:ids.at(-1)}})).rating,1184);
    console.log(total+' prepared standings, two concurrent reward attempts, one payout, '+elapsed.toFixed(1)+' ms');
  }finally{
    await db.contest.deleteMany({where:{id}});
    await db.activityLog.deleteMany({where:{userId:{in:ids}}});
    await db.user.deleteMany({where:{id:{in:ids}}});
  }
}
measure().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{
  await db.$disconnect();
  getSharedRedisConnection().disconnect();
});
