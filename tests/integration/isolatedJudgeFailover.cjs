// Native disposable PostgreSQL; synthetic fixtures and receipts, never live code.
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const url=new URL(process.env.DATABASE_URL||'postgresql://invalid/invalid');
if(process.env.DIVINECODE_TEST_DATABASE!=='disposable'||!['postgresql:','postgres:'].includes(url.protocol)||
 !['127.0.0.1','localhost'].includes(url.hostname)||url.pathname!=='/divinecode_ci'||!['','5432'].includes(url.port)||
 [...url.searchParams].some(([k,v])=>k!=='schema'||v!=='public'))throw Error('Requires disposable CI database');
const {prisma}=require('../../apps/api/dist/prisma/client');
const {prismaQueueDb,enqueueIsolatedBatch,completeIsolatedCase}=require('../../apps/api/dist/modules/judge/isolatedJudgeQueue');
const {syntheticStageCase}=require('../../apps/api/dist/modules/judge/isolatedJudgeStage');
const {isolatedJudgeFailover}=require('../../apps/api/dist/modules/judge/isolatedJudgeFailover');
const id=()=>randomBytes(16).toString('hex');
(async()=>{
 const prefix='f'+id(),workers=[0,1,2].map(i=>({id:prefix+'_'+i,failureDomain:'lab_domain_'+i}));
 const [a,b,c]=workers.map(w=>w.id),db=prismaQueueDb(prisma),router=isolatedJudgeFailover(db,{enabled:true,workers});
 const user=await prisma.user.create({data:{username:prefix,email:prefix+'@example.invalid',coins:0}});
 try{
  const fixtures=Array.from({length:4},()=>syntheticStageCase(id()));
  const sub=await prisma.submission.create({data:{userId:user.id,language:'python',code:fixtures[0].request.sourceCode,source:'INTERNAL_JUDGE',status:'QUEUED',verdict:'PENDING'}});
  await enqueueIsolatedBatch(db,sub.id,fixtures);
  const scope=i=>({jobId:fixtures[i].request.jobId,requestDigest:fixtures[i].request.requestDigest});
  const receipt=(lease)=>({protocol:lease.request.protocol,jobId:lease.request.jobId,requestDigest:lease.request.requestDigest,runtime:lease.request.runtime,
    status:'EXECUTED',stdout:'42\n',stderr:'',compileOutput:'',exitCode:0,signal:null,cpuMs:2,wallMs:10,memoryKiB:4096,limitEvidence:'none',outputComplete:true});
  assert.deepEqual(await router.availability(),{kind:'queued'});
  assert.deepEqual(await router.claim(a,scope(0)),{kind:'unavailable'});
  await router.heartbeat(c,true);await router.heartbeat(b,true);await router.heartbeat(a,true);
  assert.deepEqual(await router.availability(),{kind:'ready',tier:1});
  assert.deepEqual(await router.claim(b,scope(0)),{kind:'standby'});
  const x=await router.claim(a,scope(0));assert.equal(x.kind,'lease');
  // Simulate a missing primary heartbeat without waiting 35 seconds.
  await prisma.$queryRawUnsafe('UPDATE "IsolatedJudgeReadiness" SET "readyUntil"=clock_timestamp()-interval \'1 second\' WHERE "workerId"=$1 RETURNING "workerId"',a);
  assert.deepEqual(await router.availability(),{kind:'ready',tier:2});
  // Backup never gets a possibly-executed lease from the primary.
  assert.deepEqual(await router.claim(b,scope(0)),{kind:'idle'});
  const y=await router.claim(b,scope(1));assert.equal(y.kind,'lease');
  assert.deepEqual(await completeIsolatedCase(db,b,x.request.jobId,x.leaseId,receipt(x)),{kind:'rejected'});
  // The original authenticated primary can still submit its own valid receipt.
  assert.deepEqual(await completeIsolatedCase(db,a,x.request.jobId,x.leaseId,receipt(x)),{kind:'ack'});
  await router.heartbeat(b,false);
  assert.deepEqual(await router.availability(),{kind:'ready',tier:3});
  const z=await router.claim(c,scope(2));assert.equal(z.kind,'lease');
  assert.deepEqual(await completeIsolatedCase(db,c,z.request.jobId,z.leaseId,receipt(z)),{kind:'ack'});
  assert.deepEqual(await completeIsolatedCase(db,b,y.request.jobId,y.leaseId,receipt(y)),{kind:'ack'});
  await router.heartbeat(c,false);
  assert.deepEqual(await router.availability(),{kind:'queued'});
  assert.deepEqual(await router.claim(a,scope(3)),{kind:'unavailable'});
  const [held]=await prisma.$queryRawUnsafe('SELECT "state","workerId" FROM "IsolatedJudgeCase" WHERE "jobId"=$1',scope(3).jobId);
  assert.equal(held.state,'QUEUED');assert.equal(held.workerId,null);
  assert.equal((await prisma.submission.findUnique({where:{id:sub.id}})).verdict,'PENDING');
  // Restored primary safely resumes work that nobody previously claimed.
  await router.heartbeat(a,true);const last=await router.claim(a,scope(3));assert.equal(last.kind,'lease');
  assert.deepEqual(await completeIsolatedCase(db,a,last.request.jobId,last.leaseId,receipt(last)),{kind:'ack'});
  const [batch]=await prisma.$queryRawUnsafe('SELECT "state","verdict" FROM "IsolatedJudgeBatch" WHERE "submissionId"=$1',sub.id);
  assert.deepEqual(batch,{state:'DONE',verdict:'ACCEPTED'});
  assert.equal((await prisma.submission.findUnique({where:{id:sub.id}})).verdict,'PENDING');
  assert.equal((await prisma.user.findUnique({where:{id:user.id}})).coins,0);
  console.log('PASS three independent logical worker tiers, primary heartbeat expiry, no stolen lease, all-down durable hold, restored primary resume, synthetic receipts only; original submission unchanged');
 }finally{
  await prisma.$queryRawUnsafe('DELETE FROM "IsolatedJudgeReadiness" WHERE "workerId" IN ($1,$2,$3) RETURNING "workerId"',a,b,c);
  await prisma.user.delete({where:{id:user.id}});
 }
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>prisma.$disconnect());
