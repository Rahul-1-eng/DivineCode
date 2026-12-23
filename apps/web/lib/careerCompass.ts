export const tracks = {
  software: {title:'Software engineering',description:'Algorithms, implementation, debugging and explaining engineering decisions.',tasks:[
    {id:'practice',title:'Solve a targeted DSA set',detail:'Solve problems without relying on hints, then explain time and space complexity.',href:'/training',minutes:40},
    {id:'systems',title:'Explain a system trade-off',detail:'Choose a cache or queue example and explain failure handling.',href:'/studio',minutes:25},
    {id:'project',title:'Prepare one project walkthrough',detail:'Describe your contribution, design decision, measurable result and limitations.',href:'/project-mentor',minutes:25},
    {id:'resume',title:'Review résumé against the vacancy',detail:'Use the local readability and keyword checks; revise only claims you can support.',href:'/resume',minutes:20},
    {id:'interview',title:'Rehearse a technical answer',detail:'Time your explanation and note one improvement for the next attempt.',href:'/recruiter/warmup',minutes:15}
  ]},
  ml: {title:'Machine learning & AI',description:'Data structures, experimental evidence, evaluation and responsible AI.',tasks:[
    {id:'practice',title:'Strengthen coding fundamentals',detail:'Practice arrays, graphs or dynamic programming; explain complexity.',href:'/training',minutes:35},
    {id:'systems',title:'Explain model evaluation and grounding',detail:'Describe a baseline, held-out evaluation, failure cases and trade-offs.',href:'/studio',minutes:30},
    {id:'project',title:'Prepare an experiment walkthrough',detail:'Explain the dataset, split, metric, baseline, results and limits. Avoid unsupported claims.',href:'/project-mentor',minutes:30},
    {id:'resume',title:'Review résumé and evidence',detail:'Match real project results and tools to the role; keep private data out of the review.',href:'/resume',minutes:20},
    {id:'interview',title:'Rehearse an ML project explanation',detail:'Explain a failed experiment and what you would evaluate next.',href:'/recruiter/warmup',minutes:15}
  ]},
  backend: {title:'Backend & platform engineering',description:'Data structures, scalability, observability and reliability.',tasks:[
    {id:'practice',title:'Solve an algorithm set',detail:'Practice hashing, graphs or heaps; discuss performance constraints.',href:'/training',minutes:35},
    {id:'systems',title:'Explain queues, caching and failure recovery',detail:'Compare a synchronous request with an asynchronous queue and discuss retry behavior.',href:'/studio',minutes:30},
    {id:'project',title:'Prepare a reliability walkthrough',detail:'Describe a real failure mode, what you measured, and how you verified the fix.',href:'/project-mentor',minutes:30},
    {id:'resume',title:'Review résumé for backend evidence',detail:'Prioritize demonstrated engineering outcomes over tool lists.',href:'/resume',minutes:20},
    {id:'interview',title:'Rehearse a system design answer',detail:'Clarify requirements, discuss limits and explain one trade-off.',href:'/recruiter/warmup',minutes:15}
  ]}
} as const;
export type Track = keyof typeof tracks;
export type TaskId = typeof tracks.software.tasks[number]['id'];
export type Plan = {track:Track;done:Partial<Record<Track,TaskId[]>>};
const roles=Object.keys(tracks) as Track[];
const taskIds=tracks.software.tasks.map(t=>t.id);
export const emptyPlan=():Plan=>({track:'software',done:{}});
export function planKey(user?:{id?:string;email?:string|null},signedIn=false):string|null{
  const id=user?.id||user?.email;
  return signedIn ? id?'dc:career:v1:account:'+encodeURIComponent(id):null : 'dc:career:v1:guest';
}
export function decodePlan(raw:string|null):Plan{
  try{
    const value=JSON.parse(raw||'null');
    if(!value||!roles.includes(value.track))return emptyPlan();
    const done:Plan['done']={};
    for(const role of roles)if(Array.isArray(value.done?.[role]))
      done[role]=taskIds.filter(id=>value.done[role].includes(id));
    return {track:value.track,done};
  }catch{return emptyPlan();}
}
export function toggleTask(plan:Plan,id:TaskId):Plan{
  const done=plan.done[plan.track]||[];
  return {...plan,done:{...plan.done,[plan.track]:done.includes(id)?done.filter(t=>t!==id):[...done,id]}};
}
export type Evidence = {days:number;from:string;to:string;attempts:number;uniqueSolved:number;distinctProblems:number;sampleLimit:number;truncated:boolean;focus:{topic:string;tried:number;solved:number}[]};
const nat=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
export function validateEvidence(value:any):Evidence|null{
  const p=value?.period;
  if(value?.source!=='DivineCode internal judge'||!p||!nat(p.days)||p.days<1||typeof p.from!=='string'||typeof p.to!=='string'||!Number.isFinite(Date.parse(p.from))||!Number.isFinite(Date.parse(p.to))||Date.parse(p.from)>Date.parse(p.to)
   ||![value.attempts,value.uniqueSolved,value.distinctProblems,value.sampleLimit].every(nat)
   ||value.uniqueSolved>value.distinctProblems||value.distinctProblems>value.attempts||value.attempts>value.sampleLimit||typeof value.truncated!=='boolean'||!Array.isArray(value.focus))return null;
  const focus=value.focus.filter((t:any)=>t&&typeof t.topic==='string'&&t.topic.trim().length>0&&t.topic.length<=100&&nat(t.tried)&&nat(t.solved)&&t.tried>=3&&t.solved<t.tried&&t.tried<=value.distinctProblems).slice(0,3)
    .map((t:any)=>({topic:t.topic,tried:t.tried,solved:t.solved}));
  return {days:p.days,from:p.from,to:p.to,attempts:value.attempts,uniqueSolved:value.uniqueSolved,distinctProblems:value.distinctProblems,sampleLimit:value.sampleLimit,truncated:value.truncated,focus};
}
export function shareSummary(plan:Plan,evidence?:Evidence):string{
  const tasks=tracks[plan.track].tasks;
  const count=tasks.filter(t=>plan.done[plan.track]?.includes(t.id)).length;
  const lines=['DivineCode · Career Compass', 'Preparation track: '+tracks[plan.track].title,
    'Self-reported preparation: '+count+'/'+tasks.length+' activities marked complete.'];
  if(evidence)lines.push('Internal judged practice ('+evidence.days+' days, '+evidence.from.slice(0,10)+' to '+evidence.to.slice(0,10)+'): '+evidence.uniqueSolved+'/'+evidence.distinctProblems+' distinct problems solved; '+evidence.attempts+' judged attempts.',
    'Sample limited to the latest '+evidence.sampleLimit+' eligible attempts'+(evidence.truncated?' (capped; older attempts excluded).':'.'));
  else lines.push('Judged practice evidence not included.');
  lines.push('Copied self-reported summary; not an independently authenticated credential, hiring score, or proof of authorship.');
  return lines.join('\n');
}
