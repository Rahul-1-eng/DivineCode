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
