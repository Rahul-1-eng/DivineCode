// Execution protocol and comparator are intentionally independent of the DB/queue.
export type JudgeLanguage = 'c++'|'c'|'python'|'java'|'javascript';

export function normalizedJudgeLanguage(value:unknown):JudgeLanguage|null {
  if(typeof value!=='string')return null;
  const lang=value.trim().toLowerCase();
  if(lang==='cpp'||lang==='c++')return 'c++';
  if(lang==='c'||lang==='python'||lang==='java'||lang==='javascript')return lang;
  return null;
}

export function validExecutionInput(code:unknown,language:unknown,stdin?:unknown,expected?:unknown) {
  return typeof code==='string'&&!!code.trim()&&code.length<=100000&&normalizedJudgeLanguage(language)!==null&&
    (stdin===undefined||stdin===null||typeof stdin==='string'&&stdin.length<=64000)&&
    (expected===undefined||typeof expected==='string'&&expected.length<=64000);
}

export type ProviderResult={
  status:'ACCEPTED'|'COMPILATION_ERROR'|'TIME_LIMIT_EXCEEDED'|'RUNTIME_ERROR'|'JUDGE_ERROR';
  stdout?:string;stderr?:string;compile_output?:string;
};
const failedResponse=():ProviderResult=>({status:'JUDGE_ERROR',stderr:'Execution provider returned an incomplete or invalid response.'});

/** Wandbox's program_message combines stdout and stderr, so never grade it. */
export function readWandboxResult(raw:unknown):ProviderResult {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return failedResponse();
  const data=raw as Record<string,unknown>;
  for(const field of ['signal','compiler_error','compiler_output','compiler_message','program_output','program_error','program_message']){
    if(data[field]!==undefined&&typeof data[field]!=='string')return failedResponse();
  }
  const str=(field:string)=>typeof data[field]==='string'?data[field] as string:'';
  const signal=str('signal');
  const status=typeof data.status==='string'&&/^-?\d+$/.test(data.status)?Number(data.status):data.status;
  // A legitimate signal can arrive without an exit status. An unexplained
  // response or an inconsistent success signal must never produce acceptance.
  if(signal){
    if(/SIGKILL|SIGXCPU|CPU time limit exceeded|Killed/i.test(signal))return {status:'TIME_LIMIT_EXCEEDED',stderr:'Execution resource limit reached (time or memory).'};
    return {status:'RUNTIME_ERROR',stderr:str('program_error')||signal};
  }
  if(typeof status!=='number'||!Number.isSafeInteger(status))return failedResponse();
  if(status===137)return {status:'TIME_LIMIT_EXCEEDED',stderr:'Execution resource limit reached (time or memory).'};
  const stdout=str('program_output'),stderr=str('program_error');
  if(status!==0){
    const compilerError=str('compiler_error');
    if(compilerError&&!stdout&&!stderr&&!str('program_message'))return {status:'COMPILATION_ERROR',compile_output:compilerError};
    return {status:'RUNTIME_ERROR',stderr:stderr||str('program_message')||'Program exited with a nonzero status.'};
  }
  // stdout may be omitted for a silent program. If Wandbox only returns
  // combined nonempty output, the stdout cannot safely be inferred.
  if(data.program_output===undefined&&str('program_message')&&str('program_message')!==stderr)return failedResponse();
  return {status:'ACCEPTED',stdout,stderr};
}

/** Preserve meaningful leading whitespace; ignore trailing space and final newlines. */
export function normalizeExact(value:string) {
  return value.replace(/\r\n/g,'\n').replace(/\r/g,'\n').split('\n')
    .map(line=>line.replace(/[\t ]+$/,'')).join('\n').replace(/\n+$/,'');
}

export function outputsMatch(actual:string,expected:string,checker:'EXACT'|'TOKEN'='EXACT') {
  if(checker==='TOKEN')return actual.trim().split(/\s+/).join(' ')===expected.trim().split(/\s+/).join(' ');
  return normalizeExact(actual)===normalizeExact(expected);
}

export function answerIndices(value:unknown,optionCount?:number):number[]|null {
  if(!Array.isArray(value)||value.length>20||value.some(n=>!Number.isSafeInteger(n)||n<0||(optionCount!==undefined&&n>=optionCount))||new Set(value).size!==value.length)return null;
  return [...value].sort((a,b)=>a-b);
}
export function parseMcqSubmission(code:string):number[]|null {
  try{
    const raw:unknown=JSON.parse(code);
    // Legacy /submit sends one numeric index (or null if the timer expires).
    return answerIndices(raw===null?[]:typeof raw==='number'?[raw]:raw);
  }catch{return null;}
}
