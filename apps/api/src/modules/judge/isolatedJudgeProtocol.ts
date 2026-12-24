// Review-only contract. No route, execution, queue, provider selection or DB mutation.
// Only the scheduler may build cases; the worker never receives expected answers.
import { createHash } from 'node:crypto';
import { outputsMatch } from './judgeProtocol';

export const ISOLATED_PROTOCOL = 'divine-isolated-case-v1';
export const ISOLATED_RUNTIME = {python:'python-3.12.3','c++':'gcc-13.3.0'} as const;
type Language = keyof typeof ISOLATED_RUNTIME;
type Checker = 'EXACT'|'TOKEN';
type CaseVisibility = 'PUBLIC'|'HIDDEN';
export type IsolatedVerdict = 'ACCEPTED'|'WRONG_ANSWER'|'COMPILATION_ERROR'|'RUNTIME_ERROR'|'TIME_LIMIT_EXCEEDED'|'MEMORY_LIMIT_EXCEEDED'|'JUDGE_ERROR';
type Limits = {cpuMs:number;wallMs:number;memoryKiB:number;outputBytes:number};
const MAX_CODE = 100_000;
const MAX_TEXT = 64_000;
const ID = /^[a-f0-9]{32}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const hex = (s:string)=>createHash('sha256').update(s,'utf8').digest('hex');
const isInt = (n:unknown,min:number,max:number):n is number => typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
function text(value:unknown,max:number):value is string {
  return typeof value==='string'&&Buffer.byteLength(value,'utf8')<=max&&Buffer.from(value,'utf8').toString('utf8')===value;
}
function record(value:unknown,keys:string[]):value is Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const got=Object.keys(value);
  return got.length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(value,k));
}
function validLimits(v:unknown):v is Limits{
  return record(v,['cpuMs','wallMs','memoryKiB','outputBytes'])&&
    isInt(v.cpuMs,100,5000)&&isInt(v.wallMs,100,10000)&&v.wallMs>=v.cpuMs&&
    isInt(v.memoryKiB,32768,262144)&&isInt(v.outputBytes,1,MAX_TEXT);
}
function languageOf(v:unknown):Language|null{
  return v==='python'?'python':v==='cpp'||v==='c++'?'c++':null;
}
export type IsolatedRequest={
  protocol:typeof ISOLATED_PROTOCOL;jobId:string;language:Language;runtime:string;
  sourceCode:string;stdin:string;limits:Limits;requestDigest:string;
};
export type IsolatedCase={
  request:IsolatedRequest;expectedOutput:string;checker:Checker;visibility:CaseVisibility;
};
export type IsolatedCaseResult={
  jobId:string;verdict:IsolatedVerdict;message:string;stdout:string|null;stderr:string|null;compileOutput:string|null;
};
type CaseInput={jobId:unknown;language:unknown;sourceCode:unknown;stdin:unknown;expectedOutput:unknown;checker:unknown;visibility:unknown;limits:unknown};

function digest(req:Omit<IsolatedRequest,'requestDigest'>):string{
  // ASCII tuple plus UTF-8 hashes; the corresponding worker need not reproduce JS string escaping.
  return hex(JSON.stringify([req.protocol,req.jobId,req.language,req.runtime,hex(req.sourceCode),hex(req.stdin),
    req.limits.cpuMs,req.limits.wallMs,req.limits.memoryKiB,req.limits.outputBytes]));
}
export function buildIsolatedCase(input:CaseInput):IsolatedCase|null{
  const language=languageOf(input.language);
  if(typeof input.jobId!=='string'||!ID.test(input.jobId)||!language||
      !text(input.sourceCode,MAX_CODE)||!input.sourceCode.trim()||
      !text(input.stdin,MAX_TEXT)||!text(input.expectedOutput,MAX_TEXT)||
      (input.checker!=='EXACT'&&input.checker!=='TOKEN')||
      (input.visibility!=='PUBLIC'&&input.visibility!=='HIDDEN')||!validLimits(input.limits))return null;
  const req={protocol:ISOLATED_PROTOCOL,jobId:input.jobId,language,runtime:ISOLATED_RUNTIME[language],
    sourceCode:input.sourceCode,stdin:input.stdin,limits:{...input.limits}} as const;
  return {request:{...req,requestDigest:digest(req)},expectedOutput:input.expectedOutput,
    checker:input.checker,visibility:input.visibility};
}

const RESULT_KEYS=['protocol','jobId','requestDigest','runtime','status','stdout','stderr','compileOutput',
  'exitCode','signal','cpuMs','wallMs','memoryKiB','limitEvidence','outputComplete'];
// Preserve comparison bytes; make only retained display diagnostics JSONB-safe.
function visibleText(value:string){return Array.from(value.replace(/\u0000/g,'\uFFFD')).slice(0,500).join('');}
function judgeError(jobId:string):IsolatedCaseResult{
  return {jobId,verdict:'JUDGE_ERROR',message:'Execution receipt unavailable or inconsistent. No grade awarded.',stdout:null,stderr:null,compileOutput:null};
}
export function evaluateIsolatedReceipt(test:IsolatedCase,raw:unknown):IsolatedCaseResult{
  const request=test.request;
  const failure=()=>judgeError(request.jobId);
  if(!validLimits(request.limits)||request.protocol!==ISOLATED_PROTOCOL||languageOf(request.language)!==request.language||request.runtime!==ISOLATED_RUNTIME[request.language]||
    !ID.test(request.jobId)||!text(request.sourceCode,MAX_CODE)||!text(request.stdin,MAX_TEXT)||
    request.requestDigest!==digest(request)||!text(test.expectedOutput,MAX_TEXT)||
    (test.checker!=='TOKEN'&&test.checker!=='EXACT')||(test.visibility!=='PUBLIC'&&test.visibility!=='HIDDEN'))return failure();
  if(!record(raw,RESULT_KEYS)||raw.protocol!==ISOLATED_PROTOCOL||raw.jobId!==request.jobId||
    typeof raw.requestDigest!=='string'||!DIGEST.test(raw.requestDigest)||raw.requestDigest!==request.requestDigest||
    raw.runtime!==request.runtime||!text(raw.stdout,request.limits.outputBytes)||!text(raw.stderr,MAX_TEXT)||
    !text(raw.compileOutput,MAX_TEXT)||(raw.exitCode!==null&&!isInt(raw.exitCode,0,255))||
    (raw.signal!==null&&!isInt(raw.signal,1,128))||(raw.exitCode!==null&&raw.signal!==null)||
    !isInt(raw.cpuMs,0,30000)||!isInt(raw.wallMs,0,60000)||!isInt(raw.memoryKiB,0,1048576)||
    typeof raw.outputComplete!=='boolean')return failure();
  const clean=raw.limitEvidence==='none';
  const success=raw.exitCode===0&&raw.signal===null&&raw.outputComplete===true&&clean&&
    raw.cpuMs<=request.limits.cpuMs&&raw.wallMs<=request.limits.wallMs&&raw.memoryKiB<=request.limits.memoryKiB;
  let verdict:IsolatedVerdict,message:string;
  switch(raw.status){
    case 'EXECUTED':
      if(!success)return failure();
      verdict=outputsMatch(raw.stdout,test.expectedOutput,test.checker)?'ACCEPTED':'WRONG_ANSWER';
      message=verdict==='ACCEPTED'?'Output matched.':'Output did not match.';
      break;
    case 'COMPILE_ERROR':
      if(!clean||raw.exitCode===null||raw.exitCode===0||raw.signal!==null||!raw.outputComplete||raw.stdout!=='')return failure();
      verdict='COMPILATION_ERROR';message='Compilation failed.';break;
    case 'TIME_LIMIT':
      if(raw.limitEvidence!=='time'||raw.exitCode===0)return failure();
      verdict='TIME_LIMIT_EXCEEDED';message='Time limit exceeded.';break;
    case 'MEMORY_LIMIT':
      if(raw.limitEvidence!=='memory'||raw.exitCode===0)return failure();
      verdict='MEMORY_LIMIT_EXCEEDED';message='Memory limit exceeded.';break;
    case 'OUTPUT_LIMIT':
      if(raw.limitEvidence!=='output'||raw.outputComplete!==false||raw.exitCode===0)return failure();
      // The current Prisma Verdict enum has no OUTPUT_LIMIT_EXCEEDED.
      verdict='RUNTIME_ERROR';message='Output limit exceeded.';break;
    case 'RUNTIME_ERROR':
      if(!clean||!raw.outputComplete||(raw.exitCode===null&&raw.signal===null)||raw.exitCode===0)return failure();
      verdict='RUNTIME_ERROR';message='Program terminated with an error.';break;
    default:return failure(); // Unknown/transport/worker errors are never an answer verdict.
  }
  const visible=test.visibility==='PUBLIC';
  return {jobId:request.jobId,verdict,message,stdout:visible&&raw.outputComplete?visibleText(raw.stdout):null,
    stderr:visible?visibleText(raw.stderr):null,compileOutput:visible&&verdict==='COMPILATION_ERROR'?visibleText(raw.compileOutput):null};
}

/** Every mandatory receipt must be present, uniquely bound and valid. No ratings or persistence here. */
export function aggregateIsolatedReceipts(cases:IsolatedCase[],receipts:unknown[]):{verdict:IsolatedVerdict;results:IsolatedCaseResult[]}{
  if(!Array.isArray(cases)||!Array.isArray(receipts)||!cases.length||cases.length>100||cases.length!==receipts.length)
    return {verdict:'JUDGE_ERROR',results:[]};
  const ids=new Set(cases.map(c=>c.request.jobId));
  if(ids.size!==cases.length)return {verdict:'JUDGE_ERROR',results:[]};
  const byId=new Map<string,unknown>();
  for(const raw of receipts){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return {verdict:'JUDGE_ERROR',results:[]};
    const id=(raw as Record<string,unknown>).jobId;
    if(typeof id!=='string'||!ids.has(id)||byId.has(id))return {verdict:'JUDGE_ERROR',results:[]};
    byId.set(id,raw);
  }
  const results=cases.map(c=>evaluateIsolatedReceipt(c,byId.get(c.request.jobId)));
  if(results.some(r=>r.verdict==='JUDGE_ERROR'))return {verdict:'JUDGE_ERROR',results};
  return {verdict:results.find(r=>r.verdict!=='ACCEPTED')?.verdict||'ACCEPTED',results};
}
