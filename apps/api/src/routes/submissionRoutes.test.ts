jest.mock('../prisma/client',()=>({prisma:{
  contestProblem:{findUnique:jest.fn()},problem:{findUnique:jest.fn()},testcase:{findMany:jest.fn()},aiProblemDataset:{findUnique:jest.fn()}
}}));
jest.mock('../modules/judge/onlinePractice',()=>({onlinePracticeEnabled:jest.fn().mockReturnValue(true),runOnlinePractice:jest.fn()}));
jest.mock('../modules/judge/judge0Service',()=>({executeSubmission:jest.fn()}));
jest.mock('../modules/contests/submissionService',()=>({getContestSubmissions:jest.fn()}));
import express from 'express';
import {prisma} from '../prisma/client';
import {executeSubmission} from '../modules/judge/judge0Service';
import {runOnlinePractice} from '../modules/judge/onlinePractice';
import {submissionRouter} from './submissionRoutes';
import type {Server} from 'http';
const db=prisma as any,run=executeSubmission as jest.Mock;
let server:Server,base:string;
beforeAll(async()=>{const app=express();app.use(express.json());app.use((req,res,next)=>{if(req.headers['x-fixture-auth']==='yes')(req as any).user={id:'fixture-viewer',email:'fixture@example.com'};if(req.headers['x-fixture-auth']==='guest')(req as any).user={id:'guest-viewer',email:'fixture@guest.invalid'};next();});app.use('/submissions',submissionRouter);await new Promise<void>(resolve=>{server=app.listen(0,'127.0.0.1',()=>resolve());});const a=server.address() as {port:number};base='http://127.0.0.1:'+a.port+'/submissions';});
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

test('optional external practice requires authenticated viewer and is separate from the regular judge',async()=>{
 const path=base+'/online-practice';
 const payload={code:'print(42)',language:'python',stdin:'',consent:'onlinecompiler-practice-retention-v1'};
 expect((await fetch(path)).status).toBe(200);
 expect(await (await fetch(path)).json()).toEqual({enabled:false});
 const postExternal=(auth:boolean)=>fetch(path,{method:'POST',headers:{'content-type':'application/json','x-fixture-auth':auth?'yes':'no'},body:JSON.stringify(payload)});
 expect((await postExternal(false)).status).toBe(401);
 expect(await (await fetch(path,{headers:{'x-fixture-auth':'guest'}})).json()).toEqual({enabled:false});
 expect((await fetch(path,{method:'POST',headers:{'content-type':'application/json','x-fixture-auth':'guest'},body:JSON.stringify(payload)})).status).toBe(403);
 expect(runOnlinePractice).not.toHaveBeenCalled();
 (runOnlinePractice as jest.Mock).mockResolvedValueOnce({http:200,result:{provider:'OnlineCompiler.io',judged:false,stdout:'42'}});
 const response=await postExternal(true);
 expect(response.status).toBe(200);expect(await response.json()).toEqual({provider:'OnlineCompiler.io',judged:false,stdout:'42'});
 expect(runOnlinePractice).toHaveBeenCalledWith(payload,'fixture-viewer');
 expect(run).not.toHaveBeenCalled();
});

test('scheduled, pending and locked contest sample routes never invoke the judge; approved active and ended review still work',async()=>{
 const t=Date.now(),sample={input:'public-input',expectedOutput:'1',isPublic:true,type:'SAMPLE'};
 const contest={createdById:'owner',status:'RUNNING',startTime:new Date(t-60000),endTime:new Date(t+60000),participants:[{userId:'fixture-viewer',isOfficial:true}]};
 const request=()=>fetch(base+'/run-samples',{method:'POST',headers:{'content-type':'application/json','x-fixture-auth':'yes'},body:JSON.stringify({problemId:'fixture',code:'test',language:'cpp'})});
 const fixture={id:'fixture',customTestCases:[sample],contest};
 for(const row of [{...fixture,contest:{...contest,status:'SCHEDULED',startTime:new Date(t+3600000),endTime:new Date(t+7200000)}},{...fixture,isLocked:true},{...fixture,contest:{...contest,participants:[{userId:'fixture-viewer',isOfficial:false}]}}]){
  db.contestProblem.findUnique.mockResolvedValue(row);const response=await request();expect(response.status).toBe(403);expect(response.headers.get('cache-control')).toContain('no-store');
 }
 expect(run).not.toHaveBeenCalled();expect(db.testcase.findMany).not.toHaveBeenCalled();
 db.contestProblem.findUnique.mockResolvedValue(fixture);expect((await request()).status).toBe(200);expect(run).toHaveBeenCalledTimes(1);
 db.contestProblem.findUnique.mockResolvedValue({...fixture,isLocked:true,contest:{...contest,status:'ENDED'}});expect((await request()).status).toBe(200);expect(run).toHaveBeenCalledTimes(2);
});
