/**
 * @file judge0Service.ts
 * @author Rahul Kumar Sahoo
 * @description Core application logic for the platform feature.
 */

import { CheckerType, Prisma, SubmissionStatus, Verdict } from '@prisma/client';
import { prisma } from '../../prisma/client';
import { recomputeContestStandings } from '../standings/standingService';
import { analyzeSubmissionLogic } from '../ai/aiService';
import { answerIndices, normalizedJudgeLanguage, outputsMatch, parseMcqSubmission, readWandboxResult, validExecutionInput } from './judgeProtocol';
import type { ProviderResult } from './judgeProtocol';
import { judge0FallbackConfig,runJudge0Fallback } from './judge0Fallback';
import {reportWandboxFailure,readBoundedWandboxJson} from './executionProviderDiagnostics';

const WANDBOX_URL = 'https://wandbox.org/api/compile.json';

// Pinned stable images — the *-head images fail with container errors
// ("failed to exec pid1"), and openjdk-head/nodejs-head no longer exist
// in Wandbox's compiler list (verified against /api/list.json 2026-07-05).
const WANDBOX_COMPILERS: Record<string, string> = {
  'c++': 'gcc-13.2.0',
  'c': 'gcc-13.2.0-c',
  'python': 'cpython-3.13.8',
  'java': 'openjdk-jdk-22+36',
  'javascript': 'nodejs-20.17.0'
};

interface JudgeExecutionOptions {
  retryTransientFailures?: boolean;
  // Only unscored execution may switch engines. Never reroute hidden-test submissions.
  allowPracticeFallback?: boolean;
}

export async function submitToWandbox(input: { sourceCode: string; language: string; stdin: string; }, options: JudgeExecutionOptions = {}): Promise<ProviderResult> {
  const normalizedLang = normalizedJudgeLanguage(input.language);
  if (!normalizedLang || !validExecutionInput(input.sourceCode,input.language,input.stdin)) return {status:'JUDGE_ERROR',stderr:'Invalid execution parameters or unsupported language.'} as ProviderResult;
  const compiler = WANDBOX_COMPILERS[normalizedLang];

  // Wandbox saves the source as prog.java, so `public class Main` fails to
  // compile ("should be declared in a file named Main.java"). Dropping the
  // top-level `public` keeps every standard submission working.
  const sourceCode = normalizedLang === 'java'
    ? input.sourceCode.replace(/public\s+(?=(?:final\s+|abstract\s+)*class\s)/g, '')
    : input.sourceCode;

  const started=Date.now();
  let responseReceived=false,unavailableStatus=false,httpFailure=false;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000); 

  try {
    const response = await fetch(WANDBOX_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: sourceCode,
        compiler: compiler,
        stdin: input.stdin || ''
      }),
      signal: controller.signal
    });

    responseReceived=true;
    if (!response.ok) {
      httpFailure=true;reportWandboxFailure('http',response.status);
      unavailableStatus=response.status===403||response.status===429||response.status>=500;
      // No alternate execution after a successful HTTP response, malformed
      // body, or a rejected input payload. Only independent unavailability.
      if (options.retryTransientFailures && (response.status === 429 || response.status >= 500)) {
        throw new Error(`Wandbox temporarily unavailable: ${response.status}`);
      }
      throw new Error(`Wandbox API rejected payload: ${response.status}`);
    }
    const parsed=readWandboxResult(await readBoundedWandboxJson(response));
    if(parsed.status==='JUDGE_ERROR')reportWandboxFailure('protocol');
    return parsed;
  } catch (error: any) {
    if(!httpFailure)reportWandboxFailure(error.name==='AbortError'?'timeout':!responseReceived&&error instanceof TypeError?'connection':'protocol');
    const transientFailure = error.name === 'AbortError' || error instanceof TypeError || /Wandbox temporarily unavailable/.test(error.message || '');
    const fallbackEligible=unavailableStatus||(!responseReceived&&(error.name==='AbortError'||error instanceof TypeError));
    const config=fallbackEligible&&options.allowPracticeFallback===true?judge0FallbackConfig():null;
    if(config){
      clearTimeout(timeoutId);
      // Total per-case wall budget stays bounded; an ambiguous primary transport
      // failure is never retried yet may have executed if the response was lost.
      // Once fallback is considered, do not throw into another queue POST retry.
      return runJudge0Fallback(config,{sourceCode:input.sourceCode,language:normalizedLang,stdin:input.stdin||''},18000-(Date.now()-started));
    }
    if (options.retryTransientFailures && transientFailure) throw error;
    if (error.name === 'AbortError') {
      return { status: 'JUDGE_ERROR', stderr: 'Execution provider timed out' };
    }
    return { status: 'JUDGE_ERROR', stderr: 'Execution provider unavailable' };
  } finally { clearTimeout(timeoutId); }
}

function evaluateVerdict(status: string, stdout: string | null | undefined, expectedOutput: string, checkerType: CheckerType): Verdict {
  if (status === 'COMPILATION_ERROR') return Verdict.COMPILATION_ERROR;
  if (status === 'TIME_LIMIT_EXCEEDED') return Verdict.TIME_LIMIT_EXCEEDED;
  if (status === 'RUNTIME_ERROR') return Verdict.RUNTIME_ERROR;

  if (status === 'ACCEPTED') {
    if (typeof stdout==='string' && (checkerType === CheckerType.EXACT || checkerType === CheckerType.TOKEN)) {
      return outputsMatch(stdout,expectedOutput,checkerType) ? Verdict.ACCEPTED : Verdict.WRONG_ANSWER;
    }
  }
  return Verdict.JUDGE_ERROR;
}

// Persist a terminal verdict and exactly the test results supporting it in one
// transaction. Concurrent/retried grading may not overwrite a completed verdict.
async function finishJudge(id:string,verdict:Verdict,message:string,results:Prisma.SubmissionTestResultCreateManyInput[]=[]){
  return prisma.$transaction(async tx=>{
    const updated=await tx.submission.updateMany({where:{id,status:{in:[SubmissionStatus.QUEUED,SubmissionStatus.RUNNING]}},data:{
      status:SubmissionStatus.FINISHED,verdict,judgeMessage:message,judgedAt:new Date()}});
    if(updated.count){
      await tx.submissionTestResult.deleteMany({where:{submissionId:id}});
      if(results.length)await tx.submissionTestResult.createMany({data:results});
    }
    const submission=await tx.submission.findUnique({where:{id}});
    if(!submission)throw new Error('Submission not found');
    const testResults=await tx.submissionTestResult.findMany({where:{submissionId:id},orderBy:{index:'asc'}});
    return {submission,testResults,applied:updated.count>0};
  });
}

export async function judgeQueuedSubmission(submissionId: string, options: JudgeExecutionOptions = {}) {
  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: { problem: { include: { testcases: { orderBy: { order: 'asc' } } } }, contestProblem: true }
  });

  if (!submission) throw new Error('Submission not found');
  if (submission.status === SubmissionStatus.FINISHED || submission.status === SubmissionStatus.FAILED) {
    const testResults = await prisma.submissionTestResult.findMany({ where: { submissionId }, orderBy: { index: 'asc' } });
    // Relations contain hidden test cases and contest answer metadata.
    // Return the same scalar-only shape as newly completed submissions.
    const {problem: _problem, contestProblem: _contestProblem, ...publicSubmission}=submission;
    return { submission: publicSubmission, standings: null, testResults };
  }

  if (submission.language === 'mcq') {
    let correct: number[]|null=null, optionCount:number|undefined;
    if(submission.contestProblem?.isMCQ || submission.contestProblem?.interviewQuestionId){
      let data:any=submission.contestProblem?.interviewQuestionId
        ? await prisma.interviewQuestion.findUnique({where:{id:submission.contestProblem.interviewQuestionId}})
        : submission.contestProblem.mcqData;
      if(typeof data==='string'){try{data=JSON.parse(data);}catch{data=null;}}
      if(Array.isArray(data?.options)&&data.options.length>0)optionCount=data.options.length;
      const key=Array.isArray(data?.correctIndices)&&data.correctIndices.length?data.correctIndices:Number.isInteger(data?.correctIndex)?[data.correctIndex]:null;
      if(optionCount!==undefined)correct=answerIndices(key,optionCount);
    }
    const submitted=parseMcqSubmission(submission.code);
    const isCorrect=!!correct?.length&&!!submitted&&JSON.stringify(submitted)===JSON.stringify(correct);
    const verdict=!correct?.length?Verdict.JUDGE_ERROR:isCorrect?Verdict.ACCEPTED:Verdict.WRONG_ANSWER;
    const final=await finishJudge(submission.id,verdict,verdict===Verdict.JUDGE_ERROR?'The question has no validated answer key. Contact the organizer.':isCorrect?'Correct Answer':'Incorrect Answer');
    const standings=final.applied&&submission.contestId?await recomputeContestStandings(submission.contestId,{forceRefresh:true,participantId:submission.participantId}).catch(()=>null):null;
    return {submission:final.submission,standings,testResults:final.testResults};
  }

  if (submission.contestProblem?.requiresRedirect) {
    const final=await finishJudge(submission.id,Verdict.SKIPPED,'External platform. Submit using the official judge.');
    return {submission:final.submission,standings:null,testResults:final.testResults};
  }

  let testcases: any[] = submission.problem?.testcases || [];
  
  if (testcases.length === 0 && submission.contestProblem?.customTestCases) {
     try {
         testcases = typeof submission.contestProblem.customTestCases === 'string' ? JSON.parse(submission.contestProblem.customTestCases) : submission.contestProblem.customTestCases;
     } catch (e) {}
  }

  // Grading must use every validated test. No AI-generated oracle or unchecked run is an acceptance.
  if (!Array.isArray(testcases) || !testcases.length || testcases.some(tc => !tc || typeof tc.input !== 'string' || typeof tc.expectedOutput !== 'string' || tc.input.length>64000 || tc.expectedOutput.length>64000)) {
    const final=await finishJudge(submission.id,Verdict.JUDGE_ERROR,'No validated test cases are available. Ask the contest organizer.');
    return {submission:final.submission,standings:null,testResults:final.testResults};
  }

 const running=await prisma.submission.updateMany({where:{id:submission.id,status:{in:[SubmissionStatus.QUEUED,SubmissionStatus.RUNNING]}},data:{status:'RUNNING',verdict:Verdict.PENDING}});
 if(!running.count){
   const current=await prisma.submission.findUnique({where:{id:submission.id}});
   if(!current)throw new Error('Submission not found');
   return {submission:current,standings:null,testResults:await prisma.submissionTestResult.findMany({where:{submissionId},orderBy:{index:'asc'}})};
 }
  
  if(!normalizedJudgeLanguage(submission.language) || submission.contestProblem?.isMCQ ||
    (submission.problem?.checkerType && ![CheckerType.EXACT,CheckerType.TOKEN].includes(submission.problem.checkerType as any))){
    const final=await finishJudge(submission.id,Verdict.JUDGE_ERROR,'This problem or execution language is not configured for the internal judge.');
    return {submission:final.submission,standings:null,testResults:final.testResults};
  }
  let finalVerdict: Verdict = Verdict.ACCEPTED;
  let detailedMessage = '';
  const fullTestResults:Prisma.SubmissionTestResultCreateManyInput[]=[];

  const CHUNK_SIZE = 6; // Increased chunk size to process standard cases much faster
  const MAX_GRADING_TIME_MS = 60000;
  const gradingStartTime = Date.now();

  for (let i = 0; i < testcases.length; i += CHUNK_SIZE) {
    // Never award acceptance when the grading budget expires.
    if (Date.now() - gradingStartTime > MAX_GRADING_TIME_MS) {
        console.warn(`[JUDGE] Grading timed out for submission ${submission.id}. Mandatory tests incomplete.`);
        if (finalVerdict === Verdict.ACCEPTED) {
            finalVerdict = Verdict.JUDGE_ERROR;
            detailedMessage = "Judging budget exhausted before all mandatory test cases completed. Please retry.";
        }
        break;
    }

    const chunk = testcases.slice(i, i + CHUNK_SIZE);
    
    const results = await Promise.all(chunk.map(async (testcase, idxOffset) => {
        const index = i + idxOffset;
        const result = await submitToWandbox({ sourceCode: submission.code, language: submission.language, stdin: testcase.input }, {...options,allowPracticeFallback:false});
        const localVerdict = evaluateVerdict(result.status, result.stdout, testcase.expectedOutput, submission.problem?.checkerType || CheckerType.EXACT);
        return { index, testcase, result, localVerdict };
    }));

    for (const res of results) {
      fullTestResults.push({
        submissionId: submission.id,
        testcaseId: submission.problem?.testcases?.some(tc => tc.id === res.testcase.id) ? res.testcase.id : null,
        index: res.index,
        verdict: res.localVerdict,
        stdout: (res.testcase.isPublic === true || (res.testcase.isPublic !== false && res.testcase.type === 'SAMPLE')) && res.testcase.type !== 'HIDDEN' ? res.result.stdout?.substring(0, 500) || null : null,
        stderr: res.localVerdict === Verdict.COMPILATION_ERROR ? res.result.compile_output?.substring(0, 500) || null : (res.testcase.isPublic === true || (res.testcase.isPublic !== false && res.testcase.type === 'SAMPLE')) && res.testcase.type !== 'HIDDEN' ? res.result.stderr?.substring(0, 500) || null : null
      });

      if (res.localVerdict === Verdict.JUDGE_ERROR || (res.localVerdict !== Verdict.ACCEPTED && finalVerdict === Verdict.ACCEPTED)) {
        finalVerdict = res.localVerdict;
        detailedMessage = res.localVerdict===Verdict.JUDGE_ERROR?'The execution provider could not complete grading. This is not a wrong answer. Please retry.':res.localVerdict === Verdict.COMPILATION_ERROR ? res.result.compile_output || 'Compilation error' : `Failed on testcase ${res.index + 1}`;
      }
    }

    if (finalVerdict !== Verdict.ACCEPTED) {
        break;
    }
  }

  // Even the last provider batch can cross the grading deadline.
  if(finalVerdict===Verdict.ACCEPTED&&(fullTestResults.length!==testcases.length||Date.now()-gradingStartTime>MAX_GRADING_TIME_MS)){
    finalVerdict=Verdict.JUDGE_ERROR;detailedMessage='Judging budget exhausted before all mandatory tests completed. Please retry.';
  }
  const final=await finishJudge(submission.id,finalVerdict,detailedMessage||`Passed all ${testcases.length} system tests!`,fullTestResults);
  const judged=final.submission;
  const standings=final.applied&&submission.contestId?await recomputeContestStandings(submission.contestId,{forceRefresh:true,participantId:submission.participantId}).catch(()=>null):null;
  if (final.applied && judged.verdict === Verdict.ACCEPTED) {
    const descriptionForAi = submission.contestProblem?.customDescription || submission.problem?.description || submission.contestProblem?.titleSnapshot || 'No description available.';
    analyzeSubmissionLogic(judged.id, descriptionForAi, submission.code)
      .catch(err => console.error("AI Analysis failed in background:", err));
  }

  return { submission: judged, standings, testResults: final.testResults };
}

export async function executeSubmission(sourceCode: string, language: string, input: string, expectedOutput?: string) {
  const result = await submitToWandbox({ sourceCode, language, stdin: input },{allowPracticeFallback:true});
  
  if (result.status === 'COMPILATION_ERROR') {
    return { verdict: 'COMPILATION_ERROR', compileError: result.compile_output };
  }
  if (result.status === 'TIME_LIMIT_EXCEEDED') {
    return { verdict: 'TIME_LIMIT_EXCEEDED', stderr: result.stderr };
  }
  if (result.status === 'RUNTIME_ERROR') {
    return { verdict: 'RUNTIME_ERROR', stderr: result.stderr };
  }

  if (result.status === 'JUDGE_ERROR') {
    return { verdict: 'JUDGE_ERROR', stderr: result.stderr };
  }
  if(result.status!=='ACCEPTED'||typeof result.stdout!=='string')return {verdict:'JUDGE_ERROR',stderr:'Invalid execution response.'};
  let verdict = 'EXECUTED';
  if (typeof expectedOutput==='string')verdict=outputsMatch(result.stdout,expectedOutput)?'ACCEPTED':'WRONG_ANSWER';

  return { verdict, stdout: result.stdout, stderr: result.stderr };
}