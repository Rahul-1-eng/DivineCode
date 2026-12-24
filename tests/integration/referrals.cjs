// Only the CI disposable PostgreSQL service. No application/provider requests.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const url=new URL(process.env.DATABASE_URL||'postgresql://invalid/invalid');
if(process.env.DIVINECODE_TEST_DATABASE!=='disposable'||!['127.0.0.1','localhost'].includes(url.hostname)||url.pathname!=='/divinecode_ci')
  throw Error('Referral test requires disposable local CI PostgreSQL');
process.env.CONTEST_REFERRALS_PILOT_ENABLED='true';
process.env.BENEFIT_SECRET='disposable-referral-fixture-only';
const {prisma:db}=require('../../apps/api/dist/prisma/client');
const {issueReferralLink,lockReferralRegistration,reserveReferral,REFERRAL_CONSENT}=require('../../apps/api/dist/modules/contests/contestReferral');
const ids=[];let contestId;let ordinaryId;
const uid=()=>randomUUID().replace(/-/g,'');
async function user(n,role='USER'){
 const username='referralfixture'+uid();
 const u=await db.user.create({data:{username,email:username+'@example.invalid',role,phone:'9'+String(900000000+n),phoneVerified:true,smsVerifiedAt:new Date(),coins:0}});
 ids.push(u.id);return u.id;
}
async function register(uid,token,consent){
 return db.$transaction(async tx=>{
   await lockReferralRegistration(tx,contestId);
   const m=await tx.contestParticipant.create({data:{contestId,userId:uid,displayName:'Fixture',isOfficial:true,role:'PARTICIPANT'}});
   return reserveReferral(tx,contestId,uid,m.id,token,consent);
 },{timeout:30000});
}
async function run(){
 const owner=await user(0,'ADMIN'),referrer=await user(1),invitees=await Promise.all(Array.from({length:8},(_,i)=>user(i+2)));
 const startTime=new Date(Date.now()+3600000),endTime=new Date(Date.now()+7200000);
 const contest=await db.$transaction(async tx=>{
   const c=await tx.contest.create({data:{title:'Referral fixture',inviteCode:uid(),createdById:owner,type:'SOLO',status:'SCHEDULED',startTime,endTime,durationMinutes:60,createdAt:new Date(Date.now()-5000)}});
   await tx.$executeRaw`INSERT INTO "ContestReferralPilot" ("contestId","enabled","approvedById","approvedAt","deadline") VALUES (${c.id},TRUE,${owner},CURRENT_TIMESTAMP,${startTime})`;
   return c;
 });
 contestId=contest.id;
 await register(referrer,null,null);
 const link=await issueReferralLink(contestId,referrer);
 assert.ok(link&&link.path.includes('#ref='));
 const token=link.path.split('#ref=')[1];
 assert.ok(token.length===32);
 const results=await Promise.all(invitees.slice(0,6).map(id=>register(id,token,REFERRAL_CONSENT)));
 assert.equal(results.filter(Boolean).length,3,'three per referrer under concurrent transaction load');
 assert.equal((await db.contestReferralClaim.aggregate({where:{contestId},_sum:{coins:true}}))._sum.coins,15);
 const before=await db.contestReferralRegistration.count({where:{contestId,userId:invitees[6]}});
 assert.equal(before,0);
 await register(invitees[6],null,null);
 await db.contestParticipant.deleteMany({where:{contestId,userId:invitees[6]}});
 assert.equal(await register(invitees[6],token,REFERRAL_CONSENT),false);
 assert.equal(await db.contestReferralRegistration.count({where:{contestId,userId:invitees[6]}}),1);
 // Move start forward then back: earliest deadline never extends.
 const past=new Date(Date.now()-1000);
 await db.contest.update({where:{id:contestId},data:{startTime:past}});
 await db.contest.update({where:{id:contestId},data:{startTime}});
 assert.equal(await issueReferralLink(contestId,referrer),null);
 assert.equal(await register(invitees[7],token,REFERRAL_CONSENT),false);
 const [claim]=await db.contestReferralClaim.findMany({where:{contestId}});
 await db.contestParticipant.deleteMany({where:{id:claim.participantId}});
 assert.equal((await db.contestReferralClaim.findUnique({where:{inviteeId:claim.inviteeId}})).state,'VOID');
 await db.contest.update({where:{id:contestId},data:{status:'CANCELLED'}});
 assert.equal(await db.contestReferralClaim.count({where:{contestId,state:'PENDING_REVIEW'}}),0);
 assert.equal((await db.contestReferralPilot.findUnique({where:{contestId}})).enabled,false);
 assert.ok((await db.user.findMany({where:{id:{in:ids}}})).every(u=>u.coins===0));
 assert.equal(await db.activityLog.count({where:{userId:{in:ids}}}),0);
 // A prior contest without any participants cannot be activated, even if its
 // timestamp is refreshed or its tuple is rewritten inside the attempted pilot transaction.
 const earlier=await db.contest.create({data:{title:'Earlier empty fixture',inviteCode:uid(),createdById:owner,type:'SOLO',status:'SCHEDULED',startTime,endTime,durationMinutes:60}});
 try{
   await db.$transaction(async tx=>{
     const [row]=await tx.$queryRaw`SELECT current_setting('divinecode.referral_new_contest',TRUE) AS marker`;
     assert.ok(!row.marker,'creation marker must not survive commit');
   });
   await assert.rejects(db.$transaction(async tx=>{
     await tx.contest.create({data:{title:'Rollback fixture',inviteCode:uid(),createdById:owner,type:'SOLO',status:'SCHEDULED',startTime,endTime,durationMinutes:60}});
     const [row]=await tx.$queryRaw`SELECT current_setting('divinecode.referral_new_contest',TRUE) AS marker`;
     assert.ok(row.marker);
     throw Error('intentional rollback fixture');
   }),/intentional rollback fixture/);
   await db.$transaction(async tx=>{
     const [row]=await tx.$queryRaw`SELECT current_setting('divinecode.referral_new_contest',TRUE) AS marker`;
     assert.ok(!row.marker,'creation marker must not survive rollback');
   });
   await assert.rejects(db.$transaction(async tx=>{
     await tx.$executeRaw`INSERT INTO "ContestReferralPilot" ("contestId","enabled","approvedById","approvedAt","deadline") VALUES (${earlier.id},TRUE,${owner},CURRENT_TIMESTAMP,${startTime})`;
   }),/Referral pilot requires a new contest/);
   await assert.rejects(db.$transaction(async tx=>{
     await tx.contest.update({where:{id:earlier.id},data:{createdAt:new Date(),title:'Edited earlier fixture'}});
     await tx.$executeRaw`INSERT INTO "ContestReferralPilot" ("contestId","enabled","approvedById","approvedAt","deadline") VALUES (${earlier.id},TRUE,${owner},CURRENT_TIMESTAMP,${startTime})`;
   }),/Referral pilot requires a new contest/);
 }finally{await db.contest.delete({where:{id:earlier.id}});}
 const ordinary=await db.contest.create({data:{title:'Ordinary fixture',inviteCode:uid(),createdById:owner,type:'SOLO',status:'SCHEDULED',startTime,endTime,durationMinutes:60}});
 ordinaryId=ordinary.id;
 await db.contestParticipant.create({data:{contestId:ordinaryId,userId:referrer,displayName:'Fixture'}});
 assert.equal(await db.contestReferralRegistration.count({where:{contestId:ordinaryId}}),0);
 console.log('PASS referral concurrency, immutable cutoff, membership audit, cancellation void, no wallet mutation, ordinary registration unchanged');
}
run().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{
 if(contestId){
   await db.contest.deleteMany({where:{id:contestId}});
   await db.contestReferralClaim.deleteMany({where:{contestId}});
   await db.contestReferralCode.deleteMany({where:{contestId}});
   await db.contestReferralRegistration.deleteMany({where:{contestId}});
   await db.contestReferralPilot.deleteMany({where:{contestId}});
 }
 if(ordinaryId)await db.contest.deleteMany({where:{id:ordinaryId}});
 await db.benefitClaim.deleteMany({where:{scope:'referral-acquisition:v1',accountId:{in:ids}}});
 await db.user.deleteMany({where:{id:{in:ids}}});
 await db.$disconnect();
});
