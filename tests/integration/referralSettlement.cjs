// Disposable local PostgreSQL only. No application/provider requests or real
// wallet, account, contest, phone, reward or production connection.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const url=new URL(process.env.DATABASE_URL||'postgresql://invalid/invalid');
if(process.env.DIVINECODE_TEST_DATABASE!=='disposable'||!['postgresql:','postgres:'].includes(url.protocol)||!['127.0.0.1','localhost'].includes(url.hostname)||url.pathname!=='/divinecode_ci'||!['','5432'].includes(url.port)||[...url.searchParams].some(([k,v])=>k!=='schema'||v!=='public'))throw Error('Settlement test requires disposable local CI PostgreSQL');
process.env.CONTEST_REFERRALS_PILOT_ENABLED='true';
process.env.CONTEST_REFERRALS_ADMIN_ENABLED='true';
process.env.CONTEST_REFERRALS_SETTLEMENT_ENABLED='true';
process.env.BENEFIT_SECRET='disposable-referral-settlement-fixture-only';
const {prisma:db}=require('../../apps/api/dist/prisma/client');
const {issueReferralLink,lockReferralRegistration,reserveReferral,REFERRAL_CONSENT}=require('../../apps/api/dist/modules/contests/contestReferral');
const {PILOT_APPROVAL,SETTLEMENT_APPROVAL,approveReferralAtCreation,previewReferralReview,settleReferralReview,withdrawReferral,referralAdminCapabilities}=require('../../apps/api/dist/modules/contests/contestReferralReview');
const uid=()=>randomUUID().replace(/-/g,'');
const users=[],contests=[];
async function user(n,role='USER'){
 const username='settlementfixture'+uid();
 const u=await db.user.create({data:{username,email:username+'@example.invalid',role,phone:'8'+String(900000000+n),phoneVerified:true,smsVerifiedAt:new Date(),coins:0}});
 users.push(u.id);return u.id;
}
async function newContest(owner,approval=true){
 const startTime=new Date(Date.now()+3600000),endTime=new Date(Date.now()+7200000);
 const contest=await db.$transaction(async tx=>{
   const c=await tx.contest.create({data:{title:'Synthetic settlement only',inviteCode:uid(),createdById:owner,type:'SOLO',status:'SCHEDULED',startTime,endTime,durationMinutes:60}});
   if(approval)await approveReferralAtCreation(tx,c,owner,PILOT_APPROVAL);
   for(let i=0;i<2;i++)await tx.contestProblem.create({data:{contestId:c.id,titleSnapshot:'Fixture '+i,index:i,label:String.fromCharCode(65+i),platform:'DIVINECODE',customTestCases:[{input:'1',expectedOutput:'1',isPublic:true,type:'SAMPLE'}]}});
   return c;
 });
 contests.push(contest.id);return contest;
}
async function register(contestId,uid,token=null){
 return db.$transaction(async tx=>{
   await lockReferralRegistration(tx,contestId);
   const p=await tx.contestParticipant.create({data:{contestId,userId:uid,displayName:'Synthetic participant',isOfficial:true,role:'PARTICIPANT'}});
   const reserved=await reserveReferral(tx,contestId,uid,p.id,token,token?REFERRAL_CONSENT:null);
   return {p,reserved};
 });
}
async function attempts(contestId,p,when,source='INTERNAL_JUDGE',flags={}){
 const problems=await db.contestProblem.findMany({where:{contestId}});
 for(const cp of problems)await db.submission.create({data:{userId:p.userId,participantId:p.id,contestId,contestProblemId:cp.id,source,status:'FAILED',verdict:'JUDGE_ERROR',language:'python',code:'for i in range('+String(cp.index+3)+'): print(i)',createdAt:new Date(when.getTime()+cp.index*60000),...flags}});
}
// Synthetic time travel, because a real campaign needs 10-minute lead time
// and its original window is immutable. This test intentionally rewrites
// ONLY its temporary fixture's snapshot while the guard trigger is disabled
// within one disposable transaction; the trigger is restored before review.
// There is no app route for this and no production connection.
async function syntheticEnded(c){
 const startTime=new Date(Date.now()-7200000),endTime=new Date(Date.now()-3600000);
 await db.$transaction(async tx=>{
   await tx.contest.update({where:{id:c.id},data:{startTime,endTime,status:'ENDED'}});
   await tx.$executeRawUnsafe('ALTER TABLE "ContestReferralCampaign" DISABLE TRIGGER "contest_referral_campaign_guard_trigger"');
   await tx.contestReferralCampaign.update({where:{contestId:c.id},data:{startTime,endTime,invalidatedAt:null}});
   await tx.$executeRawUnsafe('ALTER TABLE "ContestReferralCampaign" ENABLE TRIGGER "contest_referral_campaign_guard_trigger"');
   await tx.contestReferralClaim.updateMany({where:{contestId:c.id},data:{qualifiedAt:new Date(startTime.getTime()-60000)}});
 });
 return new Date(startTime.getTime()+60000);
}
async function run(){
 const admin=await user(0,'ADMIN'),referrer=await user(1),other=await user(2),good=await user(3),noShow=await user(4),withdrawn=await user(5),revoked=await user(6),flagged=await user(7);
 assert.equal((await referralAdminCapabilities(referrer)).enabled,false);
 assert.equal((await referralAdminCapabilities(admin)).enabled,true);
 await assert.rejects(newContest(referrer),/phone-verified administrator/);
 delete process.env.CONTEST_REFERRALS_ADMIN_ENABLED;
 await assert.rejects(newContest(admin),/unavailable/);
 const ordinary=await newContest(referrer,false);await register(ordinary.id,good);
 assert.equal(await db.contestReferralRegistration.count({where:{contestId:ordinary.id}}),0);
 process.env.CONTEST_REFERRALS_ADMIN_ENABLED='true';
 const c=await newContest(admin);
 await assert.rejects(newContest(admin)); // singleton pilot/campaign
 await assert.rejects(previewReferralReview(c.id,admin),/not ready/);
 const r=await register(c.id,referrer),r2=await register(c.id,other);
 const token=(await issueReferralLink(c.id,referrer)).path.split('#ref=')[1];
 const token2=(await issueReferralLink(c.id,other)).path.split('#ref=')[1];
 const a=await register(c.id,good,token),b=await register(c.id,noShow,token),d=await register(c.id,withdrawn,token),e=await register(c.id,revoked,token2),f=await register(c.id,flagged,token2);
 assert.ok([a,b,d,e,f].every(x=>x.reserved));
 assert.deepEqual(await withdrawReferral(c.id,withdrawn),{withdrawn:true});
 assert.deepEqual(await withdrawReferral(c.id,withdrawn),{withdrawn:false});
 assert.deepEqual(await withdrawReferral(c.id,other),{withdrawn:false});
 assert.equal((await db.contestReferralClaim.findUnique({where:{inviteeId:withdrawn}})).state,'VOID');
 const when=await syntheticEnded(c);
 await attempts(c.id,r.p,when);await attempts(c.id,r2.p,when);
 await attempts(c.id,a.p,when);await attempts(c.id,e.p,when);await attempts(c.id,f.p,when,'INTERNAL_JUDGE',{isFlagged:true});
 // External sync should never count as a genuine internal attempt.
 await attempts(c.id,b.p,when,'EXTERNAL_SYNC');
 await db.user.update({where:{id:revoked},data:{phoneVerified:false}});
 assert.equal(await issueReferralLink(c.id,referrer),null);
 await assert.rejects(previewReferralReview(c.id,referrer),/phone-verified administrator/);
 const p=await previewReferralReview(c.id,admin);
 assert.equal(p.settled,false);
 assert.equal(p.potentialCoins,5);
 assert.equal(p.candidates.length,4);
 assert.equal(p.candidates.filter(x=>x.eligible).length,1);
 const goodHandle=p.candidates.find(x=>x.eligible).claimId;
 assert.match(goodHandle,/^[a-f0-9]{64}$/);assert.notEqual(goodHandle,good);
 assert.ok(p.candidates.every(x=>!Object.hasOwn(x,'inviteeId')&&!Object.hasOwn(x,'referrerId')&&!Object.hasOwn(x,'inviteeSubmissionIds')&&!Object.hasOwn(x,'referrerSubmissionIds')));
 assert.equal(await db.contestReferralSettlement.count({where:{contestId:c.id}}),0);
 assert.equal(await db.contestReferralCredit.count({where:{contestId:c.id}}),0);
 assert.ok((await db.user.findMany({where:{id:{in:users}}})).every(x=>x.coins===0));
 const payload={approval:SETTLEMENT_APPROVAL,digest:p.digest,selectedClaimIds:[goodHandle]};
 await assert.rejects(settleReferralReview(c.id,referrer,payload));
 await assert.rejects(settleReferralReview(c.id,admin,{...payload,digest:'a'.repeat(64)}));
 await assert.rejects(settleReferralReview(c.id,admin,{...payload,selectedClaimIds:[goodHandle,p.candidates.find(x=>!x.eligible).claimId]}));
 delete process.env.CONTEST_REFERRALS_SETTLEMENT_ENABLED;
 await assert.rejects(settleReferralReview(c.id,admin,payload),/unavailable/);
 process.env.CONTEST_REFERRALS_SETTLEMENT_ENABLED='true';
 // Parallel duplicate approval may get a SERIALIZABLE conflict; retrying with
 // same digest/selection reads the immutable receipt, never pays twice.
 const outcomes=await Promise.allSettled([settleReferralReview(c.id,admin,payload),settleReferralReview(c.id,admin,payload)]);
 assert.ok(outcomes.some(x=>x.status==='fulfilled'));
 const receipt=await settleReferralReview(c.id,admin,payload);
 assert.equal(receipt.receipt.paidCoins,5);assert.equal(receipt.receipt.paidClaims,1);assert.equal(receipt.receipt.voidClaims,3);
 await assert.rejects(settleReferralReview(c.id,admin,{...payload,selectedClaimIds:[]}));
 assert.equal(await db.contestReferralCredit.count({where:{contestId:c.id}}),1);
 assert.equal(await db.contestReferralClaim.count({where:{contestId:c.id,state:'SETTLED'}}),1);
 assert.equal(await db.contestReferralClaim.count({where:{contestId:c.id,state:'PENDING_REVIEW'}}),0);
 assert.equal((await db.user.findUnique({where:{id:referrer}})).coins,5);
 assert.ok((await db.user.findMany({where:{id:{in:users.filter(x=>x!==referrer)}}})).every(x=>x.coins===0));
 assert.equal(await db.activityLog.count({where:{userId:{in:users},coinDelta:5}}),1);
 assert.equal(await db.contestReferralSettlement.count({where:{contestId:c.id}}),1);
 assert.deepEqual(await withdrawReferral(c.id,good),{withdrawn:false});
 const cancelled=await newContest(admin);
 await db.contest.update({where:{id:cancelled.id},data:{startTime:new Date(cancelled.startTime.getTime()+60000)}});
 assert.ok((await db.contestReferralCampaign.findUnique({where:{contestId:cancelled.id}})).invalidatedAt);
 await assert.rejects(db.contestReferralCampaign.update({where:{contestId:cancelled.id},data:{invalidatedAt:null}}),/cannot be changed/);
 await db.contest.update({where:{id:cancelled.id},data:{status:'CANCELLED'}});
 assert.ok((await db.contestReferralCampaign.findUnique({where:{contestId:cancelled.id}})).closedAt);
 await assert.rejects(previewReferralReview(cancelled.id,admin),/not ready/);
 console.log('PASS synthetic referral activation, review privacy, verified eligibility, cutoff, no-show, withdrawal, revoked accounts, provider outage attendance, moderation, duplicate settlement, exact one wallet receipt, cancellation and schedule invalidation');
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
 // All IDs belong only to fixtures above; the database URL guard forbids external DB.
 for(const contestId of contests){
   await db.contest.deleteMany({where:{id:contestId}});
   await db.contestReferralCredit.deleteMany({where:{contestId}});
   await db.contestReferralSettlement.deleteMany({where:{contestId}});
   await db.contestReferralClaim.deleteMany({where:{contestId}});
   await db.contestReferralCode.deleteMany({where:{contestId}});
   await db.contestReferralRegistration.deleteMany({where:{contestId}});
   await db.contestReferralCampaign.deleteMany({where:{contestId}});
   await db.contestReferralPilot.deleteMany({where:{contestId}});
 }
 await db.benefitClaim.deleteMany({where:{scope:'referral-acquisition:v1',accountId:{in:users}}});
 await db.activityLog.deleteMany({where:{userId:{in:users}}});
 await db.user.deleteMany({where:{id:{in:users}}});
 await db.$disconnect();
});
