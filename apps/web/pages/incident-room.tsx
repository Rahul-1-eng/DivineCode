import {useTeam,TeamPanel,FieldNote} from '../components/IncidentTeam';
import {useEffect,useRef,useState} from 'react';
import {begin,cases,decide,scene} from '../lib/incident';
import DispatchMap from '../components/DispatchMap';
import css from '../components/Incident.module.css';

const labels=['Safety','Service','Trust'];
const storage='dc:incident-room:completed:v1';
const number=(i:number)=>String(i+1).padStart(2,'0');
export default function IncidentRoom(){
  const [soloId,pick]=useState(0);
  const [solo,set]=useState(begin);
  const [soloFeedback,show]=useState(false);
  const [completed,remember]=useState<number[]>([]);
  const [pending,request]=useState<number>();
  const [local,stored]=useState(true);
  const title=useRef<HTMLHeadingElement>(null);
  const choose=useRef<HTMLButtonElement>(null);
  const team=useTeam();
  const {room}=team;
  const id=room?.scenario??soloId;
  const run=room?.run??solo;
  const feedback=room?!scene(id,run.node):soloFeedback;
  const selected=cases[id];
  const current=scene(id,run.node);
  const last=run.history[run.history.length-1];
  const won=run.node==='won';
  const state=won?'safe':!current?'lost':feedback && last.impact[0]>=0 && last.impact[2]>=0?'safe':last?'warning':'ready';

  useEffect(()=>{
    try{
      const data=JSON.parse(localStorage.getItem(storage)||'[]');
      if(Array.isArray(data)) remember(cases.map((_,i)=>i).filter(i=>data.includes(i)));
    }catch{stored(false);}
  },[]);
  function focus(){
    requestAnimationFrame(()=>{
      title.current?.focus({preventScroll:true});
      if(title.current && (title.current.getBoundingClientRect().top<0 || title.current.getBoundingClientRect().top>innerHeight*.45))
        title.current.scrollIntoView({block:'start'});
    });
  }
  function start(next:number){
    pick(next);set(begin());show(false);request(undefined);focus();
  }
  function change(next:number){
    if(run.history.length && current){request(next);requestAnimationFrame(()=>choose.current?.focus());}
    else start(next);
  }
  useEffect(()=>{
    if(room?.run.node==='won' && !completed.includes(id)){
      const ids=[...completed,id];remember(ids);
      try{localStorage.setItem(storage,JSON.stringify(ids));}catch{stored(false);}
    }
  },[room?.run.node,id]);
  function act(index:number){
    if(room){void team.send('vote',{turn:run.history.length,choice:index});return;}
    const next=decide(id,run,index);
    set(next);show(true);focus();
    if(next.node==='won' && !completed.includes(id)){
      const ids=[...completed,id];remember(ids);
      try{localStorage.setItem(storage,JSON.stringify(ids));}catch{stored(false);}
    }
  }
  const next=cases.findIndex((_,i)=>i!==id&&!completed.includes(i));
  return <main className={css.main}>
    <nav><a href="/">DivineCode</a><a href="/training">Daily practice</a>{!room&&<a href="#cases">All cases ↓</a>}</nav>
    <header><div><small>DEFENSIVE SECURITY &nbsp; / &nbsp; SIMULATION</small><h1>Incident room</h1></div>
      <div className={css.medal}><strong>{completed.length} / {cases.length}</strong> cases solved</div></header>
    <p className={css.intro}>You’re coordinating the response. Protect people, keep essential services running and earn trust. Every choice changes the story.</p>
    <TeamPanel team={team} id={id}/>
    <div className={css.stage}>
      <aside>
        <div className={css.station}><span><i/> {selected.company}</span><span>CASE {number(id)}</span></div>
        <DispatchMap state={state}/>
        <div className={css.meters} aria-label="Team status">
          {labels.map((name,i)=><div key={name}>
            <strong>{name}</strong><span>{run.stats[i]}</span>
            <meter aria-label={name} min={0} max={100} low={40} optimum={100} value={run.stats[i]}/>
          </div>)}
        </div>
        <details><summary>How to win</summary>
          <p>Resolve the incident with at least 40 in every area. Safety tracks exposed people and data. Service tracks whether work can continue. Trust tracks communication. Some decisions end a case immediately. Nothing here changes a real system or your coding rating.</p>
        </details>
      </aside>
      <section key={id+run.node+feedback} className={css.console}>
        <div className={css.row}><small>{selected.name} &nbsp; / &nbsp; {current?'Decision '+(run.history.length+(feedback?0:1)):'Debrief'}</small>
          {!room&&<button className={css.link} onClick={()=>change(id)}>Restart</button>}</div>
        {!room&&pending!==undefined?<div role="alert">
          <h2>Leave this attempt?</h2><p>Your current decisions will be cleared. Solved cases stay on this device.</p>
          <button className={css.primary} ref={choose} onClick={()=>{request(undefined);focus();}}>Keep playing</button>
          <button className={css.link} onClick={()=>start(pending)}>Start over</button>
        </div>:feedback?<div>
          <h2 ref={title} tabIndex={-1}>{won?'Incident resolved':!current?'Incident unresolved':'What happened next'}</h2>
          <p>{last.consequence}</p>
          <div className={css.deltas}>{last.impact.map((n,i)=>{
            const before=run.history.slice(0,-1).reduce((acc,m)=>Math.max(0,Math.min(100,acc+m.impact[i])),begin().stats[i]);
            const diff=run.stats[i]-before;
            return <span key={i} data-sign={Math.sign(diff)}>{labels[i]} {diff>0?'+':''}{diff}</span>;
          })}</div>
          {!current&&<div className={css.note}><strong>{won?'What worked':'Keep this in mind'}</strong>
            <p>{selected.lesson}</p></div>}
          {room?<button className={css.primary} onClick={()=>team.send("leave")}>Return to solo</button>:current?<button className={css.primary} onClick={()=>{show(false);focus();}}>Continue →</button>:
            <><button className={css.primary} onClick={()=>start(won?(next<0?(id+1)%cases.length:next):id)}>
              {won?'Next case →':'Try again'}</button> {won&&<button className={css.link} onClick={()=>start(id)}>Replay</button>}</>}
        </div>:current&&<>
          {room&&last&&<div className={css.field} role="status"><small>TEAM DECISION · {run.history.length}</small><p>{last.consequence}</p></div>}
          <h2 ref={title} tabIndex={-1}>{current[0]}</h2>
          <p>{current[1]}</p>
          <FieldNote key={id+run.node} id={id} node={run.node}/>
          <div className={css.options}>{current[2].map(([action],i)=><button key={run.node+i} disabled={!!room&&team.busy} aria-pressed={room?room.vote===i:undefined} onClick={()=>act(i)}>
            <span>{'ABC'[i]}</span><div>{action}{room&&<small className={css.ballot}>{room.counts[i]} votes {room.vote===i?" · Your choice":""}</small>}</div></button>)}</div>
        </>}
        <div className={css.glossary}><strong>{selected.term}</strong> · {selected.definition}</div>
      </section>
    </div>
    {run.history.length>0&&<details className={css.history}><summary>Decision log · {run.history.length}</summary>
      <ol>{run.history.map((event,i)=><li key={i}><strong>{event.action}</strong><p>{event.consequence}</p></li>)}</ol>
    </details>}
    {!room&&<section id="cases" className={css.cases}><h2>Choose a case</h2>
      <div>{cases.map((item,i)=><button key={item.name} aria-current={i===id?'true':undefined} onClick={()=>change(i)}>
        <small>{number(i)} &nbsp; {completed.includes(i)?'✓ SOLVED':i===id?'IN PLAY':item.company}</small>
        <strong>{item.name}</strong><span>{item.term}</span></button>)}</div>
      <p>{local?'Solved cases are saved on this device.':'Progress will last for this visit.'} In a real emergency, contact your organisation’s incident response team through a trusted channel.</p>
    </section>}
  </main>;
}
