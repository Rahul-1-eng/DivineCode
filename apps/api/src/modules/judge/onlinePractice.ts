import {createHash,randomUUID} from 'node:crypto';
import {getSharedRedisConnection} from '../../queues/redis';
import {normalizedJudgeLanguage, validExecutionInput} from './judgeProtocol';

export const PRACTICE_CONSENT='onlinecompiler-practice-retention-v1';
const endpoint='https://api.onlinecompiler.io/api/run-code-sync/';
const compilers={'c++':'g++-15',c:'gcc-15',python:'python-3.14',java:'openjdk-25',javascript:'nodejs-24'} as const;

function config(){
  const key=process.env.ONLINECOMPILER_API_KEY;
  const cap=Number(process.env.ONLINECOMPILER_PRACTICE_DAILY_LIMIT);
  if(process.env.ONLINECOMPILER_PRACTICE_ENABLED!=='true'||!key||!/^[\x21-\x7e]{1,512}$/.test(key)||!Number.isInteger(cap)||cap<1||cap>500)return null;
  return {key,cap};
}
export function onlinePracticeEnabled(){return config()!==null;}

// Count starts, not successful runs: a lost response may still consume quota.
// Two starts per rolling 40s, 10 per signed-in user per UTC day, and a
// configured global daily ceiling. All checks and debits are atomic.
const admitLua=`
local now = tonumber(ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now-40000)
if redis.call('ZCARD',KEYS[1])>=2 then return 0 end
if tonumber(redis.call('GET',KEYS[2]) or '0')>=tonumber(ARGV[3]) then return 0 end
if tonumber(redis.call('GET',KEYS[3]) or '0')>=10 then return 0 end
redis.call('ZADD',KEYS[1],now,ARGV[2])
redis.call('EXPIRE',KEYS[1],60)
redis.call('INCR',KEYS[2])
redis.call('EXPIRE',KEYS[2],172800)
redis.call('INCR',KEYS[3])
redis.call('EXPIRE',KEYS[3],172800)
return 1`;
export async function reservePracticeRun(userId:string,cap:number){
  const now=Date.now(),day=new Date(now).toISOString().slice(0,10);
  const prefix='judge:{online-practice}:';
  const user=createHash('sha256').update(userId).digest('hex');
  const redis=getSharedRedisConnection();
  if(redis.status!=='ready')throw new Error('quota unavailable');
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    const allowed=await Promise.race([redis.eval(admitLua,3,prefix+'starts',prefix+'day:'+day,prefix+'user:'+day+':'+user,now,randomUUID(),cap),
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('quota unavailable')),1500);})]);
    return allowed===1;
  }finally{if(timer)clearTimeout(timer);}
}

export function parsePracticeRequest(body:unknown){
  if(!body||typeof body!=='object'||Array.isArray(body))return null;
  const b=body as Record<string,unknown>;
  if(Object.keys(b).some(k=>!['code','language','stdin','consent'].includes(k))||b.consent!==PRACTICE_CONSENT||typeof b.stdin!=='string'||!validExecutionInput(b.code,b.language,b.stdin))return null;
  const code=b.code as string,stdin=b.stdin;
  if(Buffer.byteLength(code,'utf8')>100000||Buffer.byteLength(stdin,'utf8')>64000||code.includes('\0')||stdin.includes('\0'))return null;
  const lang=normalizedJudgeLanguage(b.language);
  return lang?{compiler:compilers[lang],code,input:stdin,time_limit:3,memory_limit:512}:null;
}

export function parseOnlinePracticeResult(raw:unknown,compiler:string){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const b=raw as Record<string,unknown>;
  if(typeof b.output!=='string'||typeof b.error!=='string'||b.output.length>65536||b.error.length>65536||
    typeof b.exit_code!=='number'||!Number.isInteger(b.exit_code)||b.exit_code<0||b.exit_code>255||
    (b.status!=='success'&&b.status!=='error')||(b.exit_code===0)!==(b.status==='success')||
    typeof b.truncated!=='boolean'||(b.signal!==null&&(typeof b.signal!=='number'||!Number.isInteger(b.signal)||b.signal<1||b.signal>127||b.exit_code!==128+b.signal)))return null;
  if(b.exit_code===0&&b.signal!==null)return null;
  return {provider:'OnlineCompiler.io' as const,judged:false as const,compiler,
    status:b.status==='success'?'completed' as const:'program_error' as const,
    stdout:b.output,stderr:b.error,exitCode:b.exit_code,signal:b.signal as number|null,truncated:b.truncated};
}

async function boundedJson(response:Response){
  if(!response.headers.get('content-type')?.toLowerCase().startsWith('application/json')||!response.body)throw new Error('invalid result');
  const reader=response.body.getReader();
  const parts:Uint8Array[]=[];let size=0;
  try{
    while(true){
      const {value,done}=await reader.read();if(done)break;
      size+=value.byteLength;
      if(size>1024*1024)throw new Error('oversized result');
      parts.push(value);
    }
  }finally{void reader.cancel().catch(()=>{});}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));
}

export async function runOnlinePractice(body:unknown,userId:string){
  const payload=parsePracticeRequest(body);
  if(!payload)return {http:400,error:'Only your own source, custom input and explicit retention consent are allowed.'};
  const cfg=config();if(!cfg)return {http:503,error:'Optional external practice runner is disabled.'};
  try{
    if(!await reservePracticeRun(userId,cfg.cap))return {http:429,error:'External practice allowance reached. Try later or use the original runner.'};
  }catch{return {http:503,error:'External practice quota cannot be verified. No code was sent.'};}
  try{
    const response=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(35000),
      headers:{'Authorization':cfg.key,'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(payload)});
    if(response.status===429)return {http:429,error:'External runner capacity or allowance reached. Try later.'};
    if(response.status!==200)return {http:503,error:'External runner did not return an execution result.'};
    const result=parseOnlinePracticeResult(await boundedJson(response),payload.compiler);
    return result?{http:200,result}:{http:502,error:'External runner returned an invalid execution result.'};
  }catch{return {http:503,error:'External runner result could not be verified. The request may have reached the provider; no automatic retry was made.'};}
}
