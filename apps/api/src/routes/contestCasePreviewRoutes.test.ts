jest.mock('../prisma/client',()=>({prisma:{contestProblem:{findFirst:jest.fn()},testcase:{createMany:jest.fn()}}}));
jest.mock('../modules/ai/aiService',()=>({generateTestCasesWithAI:jest.fn()}));
jest.mock('../modules/ai/geminiKeys',()=>({geminiConfigured:jest.fn()}));
jest.mock('../modules/contests/contestRules',()=>({viewerFromRequest:(req:any)=>req.fixtureViewer||{},resolvedViewerFromRequest:jest.fn()}));
jest.mock('../modules/external-sync/codeforcesCatalog',()=>({cachedCodeforcesRatings:jest.fn(()=>new Map())}));
import express from 'express';
import type {Server} from 'http';
import {aiRouter} from './aiRoutes';
import {prisma} from '../prisma/client';
import {generateTestCasesWithAI} from '../modules/ai/aiService';
import {normalizeCaseDraft,canPreviewContestCases} from '../modules/problems/contestCasePreview';
const row=(owner='owner')=>({id:'cp',problemId:'p',platform:'DIVINECODE',contest:{createdById:owner,status:'SCHEDULED',startTime:'2099-01-01'},problem:{id:'p',authorId:owner,platform:'DIVINECODE',source:'INTERNAL',description:'Print one.'}});
const load=prisma.contestProblem.findFirst as jest.Mock;
const generate=generateTestCasesWithAI as jest.Mock;
const local={...row(),problemId:null,problem:null,addedById:'owner',customDescription:'Print one.'};
const input={masterSolution:'print(1)',consent:true};
test('eligible owner author only, no active, external or unowned problem',()=>{
 const viewer={userId:'owner',email:'owner@example.test'};
 expect(canPreviewContestCases(viewer,row())).toBe(true);expect(canPreviewContestCases(viewer,local)).toBe(true);expect(canPreviewContestCases(viewer,{...local,addedById:null})).toBe(false);
 for(const candidate of [{...row(),isMCQ:true},{...row(),externalUrl:'https://example.test'},{...row(),problem:{...row().problem,authorId:null}},{...row(),contest:{...row().contest,startTime:'2000-01-01'}}])expect(canPreviewContestCases(viewer,candidate)).toBe(false);
 expect(normalizeCaseDraft([{input:'a',expectedOutput:'x'},{input:'a',expectedOutput:'y'},{input:'',expectedOutput:'ok',isPublic:true,hidden:'secret'},{input:'b',expectedOutput:'x'.repeat(4097)}])).toEqual([{input:'',expectedOutput:'ok',explanation:''}]);
});
test('real mounted aliases require authentication, consent, ownership, quotas, and never write',async()=>{
 const app=express();app.use(express.json());app.use((req:any,res,next)=>{const user=req.header('fixture-user');if(user)req.fixtureViewer={userId:user,email:user==='guest'?'x@guest.invalid':user+'@example.test'};next();});app.use('/api/v2',aiRouter);
 let server:Server;
 await new Promise<void>(resolve=>{server=app.listen(0,'127.0.0.1',()=>resolve());});
 try{
  const port=(server!.address() as {port:number}).port;
  const post=(user?:string,body:unknown=input,path='preview-ai-testcases')=>fetch('http://127.0.0.1:'+port+'/api/v2/problems/cp/'+path,{method:'POST',headers:{'content-type':'application/json',...(user?{'fixture-user':user}:{})},body:JSON.stringify(body)});
  expect((await post()).status).toBe(401);
  expect((await post('guest')).status).toBe(403);
  expect((await post('old-client',{masterSolution:'print(1)'},'generate-ai-testcases')).status).toBe(400);
  expect((await post('oversize',{consent:true,masterSolution:'x'.repeat(16001)})).status).toBe(400);
  expect(load).not.toHaveBeenCalled();expect(generate).not.toHaveBeenCalled();
  load.mockResolvedValueOnce(null);expect((await post('outsider')).status).toBe(404);
  load.mockResolvedValue(row());
  generate.mockResolvedValueOnce([{input:'',expectedOutput:'1',explanation:'case',hidden:'secret'}]);
  const response=await post('owner');expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.json()).toEqual({success:true,draftOnly:true,requiresReview:true,testcases:[{input:'',expectedOutput:'1',explanation:'case'}]});
  expect(load).toHaveBeenLastCalledWith(expect.objectContaining({where:{id:'cp',contest:{createdById:'owner'},OR:[{problem:{authorId:'owner'}},{problemId:null,addedById:'owner'}]}}));
  generate.mockResolvedValueOnce([{input:'',expectedOutput:'1'}]);
  load.mockResolvedValueOnce(row()).mockResolvedValueOnce({...row(),contest:{...row().contest,status:'RUNNING'}});
  expect((await post('owner',input,'generate-ai-testcases')).status).toBe(409);
  generate.mockResolvedValueOnce([]);expect((await post('owner')).status).toBe(422);
  expect((await post('owner')).status).toBe(429);
  const localFor={...local,addedById:'local-owner',contest:{...local.contest,createdById:'local-owner'}};
  load.mockResolvedValue(localFor);generate.mockResolvedValueOnce([{input:'',expectedOutput:'1'}]);
  expect((await post('local-owner')).status).toBe(200);
  // Use distinct members to reach the independent global ceiling.
  let reached=false;
  for(let i=0;i<40;i++){const r=await post('global-fixture-'+i,{consent:false});if(r.status===429){reached=true;break;}}
  expect(reached).toBe(true);
  expect(prisma.testcase.createMany).not.toHaveBeenCalled();
 }finally{server!.closeAllConnections?.();await new Promise<void>(resolve=>server!.close(()=>resolve()));}
});
