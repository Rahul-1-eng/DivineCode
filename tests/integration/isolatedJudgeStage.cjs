// Verified transport-to-queue integration, using a fabricated test receipt only.
// Native real PostgreSQL, isolated local CI, no production routes or users.
const assert=require('node:assert/strict');
const {randomBytes,generateKeyPairSync,sign}=require('node:crypto');
const {createServer}=require('node:http');
const {spawn}=require('node:child_process');
const url=new URL(process.env.DATABASE_URL||'postgresql://invalid/invalid');
if(process.env.DIVINECODE_TEST_DATABASE!=='disposable'||!['postgresql:','postgres:'].includes(url.protocol)||
 !['127.0.0.1','localhost'].includes(url.hostname)||url.pathname!=='/divinecode_ci'||!['','5432'].includes(url.port)||
 [...url.searchParams].some(([k,v])=>k!=='schema'||v!=='public'))throw Error('Requires disposable CI database');
const {prisma}=require('../../apps/api/dist/prisma/client');
const {prismaQueueDb,enqueueIsolatedBatch}=require('../../apps/api/dist/modules/judge/isolatedJudgeQueue');
const {createIsolatedStage,isolatedStageHttp,syntheticStageCase,STAGE_PROTOCOL}=require('../../apps/api/dist/modules/judge/isolatedJudgeStage');
const id=()=>randomBytes(16).toString('hex');
async function listen(stage){
 const server=createServer({requestTimeout:10000,headersTimeout:5000},isolatedStageHttp(stage));
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 return server;
}
async function close(server){if(server)await new Promise(resolve=>server.close(resolve));}
async function pythonClient(config){
 await new Promise((resolve,reject)=>{
  const child=spawn('python3',['-B','tests/integration/isolatedJudgeStageClient.py'],{stdio:['pipe','pipe','pipe']});
  let out='',err='';
  child.stdout.on('data',x=>{out+=x;});child.stderr.on('data',x=>{err+=x;});
  const timer=setTimeout(()=>{child.kill();reject(Error('Python client timeout'));},20000);
  child.once('error',e=>{clearTimeout(timer);reject(e);});
  child.once('exit',code=>{clearTimeout(timer);if(code===0){console.log(out.trim());resolve();}else reject(Error(err||'Python client failed'));});
  child.stdin.end(JSON.stringify(config));
 });
}
(async()=>{
 const db=prismaQueueDb(prisma),session=id(),fixture=syntheticStageCase(id()), other=syntheticStageCase(id());
 const user=await prisma.user.create({data:{username:'stage'+id(),email:id()+'@example.invalid',coins:0}});
 let server,server2;
 try{
  const seed=async t=>(await prisma.submission.create({data:{userId:user.id,language:'python',code:t.request.sourceCode,source:'INTERNAL_JUDGE',status:'QUEUED',verdict:'PENDING'}})).id;
  const otherId=await seed(other);await enqueueIsolatedBatch(db,otherId,[other]);
  const sub=await seed(fixture);await enqueueIsolatedBatch(db,sub,[fixture]);
  const key=generateKeyPairSync('ed25519');
  const config={enabled:true,session,jobId:fixture.request.jobId,expires:Math.floor(Date.now()/1000)+300,publicKey:key.publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64')};
  const stage=createIsolatedStage(db,config), instance=stage.health().instance;
  server=await listen(stage);
  const send=async raw=>{
   const result=await fetch('http://127.0.0.1:'+server.address().port+'/v1/synthetic-case',{method:'POST',headers:{'Content-Type':'application/json'},body:raw});
   return {status:result.status,body:await result.json()};
  };
  const envelope=(op,body,overrides={})=>{
   const p=Buffer.from(JSON.stringify({protocol:STAGE_PROTOCOL,session,instance,nonce:id(),ts:Math.floor(Date.now()/1000),op,body,...overrides}));
   return Buffer.from(JSON.stringify({payload:p.toString('base64'),signature:sign(null,Buffer.concat([Buffer.from(STAGE_PROTOCOL+'\0'),p]),key.privateKey).toString('base64')}));
  };
  const claim=envelope('claim',{});
  const response=await send(claim);
  assert.equal(response.status,200);assert.equal(response.body.graded,false);
  const lease=response.body.result;
  assert.equal(lease.kind,'lease');assert.deepEqual(lease.request,fixture.request);
  assert.equal('expectedOutput' in lease.request,false);
  assert.equal((await send(claim)).status,400);
  assert.equal((await send(envelope('claim',{}))).body.result.kind,'busy');
  assert.equal((await send(envelope('claim',{},{instance:id()}))).status,400);
  const receipt={protocol:lease.request.protocol,jobId:lease.request.jobId,requestDigest:lease.request.requestDigest,
   runtime:lease.request.runtime,status:'EXECUTED',stdout:'42\n',stderr:'',compileOutput:'',exitCode:0,signal:null,
   cpuMs:2,wallMs:10,memoryKiB:4096,limitEvidence:'none',outputComplete:true};
  const body={jobId:lease.request.jobId,leaseId:lease.leaseId,receipt};
  assert.equal((await send(envelope('complete',{...body,jobId:other.request.jobId}))).status,400);
  assert.equal((await send(envelope('complete',body))).body.result.kind,'ack');
  assert.equal((await send(envelope('complete',body))).body.result.kind,'ack');
  assert.equal((await send(envelope('complete',{...body,receipt:{...receipt,stdout:'43'}}))).body.result.kind,'rejected');
  assert.equal((await send(envelope('claim',{}))).body.result.kind,'idle');
  const [row]=await prisma.$queryRawUnsafe('SELECT "state","verdict","result" FROM "IsolatedJudgeCase" WHERE "jobId"=$1',fixture.request.jobId);
  assert.equal(row.state,'COMPLETE');assert.equal(row.verdict,'ACCEPTED');assert.equal(row.result.stdout,null);
  const [unrelated]=await prisma.$queryRawUnsafe('SELECT "state" FROM "IsolatedJudgeCase" WHERE "jobId"=$1',other.request.jobId);
  assert.equal(unrelated.state,'QUEUED');
  const [batch]=await prisma.$queryRawUnsafe('SELECT "state","verdict" FROM "IsolatedJudgeBatch" WHERE "submissionId"=$1',sub);
  assert.equal(batch.verdict,'ACCEPTED');assert.equal(batch.state,'DONE');
  assert.equal((await prisma.submission.findUnique({where:{id:sub}})).verdict,'PENDING');
  assert.equal((await prisma.user.findUnique({where:{id:user.id}})).coins,0);
  const config2={...config,session:id(),jobId:other.request.jobId};
  server2=await listen(createIsolatedStage(db,config2));
  await pythonClient({key:key.privateKey.export({format:'der',type:'pkcs8'}).subarray(-32).toString('base64'),
   session:config2.session,job:other.request.jobId,port:server2.address().port});
  const [finishedOther]=await prisma.$queryRawUnsafe('SELECT "state","verdict" FROM "IsolatedJudgeCase" WHERE "jobId"=$1',other.request.jobId);
  assert.equal(finishedOther.state,'COMPLETE');assert.equal(finishedOther.verdict,'ACCEPTED');
  console.log('PASS signed synthetic fixture scope, replay rejection, durable receipt, hidden output redaction, unrelated queue untouched, submission unchanged (fabricated CI receipt)');
 }finally{await close(server2);await close(server);await prisma.user.delete({where:{id:user.id}});}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>prisma.$disconnect());
