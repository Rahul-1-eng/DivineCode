export const SUBMIT_LANGUAGES=[['cpp','C++'],['c','C'],['python','Python'],['java','Java'],['javascript','JavaScript']] as const;
export function submitIds(contestId:unknown,problemId:unknown){
 const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=160&&/^[A-Za-z0-9_-]+$/.test(v);
 return id(contestId)&&id(problemId)?{contestId,problemId}:null;
}
export function submitEligibility(contest:any,problem:any,authenticated:boolean,now=Date.now()){
 if(!contest||!problem)return 'Select an available contest problem.';
 if(problem.contentAvailable===false)return 'This problem is not available to your account.';
 if(problem.requiresRedirect||problem.externalUrl)return 'This problem is judged on its official platform.';
 if(!authenticated)return 'Sign in before submitting.';
 const member=contest.viewerMember;
 if(typeof member?.id!=='string'||!member.id)return 'Register for this contest before submitting.';
 const creator=typeof contest.createdById==='string'&&!!contest.createdById&&member.userId===contest.createdById;
 if(member.isOfficial!==true&&!creator)return 'Your registration is awaiting approval.';
 const start=Date.parse(contest.startTime),end=Date.parse(contest.endTime);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return 'The contest schedule could not be verified.';
 if(now<start)return 'Submissions open when the contest starts.';
 if(now>=end||!['SCHEDULED','RUNNING','FROZEN'].includes(contest.status))return 'The contest submission window is closed.';
 if(problem.isLocked&&!creator)return 'This problem is locked.';
 return '';
}
export function mcqTimerSeconds(problem:any){
 const n=Number(problem?.mcqTimeLimitSeconds);
 return Number.isSafeInteger(n)&&n>0&&n<=86400?n:120;
}
export function mcqSelection(options:number[],choice:number,multiple:boolean){
 return multiple?(options.includes(choice)?options.filter(v=>v!==choice):[...options,choice]):[choice];
}
export function validLegacyPayload(code:string,language:string,isMCQ:boolean,selected:number[],optionCount:number,expired=false){
 if(isMCQ)return (expired||selected.length>0)&&selected.length<=20&&selected.every(v=>Number.isSafeInteger(v)&&v>=0&&v<optionCount)&&new Set(selected).size===selected.length;
 return !!code.trim()&&code.length<=100000&&SUBMIT_LANGUAGES.some(([value])=>value===language);
}
