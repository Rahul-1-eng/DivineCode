// Review-only trusted routing policy. No public route or production import.
// Only an authenticated, independently validated worker may update readiness.
import {createHash} from 'node:crypto';
import {claimIsolatedCase,QueueDb,QueueTx} from './isolatedJudgeQueue';

const WORKER=/^[a-zA-Z0-9_-]{1,64}$/;
const DIGEST=/^[a-f0-9]{64}$/;
const ID=/^[a-f0-9]{32}$/;
const TTL_SECONDS=35;
export type FailoverWorker={id:string;failureDomain:string};
export type FailoverConfig={enabled:boolean;workers:FailoverWorker[]};
type Scope={jobId:string;requestDigest:string};

function canonicalPool(config:FailoverConfig){
  if(typeof config.enabled!=='boolean'||!Array.isArray(config.workers)||config.workers.length<1||config.workers.length>3)
    throw Error('invalid failover configuration');
  const workers=config.workers.map(w=>{
    if(!w||typeof w.id!=='string'||!WORKER.test(w.id)||typeof w.failureDomain!=='string'||!WORKER.test(w.failureDomain))
      throw Error('invalid worker or failure domain');
    return {id:w.id,failureDomain:w.failureDomain};
  });
  if(new Set(workers.map(w=>w.id)).size!==workers.length||new Set(workers.map(w=>w.failureDomain)).size!==workers.length)
    throw Error('backups must have distinct identities and failure domains');
  const key=createHash('sha256').update(JSON.stringify(workers.map(w=>[w.id,w.failureDomain]))).digest('hex');
  return {enabled:config.enabled,workers,key};
}

async function lock(tx:QueueTx,key:string){
  await tx.query('SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended($1,920))) AS a',[key]);
}
async function preferred(tx:QueueTx,pool:ReturnType<typeof canonicalPool>){
  const rows=await tx.query<{workerId:string}>('SELECT "workerId" FROM "IsolatedJudgeReadiness" WHERE "poolKey"=$1 AND "readyUntil">clock_timestamp()',[pool.key]);
  const ready=new Set(rows.map(r=>r.workerId));
  return pool.workers.findIndex(w=>ready.has(w.id));
}

/** Configuration is trusted operator data; readiness is not supplied by users.
 * A missing/expired heartbeat is unavailable, not a wrong answer.
 * Scope must be constructed by the trusted scheduler, never supplied by a worker.
 */
export function isolatedJudgeFailover(db:QueueDb,config:FailoverConfig){
  const pool=canonicalPool(config);
  const member=(workerId:string)=>pool.workers.some(w=>w.id===workerId);
  return {
    async heartbeat(workerId:string,ready:boolean){
      if(!pool.enabled)return {kind:'disabled'} as const;
      if(!member(workerId)||typeof ready!=='boolean')return {kind:'rejected'} as const;
      return db.transaction(async tx=>{
        await lock(tx,pool.key);
        await tx.query('INSERT INTO "IsolatedJudgeReadiness"("poolKey","workerId","readyUntil") VALUES ($1,$2,clock_timestamp()+($3::int*INTERVAL \'1 second\')) ON CONFLICT ("poolKey","workerId") DO UPDATE SET "readyUntil"=EXCLUDED."readyUntil" RETURNING "workerId"',[pool.key,workerId,ready?TTL_SECONDS:0]);
        return {kind:'ack'} as const;
      });
    },
    async availability(){
      if(!pool.enabled)return {kind:'disabled'} as const;
      return db.transaction(async tx=>{
        await lock(tx,pool.key);
        const i=await preferred(tx,pool);
        return i<0?{kind:'queued'} as const:{kind:'ready',tier:i+1} as const;
      });
    },
    async claim(workerId:string,scope:Scope){
      if(!pool.enabled)return {kind:'disabled'} as const;
      if(!member(workerId)||!scope||typeof scope.jobId!=='string'||!ID.test(scope.jobId)||
        typeof scope.requestDigest!=='string'||!DIGEST.test(scope.requestDigest))return {kind:'rejected'} as const;
      return db.transaction(async tx=>{
        await lock(tx,pool.key);
        const i=await preferred(tx,pool);
        if(i<0)return {kind:'unavailable'} as const;
        if(pool.workers[i].id!==workerId)return {kind:'standby'} as const;
        // Keep election and durable claim inside the SAME transaction. The
        // queue's per-worker lock and row guards retain single-lease semantics.
        return claimIsolatedCase({transaction:fn=>fn(tx)},workerId,scope);
      });
    }
  };
}
