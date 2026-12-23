import type {Notebook, SetData} from './training';
export type Goal='foundation'|'contest'|'interview';
export type Minutes=15|30|60;
export type EvidenceTopic={topic:string;tried:number;solved:number};
export type Topic={id:string;title:string;aliases:string[];concept:string;exercise:string};
export const TOPIC_PATH:Topic[]=[
 {id:'implementation',title:'Implementation',aliases:['implementation','arrays','array','simulation','prefix sums'],concept:'Trace indices and boundaries; separate the invariant from the input parsing.',exercise:'Solve a simple simulation, then test the smallest and largest valid inputs.'},
 {id:'math',title:'Math & number theory',aliases:['math','number theory','gcd','modular arithmetic'],concept:'Write the mathematical relationship before optimizing.',exercise:'Test divisibility, parity and overflow before submitting.'},
 {id:'sortings',title:'Sorting & ordering',aliases:['sortings','sorting','sort','sorting algorithms'],concept:'Decide which ordering exposes the structure of the problem.',exercise:'Compare the answer before and after sorting; justify why order is safe to change.'},
 {id:'binary search',title:'Binary search',aliases:['binary search','binary-search'],concept:'Define a monotone predicate and maintain an interval invariant.',exercise:'Trace one unsuccessful search and test both endpoints.'},
 {id:'two pointers',title:'Two pointers & windows',aliases:['two pointers','sliding window','two-pointer'],concept:'Move each boundary only when the invariant allows it.',exercise:'Explain why no candidate interval is skipped.'},
 {id:'strings',title:'Strings',aliases:['strings','string','string matching'],concept:'Separate character frequencies, positions and repeated patterns.',exercise:'Check empty/single-character cases where allowed, duplicates and case sensitivity.'},
 {id:'greedy',title:'Greedy choices',aliases:['greedy','greedy algorithms'],concept:'Prove that a locally optimal decision leaves an optimal remaining problem.',exercise:'Find a counterexample to a plausible but wrong greedy strategy.'},
 {id:'data structures',title:'Data structures',aliases:['data structures','stack','queue','heap','hashing','hash map','fenwick tree','segment tree'],concept:'Choose the operations you need, then select a structure by complexity.',exercise:'Compare a map, stack or heap against a naive repeated scan.'},
 {id:'graphs',title:'Graphs & trees',aliases:['graphs','graph','trees','tree','bfs','dfs','dfs and similar','shortest paths','dsu'],concept:'Represent the state space, then identify the correct traversal or path algorithm.',exercise:'Test disconnected components, cycles and a single-vertex graph.'},
 {id:'dp',title:'Dynamic programming',aliases:['dp','dynamic programming','memoization'],concept:'Define state, recurrence, base cases and evaluation order.',exercise:'Start with brute force, identify overlapping states and verify the base cases.'}
];
export const GOALS:Record<Goal,{label:string;ids:string[]}>={
 foundation:{label:'Build foundations',ids:TOPIC_PATH.map(t=>t.id)},
 contest:{label:'Competitive programming',ids:['implementation','math','greedy','binary search','two pointers','sortings','graphs','dp','data structures','strings']},
 interview:{label:'Technical interviews',ids:['implementation','strings','two pointers','binary search','sortings','data structures','graphs','dp','greedy','math']}
};
const norm=(s:unknown)=>typeof s==='string'?s.trim().toLowerCase().replace(/[_-]/g,' ').replace(/\s+/g,' '):'';
export function canonicalTopic(value:unknown):string|undefined{
 const s=norm(value);return TOPIC_PATH.find(t=>t.aliases.some(a=>norm(a)===s))?.id;
}
function validEvidence(row:unknown):row is EvidenceTopic{
 if(!row||typeof row!=='object')return false;
 const r=row as EvidenceTopic;
 return typeof r.topic==='string'&&Number.isInteger(r.tried)&&Number.isInteger(r.solved)&&r.tried>0&&r.tried<=500&&r.solved>=0&&r.solved<=r.tried;
}
// Categories can overlap. Do not sum aliases or invent additional distinct attempts.
function evidenceFor(id:string,rows:unknown):EvidenceTopic|undefined{
 if(!Array.isArray(rows))return;
 return rows.filter(validEvidence).filter(r=>canonicalTopic(r.topic)===id).sort((a,b)=>b.tried-a.tried||a.solved-b.solved||a.topic.localeCompare(b.topic))[0];
}
const datePattern=/^\d{4}-\d{2}-\d{2}$/;
export type TopicProgress={topic:Topic;completed:number;due:number;judged?:EvidenceTopic;contest?:EvidenceTopic};
export function topicProgress(book:Notebook,goal:Goal,today:string,evidence?:EvidenceTopic[],focus?:SetData['focus']):TopicProgress[]{
 const entries=Object.values(book.entries||{}),selected=GOALS[goal].ids;
 return selected.map(id=>{
  const topic=TOPIC_PATH.find(t=>t.id===id)!;
  const done=new Set<string>(),due=new Set<string>();
  for(const e of entries){
   if(!e?.problem||typeof e.problem.id!=='string'||!Array.isArray(e.problem.tags)||!e.problem.tags.some(t=>canonicalTopic(t)===id))continue;
   if(typeof e.done==='string'&&datePattern.test(e.done)&&e.done<=today)done.add(e.problem.id);
   if(typeof e.due==='string'&&datePattern.test(e.due)&&e.due<=today)due.add(e.problem.id);
  }
  return {topic,completed:done.size,due:due.size,judged:evidenceFor(id,evidence),contest:evidenceFor(id,focus)};
 });
}
export type Recommendation={kind:'review'|'focus'|'learn'|'stretch';topic?:TopicProgress;reason:string;source:string};
export function chooseRecommendation(book:Notebook,progress:TopicProgress[],today:string):Recommendation{
 const due=Object.values(book.entries||{}).filter(e=>typeof e?.due==='string'&&datePattern.test(e.due)&&e.due<=today);
 if(due.length)return {kind:'review',topic:progress.find(p=>p.due>0),source:'Your review notebook',reason:due.length+' scheduled review'+(due.length===1?' is':'s are')+' due. Re-solve before taking on more.'};
 const needs=progress.flatMap(p=>[
  p.judged&&p.judged.tried>=3&&p.judged.solved<p.judged.tried?{p,e:p.judged,source:'Recent internal judged evidence'}:null,
  p.contest&&p.contest.tried>=2&&p.contest.solved<p.contest.tried?{p,e:p.contest,source:'Recent finished-contest evidence'}:null
 ].filter(Boolean) as {p:TopicProgress;e:EvidenceTopic;source:string}[])
 .sort((a,b)=>a.e.solved/a.e.tried-b.e.solved/b.e.tried||b.e.tried-a.e.tried||a.p.topic.id.localeCompare(b.p.topic.id));
 if(needs.length){const {p,e,source}=needs[0];return {kind:'focus',topic:p,source,reason:e.solved+' of '+e.tried+' distinct problems accepted in '+e.topic+'. Revisit the underlying pattern.'};}
 const next=progress.find(p=>p.completed<3);
 if(next)return {kind:'learn',topic:next,source:'Selected learning path and your notebook',reason:next.completed+' of 3 distinct practice problems self-marked complete in this milestone.'};
 return {kind:'stretch',topic:progress[0],source:'Your notebook milestones',reason:'All path milestones are marked complete. Revisit older problems or choose a slightly higher rating only when you can explain your solutions independently.'};
}
export function readPreferences(storage:string):{goal:Goal;minutes:Minutes}{
 try{const p=JSON.parse(localStorage.getItem(storage+':compass:v1')||'null');return {goal:p&&Object.hasOwn(GOALS,p.goal)?p.goal:'foundation',minutes:[15,30,60].includes(p?.minutes)?p.minutes:30};}
 catch{return {goal:'foundation',minutes:30};}
}
export function studySession(minutes:Minutes){
 const parts=minutes===15?[3,9,3]:minutes===30?[5,20,5]:[10,40,10];
 return {warm:parts[0],solve:parts[1],review:parts[2],size:minutes===60?5:3};
}
export const SEARCH_ARRAY=[2,5,9,14,18,23,31];
export type SearchStep={left:number;right:number;mid:number|null;message:string;done:boolean;found:boolean};
export function binarySearchStep(values:number[],target:number,state?:SearchStep):SearchStep{
 if(state?.done)return state;
 let l=state?state.left:0,r=state?state.right:values.length-1;
 if(state&&state.mid!==null){
  if(values[state.mid]===target)return {...state,done:true,found:true,message:'Found '+target+' at index '+state.mid+'.'};
  if(values[state.mid]<target)l=state.mid+1;else r=state.mid-1;
 }
 if(l>r)return {left:l,right:r,mid:null,done:true,found:false,message:'The interval is empty; '+target+' is not in the array.'};
 const mid=l+Math.floor((r-l)/2),v=values[mid];
 return {left:l,right:r,mid,done:false,found:false,message:v===target?'Middle value equals '+target+'. Confirm the match.':v<target?v+' is smaller than '+target+'. The target can only be to the right.':v+' is larger than '+target+'. The target can only be to the left.'};
}
