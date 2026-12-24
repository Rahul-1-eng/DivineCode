// Review-only scheduler/finalization bridge. No production route or worker imports
// this module. An existing lab batch is never allowed to finalize a submission.
import {createHash,randomUUID} from 'node:crypto';
import {buildIsolatedCase,IsolatedCase,IsolatedVerdict} from './isolatedJudgeProtocol';
import {enqueueIsolatedBatch,QueueDb} from './isolatedJudgeQueue';

type SubmissionRow={id:string;code:string;language:string;source:string;status:string;verdict:string;problemId:string|null;contestProblemId:string|null;contestId:string|null};
type TestRow={id?:string;input:unknown;expectedOutput:unknown;type?:unknown;isPublic?:unknown};
const verdicts=new Set<string>(['ACCEPTED','WRONG_ANSWER','COMPILATION_ERROR','RUNTIME_ERROR','TIME_LIMIT_EXCEEDED','MEMORY_LIMIT_EXCEEDED','JUDGE_ERROR']);
const active=(s:string)=>s==='QUEUED'||s==='RUNNING';
const caseId=(id:string,i:number)=>createHash('sha256').update(JSON.stringify(['isolated-handoff-v1',id,i])).digest('hex').slice(0,32);

export function isolatedJudgeHandoff(db:QueueDb,config:{enabled:boolean;limits:unknown}){
  return {
    // This function must be called by the trusted scheduler *instead of* the
    // legacy provider, never in parallel. Existing ownership is sticky across
    // restarts/config changes; never re-admit under a different engine.
    async admit(submissionId:string){
      if(config.enabled!==true)return {kind:'disabled'} as const;
      return db.transaction(async tx=>{
        // Same admission lock as enqueue, then submission lock, in that order.
        await tx.query('SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(1843297132::bigint)) AS a');
        const [owned]=await tx.query('SELECT "submissionId" FROM "IsolatedJudgeHandoff" WHERE "submissionId"=$1',[submissionId]);
        if(owned)return {kind:'owned'} as const;
        const [s]=await tx.query<SubmissionRow>('SELECT id,code,language,source::text,status::text,verdict::text,"problemId","contestProblemId","contestId" FROM "Submission" WHERE id=$1 FOR UPDATE',[submissionId]);
        if(!s||s.source!=='INTERNAL_JUDGE'||s.status!=='QUEUED'||s.verdict!=='PENDING')return {kind:'ineligible'} as const;
        if(!['python','cpp','c++'].includes(s.language))return {kind:'unsupported'} as const;
        const [preexisting]=await tx.query('SELECT "submissionId" FROM "IsolatedJudgeBatch" WHERE "submissionId"=$1',[submissionId]);
        if(preexisting)return {kind:'conflict'} as const;
        if(Boolean(s.contestId)!==Boolean(s.contestProblemId))return {kind:'ineligible'} as const;
        let custom:unknown=null;
        if(s.contestProblemId){
          const [cp]=await tx.query<{requiresRedirect:boolean;isMCQ:boolean;interviewQuestionId:string|null;customTestCases:unknown;problemId:string|null;contestId:string}>(
            'SELECT "requiresRedirect","isMCQ","interviewQuestionId","customTestCases","problemId","contestId" FROM contest_problems WHERE id=$1 FOR SHARE',[s.contestProblemId]);
          if(!cp||cp.contestId!==s.contestId||cp.requiresRedirect||cp.isMCQ||cp.interviewQuestionId||(cp.problemId!==null&&cp.problemId!==s.problemId))return {kind:'ineligible'} as const;
          custom=cp.customTestCases;
        }
        let checker='EXACT';let tests:TestRow[]=[];
        if(s.problemId){
          const [p]=await tx.query<{checkerType:string}>('SELECT "checkerType"::text FROM "Problem" WHERE id=$1 FOR UPDATE',[s.problemId]);
          if(!p)return {kind:'ineligible'} as const;
          checker=p.checkerType;
          tests=await tx.query<TestRow>('SELECT id,input,"expectedOutput",type::text,"isPublic" FROM "Testcase" WHERE "problemId"=$1 ORDER BY "order",id FOR SHARE',[s.problemId]);
        }
        const native=tests.length>0;
        if(!native&&custom!==null){
          if(typeof custom==='string'){try{custom=JSON.parse(custom);}catch{return {kind:'invalid_tests'} as const;}}
          if(!Array.isArray(custom))return {kind:'invalid_tests'} as const;
          tests=custom;
        }
        if(!tests.length||tests.length>100)return {kind:'invalid_tests'} as const;
        const cases:IsolatedCase[]=[];const testcaseIds:(string|null)[]=[];
        for(const [i,t] of tests.entries()){
          if(!t||typeof t!=='object')return {kind:'invalid_tests'} as const;
          const visibility=t.type!=='HIDDEN'&&(t.isPublic===true||(t.isPublic!==false&&t.type==='SAMPLE'))?'PUBLIC':'HIDDEN';
          const c=buildIsolatedCase({jobId:caseId(s.id,i),language:s.language,sourceCode:s.code,stdin:t.input,
            expectedOutput:t.expectedOutput,checker,visibility,limits:config.limits});
          if(!c)return {kind:'invalid_tests'} as const;
          cases.push(c);testcaseIds.push(native&&typeof t.id==='string'?t.id:null);
        }
        await enqueueIsolatedBatch({transaction:fn=>fn(tx)},s.id,cases);
        await tx.query('INSERT INTO "IsolatedJudgeHandoff"("submissionId","testcaseIds") VALUES ($1,$2::jsonb) RETURNING "submissionId"',[s.id,JSON.stringify(testcaseIds)]);
        return {kind:'admitted',caseCount:cases.length} as const;
      });
    },
    // Recover even when admission is subsequently disabled. No worker can invoke
    // this method directly. A completed zero/partial/inconsistent batch cannot grade.
    async finalize(submissionId:string){
      return db.transaction(async tx=>{
        const [h]=await tx.query<{testcaseIds:unknown;finalizedAt:Date|null}>('SELECT "testcaseIds","finalizedAt" FROM "IsolatedJudgeHandoff" WHERE "submissionId"=$1 FOR UPDATE',[submissionId]);
        if(!h)return {kind:'unowned'} as const;
        if(h.finalizedAt)return {kind:'already_finalized'} as const;
        const [b]=await tx.query<{state:string;caseCount:number;verdict:string|null}>('SELECT "state","caseCount","verdict" FROM "IsolatedJudgeBatch" WHERE "submissionId"=$1',[submissionId]);
        if(!b||b.state!=='DONE')return {kind:'pending'} as const;
        if(!Array.isArray(h.testcaseIds)||h.testcaseIds.length!==b.caseCount||b.caseCount<1||b.caseCount>100||!verdicts.has(b.verdict||''))return {kind:'inconsistent'} as const;
        const rows=await tx.query<{jobId:string;position:number;state:string;verdict:string;visibility:string;result:any;request:{sourceCode:string;language:string}}>(
          'SELECT "jobId","position","state","verdict","visibility","result","request" FROM "IsolatedJudgeCase" WHERE "submissionId"=$1 ORDER BY "position"',[submissionId]);
        if(rows.length!==b.caseCount||rows.some((r,i)=>r.position!==i||r.jobId!==caseId(submissionId,i)||
          !['COMPLETE','UNKNOWN'].includes(r.state)||!verdicts.has(r.verdict)||!r.result||r.result.jobId!==r.jobId||r.result.verdict!==r.verdict||
          (r.state==='UNKNOWN'&&r.verdict!=='JUDGE_ERROR')||!['PUBLIC','HIDDEN'].includes(r.visibility)))return {kind:'inconsistent'} as const;
        const aggregate=rows.some(r=>r.verdict==='JUDGE_ERROR')?'JUDGE_ERROR':rows.find(r=>r.verdict!=='ACCEPTED')?.verdict||'ACCEPTED';
        if(aggregate!==b.verdict)return {kind:'inconsistent'} as const;
        const [s]=await tx.query<SubmissionRow>('SELECT id,code,language,source::text,status::text,verdict::text,"problemId" FROM "Submission" WHERE id=$1 FOR UPDATE',[submissionId]);
        if(!s||s.source!=='INTERNAL_JUDGE'||!active(s.status)||s.verdict!=='PENDING'||rows.some(r=>!r.request||r.request.sourceCode!==s.code||r.request.language!==(s.language==='cpp'?'c++':s.language)))return {kind:'conflict'} as const;
        const [existing]=await tx.query('SELECT id FROM "SubmissionTestResult" WHERE "submissionId"=$1 LIMIT 1',[submissionId]);
        if(existing)return {kind:'conflict'} as const;
        const safe=(v:unknown)=>typeof v==='string' ? Array.from(v.replace(/\u0000/g,'\uFFFD')).slice(0,500).join('')||null:null;
        // Copy only redacted diagnostics; never expose hidden expected/input/outputs.
        for(const [i,r] of rows.entries()){
          let testcaseId:string|null=null;
          const candidate=h.testcaseIds[i];
          if(typeof candidate==='string'&&s.problemId){
            const [matching]=await tx.query<{id:string}>('SELECT id FROM "Testcase" WHERE id=$1 AND "problemId"=$2 FOR SHARE',[candidate,s.problemId]);
            testcaseId=matching?.id||null;
          }
          const visible=r.visibility==='PUBLIC'&&r.verdict!=='JUDGE_ERROR';
          await tx.query('INSERT INTO "SubmissionTestResult"(id,"submissionId","testcaseId",index,verdict,stdout,stderr) VALUES ($1,$2,$3,$4,$5::"Verdict",$6,$7) RETURNING id',
            [randomUUID(),submissionId,testcaseId,i,r.verdict,visible?safe(r.result.stdout):null,visible?safe(r.verdict==='COMPILATION_ERROR'?r.result.compileOutput:r.result.stderr):null]);
        }
        const message=aggregate==='ACCEPTED'?'Passed all mandatory tests.':aggregate==='JUDGE_ERROR'?'Judging could not complete reliably. This is not a wrong answer.':'Submission did not pass all mandatory tests.';
        await tx.query('UPDATE "Submission" SET status=\'FINISHED\',verdict=$2::"Verdict","judgeMessage"=$3,"judgedAt"=clock_timestamp() WHERE id=$1 RETURNING id',[submissionId,aggregate,message]);
        await tx.query('UPDATE "IsolatedJudgeHandoff" SET "finalizedAt"=clock_timestamp() WHERE "submissionId"=$1 RETURNING "submissionId"',[submissionId]);
        return {kind:'finalized',verdict:aggregate as IsolatedVerdict} as const;
      });
    },
    // Safe for a restartable internal poller: effects remain pending until the
    // caller has recomputed standings and issued idempotent notifications/jobs.
    async pendingEffects(){
      return db.transaction(tx=>tx.query<{submissionId:string;contestId:string|null;participantId:string|null;verdict:string}>(
        'SELECT h."submissionId",s."contestId",s."participantId",s.verdict::text FROM "IsolatedJudgeHandoff" h JOIN "Submission" s ON h."submissionId"=s.id WHERE h."finalizedAt" IS NOT NULL AND h."effectsAt" IS NULL ORDER BY h."finalizedAt",h."submissionId" LIMIT 20'));
    },
    async acknowledgeEffects(submissionId:string){
      return db.transaction(async tx=>(await tx.query('UPDATE "IsolatedJudgeHandoff" SET "effectsAt"=clock_timestamp() WHERE "submissionId"=$1 AND "finalizedAt" IS NOT NULL AND "effectsAt" IS NULL RETURNING "submissionId"',[submissionId])).length===1);
    }
  };
}
