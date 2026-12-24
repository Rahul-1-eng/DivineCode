jest.mock('../../prisma/client',()=>({prisma:{}}));
import {REFERRAL_CONSENT, referralTokenHash, referralOpen, referralBudgetAllows, verifiedReferralMember, reserveReferral, lockReferralRegistration} from './contestReferral';
const now=new Date('2027-01-01T00:00:00.000Z');
const deadline=new Date(now.getTime()+60000),endTime=new Date(now.getTime()+120000);
const pilot={contestId:'contest_fixture',enabled:true,adminApproved:true,approvedById:'admin',approvedAt:now,status:'SCHEDULED',type:'SOLO',deadline,startTime:deadline,endTime,coinsPerInvitee:5,maxPerReferrer:3,maxContestCoins:100};
const account={id:'invitee',email:'invitee@example.invalid',role:'USER',phone:'9000000001',phoneVerified:true,smsVerifiedAt:now,bannedUntil:null};
const token='a'.repeat(32);
const oldFlag=process.env.CONTEST_REFERRALS_PILOT_ENABLED,oldSecret=process.env.BENEFIT_SECRET;
function restore(name:string,v:string|undefined){if(v===undefined)delete process.env[name];else process.env[name]=v;}
afterEach(()=>{restore('CONTEST_REFERRALS_PILOT_ENABLED',oldFlag);restore('BENEFIT_SECRET',oldSecret);});
function enable(){process.env.CONTEST_REFERRALS_PILOT_ENABLED='true';process.env.BENEFIT_SECRET='synthetic-fixture-only';}
test('strict official public pilot cutoff, role, caps and verification',()=>{
 expect(referralOpen(pilot,now)).toBe(true);
 expect(referralOpen(pilot,new Date(deadline.getTime()-1))).toBe(true);
 expect(referralOpen(pilot,deadline)).toBe(false);
 expect(referralOpen({...pilot,startTime:now},now)).toBe(false);
 for(const p of [{...pilot,enabled:false},{...pilot,adminApproved:false},{...pilot,type:'GROUP'},{...pilot,status:'RUNNING'},{...pilot,coinsPerInvitee:10},{...pilot,maxPerReferrer:4},{...pilot,maxContestCoins:101}])
   expect(referralOpen(p,now)).toBe(false);
 expect(referralBudgetAllows(pilot,2,95)).toBe(true);
 expect(referralBudgetAllows(pilot,3,0)).toBe(false);
 expect(referralBudgetAllows(pilot,0,96)).toBe(false);
 expect(verifiedReferralMember(account,now)).toBe(true);
 for(const a of [{...account,email:'guest@guest.invalid'},{...account,phoneVerified:false},{...account,phone:null},{...account,smsVerifiedAt:null},{...account,role:'ADMIN'},{...account,bannedUntil:deadline},{...account,phone:'+919000000001'}])
   expect(verifiedReferralMember(a,now)).toBe(false);
 expect(referralTokenHash(token)).toMatch(/^[a-f0-9]{64}$/);
 expect(referralTokenHash('contest-code')).toBeNull();
});
test('disabled default or missing stable benefit secret performs no referral queries',async()=>{
 const tx={$queryRaw:jest.fn(),$executeRaw:jest.fn()};
 delete process.env.CONTEST_REFERRALS_PILOT_ENABLED;
 await lockReferralRegistration(tx as any,pilot.contestId);
 await expect(reserveReferral(tx as any,pilot.contestId,'invitee','p',token,REFERRAL_CONSENT)).resolves.toBe(false);
 process.env.CONTEST_REFERRALS_PILOT_ENABLED='true';delete process.env.BENEFIT_SECRET;
 await expect(reserveReferral(tx as any,pilot.contestId,'invitee','p',token,REFERRAL_CONSENT)).resolves.toBe(false);
 expect(tx.$queryRaw).not.toHaveBeenCalled();expect(tx.$executeRaw).not.toHaveBeenCalled();
});
test('no consent, invalid token, self-referral or prior registration cannot reserve',async()=>{
 enable();
 const tx={$queryRaw:jest.fn(),$executeRaw:jest.fn(),user:{findUnique:jest.fn().mockResolvedValue(account)}};
 await expect(reserveReferral(tx as any,pilot.contestId,'invitee','p',token,false)).resolves.toBe(false);
 await expect(reserveReferral(tx as any,pilot.contestId,'invitee','p','invalid',REFERRAL_CONSENT)).resolves.toBe(false);
 expect(tx.$queryRaw).not.toHaveBeenCalled();
 tx.$queryRaw.mockResolvedValueOnce([pilot]).mockResolvedValueOnce([{now}]).mockResolvedValueOnce([{id:'p',role:'PARTICIPANT',isOfficial:true,teamId:null}]).mockResolvedValueOnce([{firstParticipantId:'prior',firstRegisteredAt:now}]);
 await expect(reserveReferral(tx as any,pilot.contestId,'invitee','p',token,REFERRAL_CONSENT)).resolves.toBe(false);
 tx.$queryRaw.mockResolvedValueOnce([pilot]).mockResolvedValueOnce([{now}]).mockResolvedValueOnce([{id:'p',role:'PARTICIPANT',isOfficial:true,teamId:null}]).mockResolvedValueOnce([{firstParticipantId:'p',firstRegisteredAt:now}]).mockResolvedValueOnce([{referrerId:'invitee'}]);
 await expect(reserveReferral(tx as any,pilot.contestId,'invitee','p',token,REFERRAL_CONSENT)).resolves.toBe(false);
 expect(tx.$executeRaw).not.toHaveBeenCalled();
});
test('reserve only pending claim with hashed token and DB final cutoff',async()=>{
 enable();
 const referrer={...account,id:'referrer',phone:'9000000002'};
 const query=jest.fn().mockResolvedValueOnce([pilot]).mockResolvedValueOnce([{now}])
   .mockResolvedValueOnce([{id:'p',role:'PARTICIPANT',isOfficial:true,teamId:null}])
   .mockResolvedValueOnce([{firstParticipantId:'p',firstRegisteredAt:now}]).mockResolvedValueOnce([{referrerId:'referrer'}])
   .mockResolvedValueOnce([{id:'other-p',role:'PARTICIPANT',isOfficial:true,teamId:null}])
   .mockResolvedValueOnce([account,referrer]).mockResolvedValueOnce([{now}])
   .mockResolvedValueOnce([{referrerClaims:0,contestCoins:0}]);
 const execute=jest.fn().mockResolvedValue(1);
 const tx={$queryRaw:query,$executeRaw:execute,user:{findUnique:jest.fn().mockResolvedValueOnce(account).mockResolvedValueOnce(referrer)}};
 await expect(reserveReferral(tx as any,pilot.contestId,'invitee','p',token,REFERRAL_CONSENT)).resolves.toBe(true);
 expect(execute).toHaveBeenCalledTimes(1);
 const [sql,...params]=execute.mock.calls[0];
 expect(sql.join(' ')).toContain('clock_timestamp()');
 expect(sql.join(' ')).toContain('ON CONFLICT');
 expect(sql.join(' ')).not.toContain('UPDATE "User"');
 expect(params).not.toContain(token);
 expect(params).not.toContain(account.phone);
 expect(params).not.toContain(referrer.phone);
 expect(params).toContain(referralTokenHash(token));
});
