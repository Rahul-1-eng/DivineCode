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
 const hidden=sanitizeContestForViewer(contest,{userId:'candidate'},now);expect(hidden.isRated).toBe(false);expect(hidden.difficultyEvidence.state).toBe('hidden');expect(hidden.problems[0].rating).toBeNull();expect(hidden.problems[0].problem).toBeNull();expect(hidden.problems[0].contentAvailable).toBe(false);
 const owner=sanitizeContestForViewer(contest,{userId:'owner'},now);expect(owner.isRated).toBe(false);expect(owner.problems[0].rating).toBe(1400);expect(owner.difficultyEvidence).toMatchObject({state:'estimated',median:1500,known:2,total:2});
});

test('contest owner sees local cases but only canonical hidden cases for their own authored library problem',()=>{
 const {sanitizeContestForViewer}=require('./contestRules');
 const sample={input:'sample',expectedOutput:'1',isPublic:true,type:'SAMPLE'};
 const hidden={input:'secret',expectedOutput:'2',isPublic:false,type:'HIDDEN'};
 const local={...hidden,input:'local-secret'};
 const problem={id:'cp',customTestCases:[sample,local],problem:{id:'p',authorId:'other',testcases:[sample,hidden]}};
 const contest={id:'contest',createdById:'owner',status:'RUNNING',startTime:'2000-01-01',endTime:'2099-01-01',problems:[problem],participants:[{id:'participant',userId:'other',isOfficial:true}]};
 const read=(viewer:string)=>sanitizeContestForViewer(contest,{userId:viewer}).problems[0];
 expect(read('owner').problem.testcases).toEqual([sample]);
 expect(read('owner').customTestCases).toEqual([sample,local]);
 expect(read('other').problem.testcases).toEqual([sample]);
 expect(read('other').customTestCases).toEqual([sample]);
 problem.problem.authorId='owner';
 expect(read('owner').problem.testcases).toEqual([sample,hidden]);
 expect(read('other').problem.testcases).toEqual([sample]);
});

import {canReadContestProblem,canSeeProblemMeta,sanitizeContestForViewer} from './contestRules';
const now=new Date('2090-03-20T00:00:00Z');
const active={id:'test-round',type:'SOLO',status:'RUNNING',createdById:'author',createdBy:{email:'author@example.test'},startTime:new Date('2090-03-19T23:00:00Z'),endTime:new Date('2090-03-20T01:00:00Z'),hideProblemMetaDuringContest:false,participants:[{id:'p1',userId:'approved',isOfficial:true},{id:'p2',userId:'pending',isOfficial:false}]};
const sample={input:'sample-input-sentinel',expectedOutput:'sample-output-sentinel',isPublic:true,type:'SAMPLE'};
const hidden={input:'hidden-input-sentinel',expectedOutput:'hidden-output-sentinel',isPublic:false,type:'HIDDEN'};
const problem={id:'contest-problem',index:0,label:'A',points:100,platform:'CODEFORCES',titleSnapshot:'secret-title-sentinel',externalId:'source-id-sentinel',externalUrl:'https://codeforces.com/problemset/problem/1234/A',customDescription:'<p>secret-description-sentinel</p>',customTestCases:[sample,hidden],isMCQ:true,interviewQuestionId:'mcq-id-sentinel',interviewQuestion:{id:'mcq-id-sentinel',title:'mcq-title-sentinel',prompt:'prompt-sentinel',options:['option-sentinel'],correctIndices:[0],expectedAnswer:'answer-sentinel'},problem:{id:'base-id-sentinel',rating:1600,tags:['tag-sentinel'],authorId:'author',testcases:[sample,hidden],officialSolutions:[{code:'solution-sentinel'}]}};
const creator={userId:'author'},member={userId:'approved'},pending={userId:'pending'},other={userId:'other',email:'author@example.test'};
const future={...active,status:'SCHEDULED',startTime:new Date('2090-03-20T01:00:00Z'),endTime:new Date('2090-03-20T02:00:00Z')};
const ended={...active,status:'ENDED'};
test('shared access matrix separates approved active, exact creator and published review, not matching emails',()=>{
 expect(canReadContestProblem(future,problem,creator,now)).toBe(true);
 for(const viewer of [member,pending,other,{}])expect(canReadContestProblem(future,problem,viewer,now)).toBe(false);
 expect(canReadContestProblem(active,problem,member,now)).toBe(true);
 for(const viewer of [pending,other,{}])expect(canReadContestProblem(active,problem,viewer,now)).toBe(false);
 expect(canReadContestProblem({...active,status:'FROZEN'},problem,member,now)).toBe(true);
 expect(canReadContestProblem({...active,status:'SCHEDULED'},problem,member,now)).toBe(true);
 expect(canReadContestProblem(active,{...problem,isLocked:true},member,now)).toBe(false);
 expect(canReadContestProblem(active,{...problem,isLocked:true},creator,now)).toBe(true);
 expect(canReadContestProblem(ended,problem,{},now)).toBe(true);
 expect(canReadContestProblem({...active,endTime:new Date('2090-03-19T23:59:00Z')},problem,{},now)).toBe(true);
 expect(canReadContestProblem({...ended,isPrivate:true},problem,{},now)).toBe(false);
 expect(canReadContestProblem({...ended,isPrivate:true},problem,member,now)).toBe(true);
 for(const status of ['DRAFT','CANCELLED','UNKNOWN'])expect(canReadContestProblem({...ended,status,endTime:new Date('2089-01-01')},problem,member,now)).toBe(false);
 expect(canReadContestProblem({...active,endTime:'invalid'},problem,member,now)).toBe(false);
 expect(canSeeProblemMeta(future,member,now)).toBe(false);
 expect(canSeeProblemMeta({...active,hideProblemMetaDuringContest:true},member,now)).toBe(false);
 expect(canSeeProblemMeta(active,member,now)).toBe(true);
 expect(canSeeProblemMeta({...active,hideProblemMetaDuringContest:true},creator,now)).toBe(true);
});
test('inaccessible aggregate contains stable shell and no hidden or identifying fields, including source and nested IDs',()=>{
 const full={...future,problems:[problem],coverRevision:'cover',title:'Public round'};
 for(const viewer of [member,pending,other,{}]){
  const response=sanitizeContestForViewer(full,viewer,now);
  expect(response.problemsCount).toBe(1);expect(response.mcqCount).toBe(1);expect(response.publicShare).toBe(true);
  expect(response.problems[0]).toMatchObject({id:'contest-problem',label:'A',points:100,contentAvailable:false,title:'Problem A',externalUrl:null,interviewQuestionId:null,customTestCases:[],problem:null,interviewQuestion:null,rating:null,aiCaseDraftAllowed:false});
  expect(response.difficultyEvidence.state).toBe('hidden');
  const json=JSON.stringify(response.problems);
  for(const sentinel of ['sentinel','1234/A'])expect(json).not.toContain(sentinel);
 }
 const open={...active,problems:[problem]};
 const visible=sanitizeContestForViewer(open,member,now).problems[0];
 expect(visible.contentAvailable).toBe(true);
 expect(visible.customDescription).toContain('secret-description-sentinel');
 expect(visible.customTestCases).toEqual([sample]);
 expect(visible.externalUrl).toContain('1234/A');expect(visible.interviewQuestion.prompt).toBe('prompt-sentinel');
 expect(JSON.stringify(visible)).not.toContain('hidden-input-sentinel');expect(JSON.stringify(visible)).not.toContain('answer-sentinel');
 const protectedMeta=sanitizeContestForViewer({...open,hideProblemMetaDuringContest:true},member,now).problems[0];
 expect(protectedMeta.customDescription).toContain('secret-description-sentinel');expect(protectedMeta.difficultyEvidence.state).toBe('hidden');
 expect(protectedMeta.tags).toEqual([]);
 const owner=sanitizeContestForViewer(full,creator,now).problems[0];
 expect(owner.contentAvailable).toBe(true);expect(owner.customTestCases).toEqual([sample,hidden]);
 expect(sanitizeContestForViewer({...ended,problems:[problem]}, {},now).problems[0].contentAvailable).toBe(true);
 const mixed=sanitizeContestForViewer({...open,problems:[{...problem,isMCQ:false,interviewQuestionId:null,interviewQuestion:null},{...problem,id:'locked',isLocked:true,isMCQ:false,interviewQuestionId:null,interviewQuestion:null}]},member,now);
 expect(mixed.problems[0].contentAvailable).toBe(true);expect(mixed.problems[1].contentAvailable).toBe(false);expect(mixed.difficultyEvidence.state).toBe('hidden');
});
