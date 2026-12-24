import {createHash,createHmac,randomUUID} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {prisma} from '../../prisma/client';
import {referralPilotEnabled,referralPhoneKey,verifiedReferralMember} from './contestReferral';
import {contestPublicShareAllowed} from './publicDiscovery';
import {safeProblemHtml} from '../../utils/safeProblemHtml';
import {validateAuthoredProblemImage} from '../../utils/authoredProblemImage';

export const PILOT_APPROVAL='approve-referral-pilot-5-3-100-v1';
export const SETTLEMENT_APPROVAL='approve-reviewed-referral-credits-v1';
export const referralAdminEnabled=()=>referralPilotEnabled()&&process.env.CONTEST_REFERRALS_ADMIN_ENABLED==='true';
export const referralSettlementEnabled=()=>referralAdminEnabled()&&process.env.CONTEST_REFERRALS_SETTLEMENT_ENABLED==='true';
const safeId=/^[A-Za-z0-9_-]{1,128}$/;
const digestPattern=/^[0-9a-f]{64}$/;
type Tx=Prisma.TransactionClient;
type Identity={id:string;email:string;role:string;phone:string|null;phoneVerified:boolean;smsVerifiedAt:Date|null;bannedUntil:Date|null};
export function verifiedReferralAdmin(u:Identity|null, now:Date){
  return u?.role==='ADMIN'&&verifiedReferralMember({...u,role:'USER'},now);
}
export class ReferralReviewError extends Error {
  constructor(public status:number,message:string){super(message);}
}
const unavailable=()=>new ReferralReviewError(404,'Referral administration is unavailable.');
const conflict=()=>new ReferralReviewError(409,'Referral review changed or is not ready. Refresh and review again.');
async function clock(tx:Tx){
  const [r]=await tx.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS now`;
  return r.now;
}
async function lockUsers(tx:Tx,ids:string[],write:boolean){
  if(!ids.length)return [];
  return tx.$queryRaw<Identity[]>(Prisma.sql`
    SELECT id,email,role::text AS role,phone,"phoneVerified","smsVerifiedAt","bannedUntil"
    FROM "User" WHERE id IN (${Prisma.join([...new Set(ids)].sort())}) ORDER BY id ${write?Prisma.sql`FOR UPDATE`:Prisma.empty}`);
}
export async function checkReferralAdmin(tx:Tx,adminId:string,lock=false){
  if(!referralAdminEnabled()||!safeId.test(adminId))throw unavailable();
  const [admin]=await lockUsers(tx,[adminId],lock);
  if(!verifiedReferralAdmin(admin??null,await clock(tx)))throw new ReferralReviewError(403,'A currently phone-verified administrator is required.');
}
export async function referralAdminCapabilities(adminId:string){
  if(!referralAdminEnabled())return {enabled:false};
  try{await checkReferralAdmin(prisma,adminId);return {enabled:true,settlementEnabled:referralSettlementEnabled(),coinsPerInvitee:5,maxPerReferrer:3,maxContestCoins:100};}
  catch{return {enabled:false};}
}
// Narrow pilot: only 2–10 reviewed native problems, all created atomically
// with the contest. No unvalidated redirect/MCQ/external-test imports.
export function parseReferralPilotProblems(input:unknown){
  if(!Array.isArray(input)||input.length<2||input.length>10)throw new ReferralReviewError(400,'Provide 2–10 reviewed native coding problems for a referral pilot.');
  const problems=input.map(x=>{
    const title=typeof x?.title==='string'?x.title.trim():'';
    const description=typeof x?.description==='string'&&x.description.length<=24000?safeProblemHtml(x.description):'';
    const testcases=x?.testcases;
    const imageUrl=x?.imageUrl?validateAuthoredProblemImage(x.imageUrl):undefined;
    if(!title||title.length>180||!description.trim()||(x.imageUrl&&!imageUrl)||!Array.isArray(testcases)||!testcases.length||testcases.length>100||
      testcases.some((t:any)=>typeof t?.input!=='string'||typeof t?.expectedOutput!=='string'||t.input.length>64000||t.expectedOutput.length>64000||typeof t.isPublic!=='boolean'))
      throw new ReferralReviewError(400,'Review each original question, illustration and expected output before creating a pilot.');
    // Never accept caller-provided canonical IDs, external links or answer keys.
    return {title,description,platform:'DIVINECODE',imageUrl:imageUrl||undefined,testcases:testcases.map((t:any)=>({input:t.input,expectedOutput:t.expectedOutput,isPublic:t.isPublic,type:t.isPublic?'SAMPLE':'HIDDEN'}))};
  });
  if(new Set(problems.map(p=>p.title.toLowerCase())).size!==problems.length)throw new ReferralReviewError(400,'Use distinct native problem titles.');
  return problems;
}
export function validPilotCreation(contest:{id:string;type:string;status:string;startTime:Date;endTime:Date}, now:Date){
  // At least 10 minutes to edit the initial lineup and publish a clear invite,
  // at most 30 days of lead time and one day of duration to bound exposure.
  return contest.status==='SCHEDULED'&&contestPublicShareAllowed(contest)&&
    contest.startTime.getTime()>=now.getTime()+10*60_000&&
    contest.startTime.getTime()<=now.getTime()+30*86400_000&&
    contest.endTime>contest.startTime&&contest.endTime.getTime()-contest.startTime.getTime()<=86400_000;
}
export async function approveReferralAtCreation(tx:Tx,contest:{id:string;type:string;status:string;startTime:Date;endTime:Date;createdById:string|null},adminId:string,approval:unknown){
  if(!referralAdminEnabled())throw unavailable();
  if(approval!==PILOT_APPROVAL||contest.createdById!==adminId)throw new ReferralReviewError(400,'Explicit fixed-policy referral pilot approval required.');
  await checkReferralAdmin(tx,adminId,true);
  const now=await clock(tx);
  if(!validPilotCreation(contest,now))throw new ReferralReviewError(400,'Pilot requires a new public scheduled solo/mashup contest beginning in 10 minutes to 30 days.');
  // Unique enabled pilot constraint serializes creation. The V31 INSERT-only
  // transaction proof also prevents activating any pre-existing contest.
  await tx.contestReferralPilot.create({data:{contestId:contest.id,enabled:true,approvedById:adminId,approvedAt:now,deadline:contest.startTime,coinsPerInvitee:5,maxPerReferrer:3,maxContestCoins:100}});
  await tx.contestReferralCampaign.create({data:{contestId:contest.id,approvedById:adminId,approvedAt:now,startTime:contest.startTime,endTime:contest.endTime}});
}

type Candidate={claimId:string;inviteeId:string;referrerId:string;coins:number;eligible:boolean;reason:string;inviteeSubmissionIds:string[];referrerSubmissionIds:string[]};
type Claim={inviteeId:string;referrerId:string;referrerPhoneKey:string;participantId:string;referrerParticipantId:string;coins:number;qualifiedAt:Date};
type ContestWindow={id:string;status:string;type:string;startTime:Date;endTime:Date};
type Attempt={id:string;contestProblemId:string;createdAt:Date;sourceFingerprint:string};
export function meaningfulAttempts(attempts:Attempt[]):string[]{
  // Distinct problems with authenticated, nonempty coding attempts. Not a
  // correctness score. A person must actually review attempts before payout.
  // With at most 100 attempts, check pairs rather than greedily picking
  // a first attempt that could hide a valid distinct-code pair.
  for(let i=0;i<attempts.length;i++)for(let j=i+1;j<attempts.length;j++){
    const a=attempts[i],b=attempts[j];
    if(a.contestProblemId!==b.contestProblemId&&a.sourceFingerprint!==b.sourceFingerprint&&Math.abs(b.createdAt.getTime()-a.createdAt.getTime())>=60000)
      return [a.id,b.id];
  }
  return attempts.length?[attempts[0].id]:[];
}
async function evidence(tx:Tx,contest:ContestWindow,uid:string,participantId:string,lock:boolean){
  // Only server-created INTERNAL_JUDGE submissions; no external runner,
  // manual/admin or external-sync credit. JUDGE_ERROR is valid attempt
  // evidence independent of provider uptime, not proof of correctness.
  const rows=await tx.$queryRaw<Attempt[]>(Prisma.sql`
    SELECT s.id,s."contestProblemId",s."createdAt",md5(regexp_replace(s.code,'[[:space:]]','','g')) AS "sourceFingerprint"
    FROM "Submission" s JOIN "contest_problems" p ON p.id=s."contestProblemId" AND p."contestId"=s."contestId"
    WHERE s."contestId"=${contest.id} AND s."participantId"=${participantId} AND s."userId"=${uid}
      AND s.source='INTERNAL_JUDGE' AND s."teamId" IS NULL AND s."externalSubmissionId" IS NULL
      AND s."createdAt">=${contest.startTime} AND s."createdAt"<${contest.endTime}
      AND NOT p."requiresRedirect" AND NOT p."isMCQ" AND p."interviewQuestionId" IS NULL AND p.platform='DIVINECODE'
      AND s.language <> 'mcq' AND length(btrim(s.code))>=20
      AND s."manualPoints" IS NULL AND NOT s."isFlagged" AND NOT s."isPlagiarized"
      AND s.status IN ('FINISHED','FAILED') AND s.verdict NOT IN ('SECURITY_VIOLATION','PENDING','SKIPPED')
      AND NOT EXISTS (SELECT 1 FROM "SubmissionReport" r WHERE r."submissionId"=s.id AND r.status IN ('PENDING','ACTION_TAKEN'))
      AND NOT EXISTS (SELECT 1 FROM "SubmissionSimilaritySignal" z WHERE (z."submissionAId"=s.id OR z."submissionBId"=s.id) AND z."reviewStatus"<>'DISMISSED')
    ORDER BY s."createdAt",s.id LIMIT 100 ${lock?Prisma.sql`FOR UPDATE OF s FOR SHARE OF p`:Prisma.empty}`);
  return meaningfulAttempts(rows);
}
function reviewClaimId(contestId:string,inviteeId:string){
  // Admin-facing handle is campaign-specific and cannot correlate globally
  // across accounts/campaigns. Never return the actual account ID.
  const secret=process.env.BENEFIT_SECRET?.trim();
  if(!secret)throw unavailable();
  return createHmac('sha256',secret).update('contest-referral-review:v1:'+contestId+':'+inviteeId).digest('hex');
}
function candidate(contestId:string,claim:Claim,reason:string,inviteeSubmissionIds:string[]=[],referrerSubmissionIds:string[]=[]):Candidate{
  return {claimId:reviewClaimId(contestId,claim.inviteeId),inviteeId:claim.inviteeId,referrerId:claim.referrerId,coins:claim.coins,eligible:reason==='eligible',reason,inviteeSubmissionIds,referrerSubmissionIds};
}
function reviewDigest(contestId:string,candidates:Candidate[]){
  return createHash('sha256').update(JSON.stringify({contestId,candidates})).digest('hex');
}
async function review(tx:Tx,contestId:string,adminId:string,lock:boolean){
  if(!referralAdminEnabled()||!safeId.test(contestId)||!safeId.test(adminId))throw unavailable();
  await checkReferralAdmin(tx,adminId);
  const [contest]=await tx.$queryRaw<ContestWindow[]>(Prisma.sql`
    SELECT id,status::text AS status,type::text AS type,"startTime","endTime" FROM "Contest" WHERE id=${contestId}
    ${lock?Prisma.sql`FOR NO KEY UPDATE`:Prisma.empty}`);
  if(!contest)throw conflict();
  const pilot=await tx.contestReferralPilot.findUnique({where:{contestId}});
  const campaign=await tx.contestReferralCampaign.findUnique({where:{contestId}});
  if(!pilot||!campaign||pilot.approvedById!==campaign.approvedById||!pilot.approvedAt||
      pilot.approvedAt.getTime()!==campaign.approvedAt.getTime()||
      pilot.coinsPerInvitee!==5||pilot.maxPerReferrer!==3||pilot.maxContestCoins!==100)throw conflict();
  const existing=await tx.contestReferralSettlement.findUnique({where:{contestId}});
  if(existing){
    await checkReferralAdmin(tx,adminId,lock);
    return {settled:true as const,reviewDigest:existing.reviewDigest,receipt:{paidCoins:existing.paidCoins,paidClaims:existing.paidClaims,voidClaims:existing.voidClaims,approvedAt:existing.approvedAt}};
  }
  const now=await clock(tx);
  if(campaign.closedAt||contest.status!=='ENDED'||contest.endTime>now||campaign.endTime>now||!contestPublicShareAllowed(contest))throw conflict();
  // No payout without a consistent, closed original campaign window.
  const windowValid=!campaign.invalidatedAt&&campaign.startTime.getTime()===contest.startTime.getTime()&&campaign.endTime.getTime()===contest.endTime.getTime()&&pilot.deadline.getTime()===campaign.startTime.getTime()&&!pilot.enabled;
  const claims=await tx.contestReferralClaim.findMany({where:{contestId},orderBy:{inviteeId:'asc'},take:21});
  const total=claims.reduce((n,c)=>n+c.coins,0);
  const byId=new Map<string,number>(),byKey=new Map<string,number>();
  for(const c of claims){byId.set(c.referrerId,(byId.get(c.referrerId)||0)+1);byKey.set(c.referrerPhoneKey,(byKey.get(c.referrerPhoneKey)||0)+1);}
  if(claims.length>20||total>100||claims.some(c=>c.coins!==5||c.state==='SETTLED')||
      [...byId.values(),...byKey.values()].some(n=>n>3))throw conflict();
  if(await tx.contestReferralCredit.count({where:{contestId}}))throw conflict();
  const pending=claims.filter(c=>c.state==='PENDING_REVIEW');
  // Lock membership rows before account rows, in a deterministic order;
  // membership removal/void and wallet locks race safely or roll back.
  const participantIds=[...new Set(pending.flatMap(c=>[c.participantId,c.referrerParticipantId]))];
  const members=participantIds.length?await tx.$queryRaw<{id:string;userId:string|null;contestId:string;isOfficial:boolean;role:string;teamId:string|null}[]>(Prisma.sql`
    SELECT id,"userId","contestId","isOfficial",role::text AS role,"teamId" FROM "ContestParticipant"
    WHERE id IN (${Prisma.join(participantIds.sort())}) ORDER BY id ${lock?Prisma.sql`FOR SHARE`:Prisma.empty}`):[];
  const users=await lockUsers(tx,[adminId,campaign.approvedById,...pending.flatMap(c=>[c.inviteeId,c.referrerId])],lock);
  const current=await clock(tx),userMap=new Map(users.map(u=>[u.id,u]));
  if(!verifiedReferralAdmin(userMap.get(adminId)??null,current))throw new ReferralReviewError(403,'A currently phone-verified administrator is required.');
  const approverValid=verifiedReferralAdmin(userMap.get(campaign.approvedById)??null,current);
  const memberMap=new Map(members.map(m=>[m.id,m]));
  const official=(pid:string,uid:string)=>{const m=memberMap.get(pid);return m?.contestId===contestId&&m.userId===uid&&m.role==='PARTICIPANT'&&m.isOfficial&&!m.teamId;};
  const identities=await tx.benefitClaim.findMany({where:{scope:'referral-acquisition:v1',accountId:{in:pending.map(c=>c.inviteeId)}},select:{accountId:true,phoneKey:true}});
  const identityMap=new Map(identities.map(i=>[i.accountId,i.phoneKey]));
  const candidates:Candidate[]=[];
  for(const c of pending){
    if(!windowValid||!approverValid||c.qualifiedAt>=pilot.deadline){candidates.push(candidate(contestId,c,'campaign_or_cutoff_changed'));continue;}
    const invitee=userMap.get(c.inviteeId),referrer=userMap.get(c.referrerId);
    if(!verifiedReferralMember(invitee??null,current)||!verifiedReferralMember(referrer??null,current)||
      !invitee?.phone||!referrer?.phone||invitee.phone===referrer.phone||
      referralPhoneKey(invitee.phone)!==identityMap.get(c.inviteeId)||referralPhoneKey(referrer.phone)!==c.referrerPhoneKey){
      candidates.push(candidate(contestId,c,'identity_or_verification_changed'));continue;
    }
    if(!official(c.participantId,c.inviteeId)||!official(c.referrerParticipantId,c.referrerId)){
      candidates.push(candidate(contestId,c,'membership_changed'));continue;
    }
    const a=await evidence(tx,contest,c.inviteeId,c.participantId,lock),b=await evidence(tx,contest,c.referrerId,c.referrerParticipantId,lock);
    candidates.push(candidate(contestId,c,a.length===2&&b.length===2?'eligible':'insufficient_unambiguous_attendance',a,b));
  }
  return {settled:false as const,contestId,candidates,digest:reviewDigest(contestId,candidates),
    potentialCoins:candidates.filter(c=>c.eligible).reduce((n,c)=>n+c.coins,0),settlementEnabled:referralSettlementEnabled()};
}
export async function previewReferralReview(contestId:string,adminId:string){
  if(!referralAdminEnabled())throw unavailable();
  // Only reads. No review record, wallet, or settlement effect.
  const plan=await prisma.$transaction(tx=>review(tx,contestId,adminId,false),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:30000});
  if(plan.settled)return {settled:true as const,receipt:plan.receipt};
  return {...plan,candidates:plan.candidates.map(c=>({claimId:c.claimId,eligible:c.eligible,reason:c.reason,coins:c.coins,inviteeAttempts:c.inviteeSubmissionIds.length,referrerAttempts:c.referrerSubmissionIds.length}))};
}
export function validSettlementInput(input:unknown):input is {digest:string;approval:string;selectedClaimIds:string[]}{
  const x=input as any;
  return !!x&&x.approval===SETTLEMENT_APPROVAL&&typeof x.digest==='string'&&digestPattern.test(x.digest)&&
    Array.isArray(x.selectedClaimIds)&&x.selectedClaimIds.length<=20&&x.selectedClaimIds.every((id:unknown)=>typeof id==='string'&&digestPattern.test(id))&&new Set(x.selectedClaimIds).size===x.selectedClaimIds.length;
}
export async function settleReferralReview(contestId:string,adminId:string,input:unknown){
  if(!referralSettlementEnabled())throw unavailable();
  if(!validSettlementInput(input))throw new ReferralReviewError(400,'Explicit campaign review, digest and selection required.');
  return prisma.$transaction(async tx=>{
    const plan=await review(tx,contestId,adminId,true);
    if(plan.settled){
      const paid=await tx.contestReferralCredit.findMany({where:{contestId},select:{inviteeId:true},orderBy:{inviteeId:'asc'}});
      if(plan.reviewDigest!==input.digest||JSON.stringify(paid.map(c=>reviewClaimId(contestId,c.inviteeId)).sort())!==JSON.stringify([...input.selectedClaimIds].sort()))throw conflict();
      return {settled:true as const,receipt:plan.receipt};
    }
    if(plan.digest!==input.digest)throw conflict();
    const selected=new Set(input.selectedClaimIds);
    if([...selected].some(id=>!plan.candidates.some(c=>c.claimId===id&&c.eligible)))throw conflict();
    if(!referralSettlementEnabled())throw unavailable();
    const now=await clock(tx);
    let paidCoins=0,paidClaims=0,voidClaims=0;
    for(const c of plan.candidates){
      if(!selected.has(c.claimId)){
        const changed=await tx.contestReferralClaim.updateMany({where:{inviteeId:c.inviteeId,contestId,state:'PENDING_REVIEW'},data:{state:'VOID',auditReason:c.eligible?'admin_not_approved':c.reason}});
        if(changed.count!==1)throw conflict();
        voidClaims++;continue;
      }
      const changed=await tx.contestReferralClaim.updateMany({where:{inviteeId:c.inviteeId,contestId,state:'PENDING_REVIEW'},data:{state:'SETTLED',auditReason:'admin_approved_attendance'}});
      if(changed.count!==1)throw conflict();
      const activityLogId=randomUUID();
      await tx.contestReferralCredit.create({data:{inviteeId:c.inviteeId,contestId,referrerId:c.referrerId,coins:c.coins,activityLogId,inviteeSubmissionIds:c.inviteeSubmissionIds,referrerSubmissionIds:c.referrerSubmissionIds,creditedAt:now}});
      await tx.user.update({where:{id:c.referrerId},data:{coins:{increment:c.coins}}});
      await tx.activityLog.create({data:{id:activityLogId,userId:c.referrerId,eventDescription:'Reviewed contest referral reward',coinDelta:c.coins}});
      paidCoins+=c.coins;paidClaims++;
    }
    if(paidCoins>100||paidClaims>20)throw conflict();
    const receipt=await tx.contestReferralSettlement.create({data:{contestId,approvedById:adminId,approvedAt:now,reviewDigest:plan.digest,paidCoins,paidClaims,voidClaims}});
    await tx.contestReferralCampaign.update({where:{contestId},data:{closedAt:now}});
    return {settled:true as const,receipt:{paidCoins,paidClaims,voidClaims,approvedAt:receipt.approvedAt}};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:30000});
}
// Participant can withdraw their own pending attribution; no credit or
// negative reversal, no change to registration, no capacity recycling.
export async function withdrawReferral(contestId:string,inviteeId:string){
  if(!referralPilotEnabled()||!safeId.test(contestId)||!safeId.test(inviteeId))throw unavailable();
  return prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "Contest" WHERE id=${contestId} FOR NO KEY UPDATE`;
    const changed=await tx.contestReferralClaim.updateMany({where:{contestId,inviteeId,state:'PENDING_REVIEW'},data:{state:'VOID',auditReason:'invitee_withdrew'}});
    return {withdrawn:changed.count===1};
  });
}

export async function ownReferralClaim(contestId:string,inviteeId:string){
  if(!referralPilotEnabled()||!safeId.test(contestId)||!safeId.test(inviteeId))return null;
  const c=await prisma.contestReferralClaim.findUnique({where:{inviteeId},select:{contestId:true,state:true}});
  return c?.contestId===contestId?{state:c.state}:null;
}
