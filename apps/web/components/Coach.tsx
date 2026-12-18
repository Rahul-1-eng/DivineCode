import {useEffect,useState} from 'react';
import type {Notebook,SetData} from '../lib/training';
import {LABELS} from './ProblemCatalog';
import css from './Learning.module.css';

const modes={
  Krishna:'Read the constraints first. What information has to survive each step? Write the invariant before coding.',
  Arjuna:'Try one problem without revealing tags. Spend the final five minutes testing boundary cases.',
  Drona:'Work through a small example, write a brute force solution, then look for repeated work you can eliminate.',
  Chakravyuh:'Attempt three problems in increasing difficulty. Advance only after you can explain your solution.',
  Kurukshetra:'Simulate a contest. Scan the set, choose your order, then review every wrong attempt.'
};
type Mode=keyof typeof modes;
export default function Coach({book,data,start}:{book:Notebook;data?:SetData;start:(topic:string,target:number,size:number)=>void}){
  const [mode,setMode]=useState<Mode>('Krishna');
  const [until,setUntil]=useState(0);
  const [now,setNow]=useState(0);
  useEffect(()=>{
    if(!until)return;
    const timer=setInterval(()=>{const t=Date.now();setNow(t);if(t>=until)clearInterval(timer);},1000);
    return ()=>clearInterval(timer);
  },[until]);
  const time=Math.max(0,Math.ceil((until-now)/1000));
  const topic=data?.focus?.[0]?.topic || book.choices.topic || 'implementation';
  const label=LABELS[topic]||topic;
  const target=book.choices.target;
  const completed=Object.values(book.entries).filter(v=>v.done && v.problem.tags.includes(topic)).length;
  const [minutes,size]=mode==='Kurukshetra'?[60,5]:mode==='Arjuna'?[20,3]:[30,3];
  return <details className={css.lesson}>
    <summary>Practice coach · {label}</summary>
    <div className={css.buttons}>{(Object.keys(modes) as Mode[]).map(m=><button key={m} aria-pressed={mode===m} disabled={time>0} onClick={()=>setMode(m)}>{m}</button>)}</div>
    <div className={css.coach}>
      <section>
        <h3>{mode} · {minutes} minutes</h3><p>{modes[mode]}</p>
        <div className={css.buttons}>
          <button onClick={()=>start(topic,target,size)}>Build {size} for {label}</button>
          <button onClick={()=>{const t=Date.now();setNow(t);setUntil(time?0:t+minutes*60000);}}>{time?'Stop timer':'Start timer'}</button>
        </div>
        {until>0 && <strong role="timer">{time?Math.floor(time/60)+':'+String(time%60).padStart(2,'0'):'Time to review your attempts.'}</strong>}
      </section>
      <section>
        <h3>Your next three sessions</h3>
        <ol><li>Warm up at {Math.max(800,target-200)}. Trace an example by hand.</li>
        <li>Try {label} at {target} without hints. Record the first mistake.</li>
        <li>Retry missed problems, then attempt {Math.min(3500,target+100)}.</li></ol>
        <small>{completed} marked complete in this topic</small>
      </section>
      {!!data?.focus?.length && <section><h3>Acceptance by topic</h3>
        {data.focus.slice(0,5).map(f=><div key={f.topic}><small>{LABELS[f.topic]||f.topic} · {f.solved}/{f.tried}</small>
          <progress value={f.solved} max={Math.max(1,f.tried)} aria-label={f.topic}/></div>)}
        <p>Based on distinct problems in recent finished contests. Your checkmarks are separate.</p></section>}
    </div>
  </details>;
}
