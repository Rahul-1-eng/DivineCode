// Only synthetic disposable CI; never use a production database or send source to a provider.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const url=new URL(process.env.DATABASE_URL||'postgresql://invalid/invalid');
if(process.env.DIVINECODE_TEST_DATABASE!=='disposable'||!['postgresql:','postgres:'].includes(url.protocol)||
 !['127.0.0.1','localhost'].includes(url.hostname)||url.pathname!=='/divinecode_ci'||!['','5432'].includes(url.port)||
 [...url.searchParams].some(([k,v])=>k!=='schema'||v!=='public'))throw Error('Requires disposable CI database');
const {prisma}=require('../../apps/api/dist/prisma/client');
const {prismaQueueDb,completeIsolatedCase,enqueueIsolatedBatch}=require('../../apps/api/dist/modules/judge/isolatedJudgeQueue');
const {isolatedJudgeHandoff}=require('../../apps/api/dist/modules/judge/isolatedJudgeHandoff');
const {isolatedJudgeFailover}=require('../../apps/api/dist/modules/judge/isolatedJudgeFailover');
const {syntheticStageCase}=require('../../apps/api/dist/modules/judge/isolatedJudgeStage');
const id=()=>randomUUID().replace(/-/g,'');
(async()=>{
 const prefix='handoff'+id(),db=prismaQueueDb(prisma),config={enabled:true,limits:{cpuMs:1000,wallMs:2000,memoryKiB:65536,outputBytes:4096}};
 const bridge=isolatedJudgeHandoff(db,config),disabled=isolatedJudgeHandoff(db,{...config,enabled:false});
 const [a,b,c]=[prefix+'a',prefix+'b',prefix+'c'];
 const router=isolatedJudgeFailover(db,{enabled:true,workers:[a,b,c].map((id,i)=>({id,failureDomain:'test'+i}))});
 const user=await prisma.user.create({data:{username:prefix,email:prefix+'@example.invalid',coins:0}});
 const problem=await prisma.problem.create({data:{title:'Synthetic handoff',tags:[],description:'Synthetic only',problemCode:id()}});
 const pub=await prisma.testcase.create({data:{problemId:problem.id,input:'public sample',expectedOutput:'42',type:'SAMPLE',isPublic:true,order:0}});
 const secret=await prisma.testcase.create({data:{problemId:problem.id,input:'private fixture',expectedOutput:'hidden answer',type:'HIDDEN',isPublic:false,order:1}});
 const create=(extra={})=>prisma.submission.create({data:{userId:user.id,problemId:problem.id,language:'python',code:'print(input())',status:'QUEUED',verdict:'PENDING',...extra}});
 const receipt=(lease,stdout)=>({protocol:lease.request.protocol,jobId:lease.request.jobId,requestDigest:lease.request.requestDigest,runtime:lease.request.runtime,
 status:'EXECUTED',stdout,stderr:'diagnostic',compileOutput:'',exitCode:0,signal:null,cpuMs:2,wallMs:10,memoryKiB:4096,limitEvidence:'none',outputComplete:true});
 async function scopes(sub){
  const rows=await prisma.$queryRawUnsafe('SELECT "jobId","request" FROM "IsolatedJudgeCase" WHERE "submissionId"=$1 ORDER BY position',sub.id);
  return rows.map(r=>({jobId:r.jobId,requestDigest:r.request.requestDigest}));
 }
 try{
  const sub=await create();
  assert.deepEqual(await disabled.admit(sub.id),{kind:'disabled'});
  assert.deepEqual(await bridge.finalize(sub.id),{kind:'unowned'});
  const admissions=await Promise.all([bridge.admit(sub.id),bridge.admit(sub.id),bridge.admit(sub.id)]);
  assert.equal(admissions.filter(x=>x.kind==='admitted').length,1);
  assert.equal(admissions.filter(x=>x.kind==='owned').length,2);
  const [s1,s2]=await scopes(sub);
  assert.deepEqual(await router.availability(),{kind:'queued'});
  assert.deepEqual(await bridge.finalize(sub.id),{kind:'pending'});
  assert.equal((await prisma.submission.findUnique({where:{id:sub.id}})).verdict,'PENDING');
  await router.heartbeat(a,true);await router.heartbeat(b,true);await router.heartbeat(c,true);
  const x=await router.claim(a,s1);assert.equal(x.kind,'lease');assert.ok(!Object.hasOwn(x.request,'expectedOutput'));
  await completeIsolatedCase(db,a,x.request.jobId,x.leaseId,receipt(x,'42'));
  assert.deepEqual(await bridge.finalize(sub.id),{kind:'pending'});
  await router.heartbeat(a,false);await router.heartbeat(b,false);
  const y=await router.claim(c,s2);assert.equal(y.kind,'lease');
  await completeIsolatedCase(db,c,y.request.jobId,y.leaseId,receipt(y,'hidden answer'));
  const finals=await Promise.all([bridge.finalize(sub.id),disabled.finalize(sub.id),bridge.finalize(sub.id)]);
  assert.equal(finals.filter(x=>x.kind==='finalized'&&x.verdict==='ACCEPTED').length,1);
  assert.equal(finals.filter(x=>x.kind==='already_finalized').length,2);
  const final=await prisma.submission.findUnique({where:{id:sub.id},include:{testResults:{orderBy:{index:'asc'}}}});
  assert.equal(final.status,'FINISHED');assert.equal(final.verdict,'ACCEPTED');assert.equal(final.testResults.length,2);
  assert.equal(final.testResults[0].testcaseId,pub.id);assert.equal(final.testResults[0].stdout,'42');
  assert.equal(final.testResults[1].testcaseId,secret.id);assert.equal(final.testResults[1].stdout,null);assert.equal(final.testResults[1].stderr,null);
  assert.equal((await bridge.pendingEffects()).filter(x=>x.submissionId===sub.id).length,1);
  assert.equal(await disabled.acknowledgeEffects(sub.id),true);
  assert.equal(await bridge.acknowledgeEffects(sub.id),false);
  assert.equal((await bridge.pendingEffects()).filter(x=>x.submissionId===sub.id).length,0);
  const unsupported=await create({language:'java'});assert.deepEqual(await bridge.admit(unsupported.id),{kind:'unsupported'});
  const fixture=syntheticStageCase(id()),lab=await create({code:fixture.request.sourceCode});
  await enqueueIsolatedBatch(db,lab.id,[fixture]);assert.deepEqual(await bridge.admit(lab.id),{kind:'conflict'});
  assert.deepEqual(await bridge.finalize(lab.id),{kind:'unowned'});
  // Finalization must not overwrite an independently finished submission.
  const conflict=await create();await bridge.admit(conflict.id);
  for(const [i,scope] of (await scopes(conflict)).entries()){
    const lease=await router.claim(c,scope);assert.equal(lease.kind,'lease');
    await completeIsolatedCase(db,c,lease.request.jobId,lease.leaseId,receipt(lease,i?'hidden answer':'42'));
  }
  await prisma.submission.update({where:{id:conflict.id},data:{status:'FINISHED',verdict:'WRONG_ANSWER'}});
  assert.deepEqual(await bridge.finalize(conflict.id),{kind:'conflict'});
  assert.equal((await prisma.submission.findUnique({where:{id:conflict.id}})).verdict,'WRONG_ANSWER');
  // No false acceptance from unknown/expired receipts or other provider errors.
  const failed=await create();await bridge.admit(failed.id);
  for(const [i,scope] of (await scopes(failed)).entries()){
    const lease=await router.claim(c,scope);assert.equal(lease.kind,'lease');
    await completeIsolatedCase(db,c,lease.request.jobId,lease.leaseId,i?{...receipt(lease,'hidden answer'),status:'JUDGE_ERROR'}:receipt(lease,'wrong'));
  }
  assert.deepEqual(await bridge.finalize(failed.id),{kind:'finalized',verdict:'JUDGE_ERROR'});
  assert.equal((await prisma.user.findUnique({where:{id:user.id}})).coins,0);
  console.log('PASS durable owned handoff, concurrent admission and finalization, all-down pending, reserve recovery, public/hidden result redaction, unsupported routes, lab ownership exclusion, terminal conflict, invalid receipt, durable effects');
 }finally{
  await prisma.$queryRawUnsafe('DELETE FROM "IsolatedJudgeReadiness" WHERE "workerId" IN ($1,$2,$3) RETURNING "workerId"',a,b,c);
  await prisma.user.delete({where:{id:user.id}});
  await prisma.problem.delete({where:{id:problem.id}});
 }
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>prisma.$disconnect());
