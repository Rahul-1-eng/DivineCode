import {Queue,Worker,UnrecoverableError} from 'bullmq';
import {createHash, randomUUID} from 'node:crypto';
import {getSharedRedisConnection} from './redis';

const name='ai-generation-v1';
const key=(id:string,part:string)=>'dc:ai:'+id+':'+part;
type Task={model:string;body:unknown;deadline:number};
type Generate=(model:string,body:any,timeout:number)=>Promise<unknown>;
const pending=new Map<string,Promise<unknown>>();
let queue:Queue|undefined;

async function dispatch(input:string,timeout:number){
  const db=getSharedRedisConnection();
  if(db.status!=='ready'){await db.ping();}
  queue??=new Queue(name,{connection:db});
  const id=randomUUID();
  const deadline=Date.now()+timeout;
  const data=key(id,'data'),output=key(id,'output');
  // Never put candidate text, code, model outputs or credentials in BullMQ event streams.
  await db.set(data,JSON.stringify({...JSON.parse(input),deadline}),'PX',timeout);
  try{
    await queue.add('generate',{deadline},{jobId:id,attempts:2,backoff:{type:'fixed',delay:450},removeOnComplete:true,removeOnFail:true});
    let delay=80;
    while(Date.now()<deadline){
      const raw=await db.get(output);
      if(raw){
        const response=JSON.parse(raw);
        if(response.failed)throw new Error('AI worker could not complete this request.');
        return response.value;
      }
      await new Promise(resolve=>setTimeout(resolve,delay));
      delay=Math.min(320,delay*1.5);
    }
    throw new Error('AI worker timed out.');
  }finally{await db.del(data,output).catch(()=>{});}
}

export function enqueueGeneration(model:string,body:unknown,timeout:number){
  const input=JSON.stringify({model,body});
  const digest=createHash('sha256').update(input).update(String(timeout)).digest('hex');
  let request=pending.get(digest);
  if(!request){
    request=dispatch(input,Math.min(90000,Math.max(1000,timeout))).finally(()=>pending.delete(digest));
    pending.set(digest,request);
  }
  return request;
}

export function createGenerationWorker(generate:Generate){
  const db=getSharedRedisConnection();
  return new Worker(name,async job=>{
    const raw=await db.get(key(job.id!,'data'));
    if(!raw)throw new UnrecoverableError('Expired work request');
    const task:Task=JSON.parse(raw);
    const remaining=task.deadline-Date.now();
    if(remaining<=0)throw new UnrecoverableError('Expired work request');
    const output=key(job.id!,'output');
    try{
      const value=await generate(task.model,task.body,remaining);
      await db.set(output,JSON.stringify({value}),'EX',15);
    }catch(e:any){
      const status=e.response?.status;
      if(job.attemptsMade===0 && (status===429 || status>=500) && task.deadline-Date.now()>1800)
        throw new Error('Temporary model service failure');
      await db.set(output,JSON.stringify({failed:true}),'EX',15);
      throw new UnrecoverableError('AI request failed');
    }
  },{connection:db,concurrency:Math.max(1,Math.min(16,Number(process.env.AI_WORKER_CONCURRENCY)||3))});
}

export async function closeGenerationQueue(){await queue?.close();queue=undefined;}
