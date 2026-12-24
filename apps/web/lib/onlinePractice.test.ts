import {externalPracticePayload,externalPracticeIssue,readExternalPracticeResult,RETENTION_CONSENT,practiceRuntime} from './onlinePractice';
test('explicit consent required and no problem, expected, rating, or account identifiers sent',()=>{
 expect(externalPracticePayload('print(42)','python','',false)).toBeNull();
 expect(externalPracticePayload('print(42)','python','',true)).toEqual({code:'print(42)',language:'python',stdin:'',consent:RETENTION_CONSENT});
 expect(externalPracticePayload('x','__proto__','',true)).toBeNull();
 expect(practiceRuntime('cpp')).toBe('g++-15');
});
test('uses byte limits, rejects NUL and blank source',()=>{
 expect(externalPracticePayload('á'.repeat(50001),'python','',true)).toBeNull();
 expect(externalPracticePayload('x','cpp','\0',true)).toBeNull();
 expect(externalPracticePayload(' ','cpp','',true)).toBeNull();
});
test('result must be explicitly ungraded and match chosen runtime',()=>{
 const valid={provider:'OnlineCompiler.io',judged:false,compiler:'python-3.14',status:'completed',stdout:'',stderr:'42',exitCode:0,signal:null,truncated:true};
 expect(readExternalPracticeResult(valid,'python')).toMatchObject({judged:false,stdout:'',stderr:'42',truncated:true});
 for(const patch of [{judged:true},{judged:undefined},{provider:'Wandbox'},{compiler:'nodejs-24'},{exitCode:1},{signal:9},{stdout:undefined}])
  expect(readExternalPracticeResult({...valid,...patch},'python')).toBeNull();
});

test('clickable validation explains the actual blocker without permitting an invalid request',()=>{
 expect(externalPracticeIssue('', 'python','print(6*7)',true)).toMatch(/main code editor/i);
 expect(externalPracticeIssue('print(6*7)','python','',false)).toMatch(/consent/i);
 expect(externalPracticeIssue('x','unsupported','',true)).toMatch(/supported language/i);
 expect(externalPracticeIssue('print(6*7)','python','x'.repeat(64001),true)).toMatch(/64 KB/i);
 expect(externalPracticeIssue('print(6*7)','python','',true)).toBeNull();
});
