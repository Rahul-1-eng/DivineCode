jest.mock('../../prisma/client',()=>({prisma:{$transaction:jest.fn()}}));
import {prisma} from '../../prisma/client';
import {PILOT_APPROVAL,SETTLEMENT_APPROVAL,verifiedReferralAdmin,validPilotCreation,parseReferralPilotProblems,meaningfulAttempts,validSettlementInput,referralAdminEnabled,referralSettlementEnabled,approveReferralAtCreation,previewReferralReview,settleReferralReview,referralAdminCapabilities} from './contestReferralReview';
const flags=['CONTEST_REFERRALS_PILOT_ENABLED','CONTEST_REFERRALS_ADMIN_ENABLED','CONTEST_REFERRALS_SETTLEMENT_ENABLED','BENEFIT_SECRET'];
const previous=Object.fromEntries(flags.map(f=>[f,process.env[f]]));
function enable(){for(const f of flags)process.env[f]=f==='BENEFIT_SECRET'?'fixture-only':'true';}
afterEach(()=>{for(const f of flags){if(previous[f]===undefined)delete process.env[f];else process.env[f]=previous[f];}jest.clearAllMocks();});
const now=new Date('2027-01-01T00:00:00Z');
const startTime=new Date(now.getTime()+3600000),endTime=new Date(now.getTime()+7200000);
const contest={id:'c1',type:'SOLO',status:'SCHEDULED',startTime,endTime,createdById:'admin'};
const admin={id:'admin',email:'fixture@example.invalid',role:'ADMIN',phone:'9000000011',phoneVerified:true,smsVerifiedAt:now,bannedUntil:null};
test('verified admin and bounded new public contest only',()=>{
 expect(verifiedReferralAdmin(admin,now)).toBe(true);
 for(const u of [{...admin,role:'USER'},{...admin,phoneVerified:false},{...admin,smsVerifiedAt:null},{...admin,email:'a@guest.invalid'},{...admin,bannedUntil:startTime}])expect(verifiedReferralAdmin(u,now)).toBe(false);
 expect(validPilotCreation(contest,now)).toBe(true);
 for(const c of [{...contest,type:'GROUP'},{...contest,status:'RUNNING'},{...contest,startTime:now},{...contest,endTime:new Date(startTime.getTime()+86400001)}])expect(validPilotCreation(c,now)).toBe(false);
});
test('disabled flags prevent any admin operations, no wallet/DB access',async()=>{
 for(const f of flags)delete process.env[f];
 expect(referralAdminEnabled()).toBe(false);expect(referralSettlementEnabled()).toBe(false);
 await expect(referralAdminCapabilities('admin')).resolves.toEqual({enabled:false});
 await expect(approveReferralAtCreation({} as any,contest,'admin',PILOT_APPROVAL)).rejects.toThrow('unavailable');
 await expect(settleReferralReview('c1','admin',{})).rejects.toThrow('unavailable');
 await expect(previewReferralReview('c1','admin')).rejects.toThrow('unavailable');
 expect(prisma.$transaction).not.toHaveBeenCalled();
 enable();delete process.env.CONTEST_REFERRALS_SETTLEMENT_ENABLED;
 expect(referralAdminEnabled()).toBe(true);expect(referralSettlementEnabled()).toBe(false);
 await expect(settleReferralReview('c1','admin',{})).rejects.toThrow('unavailable');
 expect(prisma.$transaction).not.toHaveBeenCalled();
});
test('activation rechecks real DB role and approval, creates fixed pilot and campaign only',async()=>{
 enable();
 const tx={$queryRaw:jest.fn().mockResolvedValueOnce([admin]).mockResolvedValueOnce([{now}]).mockResolvedValueOnce([{now}]),contestReferralPilot:{create:jest.fn()},contestReferralCampaign:{create:jest.fn()}};
 await expect(approveReferralAtCreation(tx as any,contest,'admin','true')).rejects.toThrow('Explicit');
 expect(tx.$queryRaw).not.toHaveBeenCalled();
 await approveReferralAtCreation(tx as any,contest,'admin',PILOT_APPROVAL);
 expect(tx.contestReferralPilot.create).toHaveBeenCalledWith({data:expect.objectContaining({coinsPerInvitee:5,maxPerReferrer:3,maxContestCoins:100,enabled:true,approvedById:'admin'})});
 expect(tx.contestReferralCampaign.create).toHaveBeenCalledWith({data:expect.objectContaining({startTime,endTime,approvedAt:now,approvedById:'admin'})});
 const unauthorized={...tx,$queryRaw:jest.fn().mockResolvedValueOnce([{...admin,role:'USER'}]).mockResolvedValueOnce([{now}])};
 await expect(approveReferralAtCreation(unauthorized as any,contest,'admin',PILOT_APPROVAL)).rejects.toThrow('phone-verified administrator');
 expect(tx.contestReferralPilot.create).toHaveBeenCalledTimes(1);
});
test('native problems only, reviewed bounded cases, never external URL or canonical override',()=>{
 const p={title:'A',description:'A readable question.',testcases:[{input:'1',expectedOutput:'2',isPublic:true}],url:'https://invalid.example',problemId:'foreign'};
 const q={...p,title:'B'};
 expect(parseReferralPilotProblems([p,q])).toEqual([expect.objectContaining({title:'A',platform:'DIVINECODE'}),expect.objectContaining({title:'B',platform:'DIVINECODE'})]);
 expect(parseReferralPilotProblems([p,q])[0]).not.toHaveProperty('url');expect(parseReferralPilotProblems([p,q])[0]).not.toHaveProperty('problemId');
 for(const bad of [[p],[p,p],[p,{...q,testcases:[]}],[p,{...q,testcases:[{input:'1',expectedOutput:'2'}]}]])expect(()=>parseReferralPilotProblems(bad)).toThrow();
});
test('attendance requires distinct problems and approval uses bounded unique selection',()=>{
 expect(meaningfulAttempts([{id:'a',contestProblemId:'p1',createdAt:now,sourceFingerprint:'a'},{id:'b',contestProblemId:'p1',createdAt:new Date(now.getTime()+60000),sourceFingerprint:'b'},{id:'c',contestProblemId:'p2',createdAt:new Date(now.getTime()+120000),sourceFingerprint:'c'}])).toEqual(['a','c']);
 expect(meaningfulAttempts([])).toEqual([]);
 const valid={approval:SETTLEMENT_APPROVAL,digest:'a'.repeat(64),selectedClaimIds:['b'.repeat(64)]};
 expect(validSettlementInput(valid)).toBe(true);
 for(const x of [{...valid,approval:true},{...valid,digest:'bad'},{...valid,selectedClaimIds:['b'.repeat(64),'b'.repeat(64)]},{...valid,selectedClaimIds:['/bad']}])expect(validSettlementInput(x)).toBe(false);
});
