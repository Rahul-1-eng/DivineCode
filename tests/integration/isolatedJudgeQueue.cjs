// Disposable local PostgreSQL only. The guard runs before the DB client loads.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const url=new URL(process.env.DATABASE_URL||'postgresql://invalid/invalid');
if(process.env.DIVINECODE_TEST_DATABASE!=='disposable'||!['postgresql:','postgres:'].includes(url.protocol)||
 !['127.0.0.1','localhost'].includes(url.hostname)||url.pathname!=='/divinecode_ci'||!['','5432'].includes(url.port)||
 [...url.searchParams].some(([k,v])=>k!=='schema'||v!=='public'))throw Error('Requires disposable CI database');
const {prisma}=require('../../apps/api/dist/prisma/client');
const {prismaQueueDb}=require('../../apps/api/dist/modules/judge/isolatedJudgeQueue');
const {runChecks}=require('./isolatedJudgeQueueChecks.cjs');
(async()=>{
 const username='isolatedfixture'+randomUUID().replace(/-/g,'');
 const user=await prisma.user.create({data:{username,email:username+'@example.invalid',coins:0}});
 try{
  await runChecks(prismaQueueDb(prisma),(sql,params=[])=>prisma.$queryRawUnsafe(sql,...params),
    async source=>(await prisma.submission.create({data:{userId:user.id,language:'python',code:source,source:'INTERNAL_JUDGE',status:'QUEUED',verdict:'PENDING'}})).id);
  const current=await prisma.user.findUnique({where:{id:user.id}});
  assert.equal(current.coins,0);assert.equal(current.rating,1200);
 }finally{
  await prisma.user.delete({where:{id:user.id}});
 }
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>prisma.$disconnect());
