import {useMemo,useState} from 'react';
import type {Notebook,SetData} from '../lib/training';
import {binarySearchStep,chooseRecommendation,GOALS,Goal,Minutes,readPreferences,SEARCH_ARRAY,SearchStep,studySession,topicProgress,EvidenceTopic} from '../lib/learningCompass';
import css from './LearningCompass.module.css';
import {FocusSession,AlgorithmLabs} from './FocusStudio';
const drills:Record<string,string>={'two pointers':'window','binary search':'search','data structures':'prefix','graphs':'graph','dp':'dp'};

export default function LearningCompass({book,data,evidence,storage,today,signedIn,busy,start,review}:{book:Notebook;data?:SetData;evidence?:EvidenceTopic[];storage:string;today:string;signedIn:boolean;busy:boolean;start:(topic:string,target:number,size:number)=>void;review:()=>void}){
 const [prefs,setPrefs]=useState(()=>readPreferences(storage));
 function choose(next:typeof prefs){setPrefs(next);try{localStorage.setItem(storage+':compass:v1',JSON.stringify(next));}catch{}}
 const progress=useMemo(()=>topicProgress(book,prefs.goal,today,evidence,data?.focus),[book,prefs.goal,today,evidence,data?.focus]);
 const next=chooseRecommendation(book,progress,today);
 const minutes=studySession(prefs.minutes);
 const target=Number.isInteger(book.choices.target)&&book.choices.target>=800&&book.choices.target<=3500?book.choices.target:1200;
 const completed=progress.filter(p=>p.completed>=3).length;
 return <section id="learning-compass" className={css.root} aria-labelledby="compass-title">
  <header className={css.header}><div><small>LEARNING COMPASS · YOUR NEXT STEP</small><h2 id="compass-title">Know what to practice next.</h2><p>A guided learning path combining your own practice notebook and available judged evidence. No AI calls or paid services required.</p></div>
   <div className={css.counter}><strong>{completed}/{progress.length}</strong><span>practice milestones</span><progress value={completed} max={progress.length} aria-label="Practice milestones complete"/></div></header>
  <div className={css.controls}><label>Learning goal<select value={prefs.goal} onChange={e=>choose({...prefs,goal:e.target.value as Goal})}>{Object.entries(GOALS).map(([id,g])=><option key={id} value={id}>{g.label}</option>)}</select></label>
   <label>Time available<select value={prefs.minutes} onChange={e=>choose({...prefs,minutes:+e.target.value as Minutes})}>{[15,30,60].map(n=><option key={n} value={n}>{n} minutes</option>)}</select></label></div>
  <section className={css.recommendation} aria-label="Recommended next action"><div><span className={css.kicker}>{next.source}</span>
   <h3>{next.kind==='review'?'Revisit your due problems':next.kind==='focus'?'Focus on '+next.topic?.topic.title:next.kind==='stretch'?'Review and stretch':'Start with '+next.topic?.topic.title}</h3>
   <p>{next.reason}</p>{next.topic&&<p>{next.topic.topic.concept}</p>}
   <div className={css.session}><span><b>{minutes.warm}m</b> Trace</span><span><b>{minutes.solve}m</b> Attempt</span><span><b>{minutes.review}m</b> Reflect</span></div>
   <p className={css.fine}>Target rating {target}. Pick one problem if your session is short; the set offers choices.</p>
   {next.kind==='review'?<button className={css.primary} onClick={review}>Open due reviews</button>:<button className={css.primary} disabled={busy||!next.topic} onClick={()=>next.topic&&start(next.topic.topic.id,target,minutes.size)}>Build recommended set</button>}</div>
   <div className={css.tip}><span>SESSION CHECKPOINT</span><strong>{next.topic?.topic.exercise||'Re-solve one due question without reading your old solution.'}</strong><p>Mark a problem done only after attempting it. Schedule a review when you need a hint or struggle.</p></div></section>
  <FocusSession minutes={prefs.minutes} storage={storage} book={book} today={today} review={review}/>
  <div className={css.evidence}><span>Evidence is separate from your checkmarks.</span>{signedIn?<a href="#skill-passport">{evidence?'Refresh private skill evidence':'Load private skill evidence'}</a>:<a href="/signin">Sign in for judged evidence</a>}</div>
  <div className={css.cards} aria-label="Topic roadmap">{progress.map((p,i)=><div role="group" aria-label={p.topic.title+' practice milestone'} key={p.topic.id} className={css.node} data-next={next.topic?.topic.id===p.topic.id} data-done={p.completed>=3}>
    <div className={css.nodeHead}><span className={css.number}>{String(i+1).padStart(2,'0')}</span><div><h3>{p.topic.title}</h3><small>{p.completed>=3?'Milestone marked complete':p.completed?'In progress':'Not started'}</small></div></div>
    <progress value={Math.min(3,p.completed)} max={3} aria-label={p.topic.title+' self-marked milestone'}/><small>{p.completed} self-marked distinct problem{p.completed===1?'':'s'} · milestone 3{p.due?' · '+p.due+' review due':''}</small>
    {p.judged&&<p className={css.judged}>Internal judge: {p.judged.solved}/{p.judged.tried} distinct accepted · {p.judged.topic}</p>}
    {p.contest&&<p className={css.judged}>Finished contests: {p.contest.solved}/{p.contest.tried} distinct accepted · {p.contest.topic}</p>}
    <p>{p.topic.concept}</p>{drills[p.topic.id]&&<a href={'/brahmastras?pattern='+drills[p.topic.id]} aria-label={'Guided drill for '+p.topic.title}>Explore guided drill →</a>}<button disabled={busy} onClick={()=>start(p.topic.id,target,minutes.size)}>Practice {p.topic.title}</button>
  </div>)}</div>
  <p className={css.fine}>Milestones are personal notebook checkmarks, not verified mastery or a rating. Judged counts are bounded recent samples; topics can overlap and are never added into a combined score. Preferences and notebook checkmarks are scoped to this browser/account.</p>
  <BinarySearchLab/>
  <AlgorithmLabs/>
 </section>;
}

function BinarySearchLab(){
 const [target,setTarget]=useState(23);
 const [step,setStep]=useState<SearchStep>();
 return <details className={css.lab}><summary>Interactive concept lab · Binary search</summary><p>Try a sorted array. Watch how the search interval shrinks at each comparison. The lab uses an original example and works without network calls.</p>
  <label>Search target <select value={target} onChange={e=>{setTarget(+e.target.value);setStep(undefined);}}>{[2,14,23,31,17].map(n=><option key={n}>{n}</option>)}</select></label>
  <div className={css.cells} aria-label="Sorted array">{SEARCH_ARRAY.map((v,i)=><div key={v} data-active={!step||i>=step.left&&i<=step.right} data-mid={step?.mid===i} data-found={step?.done&&step.found&&step.mid===i}><small>{i}</small><b>{v}</b><span>{step?.mid===i?'mid':step&&i===step.left?'L':step&&i===step.right?'R':' '}</span></div>)}</div>
  <p aria-live="polite" role="status">{step?.message||'Start with the entire sorted interval: index 0 through '+(SEARCH_ARRAY.length-1)+'.'}</p>
  <div className={css.labActions}><button disabled={step?.done} onClick={()=>setStep(old=>binarySearchStep(SEARCH_ARRAY,target,old))}>{step?'Next comparison':'Start search'}</button><button onClick={()=>setStep(undefined)}>Reset lab</button></div>
 </details>;
}
