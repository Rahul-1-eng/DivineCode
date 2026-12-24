jest.mock('../prisma/client',()=>({prisma:{
  contestProblem:{findUnique:jest.fn()},problem:{findUnique:jest.fn()},testcase:{findMany:jest.fn()},aiProblemDataset:{findUnique:jest.fn()}
}}));
jest.mock('../modules/judge/judge0Service',()=>({executeSubmission:jest.fn()}));
jest.mock('../modules/contests/submissionService',()=>({getContestSubmissions:jest.fn()}));
import express from 'express';
import {prisma} from '../prisma/client';
import {executeSubmission} from '../modules/judge/judge0Service';
import {submissionRouter} from './submissionRoutes';
import type {Server} from 'http';
const db=prisma as any,run=executeSubmission as jest.Mock;
let server:Server,base:string;
beforeAll(async()=>{const app=express();app.use(express.json());app.use('/submissions',submissionRouter);await new Promise<void>(resolve=>{server=app.listen(0,'127.0.0.1',()=>resolve());});const a=server.address() as {port:number};base='http://127.0.0.1:'+a.port+'/submissions';});
afterAll(async()=>{server.closeAllConnections?.();await new Promise<void>(resolve=>server.close(()=>resolve()));});
beforeEach(()=>{jest.clearAllMocks();db.contestProblem.findUnique.mockResolvedValue(null);db.problem.findUnique.mockResolvedValue(null);db.testcase.findMany.mockResolvedValue([]);db.aiProblemDataset.findUnique.mockResolvedValue(null);run.mockResolvedValue({verdict:'ACCEPTED',stdout:'1'});});
const post=()=>fetch(base+'/run-samples',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({problemId:'fixture',code:'test',language:'cpp'})});
test('dataset cases must explicitly be public and never hidden',async()=>{
 db.aiProblemDataset.findUnique.mockResolvedValue({testcases:[{input:'visible',expectedOutput:'1',isPublic:true,type:'SAMPLE'},{input:'secret',expectedOutput:'2',isPublic:true,type:'HIDDEN'},{input:'unlabelled',expectedOutput:'3'}]});
 const r=await post();const data=await r.json();expect(r.status).toBe(200);expect(data.results).toHaveLength(1);expect(run).toHaveBeenCalledTimes(1);expect(run).toHaveBeenCalledWith('test','cpp','visible','1');expect(JSON.stringify(data)).not.toContain('secret');
});
test('unregistered viewer cannot execute private contest problem samples',async()=>{
 db.contestProblem.findUnique.mockResolvedValue({problemId:'base',customTestCases:[{input:'visible',expectedOutput:'1',isPublic:true}],contest:{createdById:'member',status:'RUNNING',startTime:new Date(Date.now()-1000),endTime:new Date(Date.now()+60000),participants:[]}});
 expect((await post()).status).toBe(403);expect(run).not.toHaveBeenCalled();
});
test('large sample sets are bounded and raw execution outage stops remaining work',async()=>{
 db.problem.findUnique.mockResolvedValue({visibility:'PUBLIC',authorId:null});
 db.testcase.findMany.mockResolvedValue(Array.from({length:20},(_,i)=>({id:String(i),input:String(i),expectedOutput:'1'})));
 let r=await post();let p=await r.json();expect(p.results).toHaveLength(12);expect(p.truncated).toBe(true);
 run.mockClear();run.mockResolvedValueOnce({verdict:'JUDGE_ERROR'});r=await post();p=await r.json();expect(p.results).toHaveLength(1);expect(run).toHaveBeenCalledTimes(1);
});

test('raw run never compares against an implicit empty output',async()=>{
  run.mockResolvedValueOnce({verdict:'EXECUTED',stdout:'hello'});
  const r=await fetch(base+'/execute-raw',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code:'print(42)',language:'python',stdin:''})});
  expect(r.status).toBe(200);expect(await r.json()).toMatchObject({verdict:'EXECUTED',stdout:'hello'});expect(run).toHaveBeenCalledWith('print(42)','python','');
});
test('raw run and sample endpoint reject unsupported languages before invoking provider',async()=>{
 for(const [path,payload] of [['/execute-raw',{code:'x',language:'unsupported'}],['/run-samples',{problemId:'fixture',code:'x',language:'unsupported'}]] as const){
   const r=await fetch(base+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});expect(r.status).toBe(400);
 }expect(run).not.toHaveBeenCalled();
});
test('empty sample expectation still requires a judged result',async()=>{
 db.aiProblemDataset.findUnique.mockResolvedValue({testcases:[{input:'visible',expectedOutput:'',isPublic:true,type:'SAMPLE'}]});
 run.mockResolvedValueOnce({verdict:'EXECUTED',stdout:''});const p=await (await post()).json();
 expect(run).toHaveBeenCalledWith('test','cpp','visible','');expect(p.results[0].verdict).toBe('JUDGE_ERROR');
});
