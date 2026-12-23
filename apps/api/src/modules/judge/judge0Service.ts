/**
 * @file judge0Service.ts
 * @author Rahul Kumar Sahoo
 * @description Core application logic for the platform feature.
 */

import { CheckerType, SubmissionStatus, Verdict } from '@prisma/client';
import { prisma } from '../../prisma/client';
import { recomputeContestStandings } from '../standings/standingService';
import { analyzeSubmissionLogic, generateToughTestCases } from '../ai/aiService';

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
}

export async function submitToWandbox(input: { sourceCode: string; language: string; stdin: string; }, options: JudgeExecutionOptions = {}) {
  const normalizedLang = input.language.toLowerCase().replace('cpp', 'c++');
  const compiler = WANDBOX_COMPILERS[normalizedLang] || 'cpython-3.13.8';

  // Wandbox saves the source as prog.java, so `public class Main` fails to
  // compile ("should be declared in a file named Main.java"). Dropping the
  // top-level `public` keeps every standard submission working.
  const sourceCode = normalizedLang === 'java'
    ? input.sourceCode.replace(/public\s+(?=(?:final\s+|abstract\s+)*class\s)/g, '')
    : input.sourceCode;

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

    clearTimeout(timeoutId);

    if (!response.ok) {
      if (options.retryTransientFailures && (response.status === 429 || response.status >= 500)) {
        throw new Error(`Wandbox temporarily unavailable: ${response.status}`);
      }
      throw new Error(`Wandbox API rejected payload: ${response.status}`);
    }
    const data = await response.json();

    if (data.compiler_error || (data.status !== "0" && !data.program_message && !data.program_error)) {
      return { compile_output: data.compiler_error || data.compiler_message || 'Compilation Failed', status: 'COMPILATION_ERROR' };
    }

    if (data.status !== "0") {
      if (data.signal === "SIGKILL" || data.status === "137") {
        return { stderr: 'Time Limit Exceeded or Memory Limit Reached', status: 'TIME_LIMIT_EXCEEDED' };
      }
      return { stderr: data.program_error || data.program_message || 'Runtime Exception', status: 'RUNTIME_ERROR' };
    }

    return { stdout: data.program_message || '', stderr: data.program_error || '', status: 'ACCEPTED' };
  } catch (error: any) {
    clearTimeout(timeoutId);
    const transientFailure = error.name === 'AbortError' || error instanceof TypeError || /Wandbox temporarily unavailable/.test(error.message || '');
    if (options.retryTransientFailures && transientFailure) throw error;
    if (error.name === 'AbortError') {
      return { status: 'JUDGE_ERROR', stderr: 'Execution provider timed out' };
    }
    return { status: 'JUDGE_ERROR', stderr: 'Execution provider unavailable' };
  }
}

function normalizeOutput(value: string | null | undefined) {
  if (!value) return '';
  return String(value)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map(line => line.trimEnd())
    .join('\n')
    .trim(); 
}

function evaluateVerdict(status: string, stdout: string | null | undefined, expectedOutput: string, checkerType: CheckerType): Verdict {
  if (status === 'COMPILATION_ERROR') return Verdict.COMPILATION_ERROR;
  if (status === 'TIME_LIMIT_EXCEEDED') return Verdict.TIME_LIMIT_EXCEEDED;
  if (status === 'RUNTIME_ERROR') return Verdict.RUNTIME_ERROR;

  if (status === 'ACCEPTED') {
    const actual = normalizeOutput(stdout);
    const expected = normalizeOutput(expectedOutput);
    if (checkerType === CheckerType.EXACT || checkerType === CheckerType.TOKEN) {
      return actual === expected ? Verdict.ACCEPTED : Verdict.WRONG_ANSWER;
    }
  }
  return Verdict.JUDGE_ERROR;
}

export async function judgeQueuedSubmission(submissionId: string, options: JudgeExecutionOptions = {}) {
  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: { problem: { include: { testcases: { orderBy: { order: 'asc' } } } }, contestProblem: true }
  });

  if (!submission) throw new Error('Submission not found');
  if (submission.status === SubmissionStatus.FINISHED) {
    const testResults = await prisma.submissionTestResult.findMany({ where: { submissionId }, orderBy: { index: 'asc' } });
    // Relations contain hidden test cases and contest answer metadata.
    // Return the same scalar-only shape as newly completed submissions.
    const {problem: _problem, contestProblem: _contestProblem, ...publicSubmission}=submission;
    return { submission: publicSubmission, standings: null, testResults };
  }

  if (submission.language === 'mcq') {
    let correctIndices: number[] = [];
    
    if (submission.contestProblem?.interviewQuestionId) {
        const mcq = await prisma.interviewQuestion.findUnique({ where: { id: submission.contestProblem.interviewQuestionId } });
        correctIndices = mcq?.correctIndices || [];
    } else if (submission.contestProblem?.mcqData) {
        let data = submission.contestProblem.mcqData;
        if (typeof data === 'string') {
          try { data = JSON.parse(data); } catch(e) { data = {}; }
        }
        correctIndices = (data as any)?.correctIndices || [];
    }

    let isCorrect = false;
    try {
      let submitted: any;
      try {
        submitted = JSON.parse(submission.code);
      } catch (e) {
        const num = parseInt(submission.code, 10);
        submitted = !isNaN(num) ? [num] : [];
      }
      
      if (Array.isArray(submitted) && Array.isArray(correctIndices) && correctIndices.length > 0) {
        const sortedSubmitted = [...submitted].map(Number).sort((a, b) => a - b);
        const sortedCorrect = [...correctIndices].map(Number).sort((a, b) => a - b);
        isCorrect = JSON.stringify(sortedSubmitted) === JSON.stringify(sortedCorrect);
      } else {
        isCorrect = false;
      }
    } catch (parseError) {
      isCorrect = false;
    }

    const verdict = isCorrect ? Verdict.ACCEPTED : Verdict.WRONG_ANSWER;
    const judged = await prisma.submission.update({ where: { id: submission.id }, data: { status: 'FINISHED', verdict, judgeMessage: isCorrect ? 'Correct Answer' : 'Incorrect Answer', judgedAt: new Date() } });
    
    const standings = submission.contestId ? await recomputeContestStandings(submission.contestId,{forceRefresh:true,participantId:submission.participantId}) : null;
    return { submission: judged, standings };
  }

  if (submission.contestProblem?.requiresRedirect) {
    const judged = await prisma.submission.update({
      where: { id: submission.id },
      data: { status: 'FINISHED', verdict: Verdict.SKIPPED, judgeMessage: `External Platform URL. Redirecting...` }
    });
    return { submission: judged, standings: null };
  }

  let testcases: any[] = submission.problem?.testcases || [];
  
  if (testcases.length === 0 && submission.contestProblem?.customTestCases) {
     try {
         testcases = typeof submission.contestProblem.customTestCases === 'string' ? JSON.parse(submission.contestProblem.customTestCases) : submission.contestProblem.customTestCases;
     } catch (e) {}
  }

  // Grading must use every validated test. No AI-generated oracle or unchecked run is an acceptance.
  if (!Array.isArray(testcases) || !testcases.length || testcases.some(tc => typeof tc.input !== 'string' || typeof tc.expectedOutput !== 'string')) {
    const judged = await prisma.submission.update({
      where: { id: submission.id },
      data: { status: 'FINISHED', verdict: Verdict.JUDGE_ERROR, judgeMessage: 'No validated test cases are available. Ask the contest organizer.', judgedAt: new Date() }
    });
    return { submission: judged, standings: null, testResults: [] };
  }

 await prisma.submission.update({ where: { id: submission.id }, data: { status: 'RUNNING', verdict: Verdict.PENDING } });
  
  let finalVerdict: Verdict = Verdict.ACCEPTED;
  let detailedMessage = '';
  let fullTestResults = [];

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
        const result = await submitToWandbox({ sourceCode: submission.code, language: submission.language, stdin: testcase.input }, options);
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

      if (res.localVerdict !== Verdict.ACCEPTED && finalVerdict === Verdict.ACCEPTED) {
        finalVerdict = res.localVerdict;
        detailedMessage = res.localVerdict === Verdict.COMPILATION_ERROR ? res.result.compile_output || 'Compilation error' : `Failed on testcase ${res.index + 1}`;
      }
    }

    if (finalVerdict !== Verdict.ACCEPTED) {
        break;
    }
  }

  await prisma.submissionTestResult.createMany({ data: fullTestResults, skipDuplicates: true });

  const judged = await prisma.submission.update({
    where: { id: submission.id },
    // Explicitly cast 'any' to bypass TS 5.0 strict control-flow narrowing on Enums
    data: { status: 'FINISHED', verdict: finalVerdict as any, judgeMessage: detailedMessage || `Passed all ${testcases.length} system tests!`, judgedAt: new Date() }
  });

  const standings = submission.contestId ? await recomputeContestStandings(submission.contestId,{forceRefresh:true,participantId:submission.participantId}) : null;
  
  if (finalVerdict === Verdict.ACCEPTED) {
    const descriptionForAi = submission.contestProblem?.customDescription || submission.problem?.description || submission.contestProblem?.titleSnapshot || 'No description available.';
    analyzeSubmissionLogic(judged.id, descriptionForAi, submission.code)
      .catch(err => console.error("AI Analysis failed in background:", err));
  }

  return { submission: judged, standings, testResults: fullTestResults };
}

export async function executeSubmission(sourceCode: string, language: string, input: string, expectedOutput?: string) {
  const result = await submitToWandbox({ sourceCode, language, stdin: input });
  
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
  const actual = normalizeOutput(result.stdout);
  let verdict = 'EXECUTED';
  
  if (expectedOutput) {
    const expected = normalizeOutput(expectedOutput);
    verdict = actual === expected ? 'ACCEPTED' : 'WRONG_ANSWER';
  }

  return { verdict, stdout: result.stdout, stderr: result.stderr };
}