// Run after the local API has started against a disposable PostgreSQL database.
// Measures loopback HTTP latency, including reading the response, with one user.
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {PrismaClient} = require('@prisma/client');
const jwt = require('jsonwebtoken');
if (process.env.DIVINECODE_TEST_DATABASE !== 'disposable' ||
    !['127.0.0.1','localhost'].includes(new URL(process.env.DATABASE_URL).hostname) ||
    !process.env.NEXTAUTH_SECRET) throw Error('Requires the disposable local API and database');

const db = new PrismaClient();
async function run() {
  const id=randomUUID();
  const email=id+'@example.invalid';
  await db.user.create({data:{id,email,username:'perf'+id.slice(0,10),name:'Local benchmark'}});
  try {
    await db.submission.createMany({data:Array.from({length:2000},(_,i)=>({
      userId:id,language:'cpp',code:'',status:'FINISHED',verdict:'ACCEPTED',
      createdAt:new Date(Date.now()-(i%365)*86400000)
    }))});
    const token=jwt.sign({id,email},process.env.NEXTAUTH_SECRET,{expiresIn:120});
    const metrics={profile:[],home:[]};
    for(let i=0;i<23;i++){
      for(const view of i%2?['profile','home']:['home','profile']){
        const url='http://127.0.0.1:4000/api/v2/profile/me'+(view==='home'?'?view=home':'');
        const start=performance.now();
        const res=await fetch(url,{headers:{authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});
        const body=await res.text();
        const elapsed=performance.now()-start;
        assert.equal(res.status,200);
        const result=JSON.parse(body);
        assert.equal(view==='home'?result.activity.reduce((n,row)=>n+row.count,0):result.submissions.length,2000);
        if(i>=3)metrics[view].push({elapsed,bytes:Buffer.byteLength(body)});
      }
    }
    for(const [view,rows] of Object.entries(metrics)){
      const sorted=rows.map(row=>row.elapsed).sort((a,b)=>a-b);
      console.log(view,{samples:rows.length,jsonBytes:rows[0].bytes,
        medianMs:((sorted[9]+sorted[10])/2).toFixed(2),p95Ms:sorted[18].toFixed(2)});
    }
  } finally {
    await db.activityLog.deleteMany({where:{userId:id}});
    await db.submission.deleteMany({where:{userId:id}});
    await db.user.delete({where:{id}});
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>db.$disconnect());
