// Standalone review-only Render staging process. Never run alongside normal API.
// No production judge/provider imports, no real submissions, no external writes.
import {createServer} from 'node:http';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {PrismaClient} from '@prisma/client';
import {createIsolatedStage,isolatedStageHttp,syntheticStageCase} from '../modules/judge/isolatedJudgeStage';
import {enqueueIsolatedBatch,prismaQueueDb} from '../modules/judge/isolatedJudgeQueue';

const ID=/^[a-f0-9]{32}$/;
export function stageDatabaseUrl(env:NodeJS.ProcessEnv){
  if(env.DIVINE_QUEUE_STAGE_HOST!=='true'||!env.RENDER_SERVICE_NAME?.startsWith('divinecode-queue-stage'))
    throw Error('not dedicated staging service');
  const raw=env.DIVINE_STAGE_DATABASE_URL;
  if(!raw||!env.DIVINE_STAGE_DB_NAME||!env.DIVINE_STAGE_DB_USER)throw Error('missing dedicated staging database');
  const url=new URL(raw);
  if(!['postgresql:','postgres:'].includes(url.protocol)||!/^divinecode_stage(?:_[a-z0-9]+)?$/.test(env.DIVINE_STAGE_DB_NAME)||url.pathname!=='/'+env.DIVINE_STAGE_DB_NAME||
     !/^dpg-[a-z0-9]+-a$/.test(url.hostname)||!/^divinecode_stage_user(?:_[a-z0-9]+)?$/.test(env.DIVINE_STAGE_DB_USER)||decodeURIComponent(url.username)!==env.DIVINE_STAGE_DB_USER||
     !['','5432'].includes(url.port)||url.search||url.hash||!url.username||!url.password)
    throw Error('unexpected dedicated staging database');
  return raw;
}

export async function seedSynthetic(prisma:PrismaClient,session:string,jobId:string){
  if(!ID.test(session)||!ID.test(jobId))throw Error('invalid stage scope');
  const username='stage_'+session,submissionId='stage_'+jobId,c=syntheticStageCase(jobId);
  // Dedicated database; fail closed if it contains any other users/submissions.
  const users=await prisma.user.findMany({take:2,select:{id:true,username:true,email:true,coins:true}});
  const subs=await prisma.submission.findMany({take:2,select:{id:true,code:true,verdict:true,source:true}});
  if(users.length>1||users.some(u=>u.username!==username||u.email!==username+'@example.invalid'||u.coins!==0)||
    subs.length>1||subs.some(s=>s.id!==submissionId||s.code!==c.request.sourceCode||s.verdict!=='PENDING'||s.source!=='INTERNAL_JUDGE'))
    throw Error('stage database is not synthetic only');
  const user=await prisma.user.upsert({where:{username},create:{username,email:username+'@example.invalid',coins:0},update:{}});
  await prisma.submission.upsert({where:{id:submissionId},create:{id:submissionId,userId:user.id,language:'python',code:c.request.sourceCode,source:'INTERNAL_JUDGE',status:'QUEUED',verdict:'PENDING'},update:{}});
  await enqueueIsolatedBatch(prismaQueueDb(prisma),submissionId,[c]);
}

async function main(){
  const port=Number(process.env.PORT||10000);
  if(!Number.isSafeInteger(port)||port<1024||port>65535)throw Error('invalid port');
  const url=stageDatabaseUrl(process.env); // Guard before any connection or migration.
  if(process.env.DIVINE_QUEUE_STAGE_ENABLED!=='true'){
    const s=createServer((req,res)=>{
      res.writeHead(req.url==='/health'&&req.method==='GET'?200:503,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end('{"status":"disabled","graded":false}\n');
    });
    s.listen(port,'0.0.0.0');return;
  }
  const session=process.env.DIVINE_STAGE_SESSION||'',jobId=process.env.DIVINE_STAGE_JOB||'';
  const expires=Number(process.env.DIVINE_STAGE_EXPIRES||'0'),now=Math.floor(Date.now()/1000);
  const pub=process.env.DIVINE_STAGE_WORKER_PUBLIC||'';
  if(!ID.test(session)||!ID.test(jobId)||!Number.isSafeInteger(expires)||expires<now+120||expires>now+900||
     !/^[A-Za-z0-9+/]{43}=$/.test(pub))throw Error('invalid stage session');
  // Dedicated URL only. Prisma CLI output is deliberately not logged.
  const migration=spawnSync(process.execPath,[path.resolve('node_modules/prisma/build/index.js'),'migrate','deploy','--schema','prisma/schema.prisma'],
    {env:{...process.env,DATABASE_URL:url},stdio:'ignore',timeout:90000});
  if(migration.status!==0)throw Error('isolated staging migration unavailable');
  const prisma=new PrismaClient({datasources:{db:{url}}});
  try{
    const stage=createIsolatedStage(prismaQueueDb(prisma),{enabled:true,session,jobId,expires,publicKey:pub});
    await seedSynthetic(prisma,session,jobId);
    const checkedStage={health:stage.health,async handle(raw:Buffer){
      const response=await stage.handle(raw);
      if(response.status===200&&(response.body as any)?.result?.kind==='ack'){
        const [batch]=await prisma.$queryRawUnsafe<{state:string;verdict:string}[]>('SELECT "state","verdict" FROM "IsolatedJudgeBatch" WHERE "submissionId"=$1','stage_'+jobId);
        const submission=await prisma.submission.findUnique({where:{id:'stage_'+jobId},select:{verdict:true}});
        if(batch?.state==='DONE'&&submission?.verdict==='PENDING')console.log(JSON.stringify({status:'LAB_ONLY',graded:false,batch:batch.state,verdict:batch.verdict,originalSubmission:submission.verdict}));
      }
      return response;
    }};
    const server=createServer({requestTimeout:10000,headersTimeout:5000,maxHeaderSize:8192},isolatedStageHttp(checkedStage));
    server.maxRequestsPerSocket=1;
    server.listen(port,'0.0.0.0');
    const stop=()=>server.close(()=>{void prisma.$disconnect().finally(()=>process.exit(0));});
    process.once('SIGTERM',stop);process.once('SIGINT',stop);
  }catch(e){await prisma.$disconnect();throw e;}
}
if(require.main===module)main().catch(()=>{console.error('Synthetic staging startup unavailable.');process.exitCode=1;});
