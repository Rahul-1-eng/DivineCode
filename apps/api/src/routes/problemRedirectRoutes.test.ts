jest.mock('../prisma/client',()=>({prisma:{
 contestProblem:{findUnique:jest.fn()},problem:{findUnique:jest.fn(),findMany:jest.fn()},aiProblemDataset:{findUnique:jest.fn()},user:{findMany:jest.fn()},contest:{findMany:jest.fn()}
}}));
jest.mock('../modules/external-sync/codeforcesCatalog',()=>({cachedCodeforcesRatings:()=>new Map()}));
import express from 'express';
import type {Server} from 'node:http';
import {prisma} from '../prisma/client';
import {getProblemRedirect} from './problemRedirectRoutes';
import {searchRouter} from './searchRoutes';
const db=prisma as any;
const now=Date.now(),active={id:'contest',createdById:'author',status:'RUNNING',startTime:new Date(now-60000),endTime:new Date(now+60000),hideProblemMetaDuringContest:false,participants:[{userId:'member',isOfficial:true},{userId:'pending',isOfficial:false}]};
const sample={input:'sample',expectedOutput:'public-answer',isPublic:true,type:'SAMPLE'};
const hidden={input:'hidden-secret',expectedOutput:'hidden-answer',isPublic:false,type:'HIDDEN'};
const row={id:'cp',titleSnapshot:'private statement',platform:'CODEFORCES',externalUrl:'https://codeforces.com/problemset/problem/100/A',customDescription:'<p>Private statement.</p>',customTestCases:[sample,hidden],contest:active,problem:{id:'base-private',rating:1400,testcases:[]}};
let server:Server,base:string;
beforeAll(async()=>{
 const app=express();app.use((req:any,_res,next)=>{if(req.headers['x-fixture-user'])req.user={id:String(req.headers['x-fixture-user']),email:'fixture@example.test'};next();});
 app.get('/problems/:id/redirect',(req,res,next)=>{void getProblemRedirect(req,res).catch(next);});app.use('/search',searchRouter);
 await new Promise<void>(resolve=>{server=app.listen(0,'127.0.0.1',()=>resolve());});base='http://127.0.0.1:'+(server.address() as any).port;
});
afterAll(async()=>{server.closeAllConnections?.();await new Promise<void>(resolve=>server.close(()=>resolve()));});
beforeEach(()=>{jest.clearAllMocks();db.contestProblem.findUnique.mockResolvedValue(null);db.problem.findUnique.mockResolvedValue(null);db.aiProblemDataset.findUnique.mockResolvedValue(null);});
const read=(id:string,user?:string)=>fetch(base+'/problems/'+id+'/redirect',{headers:user?{'x-fixture-user':user}:{}});
test('actual V2 redirect handler refuses inaccessible contest problem without falling back to the public catalog, and allows authorized public examples',async()=>{
 const future={...active,status:'SCHEDULED',startTime:new Date(now+1000),endTime:new Date(now+60000)};
 // Use a large margin to avoid clock-dependent test transition.
 future.startTime=new Date(now+3600000);future.endTime=new Date(now+7200000);
 db.contestProblem.findUnique.mockResolvedValue({...row,contest:future});
 for(const user of [undefined,'member','pending','outsider']){
  const response=await read('cp',user);expect(response.status).toBe(403);expect(response.headers.get('cache-control')).toContain('no-store');expect(JSON.stringify(await response.json())).not.toContain('Private statement');
 }
 expect(db.aiProblemDataset.findUnique).not.toHaveBeenCalled();expect(db.problem.findUnique).not.toHaveBeenCalled();
 expect((await read('cp','author')).status).toBe(200);
 db.contestProblem.findUnique.mockResolvedValue(row);const member=await read('cp','member');expect(member.status).toBe(200);
 const result=await member.json();expect(result.customDescription).toContain('Private statement');expect(result.customTestCases).toEqual([sample]);expect(result.redirectUrl).toContain('100/A');expect(JSON.stringify(result)).not.toContain('hidden-secret');
 db.contestProblem.findUnique.mockResolvedValue({...row,customDescription:'No description provided.',problem:{...row.problem,description:'<p>Canonical authorized statement.</p>'}});
 expect((await (await read('cp','member')).json()).customDescription).toContain('Canonical authorized statement');
 db.contestProblem.findUnique.mockResolvedValue({...row,isLocked:true});expect((await read('cp','member')).status).toBe(403);
 db.contestProblem.findUnique.mockResolvedValue({...row,contest:{...active,status:'ENDED'}});expect((await read('cp')).status).toBe(200);
});
test('private standalone base is not discoverable through redirect, while public canonical examples remain',async()=>{
 db.problem.findUnique.mockResolvedValue({id:'base',visibility:'PRIVATE',authorId:'author',title:'Private canonical',description:'Private question',testcases:[sample,hidden]});
 expect((await read('base')).status).toBe(404);expect((await read('base','member')).status).toBe(404);expect((await read('base','author')).status).toBe(200);
 db.problem.findUnique.mockResolvedValue({id:'base',visibility:'PUBLIC',title:'Published practice',description:'Public question',testcases:[sample,hidden]});
 const response=await read('base');expect(response.status).toBe(200);expect((await response.json()).customTestCases).toEqual([sample]);
});
test('search queries only public library problems and published contest statuses',async()=>{
 db.user.findMany.mockResolvedValue([]);db.contest.findMany.mockResolvedValue([]);db.problem.findMany.mockResolvedValue([{id:'pub',title:'Public'}]);
 const response=await fetch(base+'/search?q=pu');expect(response.status).toBe(200);
 expect(db.problem.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({visibility:'PUBLIC'})}));
 expect(db.contest.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({status:{in:['SCHEDULED','RUNNING','FROZEN','ENDED']}})}));
 expect((await response.json()).problems).toEqual([{id:'pub',title:'Public',difficultyLabel:'Practice'}]);
});
