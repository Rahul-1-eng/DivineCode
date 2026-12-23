/**
 * @file submissionRoutes.ts
 * @author Rahul Kumar Sahoo
 * @description Route handlers for the platform API.
 */

import { Router } from 'express';
import { prisma } from '../prisma/client';
import { executeSubmission } from '../modules/judge/judge0Service';
import { getContestSubmissions } from '../modules/contests/submissionService';
import { resolvedViewerFromRequest,viewerFromRequest } from '../modules/contests/contestRules';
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
  if(typeof problemId!=='string'||!problemId||problemId.length>128||typeof code!=='string'||!code.trim()||code.length>100000||typeof language!=='string'||language.length>32)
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
      if(base&&base.visibility!=='PUBLIC'&&base.authorId!==viewer.userId)return res.status(404).json({error:'Problem not found.'});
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
    for(const [i,test] of samples.entries()){
      try{
        const result=await executeSubmission(code,language,test.input,test.expectedOutput);
        const verdict=result.verdict==='EXECUTED'&&test.expectedOutput===''?((result as any).stdout?.trim()?'WRONG_ANSWER':'ACCEPTED'):result.verdict;
        results.push({testCaseId:test.id,testCaseNumber:i+1,input:test.input.slice(0,100),...result,verdict});
        if(result.verdict==='JUDGE_ERROR')break;
      }catch{results.push({testCaseId:test.id,testCaseNumber:i+1,verdict:'JUDGE_ERROR',compileError:'The judge is temporarily unavailable.'});break;}
    }
    return res.json({success:true,results,truncated:results.length<available,availableSamples:available});
  }catch{return res.status(500).json({error:'Failed to run public samples.'});}
});

submissionRouter.post('/execute-raw', async (req, res) => {
  const { code, language, stdin } = req.body || {};

  if (typeof code!=='string'||!code.trim()||code.length>100000||typeof language!=='string'||language.length>32||(stdin!==undefined&&stdin!==null&&(typeof stdin!=='string'||stdin.length>64000))) {
    return res.status(400).json({ error: 'code and language are required' });
  }

  try {
    const result = await executeSubmission(code, language, stdin || '', '');
    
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
    return res.status(500).json({ error: err.message || 'Failed to execute code' });
  }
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