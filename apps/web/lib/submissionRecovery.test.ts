import {applyStatus,confirmedReceipt,readReceipt,receiptKey,submissionBlocked} from './submissionRecovery';
test('scope isolates accounts, contests and problems and rejects malformed input',()=>{
 const a=receiptKey('alice@example.test','contest','problem');expect(a).toBeTruthy();
 expect(receiptKey('bob@example.test','contest','problem')).not.toEqual(a);expect(receiptKey('alice@example.test','contest','other')).not.toEqual(a);
 expect(receiptKey('', 'contest','problem')).toBe('');expect(receiptKey('alice','../bad','problem')).toBe('');
 expect(readReceipt({state:'terminal',submissionId:'s',startedAt:1,status:'RUNNING',verdict:'PENDING'})).toBeNull();
 expect(readReceipt({state:'pending',submissionId:'../bad',startedAt:1})).toBeNull();
});
test('unconfirmed request has no fabricated server ID and blocks repeat by default',()=>{
 const r=readReceipt({state:'unconfirmed',startedAt:1,submissionId:'untrusted'});expect(r).toEqual({state:'unconfirmed',startedAt:1});expect(submissionBlocked(r)).toBe(true);
 expect(confirmedReceipt(undefined,1)).toBeNull();
});
test('only a matching server result confirms a terminal verdict; no fallback to rejected',()=>{
 const r=confirmedReceipt('s1',1)!;
 expect(applyStatus(r,{id:'s2',status:'FINISHED',verdict:'ACCEPTED'})).toBeNull();
 expect(applyStatus(r,{id:'s1',status:'FINISHED',verdict:'ACCEPTED',contestId:'wrong',contestProblemId:'p'},'c','p')).toBeNull();
 const pending=applyStatus(r,{id:'s1',status:'RUNNING',verdict:'PENDING'})!;expect(submissionBlocked(pending)).toBe(true);
 const done=applyStatus(pending,{id:'s1',status:'FINISHED',verdict:'ACCEPTED'})!;expect(submissionBlocked(done)).toBe(false);expect(done.verdict).toBe('ACCEPTED');
 expect(applyStatus(done,{id:'s1',status:'RUNNING',verdict:'PENDING'})).toEqual(done);
 expect(applyStatus(r,{id:'s1',status:'UNKNOWN',verdict:'ACCEPTED'})).toBeNull();
});
