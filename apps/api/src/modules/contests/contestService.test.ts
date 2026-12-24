jest.mock('../standings/standingService',()=>({recomputeContestStandings:jest.fn(async()=>null)}));
jest.mock('../external-sync/problemScraper',()=>({scrapeProblemFromUrl:jest.fn()}));
jest.mock('../../queues/redis', () => ({ getSharedRedisConnection: jest.fn(() => ({})) }));
jest.mock('../../prisma/client', () => ({ prisma: {} }));
import { resolveAuditActorId } from './contestService';

describe('resolveAuditActorId', () => {
  it('returns null when the actor does not exist', async () => {
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue(null)
      }
    };

    await expect(resolveAuditActorId(tx as any, 'missing-user')).resolves.toBeNull();
  });

  it('returns the actor id when the user exists', async () => {
    const tx = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ id: 'user-1' })
      }
    };

    await expect(resolveAuditActorId(tx as any, 'user-1')).resolves.toBe('user-1');
  });
});

import {assertNoReferencedCaseOverride,createContestV2,addContestProblemV2,replaceContestProblemV2} from './contestService';
test('referenced problem cases are rejected before any database writes; custom cases stay available',async()=>{
 const cases=[{input:'1',expectedOutput:'1',isPublic:false}];
 const referenced={problemId:'canonical',testcases:cases,title:'Fixture'} as any;
 expect(()=>assertNoReferencedCaseOverride(referenced)).toThrow(/cannot be overridden/);
 expect(()=>assertNoReferencedCaseOverride({id:'canonical',testcases:cases} as any)).toThrow(/cannot be overridden/);
 expect(()=>assertNoReferencedCaseOverride({title:'original',testcases:cases} as any)).not.toThrow();
 expect(()=>assertNoReferencedCaseOverride({problemId:'canonical',testcases:[]} as any)).not.toThrow();
 await expect(createContestV2({title:'Fixture',problems:[referenced]} as any)).rejects.toThrow(/cannot be overridden/);
 await expect(addContestProblemV2('contest',referenced,'owner')).rejects.toThrow(/cannot be overridden/);
 await expect(replaceContestProblemV2('contest','cp',referenced,'owner')).rejects.toThrow(/cannot be overridden/);
});


import {prisma} from '../../prisma/client';
import {scrapeProblemFromUrl} from '../external-sync/problemScraper';
test('legacy URL AI flag imports only public examples onto contest-local row, never writes canonical tests',async()=>{
 const sample={input:'1',expectedOutput:'2',isPublic:true};
 const hidden={input:'secret',expectedOutput:'3',isHidden:true,isPublic:false};
 (scrapeProblemFromUrl as jest.Mock).mockResolvedValue({success:true,requiresRedirect:false,title:'External fixture',platform:'CODEFORCES',descriptionHtml:'A sufficiently long statement fixture.',testcases:[sample,hidden]});
 const create=jest.fn(async({data}:any)=>({...data,id:'cp'}));
 const forbiddenCanonicalWrite=jest.fn();
 const db=prisma as any;
 db.contest={findUnique:jest.fn().mockResolvedValueOnce({id:'contest',problems:[],participants:[]}).mockResolvedValue(null)};
 db.$transaction=jest.fn(async(cb)=>cb({contestProblem:{create},testcase:{createMany:forbiddenCanonicalWrite}}));
 await addContestProblemV2('contest',{url:'https://codeforces.com/problemset/problem/100/A',generateAiTests:true} as any,'owner');
 expect(create).toHaveBeenCalledWith({data:expect.objectContaining({customTestCases:[{...sample,type:'SAMPLE'}],requiresRedirect:true,problemId:null})});
 expect(forbiddenCanonicalWrite).not.toHaveBeenCalled();
});


test('actual catalog projection and viewer sanitizer preserve explicit public share permission and denial',async()=>{
 const {listContestsV2}=require('./contestService');
 const {sanitizeContestForViewer}=require('./contestRules');
 const db=prisma as any;
 const base={id:'public-round',title:'Public round',status:'SCHEDULED',type:'SOLO',startTime:new Date('2099-01-01'),durationMinutes:60,participants:[],problems:[]};
 db.contest={findMany:jest.fn().mockResolvedValue([
   base,{...base,id:'draft',status:'DRAFT'},{...base,id:'group',type:'GROUP'},
   {...base,id:'private',isPrivate:true},{...base,id:'invite',inviteOnly:true}
 ])};
 db.contestCover={findMany:jest.fn().mockResolvedValue([])};
 const rows=await listContestsV2();
 expect(rows.map((row:any)=>[row.id,row.publicShare])).toEqual([['public-round',true],['draft',false],['group',false],['private',false],['invite',false]]);
 // The actual GET /contests route sanitizes the list projection. It must
 // not re-enable a false marker after internal visibility fields were dropped.
 expect(rows.map((row:any)=>[row.id,sanitizeContestForViewer(row,{}).publicShare])).toEqual([['public-round',true],['draft',false],['group',false],['private',false],['invite',false]]);
});

import {assertCanonicalReferenceAllowed} from './contestService';
test('private and draft canonical problems may only be attached by their exact author, before any contest write',async()=>{
 const db=prisma as any,findUnique=jest.fn();
 db.problem={findUnique};const transaction=jest.fn();db.$transaction=transaction;
 const input={problemId:'private-problem',title:'Canonical fixture'} as any;
 await expect(assertCanonicalReferenceAllowed(db,{externalId:'100A',url:'https://codeforces.com/problemset/problem/100/A'},'outsider')).resolves.toBeUndefined();
 await expect(assertCanonicalReferenceAllowed(db,{title:'Inline custom',description:'Original',testcases:[]},'author')).resolves.toBeUndefined();
 expect(findUnique).not.toHaveBeenCalled();
 for(const target of [{visibility:'PRIVATE',authorId:'author'},{visibility:'DRAFT',authorId:'author'},{visibility:'PRIVATE',authorId:null},null,{visibility:'ARCHIVED',authorId:'outsider'}]){
  findUnique.mockResolvedValue(target);
  await expect(createContestV2({title:'Fixture',problems:[input],ownerUserId:'outsider'} as any)).rejects.toThrow(/not available/);
  await expect(addContestProblemV2('contest',input,'outsider')).rejects.toThrow(/not available/);
  await expect(replaceContestProblemV2('contest','cp',input,'outsider')).rejects.toThrow(/not available/);
 }
 expect(transaction).not.toHaveBeenCalled();
 findUnique.mockResolvedValue({visibility:'DRAFT',authorId:'author'});
 await expect(assertCanonicalReferenceAllowed(db,input,'author')).resolves.toBeUndefined();
 findUnique.mockResolvedValue({visibility:'PUBLIC',authorId:'other'});
 await expect(assertCanonicalReferenceAllowed(db,input,'outsider')).resolves.toBeUndefined();
 findUnique.mockResolvedValue({visibility:'PRIVATE',authorId:'author'});
 const create=jest.fn(async({data}:any)=>({...data,id:'cp'}));
 db.contest={findUnique:jest.fn().mockResolvedValueOnce({id:'contest',problems:[],participants:[]}).mockResolvedValue(null)};
 db.$transaction=jest.fn(async(cb)=>cb({problem:{findUnique},contestProblem:{create}}));
 await addContestProblemV2('contest',input,'author');
 expect(create).toHaveBeenCalledWith({data:expect.objectContaining({problemId:'private-problem',addedById:'author'})});
});
