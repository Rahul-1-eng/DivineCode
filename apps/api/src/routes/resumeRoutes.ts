import {Router} from 'express';
import {readPdf} from '../modules/resume/readPdf';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import {z} from 'zod';
import {viewerFromRequest} from '../modules/contests/contestRules';
import {geminiConfigured,geminiGenerateContent,geminiModel} from '../modules/ai/geminiKeys';
import {reviewResume,ResumeReviewError} from '../modules/resume/review';
import {getSharedRedisConnection} from '../queues/redis';
import {consumeInterviewTurnQuota} from '../modules/ai/interviewTurnRateLimit';

export const resumeRouter=Router();
resumeRouter.use((req,res,next)=>{
  res.set('Cache-Control','private, no-store');
  const user=viewerFromRequest(req).userId;
  if(!user)return res.status(401).json({error:'Sign in for PDF extraction or a rubric review. Text checks work without an account.'});
  res.locals.user=user;next();
});
resumeRouter.use(rateLimit({windowMs:60000,limit:8,standardHeaders:true,legacyHeaders:false,keyGenerator:req=>viewerFromRequest(req).userId!}));
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:2*1024*1024,files:1,fields:0}}).single('resume');
resumeRouter.post('/extract',(req,res)=>{
  upload(req,res,async err=>{
    if(err || req.file?.mimetype!=='application/pdf' || req.file.buffer.subarray(0,5).toString()!=='%PDF-')
      return res.status(400).json({error:'Upload one valid PDF up to 2 MB.'});
    const data=await readPdf(req.file.buffer);
    if(!res.destroyed)res.status('error' in data?422:200).json(data);
  });
});

resumeRouter.post('/review',async(req,res)=>{
  const input=z.object({resume:z.string().trim().min(60).max(24000),consent:z.literal(true)}).strict().safeParse(req.body);
  if(!input.success)return res.status(400).json({error:'Check the résumé length and confirm sharing with the configured AI provider.'});
  if(!geminiConfigured())return res.status(503).json({error:'AI review is offline. The text and job checks still work here.'});
  try{await consumeInterviewTurnQuota(getSharedRedisConnection(),'resume:'+res.locals.user,3,300);}
  catch{return res.status(429).json({error:'AI reviews are temporarily limited. Please try again in five minutes.'});}
  try{
    const model=geminiModel();
    const review=await reviewResume(input.data.resume,(body,timeout)=>geminiGenerateContent(model,body,timeout));
    return res.json(review);
  }catch(error){
    // Never log an exception object, résumé, prompt, provider response or API key.
    const reason=error instanceof ResumeReviewError?error.reason:'unexpected';
    const status=error instanceof ResumeReviewError?error.httpStatus:undefined;
    console.warn('[Resume review]',reason,status??'');
    const message=reason==='blocked'?'The reviewer could not process this text. Remove sensitive information and try again.':
      reason==='timeout'?'The AI review timed out. Your text is preserved; please try again.':
      reason==='provider'&&status===429?'The AI provider is temporarily rate-limited. Try again in a few minutes.':
      reason==='provider'?'The AI provider is temporarily unavailable. The text and job checks still work.':
      'The AI review could not be validated. Your text is preserved; please try again.';
    return res.status(reason==='timeout'?504:reason==='provider'&&status===429?429:503).json({error:message});
  }
});
