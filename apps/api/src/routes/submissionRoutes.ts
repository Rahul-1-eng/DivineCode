/**
 * @file submissionRoutes.ts
 * @author Rahul Kumar Sahoo
 * @description Route handlers for the platform API.
 */

import { Router } from 'express';
import { prisma } from '../prisma/client';
import { executeSubmission } from '../modules/judge/judge0Service';
import { validExecutionInput } from '../modules/judge/judgeProtocol';
import { getContestSubmissions } from '../modules/contests/submissionService';
import { resolvedViewerFromRequest,viewerFromRequest } from '../modules/contests/contestRules';
import {onlinePracticeEnabled,runOnlinePractice} from '../modules/judge/onlinePractice';
import { publicTestcases } from '../utils/publicProblemData';

export const submissionRouter = Router();

submissionRouter.get('/contest/:contestId', async (req, res) => {
  try {
    const { contestId } = req.params;
    const viewer = await resolvedViewerFromRequest(req, true);
    const email = viewer.email;
    const userId = viewer.userId;

    const submissions = await getContestSubmissions({
      contestId,
      viewer: { userId, email }
    });

    return res.json(submissions);
  } catch (err: any) {
    return res.status(403).json({ error: err.message });
  }
});

submissionRouter.post('/run-samples', async (req,res)=>{
  const {problemId,code,language}=req.body||{};
  if(typeof problemId!=='string'||!problemId||problemId.length>128||!validExecutionInput(code,language))
    return res.status(400).json({error:'Valid problemId, code, and language are required'});
  try{
    const viewer=viewerFromRequest(req);
    const contestProblem=await prisma.contestProblem.findUnique({where:{id:problemId},select:{
      problemId:true,customTestCases:true,isLocked:true,
      contest:{select:{createdById:true,status:true,startTime:true,endTime:true,participants:{select:{userId:true,isOfficial:true}}}}
    }});
    let samples:{id:string;input:string;expectedOutput:string}[]=[];
    let baseId=problemId;
    if(contestProblem){
      const c=contestProblem.contest,t=Date.now(),owner=!!viewer.userId&&viewer.userId===c.createdById;
      const ended=c.status==='ENDED'||(c.status!=='DRAFT'&&c.status!=='CANCELLED'&&t>=c.endTime.getTime());
      const started=t>=c.startTime.getTime()&&['RUNNING','FROZEN','SCHEDULED'].includes(c.status);
      const joined=!!viewer.userId&&c.participants.some(p=>p.userId===viewer.userId&&p.isOfficial);
      if(!owner&&!ended&&(!started||!joined||contestProblem.isLocked))return res.status(403).json({error:'Contest problem is not available until you have access.'});
      samples=publicTestcases(contestProblem.customTestCases).map((tc,i)=>({id:'contest-sample-'+i,input:tc.input,expectedOutput:tc.expectedOutput}));
      baseId=contestProblem.problemId||'';
    }else{
      const base=await prisma.problem.findUnique({where:{id:problemId},select:{visibility:true,authorId:true}});
      if(base&&base.visibility!=='PUBLIC'&&(!viewer.userId||base.authorId!==viewer.userId))return res.status(404).json({error:'Problem not found.'});
    }
    if(!samples.length&&baseId){
      const rows=await prisma.testcase.findMany({where:{problemId:baseId,isPublic:true,type:'SAMPLE'},orderBy:{order:'asc'},take:31,select:{id:true,input:true,expectedOutput:true}});
      samples=rows;
    }
    if(!samples.length&&!contestProblem){
      const ai=await prisma.aiProblemDataset.findUnique({where:{id:problemId},select:{testcases:true}});
      if(ai)samples=publicTestcases(ai.testcases).map((tc,i)=>({id:'dataset-sample-'+i,input:tc.input,expectedOutput:tc.expectedOutput}));
    }
    // A run is explicitly bounded to protect the shared free judge; hidden
    // or unlabelled cases never enter this path.
    const available=samples.length;
    samples=samples.filter(s=>typeof s.input==='string'&&typeof s.expectedOutput==='string'&&s.input.length<=64000&&s.expectedOutput.length<=64000).slice(0,12);
    if(!samples.length)return res.status(404).json({error:'No public sample tests available. Use your own input or the official judge.'});
    const results=[];
    const deadline=Date.now()+35000;
    for(const [i,test] of samples.entries()){
      if(Date.now()>=deadline)break;
      try{
        const result=await executeSubmission(code,language,test.input,test.expectedOutput);
        // A sample with a declared (even empty) expectation must return a comparison.
        const verdict=result.verdict==='EXECUTED'?'JUDGE_ERROR':result.verdict;
        results.push({testCaseId:test.id,testCaseNumber:i+1,input:test.input.slice(0,100),...result,verdict});
        if(verdict==='JUDGE_ERROR'||verdict==='COMPILATION_ERROR')break;
      }catch{results.push({testCaseId:test.id,testCaseNumber:i+1,verdict:'JUDGE_ERROR',compileError:'The judge is temporarily unavailable.'});break;}
    }
    return res.json({success:true,results,truncated:results.length<available,availableSamples:available});
  }catch{return res.status(500).json({error:'Failed to run public samples.'});}
});

submissionRouter.post('/execute-raw', async (req, res) => {
  const { code, language, stdin } = req.body || {};

  if (!validExecutionInput(code,language,stdin)) {
    return res.status(400).json({ error: 'code and language are required' });
  }

  try {
    const result = await executeSubmission(code, language, stdin || '');
    
    return res.json({ 
      success: true, 
      verdict: result.verdict,
      stdout: (result as any).stdout || '',
      stderr: (result as any).stderr || '',
      compileError: (result as any).compileError || '',
      runtimeMs: (result as any).runtimeMs || 0,
      memoryMb: (result as any).memoryMb || 0
    });
    
  } catch (err: any) {
    return res.status(503).json({ error: 'The execution service is unavailable. Please retry.' });
  }
});

// Explicitly ungraded, opt-in practice. Never calls the database judge or
// accepts a problem/contest id, expected output, submission id or hidden tests.
submissionRouter.get('/online-practice', (req,res)=>{
  const viewer=viewerFromRequest(req);
  res.set('Cache-Control','no-store').json({enabled:onlinePracticeEnabled()&&!!viewer.userId&&!!viewer.email&&!viewer.email.toLowerCase().endsWith('@guest.invalid')});
});
submissionRouter.post('/online-practice', async (req,res)=>{
  res.set('Cache-Control','no-store');
  const viewer=viewerFromRequest(req);
  if(!viewer.userId||!viewer.email)return res.status(401).json({error:'Sign in to use optional external practice.'});
  if(viewer.email.toLowerCase().endsWith('@guest.invalid'))return res.status(403).json({error:'A member account is required for external practice.'});
  const result=await runOnlinePractice(req.body,viewer.userId);
  return res.status(result.http).json(result.result||{error:result.error});
});

submissionRouter.post('/:id/report', async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const viewer = await resolvedViewerFromRequest(req, true);
    const email = viewer.email;

    if (!email) return res.status(401).json({ error: 'Unauthorized' });

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const report = await prisma.submissionReport.create({
      data: { submissionId: id, reporterId: user.id, reason }
    });

    const submission = await prisma.submission.findUnique({ where: { id } });
    if (submission && submission.contestId) {
      const io = req.app.get('io');
      if (io) {
        io.to(`contest:${submission.contestId}`).emit('standings:update');
      }
    }

    return res.json({ success: true, report });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});