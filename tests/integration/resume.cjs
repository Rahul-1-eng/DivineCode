const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const jwt=require('jsonwebtoken');
const {PrismaClient}=require('@prisma/client');
const {jsPDF}=require('jspdf');
if(process.env.DIVINECODE_TEST_DATABASE!=='disposable'||!['localhost','127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname))throw Error('Only for the local test database');
const db=new PrismaClient(),ids=[],problems=[];
const api='http://127.0.0.1:4000/api/v2';
async function call(path,token,body,method=body?'POST':'GET'){
  const headers=token?{Authorization:'Bearer '+token}:{};
  if(body && !(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body);}
  return fetch(api+path,{method,headers,body});
}
async function guest(){
  const assertion=jwt.sign({purpose:'guest-start'},process.env.NEXTAUTH_SECRET,{algorithm:'HS256',issuer:'divinecode-web',audience:'divinecode-guest',expiresIn:30,jwtid:randomUUID()});
  const r=await call('/auth/guest',null,{assertion});
  assert.equal(r.status,201);
  const u=await r.json();ids.push(u.id);return u.token;
}
async function run(){
  assert.equal((await call('/auth/guest',null,{})).status,401);
  const a=await guest(),b=await guest();
  assert.notEqual(ids[0],ids[1]);
  const path='/learning/records/notebook';
  const book={version:0,data:{choices:{topic:'dp',target:1300,size:3,round:0},entries:{}}};
  assert.equal((await call(path,a,book,'PUT')).ok,true);
  assert.deepEqual(await (await call(path,b)).json(),{version:0,data:null});
  assert.equal((await (await call(path,a)).json()).data.choices.topic,'dp');
  assert.equal((await call('/resume/review',null,{resume:'sample'})).status,401);
  assert.equal((await call('/resume/review',a,{resume:'sample text '.repeat(10),consent:false})).status,400);
  const pdf=new jsPDF();
  pdf.text('Professional experience. Built and verified a scheduling system with 48 tests.',10,15);
  const file=new FormData();
  file.append('resume',new Blob([pdf.output('arraybuffer')],{type:'application/pdf'}),'demo.pdf');
  const reply=await call('/resume/extract',a,file);
  const data=await reply.json();
  assert.equal(reply.status,200,data.error);
  assert.match(data.text,/scheduling system/);
  assert.equal(reply.headers.get('cache-control'),'private, no-store');
  const broken=new FormData();
  broken.append('resume',new Blob(['Not a PDF'],{type:'application/pdf'}),'demo.pdf');
  assert.equal((await call('/resume/extract',a,broken)).status,400);
  const review=await call('/resume/review',a,{resume:'Synthetic education and projects. Built and tested a small scheduling prototype with forty tests.',consent:true});
  const result=await review.json();
  assert.equal(review.status,200,result.error);
  assert.equal(result.categories.length,5);
  assert.equal(result.total,0);
  assert.equal(result.max,130);
  assert.equal(review.headers.get('cache-control'),'private, no-store');
  assert.equal((await call('/training/evidence',null)).status,401);
  const p=await db.problem.create({data:{title:'Synthetic evidence',tags:['graphs','Graphs'],description:'Test only',problemCode:randomUUID()}});
  problems.push(p.id);
  await db.submission.createMany({data:[
    {userId:ids[0],problemId:p.id,language:'cpp',code:'synthetic private code',status:'FINISHED',verdict:'ACCEPTED'},
    {userId:ids[0],problemId:p.id,language:'cpp',code:'synthetic private code',status:'FINISHED',verdict:'ACCEPTED'},
    {userId:ids[0],problemId:p.id,language:'cpp',code:'synthetic private code',status:'FINISHED',verdict:'JUDGE_ERROR'},
    {userId:ids[0],problemId:p.id,language:'cpp',code:'synthetic private code',status:'FINISHED',verdict:'ACCEPTED',isFlagged:true},
    {userId:ids[1],problemId:p.id,language:'cpp',code:'another account',status:'FINISHED',verdict:'WRONG_ANSWER'}
  ]});
  const ev=await call('/training/evidence',a);
  const evidence=await ev.json();
  assert.equal(ev.status,200,evidence.error);
  assert.equal(ev.headers.get('cache-control'),'private, no-store');
  assert.deepEqual([evidence.attempts,evidence.uniqueSolved,evidence.acceptedAttempts],[2,1,2]);
  const other=await (await call('/training/evidence',b)).json();
  assert.deepEqual([other.attempts,other.uniqueSolved],[1,0]);
  assert.equal(evidence.topics.length,1);
  assert.ok(!JSON.stringify(evidence).includes('synthetic private code'));
  assert.ok(!JSON.stringify(evidence).includes(p.id));
  console.log('Private skill evidence counts, exclusion rules, account isolation and no raw code passed');
  console.log('Guest separation, résumé privacy, consent, PDF extraction and structured review fixture passed');
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
  await db.activityLog.deleteMany({where:{userId:{in:ids}}});
  await db.user.deleteMany({where:{id:{in:ids}}});
  await db.problem.deleteMany({where:{id:{in:problems}}});
  await db.$disconnect();
});
