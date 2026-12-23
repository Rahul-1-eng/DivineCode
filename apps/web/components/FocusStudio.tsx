import {useEffect,useState} from 'react';
import {advanceSession,bfsTrace,GRAPH,newSession,phaseSeconds,PHASES,remainingSeconds,stairTrace,toggleTimer,validSession} from '../lib/focusSession';
import type {Minutes} from '../lib/learningCompass';
import type {Notebook} from '../lib/training';
import css from './FocusStudio.module.css';

const guidance=['Trace an example by hand and identify the invariant.','Attempt a problem independently before revealing hints.','Write down the mistake, complexity, or one lesson for next time.'];
const format=(seconds:number)=>`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;

export function FocusSession({minutes,storage,book,today,review}:{minutes:Minutes;storage:string;book:Notebook;today:string;review:()=>void}){
 const key=storage+':focus-session:v1';
 const [session,setSession]=useState(()=>{try{return validSession(JSON.parse(localStorage.getItem(key)||'null'))||newSession(minutes);}catch{return newSession(minutes);}});
 const [now,setNow]=useState(Date.now);
 const [stored,setStored]=useState(true);
 useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(session));setStored(true);}catch{setStored(false);}},[session,key]);
 useEffect(()=>{if(session.endsAt===null)return;const tick=()=>{const t=Date.now();setNow(t);if(t>=session.endsAt!)setSession(current=>current.endsAt===session.endsAt?{...current,remaining:0,endsAt:null}:current);};tick();const id=setInterval(tick,1000);return()=>clearInterval(id);},[session.endsAt]);
 useEffect(()=>{setSession(current=>current.minutes!==minutes&&current.phase===0&&current.endsAt===null&&current.remaining===phaseSeconds(current.minutes,0)?newSession(minutes):current);},[minutes]);
 const remaining=remainingSeconds(session,now),complete=session.phase===3,expired=!complete&&remaining===0;
 const phaseLength=phaseSeconds(session.minutes,session.phase);
 const entries=Object.values(book.entries);
 const due=entries.filter(e=>e.due&&e.due<=today).length;
 const marked=entries.filter(e=>e.done===today).length;
 const notes=entries.filter(e=>typeof e.note==='string'&&e.note.trim()).length;
 const reset=()=>{setSession(newSession(minutes));setNow(Date.now());};
 return <section className={css.studio} aria-labelledby="focus-title">
   <div className={css.heading}><div><span className={css.eyebrow}>FOCUS STUDIO / 01</span><h3 id="focus-title">Make this session count.</h3><p>One clear step at a time. The timer is optional and never changes your rating.</p></div><span className={css.badge}>PRIVATE WORKSPACE</span></div>
   <div className={css.layout}>
    <div className={css.timerPanel}>
      <div className={css.phases}>{PHASES.map((p,i)=><div key={p} data-state={session.phase>i?'done':session.phase===i?'active':'next'}><span>{session.phase>i?'✓':`0${i+1}`}</span><b>{p}</b><small>{phaseSeconds(session.minutes,i)/60}m</small></div>)}</div>
      <div className={css.clock}><div><span className={css.eyebrow}>{complete?'SESSION FINISHED':`${PHASES[Math.min(session.phase,2)]} · ${session.minutes} MIN PLAN`}</span><div className={css.time} role="timer" aria-label="Time remaining">{complete?'Done':format(remaining)}</div><p>{complete?'You marked all three stages complete.':guidance[session.phase]}</p></div><div className={css.ring} aria-hidden="true" style={{'--completion':`${complete?100:Math.round(100*(1-remaining/phaseLength))}%`} as React.CSSProperties}><span>{complete?'✓':`${session.phase+1}/3`}</span></div></div>
      <div className={css.buttons}>{!complete&&<><button disabled={expired} onClick={()=>{const t=Date.now();setNow(t);setSession(s=>toggleTimer(s,t));}}>{expired?'Time elapsed':session.endsAt!==null?'Pause timer':remaining===phaseLength?'Start timer':'Resume timer'}</button><button className={css.primary} onClick={()=>{setNow(Date.now());setSession(s=>advanceSession(s));}}>{session.phase===2?'Finish session':'Mark stage complete'}</button></>}<button onClick={reset}>{complete?'Start another session':`Reset to ${minutes} min`}</button></div>
      {expired&&<p role="status">Time is up. Continue at your own pace or mark this stage complete.</p>}
      {session.minutes!==minutes&&!complete&&<p>Your current session is {session.minutes} minutes. Reset to use the new {minutes}-minute plan.</p>}
      {!stored&&<p role="alert">Browser storage unavailable. The timer will reset when you leave.</p>}
      <small>Session stages are self-marked; timer expiry does not verify work or solve a problem. Saved on this browser only.</small>
    </div>
    <div className={css.scorePanel}><span className={css.eyebrow}>YOUR PRACTICE NOTEBOOK</span><div className={css.stats}><div><strong>{marked}</strong><span>Self-marked today</span></div><div><strong>{due}</strong><span>Reviews due</span></div><div><strong>{notes}</strong><span>Mistake notes</span></div></div><p>Review the ideas you struggled with before collecting new problems.</p><button disabled={!due} onClick={review}>Review due problems</button><a href="#practice-problems">Open practice workspace ↓</a></div>
   </div>
 </section>;
}
const positions:Record<string,[number,number]>={A:[150,30],B:[74,92],C:[226,92],D:[30,158],E:[120,158],F:[226,158]};
export function AlgorithmLabs(){
 const [source,setSource]=useState('A');const [bfs,setBfs]=useState(0);
 const trace=bfsTrace(source),frame=trace[bfs]||trace[0];
 const [stairs,setStairs]=useState(6);const [dp,setDp]=useState(0);const ways=stairTrace(stairs);
 return <section aria-labelledby="algorithm-labs-title" className={css.labs}>
  <div className={css.heading}><div><span className={css.eyebrow}>CONCEPT STUDIO / 02</span><h3 id="algorithm-labs-title">See the algorithm, not just the code.</h3><p>Original step-by-step visual experiments. No network requests or AI credits.</p></div></div>
  <div className={css.labGrid}>
   <details className={css.lab}><summary>Graph traversal · Breadth-first search</summary><p>BFS visits nodes in increasing distance from the source. Mark a node when it enters the queue, not when it leaves.</p>
    <label>Starting node<select value={source} onChange={e=>{setSource(e.target.value);setBfs(0);}}>{Object.keys(GRAPH).map(v=><option key={v}>{v}</option>)}</select></label>
    <svg className={css.graph} viewBox="0 0 300 190" role="img" aria-label="Six-node graph. A connects to B and C; B to D and E; C to F; E to F.">
      {Object.entries(GRAPH).flatMap(([v,neighbors])=>neighbors.filter(u=>v<u).map(u=><line key={v+u} x1={positions[v][0]} y1={positions[v][1]} x2={positions[u][0]} y2={positions[u][1]}/>))}
      {Object.entries(positions).map(([v,[x,y]])=><g key={v} data-node={v===frame.current?'current':frame.queue.includes(v)?'queued':frame.visited.includes(v)?'visited':'unseen'}><circle cx={x} cy={y} r="20"/><text x={x} y={y} dy=".35em" textAnchor="middle">{v}</text></g>)}
    </svg>
    <div className={css.legend}><span>Current: {frame.current||'none'}</span><span>Queue: {frame.queue.join(' → ')||'empty'}</span><span>Discovered: {frame.visited.join(', ')}</span></div>
    <p aria-live="polite">{bfs===0?`Enqueue ${source} and mark it discovered.`:`Visit ${frame.current}. ${frame.added.length?`Enqueue ${frame.added.join(', ')}.`:'No new neighbours.'}${bfs===trace.length-1?' Queue empty; traversal finished.':''}`}</p>
    <div className={css.buttons}><button disabled={bfs===trace.length-1} onClick={()=>setBfs(i=>i+1)}>Visit next node</button><button onClick={()=>setBfs(0)}>Reset graph</button></div>
   </details>
   <details className={css.lab}><summary>Dynamic programming · Climbing stairs</summary><p>Imagine climbing a staircase with one- or two-step moves. How many distinct sequences reach the top?</p>
    <label>Number of stairs<select value={stairs} onChange={e=>{setStairs(+e.target.value);setDp(0);}}>{[4,5,6,7,8].map(n=><option key={n}>{n}</option>)}</select></label>
    <div className={css.dpCells} aria-label="Dynamic programming table">{ways.map((w,i)=><div key={i} data-cell={i===dp?'current':i===dp-1||i===dp-2?'previous':i<dp?'known':'unknown'}><small>dp[{i}]</small><b>{i<=dp?w:'?'}</b></div>)}</div>
    <p aria-live="polite">{dp===0?'dp[0] = 1: one empty sequence at ground level.':dp===1?'dp[1] = 1: take a single step.':`dp[${dp}] = ${ways[dp-1]} + ${ways[dp-2]} = ${ways[dp]}.`}{dp===stairs?` There are ${ways[stairs]} ways to reach stair ${stairs}.`:''}</p>
    <div className={css.buttons}><button disabled={dp===stairs} onClick={()=>setDp(i=>i+1)}>Compute next state</button><button onClick={()=>setDp(0)}>Reset DP</button></div>
   </details>
  </div>
 </section>;
}
