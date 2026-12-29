// Review-only durable queue. No endpoint or production provider calls this module.
import {createHash,randomBytes} from 'node:crypto';
import type {PrismaClient} from '@prisma/client';
import {buildIsolatedCase,evaluateIsolatedReceipt,IsolatedCase,IsolatedRequest,IsolatedVerdict} from './isolatedJudgeProtocol';

export interface QueueTx {
  query<T=Record<string,unknown>>(sql:string,params?:unknown[]):Promise<T[]>;
}
export interface QueueDb {
  transaction<T>(fn:(tx:QueueTx)=>Promise<T>):Promise<T>;
}
export function prismaQueueDb(prisma:Pick<PrismaClient,'$transaction'>):QueueDb {
  return {transaction:fn=>prisma.$transaction(tx=>fn({query:(sql,params=[])=>tx.$queryRawUnsafe<any[]>(sql,...params)}))};
}
const LEASE_SECONDS=120;
const MAX_CASES=100;
const MAX_QUEUED=1000;
const ID=/^[a-f0-9]{32}$/;
const WORKER=/^[a-zA-Z0-9_-]{1,64}$/;
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v),'utf8').digest('hex');

type CaseRow={jobId:string;submissionId:string;position:number;request:IsolatedRequest;expectedOutput:string;
  checker:IsolatedCase['checker'];visibility:IsolatedCase['visibility'];state:string;workerId:string|null;leaseId:string|null;
  receiptDigest:string|null;verdict:IsolatedVerdict|null;expired:boolean};
const CASE_FIELDS='"jobId","submissionId","position","request","expectedOutput","checker","visibility","state","workerId","leaseId","receiptDigest","verdict", ("expiresAt"<=clock_timestamp()) AS expired';

function checkedCases(cases:IsolatedCase[]):IsolatedCase[]{
  if(!Array.isArray(cases)||!cases.length||cases.length>MAX_CASES) throw Error('invalid mandatory case count');
  const ids=new Set<string>();
  return cases.map(c=>{
    if(!c||!c.request||ids.has(c.request.jobId))throw Error('invalid duplicate case');
    const t=buildIsolatedCase({jobId:c.request.jobId,language:c.request.language,sourceCode:c.request.sourceCode,stdin:c.request.stdin,
      limits:c.request.limits,expectedOutput:c.expectedOutput,checker:c.checker,visibility:c.visibility});
    if(!t||t.request.requestDigest!==c.request.requestDigest||t.request.runtime!==c.request.runtime)throw Error('invalid immutable case request');
    ids.add(t.request.jobId);
    return t;
  });
}
function safeReceiptFingerprint(raw:unknown):string|null{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const fields=Object.entries(raw);
  if(fields.length>20||fields.some(([k,v])=>k.length>40||
    !(v===null||typeof v==='string'||typeof v==='boolean'||(typeof v==='number'&&Number.isSafeInteger(v)))))return null;
  const ordered=fields.sort(([a],[b])=>a<b?-1:a>b?1:0);
  const s=JSON.stringify(ordered);
  if(Buffer.byteLength(s,'utf8')>210000)return null;
  return hash(ordered);
}

// Both the submission and expected output snapshots must be read from the
// authorized backend scheduler, never from a public client or worker.
export async function enqueueIsolatedBatch(db:QueueDb,submissionId:string,inputs:IsolatedCase[]){
  if(typeof submissionId!=='string'||!submissionId||submissionId.length>128)throw Error('invalid submission');
  const cases=checkedCases(inputs);
  const batchDigest=hash(cases.map(c=>[c.request.requestDigest,hash(c.expectedOutput),c.checker,c.visibility]));
  return db.transaction(async tx=>{
    // Global admission serialization; no unbounded durable queue.
    await tx.query('SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(1843297132::bigint)) AS a');
    const existing=await tx.query<{batchDigest:string;state:string}>('SELECT "batchDigest","state" FROM "IsolatedJudgeBatch" WHERE "submissionId"=$1',[submissionId]);
    if(existing.length){
      if(existing[0].batchDigest!==batchDigest)throw Error('submission batch conflict');
      return {created:false,state:existing[0].state};
    }
    const [sub]=await tx.query<{code:string;language:string;status:string;source:string}>(
      'SELECT "code","language","status"::text AS status,"source"::text AS source FROM "Submission" WHERE id=$1 FOR SHARE',[submissionId]);
    if(!sub||sub.source!=='INTERNAL_JUDGE'||!['QUEUED','RUNNING'].includes(sub.status)||
      cases.some(c=>c.request.sourceCode!==sub.code||c.request.language!==(sub.language==='cpp'?'c++':sub.language)))
      throw Error('submission not eligible for isolated queue');
    const [cap]=await tx.query<{n:number}>('SELECT count(*)::int AS n FROM "IsolatedJudgeCase" WHERE "state" IN (\'QUEUED\',\'LEASED\')');
    if(cap.n+cases.length>MAX_QUEUED)throw Error('isolated queue capacity reached');
    await tx.query('INSERT INTO "IsolatedJudgeBatch"("submissionId","batchDigest","caseCount") VALUES ($1,$2,$3) RETURNING "submissionId"',
      [submissionId,batchDigest,cases.length]);
    for(const [i,c] of cases.entries())await tx.query(
      'INSERT INTO "IsolatedJudgeCase"("jobId","submissionId","position","request","expectedOutput","checker","visibility") VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7) RETURNING "jobId"',
      [c.request.jobId,submissionId,i,JSON.stringify(c.request),c.expectedOutput,c.checker,c.visibility]);
    return {created:true,state:'OPEN'};
  });
}
async function finishBatch(tx:QueueTx,submissionId:string){
  const [batch]=await tx.query<{state:string;caseCount:number}>('SELECT "state","caseCount" FROM "IsolatedJudgeBatch" WHERE "submissionId"=$1 FOR UPDATE',[submissionId]);
  if(!batch||batch.state!=='OPEN')return;
  const rows=await tx.query<{state:string;verdict:IsolatedVerdict|null}>('SELECT "state","verdict" FROM "IsolatedJudgeCase" WHERE "submissionId"=$1 ORDER BY "position"',[submissionId]);
  if(rows.length!==batch.caseCount||rows.some(r=>r.state!=='COMPLETE'&&r.state!=='UNKNOWN'))return;
  const verdict=rows.some(r=>!r.verdict||r.verdict==='JUDGE_ERROR')?'JUDGE_ERROR':rows.find(r=>r.verdict!=='ACCEPTED')?.verdict||'ACCEPTED';
  await tx.query('UPDATE "IsolatedJudgeBatch" SET "state"=\'DONE\',"verdict"=$2,"finishedAt"=clock_timestamp() WHERE "submissionId"=$1 AND "state"=\'OPEN\' RETURNING "submissionId"',[submissionId,verdict]);
}
async function expireLocked(tx:QueueTx,row:Pick<CaseRow,'jobId'|'submissionId'>){
  const result={jobId:row.jobId,verdict:'JUDGE_ERROR',message:'Execution lease expired; result unknown.',stdout:null,stderr:null,compileOutput:null};
  await tx.query('UPDATE "IsolatedJudgeCase" SET "state"=\'UNKNOWN\',"verdict"=\'JUDGE_ERROR\',"result"=$2::jsonb,"finishedAt"=clock_timestamp() WHERE "jobId"=$1 AND "state"=\'LEASED\' RETURNING "jobId"', [row.jobId,JSON.stringify(result)]);
  await finishBatch(tx,row.submissionId);
}

// The worker identity must be authenticated by the separate transport first.
// A lost claim response is not retried/requeued: expire to UNKNOWN.
export async function claimIsolatedCase(db:QueueDb,workerId:string,scope?:{jobId:string;requestDigest:string}){
  if(typeof workerId!=='string'||!WORKER.test(workerId))throw Error('invalid worker identity');
  if(scope&&(!ID.test(scope.jobId)||!/^([a-f0-9]{64})$/.test(scope.requestDigest)))throw Error('invalid claim scope');
  return db.transaction(async tx=>{
    await tx.query('SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended($1, 719)) ) AS a',[workerId]);
    const [active]=await tx.query<CaseRow>('SELECT '+CASE_FIELDS+' FROM "IsolatedJudgeCase" WHERE "workerId"=$1 AND "state"=\'LEASED\' FOR UPDATE',[workerId]);
    if(active){
      if(scope&&(active.jobId!==scope.jobId||active.request.requestDigest!==scope.requestDigest))return {kind:'busy'} as const;
      if(!active.expired)return {kind:'busy'} as const;
      await expireLocked(tx,active);
      // An unresolved prior execution is a stop condition for supervised review.
      return {kind:'unknown'} as const;
    }
    const [row]=await tx.query<Pick<CaseRow,'jobId'|'request'>>(
      'SELECT "jobId","request" FROM "IsolatedJudgeCase" WHERE "state"=\'QUEUED\''+
      (scope?' AND "jobId"=$1 AND "request"->>\'requestDigest\'=$2':'')+' ORDER BY "createdAt","jobId" LIMIT 1 FOR UPDATE SKIP LOCKED',
      scope?[scope.jobId,scope.requestDigest]:[]);
    if(!row)return {kind:'idle'} as const;
    const leaseId=randomBytes(16).toString('hex');
    const [lease]=await tx.query<{expiresAt:Date}>('UPDATE "IsolatedJudgeCase" SET "state"=\'LEASED\',"workerId"=$2,"leaseId"=$3,"expiresAt"=clock_timestamp()+($4::int*INTERVAL \'1 second\') WHERE "jobId"=$1 AND "state"=\'QUEUED\' RETURNING "expiresAt"',[row.jobId,workerId,leaseId,LEASE_SECONDS]);
    if(!lease)throw Error('claim lost');
    // Only this request and lease leave the backend. Never expose expected,
    // visibility, participant/submission ID, ratings or database credentials.
    return {kind:'lease',request:row.request,leaseId,expiresAt:new Date(lease.expiresAt).toISOString()} as const;
  });
}

export async function completeIsolatedCase(db:QueueDb,workerId:string,jobId:string,leaseId:string,receipt:unknown){
  if(typeof workerId!=='string'||typeof jobId!=='string'||typeof leaseId!=='string'||!WORKER.test(workerId)||!ID.test(jobId)||!ID.test(leaseId))return {kind:'rejected'} as const;
  const fingerprint=safeReceiptFingerprint(receipt);
  if(!fingerprint)return {kind:'rejected'} as const;
  return db.transaction(async tx=>{
    const [row]=await tx.query<CaseRow>('SELECT '+CASE_FIELDS+' FROM "IsolatedJudgeCase" WHERE "jobId"=$1 FOR UPDATE',[jobId]);
    if(!row||row.workerId!==workerId||row.leaseId!==leaseId)return {kind:'rejected'} as const;
    if(row.state==='COMPLETE')return {kind:row.receiptDigest===fingerprint?'ack':'rejected'} as const;
    if(row.state==='UNKNOWN')return {kind:'expired'} as const;
    if(row.state!=='LEASED')return {kind:'rejected'} as const;
    // Sample database time after acquiring the row lock: no stale pre-lock lease check.
    const [clock]=await tx.query<{expired:boolean}>('SELECT "expiresAt"<=clock_timestamp() AS expired FROM "IsolatedJudgeCase" WHERE "jobId"=$1',[jobId]);
    if(clock.expired){await expireLocked(tx,row);return {kind:'expired'} as const;}
    const result=evaluateIsolatedReceipt({request:row.request,expectedOutput:row.expectedOutput,checker:row.checker,visibility:row.visibility},receipt);
    // Only a fingerprint and redacted result are retained. Raw hidden output
    // and receipt contents are not stored in this table or returned to worker.
    const applied=await tx.query('UPDATE "IsolatedJudgeCase" SET "state"=\'COMPLETE\',"receiptDigest"=$2,"result"=$3::jsonb,"verdict"=$4,"finishedAt"=clock_timestamp() WHERE "jobId"=$1 AND "state"=\'LEASED\' AND "expiresAt">clock_timestamp() RETURNING "jobId"',
      [jobId,fingerprint,JSON.stringify(result),result.verdict]);
    if(!applied.length){await expireLocked(tx,row);return {kind:'expired'} as const;}
    await finishBatch(tx,row.submissionId);
    return {kind:'ack'} as const;
  });
}

/** Bounded sweeper; no lease renewal, no automatic execution retry. */
export async function expireOneIsolatedCase(db:QueueDb){
  return db.transaction(async tx=>{
    const [row]=await tx.query<Pick<CaseRow,'jobId'|'submissionId'>>('SELECT "jobId","submissionId" FROM "IsolatedJudgeCase" WHERE "state"=\'LEASED\' AND "expiresAt"<=clock_timestamp() ORDER BY "expiresAt","jobId" LIMIT 1 FOR UPDATE SKIP LOCKED');
    if(!row)return false;
    await expireLocked(tx,row);
    return true;
  });
}
