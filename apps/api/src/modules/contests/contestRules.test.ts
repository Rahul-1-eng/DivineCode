jest.mock('../../prisma/client', () => ({
  prisma: { user: { findUnique: jest.fn(), upsert: jest.fn() } }
}));

import { prisma } from '../../prisma/client';
import { resolvedViewerFromRequest } from './contestRules';

describe('request account resolution', () => {
  beforeEach(() => jest.clearAllMocks());

  it('uses the account supplied by authentication without another read or upsert', async () => {
    const viewer = await resolvedViewerFromRequest({
      user: { id: 'verified', email: 'Member@example.test', name: 'Member' },
      headers: { 'x-user-id': 'someone-else' }
    }, true);
    expect(viewer).toEqual({ userId: 'verified', email: 'member@example.test', name: 'Member' });
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.user.upsert).not.toHaveBeenCalled();
  });

  it('ignores client-supplied identities even when account creation is allowed', async () => {
    const viewer = await resolvedViewerFromRequest({
      headers: { 'x-user-id': 'other', 'x-user-email': 'other@example.test' },
      body: { user: { id: 'other', email: 'other@example.test' } }
    }, true);
    expect(viewer.userId).toBeUndefined();
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.user.upsert).not.toHaveBeenCalled();
  });

  it('resolves an email-only identity without loading the account record', async () => {
    (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({ id: 'member' });
    const viewer = await resolvedViewerFromRequest({ user: { email: 'Member@example.test' } });
    expect(viewer.userId).toBe('member');
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'member@example.test' }, select: { id: true }
    });
  });
});

test('preserves unrated eligibility and derives stored problem rating only when metadata visible',()=>{
 const {sanitizeContestForViewer}=require('./contestRules');
 const now=new Date('2026-12-23T00:00:00Z');
 const contest={id:'demo',isRated:false,status:'RUNNING',createdById:'owner',startTime:new Date('2026-12-22T23:30:00Z'),endTime:new Date('2026-12-23T01:00:00Z'),hideProblemMetaDuringContest:true,participants:[],problems:[{id:'a',problem:{rating:1400,tags:['dp']}},{id:'b',problem:{rating:1600,tags:['graphs']}}]};
 const hidden=sanitizeContestForViewer(contest,{userId:'candidate'},now);expect(hidden.isRated).toBe(false);expect(hidden.difficultyEvidence.state).toBe('hidden');expect(hidden.problems[0].rating).toBeNull();expect(hidden.problems[0].problem).toMatchObject({rating:null,difficultyRating:null,difficultyLabel:null,tags:[]});
 const owner=sanitizeContestForViewer(contest,{userId:'owner'},now);expect(owner.isRated).toBe(false);expect(owner.problems[0].rating).toBe(1400);expect(owner.difficultyEvidence).toMatchObject({state:'estimated',median:1500,known:2,total:2});
});

test('contest owner sees local cases but only canonical hidden cases for their own authored library problem',()=>{
 const {sanitizeContestForViewer}=require('./contestRules');
 const sample={input:'sample',expectedOutput:'1',isPublic:true,type:'SAMPLE'};
 const hidden={input:'secret',expectedOutput:'2',isPublic:false,type:'HIDDEN'};
 const local={...hidden,input:'local-secret'};
 const problem={id:'cp',customTestCases:[sample,local],problem:{id:'p',authorId:'other',testcases:[sample,hidden]}};
 const contest={id:'contest',createdById:'owner',status:'SCHEDULED',startTime:'2099-01-01',problems:[problem],participants:[]};
 const read=(viewer:string)=>sanitizeContestForViewer(contest,{userId:viewer}).problems[0];
 expect(read('owner').problem.testcases).toEqual([sample]);
 expect(read('owner').customTestCases).toEqual([sample,local]);
 expect(read('other').problem.testcases).toEqual([sample]);
 expect(read('other').customTestCases).toEqual([sample]);
 problem.problem.authorId='owner';
 expect(read('owner').problem.testcases).toEqual([sample,hidden]);
 expect(read('other').problem.testcases).toEqual([sample]);
});
