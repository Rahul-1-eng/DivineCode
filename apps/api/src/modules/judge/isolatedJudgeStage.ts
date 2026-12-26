// Standalone synthetic staging adapter. Not imported by the deployed API.
// All requests are bound to one fixed job, one ephemeral session and one public key.
import {createPublicKey, randomBytes, verify} from 'node:crypto';
import type {KeyObject} from 'node:crypto';
import type {RequestListener} from 'node:http';
import {buildIsolatedCase} from './isolatedJudgeProtocol';
import {claimIsolatedCase,completeIsolatedCase,QueueDb} from './isolatedJudgeQueue';

export const STAGE_PROTOCOL='divine-queue-stage-v1';
const PREFIX=Buffer.from(STAGE_PROTOCOL+'\0');
const ID=/^[a-f0-9]{32}$/;
const MAX_ENVELOPE=4096;
const MAX_REQUESTS=96;
const fields=(value:unknown,keys:string[]):value is Record<string,unknown>=>{
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
};
function base64(value:unknown,max:number):Buffer|null{
  if(typeof value!=='string'||value.length>max||!value.length)return null;
  const data=Buffer.from(value,'base64');
  return data.toString('base64')===value?data:null;
}
export function syntheticStageCase(jobId:string){
  return buildIsolatedCase({jobId,language:'python',sourceCode:'print(6*7)\n',stdin:'',expectedOutput:'42\n',
    checker:'EXACT',visibility:'HIDDEN',limits:{cpuMs:1000,wallMs:3000,memoryKiB:65536,outputBytes:64000}})!;
}
export function createIsolatedStage(db:QueueDb,config:{enabled:boolean;session:string;expires:number;jobId:string;publicKey:string},now=()=>Math.floor(Date.now()/1000)){
  // Deliberately only the reviewed python-42 fixture. No public enqueue or
  // worker-supplied source/expected answers; callers must use an isolated DB.
  if(config.enabled!==true||!ID.test(config.session)||!ID.test(config.jobId)||!Number.isSafeInteger(config.expires)||
      config.expires<=now()||config.expires>now()+900)throw Error('invalid staging session');
  const key=base64(config.publicKey,44);
  if(!key||key.length!==32)throw Error('invalid staging worker public key');
  const pub:KeyObject=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),key]),format:'der',type:'spki'});
  const instance=randomBytes(16).toString('hex');
  const worker='stage_'+config.session;
  const request=syntheticStageCase(config.jobId).request;
  const scope={jobId:request.jobId,requestDigest:request.requestDigest};
  const nonces=new Set<string>(); // never evict during this bounded boot/session
  const reject=()=>({status:400,body:{status:'rejected',graded:false}});
  const expired=()=>now()>=config.expires;
  return {
    health:()=>expired()?{status:'disabled',graded:false}:{status:'ready',graded:false,instance},
    async handle(raw:Buffer){
      if(expired()||nonces.size>=MAX_REQUESTS||raw.length<1||raw.length>MAX_ENVELOPE)return reject();
      let nonce:string;
      let op:unknown;
      let body:unknown;
      try{
        const env:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
        if(!fields(env,['payload','signature']))return reject();
        const bytes=base64(env.payload,3900),signature=base64(env.signature,88);
        if(!bytes||!signature||signature.length!==64||!verify(null,Buffer.concat([PREFIX,bytes]),pub,signature))return reject();
        const p:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
        if(!fields(p,['protocol','session','instance','nonce','ts','op','body'])||
           p.protocol!==STAGE_PROTOCOL||p.session!==config.session||p.instance!==instance||
           typeof p.nonce!=='string'||!ID.test(p.nonce)||nonces.has(p.nonce)||
           typeof p.ts!=='number'||!Number.isSafeInteger(p.ts)||Math.abs(now()-p.ts)>30)return reject();
        nonce=p.nonce;op=p.op;body=p.body;
        if(op==='claim'){if(!fields(body,[]))return reject();}
        else if(op==='complete'){
          if(!fields(body,['jobId','leaseId','receipt'])||body.jobId!==scope.jobId||typeof body.leaseId!=='string'||!ID.test(body.leaseId))return reject();
        }else return reject();
        // No await before reservation: concurrent replays cannot both proceed.
        nonces.add(nonce);
      }catch{return reject();}
      try{
        let result;
        if(op==='claim'){
          result=await claimIsolatedCase(db,worker,scope);
        }else{
          const b=body as {jobId:string;leaseId:string;receipt:unknown};
          result=await completeIsolatedCase(db,worker,b.jobId,b.leaseId,b.receipt);
        }
        return {status:200,body:{protocol:STAGE_PROTOCOL,session:config.session,instance,nonce,op,graded:false,result}};
      }catch{
        // No exception details or source/expected output in errors.
        return {status:503,body:{status:'unavailable',graded:false}};
      }
    }
  };
}

// A bounded HTTP adapter for the isolated staging host, never registered on
// the normal API. A caller must explicitly create its own listener.
export function isolatedStageHttp(stage:ReturnType<typeof createIsolatedStage>):RequestListener{
  return async(req,res)=>{
    const reply=(status:number,body:unknown)=>{
      const data=Buffer.from(JSON.stringify(body)+'\n','utf8');
      res.writeHead(status,{'Content-Type':'application/json','Content-Length':data.length,
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Connection':'close'});
      res.end(data);
    };
    const reject=()=>reply(400,{status:'rejected',graded:false});
    try{
      if(req.method==='GET'&&req.url==='/health'){reply(200,stage.health());return;}
      if(req.method!=='POST'||req.url!=='/v1/synthetic-case'){reply(404,{status:'rejected',graded:false});return;}
      const len=req.headers['content-length'];
      if(req.headers['content-type']!=='application/json'||req.headers['transfer-encoding']||
         typeof len!=='string'||!/^([1-9][0-9]{0,3})$/.test(len)||Number(len)>MAX_ENVELOPE){reject();return;}
      const parts:Buffer[]=[];let size=0;
      for await(const raw of req){
        const part=Buffer.isBuffer(raw)?raw:Buffer.from(raw);
        size+=part.length;
        if(size>Number(len)){reject();return;}
        parts.push(part);
      }
      if(size!==Number(len)){reject();return;}
      const result=await stage.handle(Buffer.concat(parts,size));reply(result.status,result.body);
    }catch{
      if(!res.headersSent)reply(503,{status:'unavailable',graded:false});
      else res.destroy();
    }
  };
}
