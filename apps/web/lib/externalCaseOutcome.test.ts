import {ExternalPracticeResult,externalCaseOutcome} from './onlinePractice';
const result:ExternalPracticeResult={provider:'OnlineCompiler.io',judged:false,compiler:'python-3.14',status:'completed',stdout:'42\n',stderr:'',exitCode:0,signal:null,truncated:false};
test('matches only full successful output with expected; never claims official verdict',()=>{
 expect(externalCaseOutcome(result,'42')).toBe('Match (ungraded)');
 expect(externalCaseOutcome(result,'41')).toBe('Different (ungraded)');
 expect(externalCaseOutcome(result,'')).toBe('Ran with no expected output (ungraded)');
 expect(externalCaseOutcome({...result,truncated:true},'42')).toBe('Output incomplete (ungraded)');
 expect(externalCaseOutcome({...result,status:'program_error',exitCode:1},'42')).toBe('Program error (ungraded)');
 expect(externalCaseOutcome({...result,stdout:' 42\n'},'42')).toBe('Different (ungraded)');
});
