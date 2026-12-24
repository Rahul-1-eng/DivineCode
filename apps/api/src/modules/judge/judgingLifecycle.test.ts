jest.mock('../../prisma/client',()=>({prisma:{
  submission:{findUnique:jest.fn(),updateMany:jest.fn()},submissionTestResult:{deleteMany:jest.fn(),createMany:jest.fn(),findMany:jest.fn()},
  interviewQuestion:{findUnique:jest.fn()},$transaction:jest.fn()
}}));
jest.mock('../standings/standingService',()=>({recomputeContestStandings:jest.fn(async()=>null)}));
jest.mock('../ai/aiService',()=>({analyzeSubmissionLogic:jest.fn(async()=>undefined)}));
import {prisma} from '../../prisma/client';
import {judgeQueuedSubmission} from './judge0Service';
import {analyzeSubmissionLogic} from '../ai/aiService';

const db:any=prisma;
const sample={id:'sample',input:'visible',expectedOutput:'42',type:'SAMPLE',isPublic:true};
const hidden={id:'secret',input:'hidden input',expectedOutput:'secret answer',type:'HIDDEN',isPublic:false};
let row:any,problem:any,contestProblem:any,results:any[];
let originalFetch=global.fetch;
beforeEach(()=>{
  jest.clearAllMocks();
  row={id:'s',status:'QUEUED',verdict:'PENDING',language:'python',code:'print(42)',contestId:null};
  problem={checkerType:'EXACT',testcases:[sample,hidden]};contestProblem=null;results=[];
  db.submission.findUnique.mockImplementation(async(query:any)=>query.include?{...row,problem,contestProblem}:{...row});
  db.submission.updateMany.mockImplementation(async({where,data}:any)=>{
    if(where.status.in.includes(row.status)){row={...row,...data};return {count:1};}return {count:0};
  });
  db.submissionTestResult.deleteMany.mockImplementation(async()=>{results=[];return {count:1};});
  db.submissionTestResult.createMany.mockImplementation(async({data}:any)=>{results=data.map((x:any)=>({...x}));return {count:results.length};});
  db.submissionTestResult.findMany.mockImplementation(async()=>results);
  db.$transaction.mockImplementation(async(fn:any)=>fn(db));
  global.fetch=jest.fn().mockImplementation(async(_,opts)=>{
    const input=JSON.parse(String(opts?.body)).stdin;
    return Response.json({status:'0',program_output:input===hidden.input?'secret answer':'42',program_error:'private debug'});
  });
});
afterEach(()=>{global.fetch=originalFetch;});

test('all validated tests run before acceptance, hidden outputs remain private',async()=>{
 const value=await judgeQueuedSubmission('s');
 expect(value.submission).toMatchObject({status:'FINISHED',verdict:'ACCEPTED'});
 expect(global.fetch).toHaveBeenCalledTimes(2);
 expect(value.testResults.find((t:any)=>t.testcaseId==='secret')).toMatchObject({stdout:null,stderr:null,verdict:'ACCEPTED'});
 expect(JSON.stringify(value)).not.toMatch(/hidden input|secret answer|correctIndices/);
 expect(db.$transaction).toHaveBeenCalledTimes(1);
});
test('provider failure is not a confirmed wrong answer and invalid test configuration does not run provider',async()=>{
 (global.fetch as jest.Mock).mockResolvedValueOnce(Response.json({status:'0',program_output:'wrong'})).mockResolvedValueOnce(new Response('',{status:503}));
 expect((await judgeQueuedSubmission('s')).submission).toMatchObject({status:'FINISHED',verdict:'JUDGE_ERROR'});
 row={...row,status:'QUEUED',verdict:'PENDING'};problem={testcases:[null]};
 (global.fetch as jest.Mock).mockClear();
 expect((await judgeQueuedSubmission('s')).submission).toMatchObject({status:'FINISHED',verdict:'JUDGE_ERROR'});
 expect(global.fetch).not.toHaveBeenCalled();
});
test('legacy single-select MCQ works but forged coercions and invalid keys never accept',async()=>{
 row={...row,language:'mcq',code:'1'};
 contestProblem={isMCQ:true,mcqData:{options:['A','B'],correctIndices:[1]}};
 expect((await judgeQueuedSubmission('s')).submission.verdict).toBe('ACCEPTED');
 row={...row,status:'QUEUED',language:'mcq',code:'["1"]'};
 expect((await judgeQueuedSubmission('s')).submission.verdict).toBe('WRONG_ANSWER');
 row={...row,status:'QUEUED',code:'1'};
 contestProblem.mcqData.correctIndices=[7];
 expect((await judgeQueuedSubmission('s')).submission.verdict).toBe('JUDGE_ERROR');
 expect(global.fetch).not.toHaveBeenCalled();
});
test('concurrent terminal verdict and supporting results are never overwritten',async()=>{
 (global.fetch as jest.Mock).mockImplementation(async()=>{
  row={...row,status:'FINISHED',verdict:'WRONG_ANSWER',judgeMessage:'Persisted prior result'};
  results=[{submissionId:'s',index:0,verdict:'WRONG_ANSWER'}];
  return Response.json({status:'0',program_output:'42'});
 });
 const value=await judgeQueuedSubmission('s');
 expect(value.submission.verdict).toBe('WRONG_ANSWER');
 expect(value.testResults).toEqual([{submissionId:'s',index:0,verdict:'WRONG_ANSWER'}]);
 expect(db.submissionTestResult.deleteMany).not.toHaveBeenCalled();
 expect(analyzeSubmissionLogic).not.toHaveBeenCalled();
});
