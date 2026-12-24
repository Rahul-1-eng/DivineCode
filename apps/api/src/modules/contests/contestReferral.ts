import {createHash,createHmac,randomBytes} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {prisma} from '../../prisma/client';
import {contestPublicShareAllowed} from './publicDiscovery';
import {normalizePhone} from '../sms/otpService';

export const REFERRAL_CONSENT = 'contest-referral-v1';
// A stable existing benefit-HMAC secret is required; never silently fall
// back to rotating signing credentials for a lifetime acquisition guard.
export const referralPilotEnabled = () => process.env.CONTEST_REFERRALS_PILOT_ENABLED === 'true' && !!process.env.BENEFIT_SECRET?.trim();
// Referral-only scope and HMAC domain; never reuse or mutate another
// benefit's fingerprint. Return null rather than use a weak/fallback key.
export function referralPhoneKey(phone:string):string|null{
  const secret=process.env.BENEFIT_SECRET?.trim();
  return secret&&normalizePhone(phone)===phone
    ?createHmac('sha256',secret).update('contest-referral-phone:v1:'+phone).digest('hex'):null;
}
const tokenPattern = /^[A-Za-z0-9_-]{32}$/;
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
export function referralTokenHash(token: unknown): string | null {
  return typeof token === 'string' && tokenPattern.test(token) ? createHash('sha256').update(token).digest('hex') : null;
}
export function verifiedReferralMember(user: {id?:string;email?:string;role?:string;phone?:string|null;phoneVerified?:boolean;smsVerifiedAt?:Date|null;bannedUntil?:Date|null}|null, now: Date): boolean {
  return !!user?.id && user.role === 'USER' && typeof user.email === 'string' &&
    !user.email.toLowerCase().endsWith('@guest.invalid') && !!user.phone && normalizePhone(user.phone)===user.phone && user.phoneVerified === true &&
    !!user.smsVerifiedAt && user.smsVerifiedAt <= now && (!user.bannedUntil || user.bannedUntil <= now);
}

type Pilot = {contestId:string;status:string;type:string;startTime:Date;endTime:Date;deadline:Date;enabled:boolean;approvedById:string|null;approvedAt:Date|null;adminApproved:boolean;coinsPerInvitee:number;maxPerReferrer:number;maxContestCoins:number};
export function referralOpen(p: Pilot | undefined, now: Date): p is Pilot {
  return !!p && idPattern.test(p.contestId) && p.enabled === true && p.adminApproved === true &&
    !!p.approvedById && !!p.approvedAt && p.approvedAt <= now &&
    p.status === 'SCHEDULED' && contestPublicShareAllowed({...p,id:p.contestId}) &&
    now < p.deadline && now < p.startTime && p.startTime < p.endTime &&
    Number.isInteger(p.coinsPerInvitee) && p.coinsPerInvitee>=1 && p.coinsPerInvitee<=5 &&
    Number.isInteger(p.maxPerReferrer) && p.maxPerReferrer>=1 && p.maxPerReferrer<=3 &&
    Number.isInteger(p.maxContestCoins) && p.maxContestCoins>=1 && p.maxContestCoins<=100;
}
export function referralBudgetAllows(p: Pilot, referrerClaims:number, contestCoins:number): boolean {
  return referrerClaims < p.maxPerReferrer && contestCoins + p.coinsPerInvitee <= p.maxContestCoins;
}
type Tx = Prisma.TransactionClient;

async function getPilot(tx: Tx, contestId: string, lock: boolean): Promise<Pilot | undefined> {
  if (!referralPilotEnabled() || !idPattern.test(contestId)) return undefined;
  // Lock contest and pilot before checking the budget/cutoff. All issuances
  // and reservations use the same order; the PK is a durable per-invitee lock.
  const rows = await tx.$queryRaw<Pilot[]>(Prisma.sql`
    SELECT p.*, c.status::text AS status,c.type::text AS type,c."startTime",c."endTime",
      EXISTS(SELECT 1 FROM "User" u WHERE u.id=p."approvedById" AND u.role='ADMIN' AND (u."bannedUntil" IS NULL OR u."bannedUntil" <= clock_timestamp() AT TIME ZONE 'UTC')) AS "adminApproved"
    FROM "ContestReferralPilot" p JOIN "Contest" c ON c.id=p."contestId"
    WHERE p."contestId"=${contestId} ${lock ? Prisma.sql`FOR NO KEY UPDATE OF c,p` : Prisma.empty}`);
  return rows[0];
}
export async function lockReferralRegistration(tx:Tx,contestId:string) {
  if(referralPilotEnabled())await getPilot(tx,contestId,true);
}
async function dbNow(tx: Tx): Promise<Date> {
  const [row] = await tx.$queryRaw<{now: Date}[]>`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS now`;
  return row.now;
}
async function user(tx:Tx,id:string) {
  return tx.user.findUnique({where:{id},select:{id:true,email:true,role:true,phone:true,phoneVerified:true,smsVerifiedAt:true,bannedUntil:true}});
}
async function official(tx:Tx,contestId:string,userId:string,lock=false) {
  const [p]=await tx.$queryRaw<{id:string;isOfficial:boolean;role:string;teamId:string|null}[]>(Prisma.sql`SELECT id,"isOfficial",role::text AS role,"teamId" FROM "ContestParticipant" WHERE "contestId"=${contestId} AND "userId"=${userId} ${lock ? Prisma.sql`FOR SHARE` : Prisma.empty}`);
  return p?.isOfficial && p.role==='PARTICIPANT' && !p.teamId ? p : null;
}

export async function referralStatus(contestId:string,userId:string) {
  if(!referralPilotEnabled())return {enabled:false as const};
  return prisma.$transaction(async(tx)=>{
    const p=await getPilot(tx,contestId,false);
    const now=await dbNow(tx);
    if(!referralOpen(p,now)||!verifiedReferralMember(await user(tx,userId),now))return {enabled:false as const};
    const canGenerate=!!await official(tx,contestId,userId);
    const [own]=await tx.$queryRaw<{count:number;coins:number}[]>`
      SELECT count(*)::int AS count,coalesce(sum(coins) FILTER (WHERE state='PENDING_REVIEW'),0)::int AS coins
      FROM "ContestReferralClaim" WHERE "contestId"=${contestId} AND "referrerId"=${userId}`;
    return {enabled:true as const,canGenerate,coinsPerInvitee:p.coinsPerInvitee,maxPerReferrer:p.maxPerReferrer,
      deadline:new Date(Math.min(p.deadline.getTime(),p.startTime.getTime())).toISOString(),ownPendingCoins:own.coins,ownClaims:own.count};
  });
}
export async function issueReferralLink(contestId:string,userId:string) {
  if(!referralPilotEnabled())return null;
  return prisma.$transaction(async(tx)=>{
    const p=await getPilot(tx,contestId,true),now=await dbNow(tx);
    if(!referralOpen(p,now)||!verifiedReferralMember(await user(tx,userId),now)||!await official(tx,contestId,userId))return null;
    const [codes]=await tx.$queryRaw<{count:number}[]>`SELECT count(*)::int AS count FROM "ContestReferralCode" WHERE "contestId"=${contestId} AND "referrerId"=${userId}`;
    if(codes.count>=3)return null;
    const token=randomBytes(24).toString('base64url'),hash=referralTokenHash(token)!;
    if(!referralOpen(p,await dbNow(tx)))return null;
    const inserted=await tx.$executeRaw`INSERT INTO "ContestReferralCode" ("tokenHash","contestId","referrerId")
      SELECT ${hash},${contestId},${userId} WHERE (clock_timestamp() AT TIME ZONE 'UTC') < ${p.deadline} AND (clock_timestamp() AT TIME ZONE 'UTC') < ${p.startTime}`;
    if(inserted!==1)return null;
    // Fragment avoids server/referrer URLs carrying the token. Raw token is
    // only returned at issuance; never stored or logged by this feature.
    return {path:'/contests/'+encodeURIComponent(contestId)+'#ref='+token,deadline:new Date(Math.min(p.deadline.getTime(),p.startTime.getTime())).toISOString()};
  });
}

// Optional referral qualification inside the existing registration transaction.
// A declined, exhausted, invalid, expired or already-attributed referral still
// permits normal registration. This release has no payment/settlement path.
export async function reserveReferral(tx:Tx,contestId:string,inviteeId:string,participantId:string,token:unknown,consent:unknown): Promise<boolean> {
  const hash=referralTokenHash(token);
  if(!referralPilotEnabled()||!hash||consent!==REFERRAL_CONSENT)return false;
  const p=await getPilot(tx,contestId,true),now=await dbNow(tx);
  if(!referralOpen(p,now)||!verifiedReferralMember(await user(tx,inviteeId),now))return false;
  const joined=await official(tx,contestId,inviteeId,true);
  if(!joined||joined.id!==participantId)return false;
  const [first]=await tx.$queryRaw<{firstParticipantId:string;firstRegisteredAt:Date}[]>`
    SELECT "firstParticipantId","firstRegisteredAt" FROM "ContestReferralRegistration"
    WHERE "contestId"=${contestId} AND "userId"=${inviteeId}`;
  if(!first||first.firstParticipantId!==participantId||first.firstRegisteredAt>=p.deadline||first.firstRegisteredAt>=p.startTime)return false;
  const [code]=await tx.$queryRaw<{referrerId:string}[]>`SELECT "referrerId" FROM "ContestReferralCode" WHERE "tokenHash"=${hash} AND "contestId"=${contestId}`;
  if(!code||code.referrerId===inviteeId||!verifiedReferralMember(await user(tx,code.referrerId),now))return false;
  const referrer=await official(tx,contestId,code.referrerId,true);
  if(!referrer)return false;
  const users=await tx.$queryRaw<{id:string;email:string;role:string;phone:string|null;phoneVerified:boolean;smsVerifiedAt:Date|null;bannedUntil:Date|null}[]>`
    SELECT id,email,role::text AS role,phone,"phoneVerified","smsVerifiedAt","bannedUntil" FROM "User"
    WHERE id IN (${inviteeId},${code.referrerId}) ORDER BY id FOR SHARE`;
  const qualifiedAt=await dbNow(tx);
  if(!referralOpen(p,qualifiedAt)||users.length!==2||!users.every(u=>verifiedReferralMember(u,qualifiedAt)))return false;
  const inviteePhone=users.find(u=>u.id===inviteeId)?.phone,referrerPhone=users.find(u=>u.id===code.referrerId)?.phone;
  if(!inviteePhone||!referrerPhone||inviteePhone===referrerPhone)return false;
  const inviteeKey=referralPhoneKey(inviteePhone),referrerKey=referralPhoneKey(referrerPhone);
  if(!inviteeKey||!referrerKey)return false;
  const [totals]=await tx.$queryRaw<{referrerClaims:number;contestCoins:number}[]>`
    SELECT count(*) FILTER (WHERE "referrerId"=${code.referrerId} OR "referrerPhoneKey"=${referrerKey})::int AS "referrerClaims",coalesce(sum(coins),0)::int AS "contestCoins"
    FROM "ContestReferralClaim" WHERE "contestId"=${contestId}`;
  if(!referralBudgetAllows(p,totals.referrerClaims,totals.contestCoins))return false;
  // Lifetime acquisition uses the existing pseudonymous BenefitClaim ledger
  // to prevent a recycled verified phone from receiving a second reward.
  // Both rows are inserted together, or neither; the database cutoff is
  // checked at the exact statement, not a stale transaction-start timestamp.
  const inserted=await tx.$executeRaw`
    WITH instant AS MATERIALIZED (SELECT clock_timestamp() AT TIME ZONE 'UTC' AS now), identity AS (
      INSERT INTO "BenefitClaim" (scope,"phoneKey","accountId")
      SELECT 'referral-acquisition:v1',${inviteeKey},${inviteeId} FROM instant
      WHERE instant.now < ${p.deadline} AND instant.now < ${p.startTime}
        AND NOT EXISTS (SELECT 1 FROM "ContestReferralClaim" WHERE "inviteeId"=${inviteeId})
      ON CONFLICT DO NOTHING RETURNING "accountId"
    )
    INSERT INTO "ContestReferralClaim" ("inviteeId","contestId","referrerId","referrerPhoneKey","participantId","referrerParticipantId","tokenHash","coins","consentVersion","qualifiedAt")
    SELECT identity."accountId",${contestId},${code.referrerId},${referrerKey},${participantId},${referrer.id},${hash},${p.coinsPerInvitee},${REFERRAL_CONSENT},instant.now FROM instant CROSS JOIN identity
    ON CONFLICT ("inviteeId") DO NOTHING`;
  return inserted===1;
}
