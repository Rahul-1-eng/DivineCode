import {answerIndices,normalizedJudgeLanguage,outputsMatch,parseMcqSubmission,readWandboxResult,validExecutionInput} from './judgeProtocol';

test('stdout alone determines comparison, compiler warnings are not errors',()=>{
  const r=readWandboxResult({status:'0',program_output:'42\n',program_error:'debug',program_message:'42\ndebug',compiler_error:'warning'});
  expect(r).toEqual({status:'ACCEPTED',stdout:'42\n',stderr:'debug'});
  expect(outputsMatch(r.stdout!,'42')).toBe(true);
  expect(outputsMatch(r.stdout!,'42\ndebug')).toBe(false);
});
test('malformed, ambiguous and terminated runs never become acceptance',()=>{
  expect(readWandboxResult({status:'0',program_message:'42'}).status).toBe('JUDGE_ERROR');
  expect(readWandboxResult({status:'0',program_error:'42',program_message:'42'})).toEqual({status:'ACCEPTED',stdout:'',stderr:'42'});
  for(const bad of [{},{status:'unknown'},{status:'0',program_output:4},{status:null},['bad']])expect(readWandboxResult(bad).status).toBe('JUDGE_ERROR');
  expect(readWandboxResult({signal:'SIGKILL'}).status).toBe('TIME_LIMIT_EXCEEDED');
  expect(readWandboxResult({status:'137'}).status).toBe('TIME_LIMIT_EXCEEDED');
  expect(readWandboxResult({status:'0',signal:'SIGSEGV'}).status).toBe('RUNTIME_ERROR');
  expect(readWandboxResult({status:'1',compiler_error:'error: invalid code'}).status).toBe('COMPILATION_ERROR');
  expect(readWandboxResult({status:'1'}).status).toBe('RUNTIME_ERROR');
});
test('explicit empty expectation, leading whitespace and token checker are meaningful',()=>{
  expect(outputsMatch('','')).toBe(true);expect(outputsMatch('unexpected','')).toBe(false);
  expect(outputsMatch('  42','42')).toBe(false);
  expect(outputsMatch('42  \r\n','42')).toBe(true);
  expect(outputsMatch('1\n 2','1 2','TOKEN')).toBe(true);
  expect(outputsMatch('1\n 2','1 2','EXACT')).toBe(false);
});
test('reject unsupported execution and invalid or coerced MCQ selections',()=>{
  expect(normalizedJudgeLanguage('CPP')).toBe('c++');
  expect(validExecutionInput('x','unknown','')).toBe(false);
  expect(validExecutionInput('x','python','','')).toBe(true);
  expect(parseMcqSubmission('1')).toEqual([1]);
  for(const value of ['[null]','["1"]','[1,1]','1foo','[-1]','false'])expect(parseMcqSubmission(value)).toBeNull();
  expect(parseMcqSubmission('null')).toEqual([]);
  expect(answerIndices([2],2)).toBeNull();
  expect(answerIndices([1,0],2)).toEqual([0,1]);
});
