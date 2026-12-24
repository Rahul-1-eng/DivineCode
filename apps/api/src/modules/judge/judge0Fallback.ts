/**
 * Disabled-by-default, operator-authorized fallback to a trusted Judge0 CE service.
 * Does not use public/shared judge URLs automatically or execute any code locally.
 * Official protocol: https://ce.judge0.com/docs
 */
import {isIP} from 'node:net';
import {getSharedRedisConnection} from '../../queues/redis';
import type {JudgeLanguage,ProviderResult} from './judgeProtocol';

type Config={base:string;auth:string;dailyLimit:number};
export function judge0FallbackConfig(env:NodeJS.ProcessEnv=process.env):Config|null {
  if(env.JUDGE0_FALLBACK_ENABLED!=='true')return null;
  const auth=env.JUDGE0_API_KEY?.trim();
  const limit=env.JUDGE0_FALLBACK_DAILY_LIMIT?.trim()||'';
  if(!auth||auth.length>512||/[^\x21-\x7e]/.test(auth)||!/^\d{1,3}$/.test(limit)||Number(limit)<1||Number(limit)>100)return null;
  try{
    const url=new URL(env.JUDGE0_URL||'');
    // Trusted operator-only origin; never request URLs supplied by students or redirected by the provider.
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||
       !url.hostname.includes('.')||isIP(url.hostname.replace(/^\[|\]$/g,''))||/(?:^|\.)(localhost|local|internal|invalid)$/.test(url.hostname)||
       !/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]*\/?$/.test(url.pathname))return null;
    return {base:url.toString().replace(/\/+$/,''),auth,dailyLimit:Number(limit)};
  }catch{return null;}
}

const prefix='dc:{judge0-fallback}';
const circuit=prefix+':circuit';
// One global admission for each fall-back attempt, not just completed runs.
// Counter reservation is never refunded: an ambiguous POST could have executed.
export const reserveFallbackScript=`
if redis.call('EXISTS', KEYS[3])==1 then return 0 end
local minute=tonumber(redis.call('GET',KEYS[1]) or '0')
local day=tonumber(redis.call('GET',KEYS[2]) or '0')
if minute>=tonumber(ARGV[1]) or day>=tonumber(ARGV[2]) then return 0 end
local m=redis.call('INCR',KEYS[1]); if m==1 then redis.call('EXPIRE',KEYS[1],120) end
local d=redis.call('INCR',KEYS[2]); if d==1 then redis.call('EXPIRE',KEYS[2],172800) end
return 1`;

type Gate={reserve:(dailyLimit:number)=>Promise<boolean>;cooldown:()=>Promise<void>};

async function boundedRedis<T>(op:Promise<T>,fallback:T):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([op,new Promise<T>(resolve=>{timer=setTimeout(()=>resolve(fallback),1000);})]);}
  catch{return fallback;}finally{if(timer)clearTimeout(timer);}
}
const redisGate:Gate={
  async reserve(dailyLimit){
    try{
      const r=getSharedRedisConnection();
      // No local counter fallback; protects the operator across workers and restarts.
      if(r.status!=='ready')return false;
      const now=Date.now(),minute=Math.floor(now/60000),day=Math.floor(now/86400000);
      const result=await boundedRedis(r.eval(reserveFallbackScript,3,prefix+':min:'+minute,prefix+':day:'+day,circuit,Math.min(6,dailyLimit),dailyLimit),null);
      return result===1;
    }catch{return false;}
  },
  async cooldown(){
    try{
      const r=getSharedRedisConnection();if(r.status==='ready')await boundedRedis(r.set(circuit,'1','EX',120),null);
    }catch{/* Fail closed at the next admission if Redis is unavailable. */}
  }
};

const MAX_JSON_BYTES=384*1024;
const MAX_TEXT_BYTES=64*1024;
const MAX_POLLS=7;
const unavailable=(why:string):ProviderResult=>({status:'JUDGE_ERROR',stderr:why});
const malformed=()=>unavailable('Fallback judge returned an incomplete or invalid result. Please retry later.');

// Judge0 language IDs depend on its version/runtime catalog. Never silently
// switch to older CE defaults (e.g. GCC 9.2, Python 3.8, Node 12) when the
// current user workspace expects the pinned Wandbox runtime.
const compatible:Record<JudgeLanguage,RegExp>={
  'c++':/^C\+\+ \(GCC 13\.2(?:\.0)?\)$/i,
  c:/^C \(GCC 13\.2(?:\.0)?\)$/i,
  python:/^Python \(3\.13\.8\)$/i,
  java:/^Java \(OpenJDK 22(?:\.0\.0)?(?:\+36)?\)$/i,
  javascript:/^JavaScript \(Node\.js 20\.17\.0\)$/i
};
export function compatibleJudge0Language(catalog:unknown,language:JudgeLanguage):number|null{
  if(!Array.isArray(catalog)||catalog.length>500)return null;
  const entries=catalog.filter((x:any)=>x&&Number.isSafeInteger(x.id)&&x.id>0&&x.id!==89&&
    typeof x.name==='string'&&x.is_archived!==true&&compatible[language].test(x.name));
  return entries.length===1?entries[0].id:null;
}

function decodeOutput(raw:unknown):string|null {
  if(raw===null)return '';
  if(typeof raw!=='string'||raw.length>MAX_JSON_BYTES)return null;
  const b64=raw.replace(/[\r\n]/g,'');
  if(b64.length%4!==0||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(b64))return null;
  const bytes=Buffer.from(b64,'base64');
  if(bytes.length>MAX_TEXT_BYTES||bytes.toString('base64')!==b64)return null;
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return null;}
}
const statusNames=['','In Queue','Processing','Accepted','Wrong Answer','Time Limit Exceeded','Compilation Error',
  'Runtime Error (SIGSEGV)','Runtime Error (SIGXFSZ)','Runtime Error (SIGFPE)','Runtime Error (SIGABRT)',
  'Runtime Error (NZEC)','Runtime Error (Other)','Internal Error','Exec Format Error'];
/** Status 3 means execution succeeded without expected_output; comparison remains local. */
export function readJudge0Result(value:unknown):ProviderResult|'PENDING' {
  if(!value||typeof value!=='object'||Array.isArray(value))return malformed();
  const data=value as Record<string,unknown>;
  const status=data.status as {id?:unknown;description?:unknown};
  if(!status||typeof status.id!=='number'||!Number.isInteger(status.id)||status.id<1||status.id>14||status.description!==statusNames[status.id])return malformed();
  if(status.id===1||status.id===2)return 'PENDING';
  const stdout=decodeOutput(data.stdout),stderr=decodeOutput(data.stderr),compile=decodeOutput(data.compile_output);
  if(stdout===null||stderr===null||compile===null)return malformed();
  switch(status.id){
    case 3:return {status:'ACCEPTED',stdout,stderr};
    case 5:return {status:'TIME_LIMIT_EXCEEDED',stderr:'Fallback judge time limit reached.'};
    case 6:return {status:'COMPILATION_ERROR',compile_output:compile||'Compilation failed.'};
    case 7: case 8: case 9: case 10: case 11: case 12:return {status:'RUNTIME_ERROR',stderr:stderr||'Program terminated during execution.'};
    // Status 4 should not occur without expected_output; 13/14 are infrastructure/runner errors.
    default:return malformed();
  }
}

async function boundedJson(response:Response):Promise<unknown>{
  if(!response.ok||!response.headers.get('content-type')?.toLowerCase().includes('application/json'))throw Error('Fallback response unavailable');
  const advertised=Number(response.headers.get('content-length'));
  if(Number.isFinite(advertised)&&advertised>MAX_JSON_BYTES)throw Error('Fallback response too large');
  const reader=response.body?.getReader();if(!reader)throw Error('Missing response body');
  const chunks:Uint8Array[]=[];let total=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;if(!value)continue;
      total+=value.byteLength;if(total>MAX_JSON_BYTES)throw Error('Fallback response too large');chunks.push(value);}
  }catch(e){void reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,total)));
}

type Dependencies={gate?:Gate;fetch?:typeof fetch;now?:()=>number;sleep?:(ms:number)=>Promise<void>};
type Input={sourceCode:string;language:JudgeLanguage;stdin:string};
type CatalogCache={base:string;expires:number;catalog:unknown};
let catalogCache:CatalogCache|undefined;

/** Execute at most once on the explicitly configured fallback, then poll its token only. */
export async function runJudge0Fallback(config:Config,input:Input,timeoutMs:number,deps:Dependencies={}):Promise<ProviderResult>{
  const gate=deps.gate||redisGate,send=deps.fetch||fetch,now=deps.now||Date.now,sleep=deps.sleep||(ms=>new Promise(resolve=>setTimeout(resolve,ms)));
  if(timeoutMs<1500)return unavailable('Not enough time remains for a validated fallback result. Please retry.');
  const deadline=now()+Math.min(12000,timeoutMs);
  let admitted=false;try{admitted=await gate.reserve(config.dailyLimit);}catch{}
  if(!admitted)return unavailable('Fallback judge budget, cooldown, or admission protection is unavailable. Please retry later.');
  const remaining=deadline-now();
  if(remaining<500)return unavailable('Fallback judge admission took too long. Please retry.');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),remaining);
  const headers={'Content-Type':'application/json','Accept':'application/json','X-Auth-Token':config.auth};
  async function request(path:string,method:'GET'|'POST'='GET',body?:unknown){
    if(now()>=deadline)throw Error('Fallback deadline expired');
    const response=await send(config.base+path,{method,headers,redirect:'error',signal:controller.signal,body:body===undefined?undefined:JSON.stringify(body)});
    // HTTP 2xx means transport accepted only. The actual submission status is validated below.
    return {status:response.status,data:await boundedJson(response)};
  }
  try{
    // Metadata is bounded and briefly cached; no code or tokens stored in cache.
    let catalog:unknown;
    if(!deps.fetch&&catalogCache?.base===config.base&&catalogCache.expires>now())catalog=catalogCache.catalog;
    else{
      const metadata=await request('/languages');if(metadata.status!==200)throw Error('Invalid runtime catalog status');
      catalog=metadata.data;
      if(!Array.isArray(catalog)||catalog.length>500)throw Error('Invalid runtime catalog');
      if(!deps.fetch)catalogCache={base:config.base,catalog,expires:now()+600000};
    }
    const languageId=compatibleJudge0Language(catalog,input.language);
    if(languageId===null)return unavailable('No compatible sandbox compiler is configured on the fallback judge. Your code has not been graded.');
    const create=await request('/submissions?base64_encoded=true&wait=false','POST',{
      source_code:Buffer.from(input.sourceCode,'utf8').toString('base64'),
      stdin:Buffer.from(input.stdin||'','utf8').toString('base64'),language_id:languageId,
      enable_network:false,number_of_runs:1,cpu_time_limit:2,cpu_extra_time:0.5,wall_time_limit:5,
      memory_limit:256000,stack_limit:64000,max_processes_and_or_threads:60,max_file_size:128,
      enable_per_process_and_thread_time_limit:false,enable_per_process_and_thread_memory_limit:false,
      redirect_stderr_to_stdout:false
      // Never send expected_output, callbacks, additional files, shell arguments or user-supplied network settings.
    });
    const token=(create.data as {token?:unknown})?.token;
    if(create.status!==201||typeof token!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(token))throw Error('Invalid fallback submission token');
    for(let i=0;i<MAX_POLLS&&now()<deadline;i++){
      if(i){await sleep(Math.min(1000,Math.max(0,deadline-now())));if(now()>=deadline)break;}
      const poll=await request('/submissions/'+token+'?base64_encoded=true&fields=stdout,stderr,compile_output,status');
      if(poll.status!==200)throw Error('Invalid fallback status response');
      const result=readJudge0Result(poll.data);
      if(result==='PENDING')continue;
      if(result.status==='JUDGE_ERROR')try{await gate.cooldown();}catch{}
      return result;
    }
    throw Error('Fallback result not confirmed in time');
  }catch{
    // Never repeat the POST, even after an ambiguous network failure or timeout.
    // Tokens, code, hidden input, provider payloads and credentials are not logged.
    try{await gate.cooldown();}catch{}
    return unavailable('Fallback judge could not confirm the result. This is not a wrong answer. Please retry later.');
  }finally{clearTimeout(timer);}
}
