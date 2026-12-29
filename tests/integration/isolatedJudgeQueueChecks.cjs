// Shared synthetic assertions, used by the disposable PostgreSQL CI test and
// local embedded PostgreSQL check. No production routes or provider calls.
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {buildIsolatedCase,ISOLATED_PROTOCOL}=require('../../apps/api/dist/modules/judge/isolatedJudgeProtocol');
const {enqueueIsolatedBatch,claimIsolatedCase,completeIsolatedCase,expireOneIsolatedCase}=require('../../apps/api/dist/modules/judge/isolatedJudgeQueue');
const id=()=>randomBytes(16).toString('hex');
const src='print(6*7)';
function makeCase(visibility='HIDDEN'){
 return buildIsolatedCase({jobId:id(),language:'python',sourceCode:src,stdin:'synthetic input',expectedOutput:'42',
   checker:'EXACT',visibility,limits:{cpuMs:1000,wallMs:2000,memoryKiB:65536,outputBytes:1024}});
}
function receipt(request,out='42\n'){
 return {protocol:ISOLATED_PROTOCOL,jobId:request.jobId,requestDigest:request.requestDigest,runtime:request.runtime,
  status:'EXECUTED',stdout:out,stderr:'synthetic diagnostic',compileOutput:'',exitCode:0,signal:null,
  cpuMs:2,wallMs:10,memoryKiB:4096,limitEvidence:'none',outputComplete:true};
}
async function runChecks(db,direct,seed){
 const prefix='fixture_'+id();
 const workerA=prefix+'_a',workerB=prefix+'_b';
 const sub=await seed(src),a=makeCase(),b=makeCase('PUBLIC');
 const batches=await Promise.all([enqueueIsolatedBatch(db,sub,[a,b]),enqueueIsolatedBatch(db,sub,[a,b])]);
 assert.equal(batches.filter(x=>x.created).length,1);
 assert.equal(batches.filter(x=>!x.created).length,1);
 await assert.rejects(enqueueIsolatedBatch(db,sub,[{...a,expectedOutput:'43'},b]),/conflict/);
 await assert.rejects(direct('UPDATE "IsolatedJudgeBatch" SET "state"=\'DONE\',"verdict"=\'ACCEPTED\',"finishedAt"=clock_timestamp() WHERE "submissionId"=$1 RETURNING "submissionId"',[sub]));
 const claims=await Promise.all(Array.from({length:8},()=>claimIsolatedCase(db,workerA)));
 const leases=claims.filter(x=>x.kind==='lease');
 assert.equal(leases.length,1);
 assert.equal(claims.filter(x=>x.kind==='busy').length,7);
 const x=leases[0],y=await claimIsolatedCase(db,workerB);
 assert.equal(y.kind,'lease');
 assert.notEqual(x.request.jobId,y.request.jobId);
 for(const l of [x,y]){
  assert.equal(l.request.sourceCode,src);
  assert.ok(!('expectedOutput' in l.request)&&!('visibility' in l.request)&&!('submissionId' in l.request));
  assert.match(l.expiresAt,/Z$/);
 }
 const resultFor=x=>receipt(x.request,x.request.jobId===a.request.jobId?'42\n':'41\n');
 assert.deepEqual(await completeIsolatedCase(db,workerB,x.request.jobId,x.leaseId,resultFor(x)),{kind:'rejected'});
 assert.deepEqual(await completeIsolatedCase(db,workerA,x.request.jobId,id(),resultFor(x)),{kind:'rejected'});
 const completed=await Promise.all([
   completeIsolatedCase(db,workerA,x.request.jobId,x.leaseId,resultFor(x)),
   completeIsolatedCase(db,workerB,y.request.jobId,y.leaseId,resultFor(y)),
   completeIsolatedCase(db,workerA,x.request.jobId,x.leaseId,resultFor(x)),
 ]);
 assert.ok(completed.every(r=>r.kind==='ack'));
 assert.deepEqual(await completeIsolatedCase(db,workerA,x.request.jobId,x.leaseId,receipt(x.request,'changed')),{kind:'rejected'});
 assert.deepEqual(await claimIsolatedCase(db,workerA),{kind:'idle'});
 const rows=await direct('SELECT "jobId","state","result" FROM "IsolatedJudgeCase" WHERE "submissionId"=$1 ORDER BY "position"',[sub]);
 assert.equal(rows.length,2);assert.ok(rows.every(r=>r.state==='COMPLETE'));
 assert.deepEqual([rows[0].result.stdout,rows[0].result.stderr,rows[0].result.compileOutput],[null,null,null]);
 assert.equal(rows[0].result.verdict,'ACCEPTED');assert.equal(rows[1].result.verdict,'WRONG_ANSWER');
 assert.equal(rows[1].result.stdout,'41\n');
 assert.equal((await direct('SELECT "verdict" FROM "IsolatedJudgeBatch" WHERE "submissionId"=$1',[sub]))[0].verdict,'WRONG_ANSWER');
 assert.equal((await direct('SELECT "verdict"::text AS verdict FROM "Submission" WHERE id=$1',[sub]))[0].verdict,'PENDING');
 await assert.rejects(direct('UPDATE "IsolatedJudgeCase" SET "state"=\'QUEUED\' WHERE "jobId"=$1 RETURNING "jobId"',[x.request.jobId]));
 // Insert a deliberately expired synthetic lease directly in the disposable
 // DB rather than sleep two minutes or alter a live lease. No route does this.
 for(let i=0;i<2;i++){
  const s=await seed(src),c=makeCase(),w=prefix+'_expired'+i,lease=id();
  await direct('INSERT INTO "IsolatedJudgeBatch"("submissionId","batchDigest","caseCount") VALUES ($1,$2,1) RETURNING "submissionId"',[s,'a'.repeat(64)]);
  await direct('INSERT INTO "IsolatedJudgeCase"("jobId","submissionId","position","request","expectedOutput","checker","visibility","state","workerId","leaseId","expiresAt") VALUES ($1,$2,0,$3::jsonb,$4,$5,$6,\'LEASED\',$7,$8,clock_timestamp()-interval \'1 second\') RETURNING "jobId"',
    [c.request.jobId,s,JSON.stringify(c.request),c.expectedOutput,c.checker,c.visibility,w,lease]);
  if(i===0)assert.equal(await expireOneIsolatedCase(db),true);
  else assert.deepEqual(await claimIsolatedCase(db,w),{kind:'unknown'});
  assert.deepEqual(await completeIsolatedCase(db,w,c.request.jobId,lease,receipt(c.request)),{kind:'expired'});
  assert.deepEqual(await claimIsolatedCase(db,w),{kind:'idle'});
  assert.equal((await direct('SELECT "state","verdict" FROM "IsolatedJudgeCase" WHERE "jobId"=$1',[c.request.jobId]))[0].state,'UNKNOWN');
  assert.equal((await direct('SELECT "verdict" FROM "IsolatedJudgeBatch" WHERE "submissionId"=$1',[s]))[0].verdict,'JUDGE_ERROR');
 }
 assert.equal(await expireOneIsolatedCase(db),false);
 console.log('PASS immutable batch idempotency; eight concurrent same-worker claims; scoped receipts, lost-ack replay, hidden output redaction, atomic aggregation, expiry/no requeue; original submission unchanged');
}
module.exports={runChecks};
