const assert=require('node:assert/strict');
const {randomUUID,randomInt}=require('node:crypto');
const {PrismaClient}=require('@prisma/client');
if(process.env.DIVINECODE_TEST_DATABASE!=='disposable'||!['127.0.0.1','localhost'].includes(new URL(process.env.DATABASE_URL).hostname))
  throw Error('Only for the disposable local database');
const db=new PrismaClient();
const ids=[],coupons=[];
async function api(token,path,body,expected=200){
  const headers={'Content-Type':'application/json'};
  if(token)headers.authorization='Bearer '+token;
  const r=await fetch('http://127.0.0.1:4000/api/v2/'+path,{method:body?'POST':'GET',headers,
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
  const result=await r.json();
  assert.ok([expected].flat().includes(r.status),path+' HTTP '+r.status+' '+(result.error||''));
  return result;
}
async function signup(){
  const username='user'+randomUUID().slice(0,8),password=randomUUID();
  const r=await api(null,'auth/register',{username,email:username+'@example.invalid',password},201);
  ids.push(r.userId);
  const user=await api(null,'auth/login',{handle:username,password});
  const account=await db.user.findUniqueOrThrow({where:{id:user.id}});
  assert.equal(account.role,'USER');
  assert.equal(account.coins,0);
  return user;
}
async function run(){
  const a=await signup(),b=await signup();
  await require('./review.cjs')({db,api,ids,a,b});
  const day=new Date();
  day.setUTCHours(0,0,0,0);
  const rows=[0,0,1,364,365,-1].map(offset=>({
    userId:a.id,createdAt:new Date(day.getTime()-offset*86400000),language:'cpp',code:'private'
  }));
  await db.submission.createMany({data:[...rows,{...rows[0],userId:b.id}]});
  await api(null,'profile/me?view=home',undefined,401);
  const home=await api(a.token,'profile/me?view=home');
  assert.deepEqual(Object.keys(home).sort(),['activity','coins','rating','username']);
  assert.deepEqual(home.activity,[3,2,0].map(i=>({
    date:rows[i].createdAt.toISOString().slice(0,10),count:i===0?2:1
  })));
  console.log('PASS home activity, isolated accounts, UTC boundaries and compact response');
  // Exercise recovery against the disposable real database, even when async judging is off.
  const receiptRow=await db.submission.findFirstOrThrow({where:{userId:a.id}});
  const receiptPath='submissions/'+receiptRow.id+'/receipt';
  await api(null,receiptPath,undefined,401);
  const receiptChecks=await Promise.all(Array.from({length:40},(_,i)=>api(i%2?a.token:b.token,receiptPath,undefined,i%2?200:404)));
  for(let i=1;i<receiptChecks.length;i+=2){
    const r=receiptChecks[i].submission;
    assert.deepEqual(Object.keys(r).sort(),['contestId','contestProblemId','createdAt','id','judgedAt','status','verdict']);
    assert.equal(r.id,receiptRow.id);assert.equal(r.status,receiptRow.status);
  }
  assert.equal(await db.submission.count({where:{userId:a.id}}),rows.length);
  console.log('PASS 40 concurrent receipt reads: owner-only, no duplicate submissions or source data');

  const profile=async(token,goal='Internship')=>(await api(token,'recruiter/profile',{field:'Software',goal,techStack:['Node.js']})).profile.id;
  const balance=async token=>(await api(token,'recruiter/entitlement')).coins;
  assert.equal((await api(a.token,'recruiter/entitlement')).luckyDeal.label,'Disposable provider fixture',
    'Stop before sending a code. Preload the fixture on the local API.');
  const phone='9'+randomInt(100000000,999999999);
  const request='recruiter/phone/request-otp',verify='recruiter/phone/verify-otp',start='recruiter/sessions';
  const profileId=await profile(a.token);
  await api(a.token,start,{profileId,phone},402);
  await api(a.token,request,{phone:'+91 '+phone});
  await api(b.token,request,{phone:'0'+phone},429);
  await api(b.token,verify,{code:'684521'},409);
  await api(a.token,verify,{code:'000000'},400);
  const verified=await Promise.all([0,1].map(()=>api(a.token,verify,{code:'684521'},[200,409])));
  assert.equal(verified.filter(v=>v.credited===300).length,1);
  assert.equal(await balance(a.token),300);
  assert.equal(await balance(b.token),0);
  await api(a.token,request,{phone},409);
  await api(a.token,start,{profileId:await profile(a.token,'Provider outage')},503);
  assert.equal(await balance(a.token),300);
  await api(a.token,start,{profileId,expectedCost:0},409);
  const [x,y]=await Promise.all([0,1].map(()=>api(a.token,start,{profileId,expectedCost:100},[200,201,409])));
  const session=(x.session?.rounds?x:y).session;
  assert.equal(await balance(a.token),200);
  assert.equal((await api(a.token,start,{profileId})).session.id,session.id);
  const path=start+'/'+session.id;
  await api(b.token,path,undefined,[403,404]);
  assert.equal((await api(a.token,path)).viewerIsOwner,true);
  await db.humanRecruiter.create({data:{userId:b.id,name:'Test coach',title:'Engineer',company:'Test',expertise:['DSA'],feeInr:100,status:'APPROVED'}});
  await api(b.token,path,undefined,404);
  await api(b.token,path+'/advance',{},403);
  await api(b.token,path+'/coach',{username:b.username,consent:true},404);
  await api(a.token,path+'/coach',{username:b.username,consent:true});
  assert.equal((await api(b.token,path)).viewerIsRecruiter,true);
  await api(a.token,path+'/coach',{revoke:true});
  await api(b.token,path,undefined,404);
  console.log('PASS approved recruiter denied by default, explicitly invited and revoked');
  for(const round of session.rounds){
    await api(a.token,path+'/rounds/'+round.id+'/turn',{requestId:randomUUID(),userResponse:'I would track the prefix sum in one pass.'});
  }
  assert.equal((await api(a.token,path)).session.status,'PASSED');
  console.log('PASS member sign-up, SMS challenge binding, single grant, launch retry, failed-provider rollback, owner-only access and three rounds');
  const coupon=await db.coupon.create({data:{code:randomUUID().toUpperCase(),percentOff:100,maxUses:2}});
  coupons.push(coupon.id);
  const pack={packId:'spark',couponCode:coupon.code};
  await api(b.token,'coins/purchases',pack,403);
  const credits=await Promise.all([1,2].map(()=>api(a.token,'coins/purchases',pack,[201,400,409])));
  assert.equal(credits.filter(x=>x.credited).length,1);
  assert.equal(await balance(a.token),250);
  assert.equal((await db.coupon.findUniqueOrThrow({where:{id:coupon.id}})).usedCount,1);
  // Model a subsequently recycled phone, independently of the User.phone uniqueness check.
  const {phoneKey}=require('../../apps/api/dist/modules/sms/otpService');
  assert.equal((await db.benefitClaim.createMany({data:[{scope:'starter:v1',accountId:b.id,phoneKey:phoneKey(phone)}],skipDuplicates:true})).count,0);
  console.log('PASS phone ledger, verified coupon coverage and single credit');
  const drill=(token,body,status)=>api(token,'incidents',body,status);
  const {code}=await drill(a.token,{action:'create',scenario:0},201);
  await drill(b.token,{code,action:'read'},403);
  await drill(b.token,{code,action:'join'});
  const vote=(token,turn,choice)=>drill(token,{code,action:'vote',turn,choice});
  for(const [turn,choice] of [1,1,1,0].entries()){
    await Promise.all([vote(a.token,turn,choice),vote(b.token,turn,choice)]);
    const state=await drill(a.token,{code,action:'read'});
    assert.equal(state.run.history.length,turn+1);
    assert.equal(JSON.stringify(state).includes(a.id),false);
    await drill(a.token,{code,action:'vote',turn,choice},409);
  }
  assert.equal((await drill(b.token,{code,action:'read'})).run.node,'won');
  await drill(a.token,{code,action:'leave'});
  await drill(b.token,{code,action:'leave'});
  await drill(a.token,{code,action:'join'},404);
  console.log('PASS two-user team votes, stale vote rejection, privacy, win and room closure');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
  await db.humanRecruiter.deleteMany({where:{userId:{in:ids}}});
  await db.coinPurchase.deleteMany({where:{userId:{in:ids}}});
  await db.coupon.deleteMany({where:{id:{in:coupons}}});
  await db.benefitClaim.deleteMany({where:{accountId:{in:ids}}});
  await db.activityLog.deleteMany({where:{userId:{in:ids}}});
  await db.interviewSession.deleteMany({where:{userId:{in:ids}}});
  await db.candidateProfile.deleteMany({where:{userId:{in:ids}}});
  await db.submission.deleteMany({where:{userId:{in:ids}}});
  await db.user.deleteMany({where:{id:{in:ids}}});
  await db.$disconnect();
});
