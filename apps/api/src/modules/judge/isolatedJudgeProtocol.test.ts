import {aggregateIsolatedReceipts,buildIsolatedCase,evaluateIsolatedReceipt,ISOLATED_PROTOCOL} from './isolatedJudgeProtocol';
const defaultInput={jobId:'a'.repeat(32),language:'python',sourceCode:'print(6*7)',stdin:'',expectedOutput:'42',
  checker:'EXACT',visibility:'HIDDEN',limits:{cpuMs:1000,wallMs:2000,memoryKiB:65536,outputBytes:1024}};
const build=(overrides={})=>buildIsolatedCase({...defaultInput,...overrides})!;
const receipt=(c=build(),overrides={})=>({protocol:ISOLATED_PROTOCOL,jobId:c.request.jobId,requestDigest:c.request.requestDigest,
  runtime:c.request.runtime,status:'EXECUTED',stdout:'42\n',stderr:'debug',compileOutput:'',exitCode:0,signal:null,
  cpuMs:2,wallMs:10,memoryKiB:4096,limitEvidence:'none',outputComplete:true,...overrides});

describe('review-only isolated judge contract',()=>{
  it('keeps expected answer, visibility and grading entirely backend-side',()=>{
    const c=build();
    expect(Object.keys(c.request)).toEqual(['protocol','jobId','language','runtime','sourceCode','stdin','limits','requestDigest']);
    expect(c.request).not.toHaveProperty('expectedOutput');
    expect(c.request).not.toHaveProperty('visibility');
    expect(c.request.requestDigest).not.toEqual(build({stdin:'x'}).request.requestDigest);
    expect(c.request.requestDigest).not.toEqual(build({sourceCode:'print(41)'}).request.requestDigest);
    expect(c.request.requestDigest).not.toEqual(build({jobId:'b'.repeat(32)}).request.requestDigest);
    expect(c.request.requestDigest).not.toEqual(build({limits:{...defaultInput.limits,cpuMs:900}}).request.requestDigest);
    expect(build({expectedOutput:'other'}).request.requestDigest).toBe(c.request.requestDigest);
  });
  it('matches the Python adapter golden UTF-8 request digest',()=>{
    const c=build({sourceCode:'print(6*7)\n',limits:{cpuMs:1000,wallMs:3000,memoryKiB:65536,outputBytes:64000}});
    expect(c.request.requestDigest).toBe('c19ca4ac670300475290baa7a97fd4a209e9316d26cf167928197348e2f2ea58');
  });
  it('allows reviewed runtimes and rejects malformed or oversized inputs',()=>{
    expect(build({language:'cpp'}).request.runtime).toBe('gcc-13.3.0');
    for(const v of [{language:'java'},{jobId:'not-id'},{sourceCode:' '},{sourceCode:'é'.repeat(50001)},
      {stdin:'x'.repeat(64001)},{stdin:'\ud800'},{checker:'FLOAT'},{visibility:'unknown'},
      {limits:{...defaultInput.limits,wallMs:500}},{limits:{...defaultInput.limits,memoryKiB:999999}}])
      expect(buildIsolatedCase({...defaultInput,...v})).toBeNull();
  });
  it('uses comparator and hides every hidden result, even diagnostic text',()=>{
    const c=build();
    expect(evaluateIsolatedReceipt(c,receipt(c))).toMatchObject({verdict:'ACCEPTED',stdout:null,stderr:null,compileOutput:null});
    expect(evaluateIsolatedReceipt(c,receipt(c,{stdout:'41'}))).toMatchObject({verdict:'WRONG_ANSWER',stdout:null,stderr:null});
    const publicCase=build({checker:'TOKEN',visibility:'PUBLIC',expectedOutput:'1 2'});
    expect(evaluateIsolatedReceipt(publicCase,receipt(publicCase,{stdout:' 1\n2\n'}))).toMatchObject({verdict:'ACCEPTED',stdout:' 1\n2\n',stderr:'debug'});
    const silent=build({expectedOutput:''});
    expect(evaluateIsolatedReceipt(silent,receipt(silent,{stdout:''})).verdict).toBe('ACCEPTED');
  });
  it('keeps retained public diagnostics valid for PostgreSQL text/JSONB',()=>{
    const c=build({visibility:'PUBLIC',expectedOutput:'42'});
    const raw='x'.repeat(499)+'😀'+'tail';
    const result=evaluateIsolatedReceipt(c,receipt(c,{stderr:raw,stdout:'42\u0000'}));
    expect(result.verdict).toBe('WRONG_ANSWER');
    expect(result.stdout).toBe('42�');
    expect(result.stderr).toBe('x'.repeat(499)+'😀');
  });
  it('maps terminal statuses with explicit limit evidence, not guessed signals',()=>{
    const c=build();
    const cases=[
      [{status:'COMPILE_ERROR',exitCode:1,stdout:'',compileOutput:'syntax'},'COMPILATION_ERROR'],
      [{status:'TIME_LIMIT',exitCode:null,signal:9,limitEvidence:'time'},'TIME_LIMIT_EXCEEDED'],
      [{status:'MEMORY_LIMIT',exitCode:null,signal:9,limitEvidence:'memory'},'MEMORY_LIMIT_EXCEEDED'],
      [{status:'OUTPUT_LIMIT',exitCode:null,signal:9,limitEvidence:'output',outputComplete:false},'RUNTIME_ERROR'],
      [{status:'OUTPUT_LIMIT',exitCode:0,limitEvidence:'output',outputComplete:false},'RUNTIME_ERROR'],
      [{status:'RUNTIME_ERROR',exitCode:7},'RUNTIME_ERROR'],
      [{status:'RUNTIME_ERROR',exitCode:null,signal:9},'RUNTIME_ERROR']
    ] as const;
    for(const [override,verdict] of cases)expect(evaluateIsolatedReceipt(c,receipt(c,override)).verdict).toBe(verdict);
    expect(evaluateIsolatedReceipt(c,receipt(c,{status:'COMPILE_ERROR',exitCode:1,stdout:'',compileOutput:'hidden'})).compileOutput).toBeNull();
  });
  it('fails closed for wrong job, digest, toolchain, malformed status, resource inconsistency or truncation',()=>{
    const c=build();
    for(const override of [{jobId:'b'.repeat(32)},{requestDigest:'f'.repeat(64)},{runtime:'other'},
      {status:'ACCEPTED'},{status:'UNKNOWN'},{exitCode:1},{signal:9},{outputComplete:false},{cpuMs:1001},{wallMs:2001},
      {memoryKiB:65537},{stdout:'x'.repeat(1025)},{status:'MEMORY_LIMIT',limitEvidence:'time',exitCode:1},
      {status:'COMPILE_ERROR',exitCode:1,stdout:'unexpected'},{extra:'x'}])
      expect(evaluateIsolatedReceipt(c,receipt(c,override)).verdict).toBe('JUDGE_ERROR');
    const mutated=build();mutated.request.sourceCode='print(43)';
    expect(evaluateIsolatedReceipt(mutated,receipt(c)).verdict).toBe('JUDGE_ERROR');
    expect(evaluateIsolatedReceipt(c,null).verdict).toBe('JUDGE_ERROR');
  });
  it('requires all uniquely bound receipts before aggregating an acceptance',()=>{
    const a=build(),b=build({jobId:'b'.repeat(32),expectedOutput:'42'});
    expect(aggregateIsolatedReceipts([a,b],[receipt(b),receipt(a)]).verdict).toBe('ACCEPTED');
    expect(aggregateIsolatedReceipts([a,b],[receipt(a),receipt(b,{stdout:'41'})]).verdict).toBe('WRONG_ANSWER');
    expect(aggregateIsolatedReceipts([a,b],[receipt(a)]).verdict).toBe('JUDGE_ERROR');
    expect(aggregateIsolatedReceipts([a,b],[receipt(a),receipt(a)]).verdict).toBe('JUDGE_ERROR');
    expect(aggregateIsolatedReceipts([a,b],[receipt(a,{stdout:'41'}),receipt(b,{runtime:'wrong'})]).verdict).toBe('JUDGE_ERROR');
    expect(aggregateIsolatedReceipts([],[]).verdict).toBe('JUDGE_ERROR');
  });
});
