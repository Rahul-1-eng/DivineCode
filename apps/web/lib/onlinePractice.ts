import {comparePracticeOutput} from './practiceResources';
export const RETENTION_CONSENT='onlinecompiler-practice-retention-v1';
export const ONLINE_PRIVACY_URL='https://onlinecompiler.io/privacy';
const runtimes:Record<string,string>={cpp:'g++-15','c++':'g++-15',c:'gcc-15',python:'python-3.14',java:'openjdk-25',javascript:'nodejs-24'};
export const practiceRuntime=(language:string)=>Object.prototype.hasOwnProperty.call(runtimes,language)?runtimes[language]:null;
export function externalPracticeIssue(code:string,language:string,stdin:string,consent:boolean){
  if(!practiceRuntime(language))return 'Select a supported language in the editor.';
  if(!code.trim())return 'Enter source code in the main code editor, not in program input.';
  if(code.includes('\0')||stdin.includes('\0'))return 'Remove NUL characters from the source code or program input.';
  if(new TextEncoder().encode(code).length>100000)return 'Source code exceeds the 100 KB limit.';
  if(new TextEncoder().encode(stdin).length>64000)return 'Program input exceeds the 64 KB limit.';
  if(!consent)return 'Tick the consent checkbox before running externally.';
  return null;
}
export function externalPracticePayload(code:string, language:string, stdin:string, consent:boolean){
  if(externalPracticeIssue(code,language,stdin,consent))return null;
  return {code,language,stdin,consent:RETENTION_CONSENT};
}
export type ExternalPracticeResult={
  provider:'OnlineCompiler.io';judged:false;compiler:string;status:'completed'|'program_error';
  stdout:string;stderr:string;exitCode:number;signal:number|null;truncated:boolean;
};
export function readExternalPracticeResult(data:unknown, language:string):ExternalPracticeResult|null{
  if(!data||typeof data!=='object'||Array.isArray(data))return null;
  const d=data as ExternalPracticeResult;
  if(d.provider!=='OnlineCompiler.io'||d.judged!==false||d.compiler!==practiceRuntime(language)||
  (d.status!=='completed'&&d.status!=='program_error')||!Number.isInteger(d.exitCode)||d.exitCode<0||d.exitCode>255||
  (d.exitCode===0)!==(d.status==='completed')||typeof d.stdout!=='string'||typeof d.stderr!=='string'||
  typeof d.truncated!=='boolean'||(d.signal!==null&&(!Number.isInteger(d.signal)||d.signal<1||d.signal>127||d.exitCode!==128+d.signal)))return null;
  return d;
}

// A local comparison for visible public/custom examples only. The provider
// receives source and stdin, never the expectation or any case identifier.
export function externalCaseOutcome(result:ExternalPracticeResult,expectedOutput:string){
  if(result.status!=='completed'||result.exitCode!==0||result.signal!==null)return 'Program error (ungraded)';
  if(result.truncated)return 'Output incomplete (ungraded)';
  if(expectedOutput==='')return 'Ran with no expected output (ungraded)';
  return comparePracticeOutput(result.stdout,expectedOutput)?'Match (ungraded)':'Different (ungraded)';
}
