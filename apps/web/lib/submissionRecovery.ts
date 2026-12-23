export type Receipt={state:'unconfirmed'|'pending'|'terminal';submissionId?:string;status?:string;verdict?:string;startedAt:number};
export type ReceiptResponse={id:string;status:string;verdict:string;contestId?:string;contestProblemId?:string};
const validId=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=128&&/^[a-zA-Z0-9_-]+$/.test(v);
const terminal=(status:unknown)=>status==='FINISHED'||status==='FAILED';
export const receiptTerminal=terminal;
export function receiptKey(account:unknown,contest:unknown,problem:unknown){
 return typeof account==='string'&&account.length>0&&validId(contest)&&validId(problem)?JSON.stringify(['dc:submission-receipt:v1',account,contest,problem]):'';
}
export function readReceipt(value:unknown):Receipt|null{
 if(!value||typeof value!=='object')return null;
 const r=value as Receipt;
 if(!['unconfirmed','pending','terminal'].includes(r.state)||!Number.isSafeInteger(r.startedAt)||r.startedAt<0)return null;
 if(r.state==='unconfirmed')return {state:r.state,startedAt:r.startedAt};
 if(!validId(r.submissionId))return null;
 if(r.state==='terminal'&&(!terminal(r.status)||typeof r.verdict!=='string'||!r.verdict||r.verdict.length>80))return null;
 return {state:r.state,submissionId:r.submissionId,startedAt:r.startedAt,status:r.status,verdict:r.verdict};
}
export function confirmedReceipt(id:unknown,startedAt:number):Receipt|null{
 return validId(id)?{state:'pending',submissionId:id,startedAt}:null;
}
export function applyStatus(previous:Receipt,value:unknown,contestId?:string,problemId?:string):Receipt|null{
 if(!value||typeof value!=='object')return null;
 const s=value as ReceiptResponse;
 if(!previous.submissionId||s.id!==previous.submissionId||!['QUEUED','RUNNING','FINISHED','FAILED'].includes(s.status)||typeof s.verdict!=='string'||!s.verdict||s.verdict.length>80)return null;
 if(contestId!==undefined&&s.contestId!==contestId||problemId!==undefined&&s.contestProblemId!==problemId)return null;
 if(previous.state==='terminal')return previous;
 return {...previous,state:terminal(s.status)?'terminal':'pending',status:s.status,verdict:s.verdict};
}
export function submissionBlocked(r:Receipt|null){return !!r&&r.state!=='terminal';}
