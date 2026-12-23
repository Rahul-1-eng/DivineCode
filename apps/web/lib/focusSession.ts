import {studySession, type Minutes} from './learningCompass';

export const PHASES=['Trace','Attempt','Reflect'] as const;
export type Session={minutes:Minutes;phase:0|1|2|3;remaining:number;endsAt:number|null};
export function phaseSeconds(minutes:Minutes,phase:number){
 const s=studySession(minutes);
 return [s.warm,s.solve,s.review,0][phase]*60;
}
export function newSession(minutes:Minutes):Session{return {minutes,phase:0,remaining:phaseSeconds(minutes,0),endsAt:null};}
export function remainingSeconds(s:Session,now:number){return s.endsAt===null?s.remaining:Math.max(0,Math.min(s.remaining,Math.ceil((s.endsAt-now)/1000)));}
export function toggleTimer(s:Session,now:number):Session{
 const remaining=remainingSeconds(s,now);
 if(s.phase===3||remaining===0)return {...s,remaining,endsAt:null};
 return {...s,remaining,endsAt:s.endsAt===null?now+remaining*1000:null};
}
export function advanceSession(s:Session):Session{
 if(s.phase===3)return s;
 const phase=(s.phase+1) as Session['phase'];
 return {...s,phase,remaining:phaseSeconds(s.minutes,phase),endsAt:null};
}
export function validSession(input:unknown):Session|undefined{
 if(!input||typeof input!=='object')return;
 const s=input as Session;
 if(![15,30,60].includes(s.minutes)||![0,1,2,3].includes(s.phase)||!Number.isInteger(s.remaining)||s.remaining<0||s.remaining>phaseSeconds(s.minutes,s.phase))return;
 if(s.endsAt!==null&&(!Number.isSafeInteger(s.endsAt)||s.endsAt<0||s.remaining===0))return;
 return {minutes:s.minutes,phase:s.phase,remaining:s.remaining,endsAt:s.endsAt};
}
export const GRAPH:Record<string,string[]>={A:['B','C'],B:['A','D','E'],C:['A','F'],D:['B'],E:['B','F'],F:['C','E']};
export type BfsStep={queue:string[];visited:string[];current:string|null;added:string[]};
export function bfsTrace(start:string,graph=GRAPH):BfsStep[]{
 if(!Object.hasOwn(graph,start))return [];
 const visited=new Set([start]),queue=[start],steps:BfsStep[]=[{queue:[...queue],visited:Array.from(visited),current:null,added:[start]}];
 while(queue.length){
  const current=queue.shift()!,added:string[]=[];
  for(const next of graph[current]||[]){if(!Object.hasOwn(graph,next)||visited.has(next))continue;visited.add(next);queue.push(next);added.push(next);}
  steps.push({queue:[...queue],visited:Array.from(visited),current,added});
 }
 return steps;
}
export function stairTrace(n:number):number[]{
 if(!Number.isInteger(n)||n<0||n>20)return [];
 const ways=[1]; if(n>0)ways.push(1);
 for(let i=2;i<=n;i++)ways.push(ways[i-1]+ways[i-2]);
 return ways;
}
