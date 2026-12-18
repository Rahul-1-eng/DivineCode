import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import Icon from '../../components/Icon';
import RehearsalRecorder from '../../components/RehearsalRecorder';
import {exercises,Prompt} from '../../lib/warmup';
import s from '../../components/Warmup.module.css';

function Timer(){
  const [left,setLeft]=useState(90);
  const [running,run]=useState(false);
  const time=useRef(90000);
  useEffect(()=>{
    if(!running)return;
    const end=Date.now()+time.current;
    const tick=()=>{
      time.current=Math.max(0,end-Date.now());
      setLeft(Math.ceil(time.current/1000));
      if(!time.current)run(false);
    };
    const timer=setInterval(tick,250);
    return ()=>clearInterval(timer);
  },[running]);
  return <div className={s.clock}>
    <span role="timer">{Math.floor(left/60)}:{String(left%60).padStart(2,'0')}</span>
    <button onClick={()=>{
      if(!left){time.current=90000;setLeft(90);}
      run(!running);
    }}>{running?'Pause timer':left===90?'Start timer':left?'Resume timer':'Restart timer'}</button>
    {!left&&<small role="status">Time’s up. Finish at your own pace.</small>}
  </div>;
}

function Answer({prompt,finish,number}:{prompt:Prompt;finish:(missed:string[])=>void;number:number}){
  const [draft,edit]=useState('');
  const [review,open]=useState(false);
  const [checks,mark]=useState<string[]>([]);
  const title=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    if(review||number===2)title.current?.focus({preventScroll:true});
  },[review,number]);
  return <article className={s.question}>
    <div className={s.line}><strong>Question {number} of 2</strong>{!review&&<Timer/>}</div>
    <h2 tabIndex={-1} ref={title}>{review?'Check your answer':prompt.question}</h2>
    {review?<div>
      <p>{prompt.question}</p>
      {draft&&<blockquote>{draft}</blockquote>}
      <fieldset>
        <legend>Which points did you cover?</legend>
        {prompt.checks.map(item=><label key={item}>
          <input type="checkbox" checked={checks.includes(item)} onChange={e=>mark(e.target.checked?[...checks,item]:checks.filter(c=>c!==item))}/>
          {item}
        </label>)}
      </fieldset>
      <details><summary>Compare with an example</summary><p>{prompt.example}</p></details>
      <div className={s.actions}>
        <button onClick={()=>open(false)}>Try again</button>
        <button className={s.primary} onClick={()=>finish(prompt.checks.filter(c=>!checks.includes(c)))}>
          {number===1?'Get follow-up':'Finish warm-up'} →
        </button>
      </div>
    </div>:<>
      <p>Speak aloud or write a few notes. The timer is optional.</p>
      <textarea aria-label="Answer notes" maxLength={3000} value={draft} onChange={event=>edit(event.target.value)}
        placeholder="How would you explain your approach to the interviewer?"/>
      <RehearsalRecorder/>
      <button className={s.primary} onClick={()=>open(true)}>Review answer →</button>
    </>}
  </article>;
}

export default function Warmup(){
  const [index,choose]=useState(0);
  const [first,setFirst]=useState<string[]>();
  const [next,setNext]=useState<string[]>();
  const topic=exercises[index];
  const [attempt,reset]=useState(0);
  const summary=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(next)summary.current?.focus();},[next]);
  function start(n:number){
    choose(n);setFirst(undefined);setNext(undefined);reset(i=>i+1);
  }
  const missed=[...(first||[]),...(next||[])];
  return <main className={s.page}>
    <Link href="/recruiter" prefetch={false}><Icon name="back" size={16}/> Mock interview</Link>
    <h1>Interview warm-up</h1>
    <p>Pick a topic and rehearse two answers. No account, coins or AI calls required.</p>
    <div className={s.layout}>
      <aside>
        <div role="group" aria-label="Choose a track">
          {exercises.map((exercise,i)=><button key={exercise.title} aria-pressed={i===index} onClick={()=>{if(i!==index)start(i);}}>
            <Icon name={i===0?'code':i===1?'network':'chat'} size={20}/>
            <span><strong>{exercise.title}</strong><small>{exercise.topic}</small></span>
          </button>)}
        </div>
        <p>Switching tracks clears your current notes and audio. Your self-review won’t affect ratings.</p>
      </aside>
      {next?<article className={s.question}>
        <strong>Two answers practised</strong>
        <h2 ref={summary} tabIndex={-1}>Your next step</h2>
        <p>You marked {6-missed.length} of 6 points as covered.</p>
        {missed.length?<><p>Focus on these points when you try again.</p>
          <ul>{missed.map(point=><li key={point}>{point}</li>)}</ul></>:
          <p>Try explaining the same idea in 45 seconds. Keep the main decision, your reason and the result.</p>}
        <div className={s.actions}>
          <button onClick={()=>start(index)}>Practise again</button>
          <Link href="/recruiter" className={s.primary} prefetch={false}>Set up a mock interview →</Link>
        </div>
      </article>:<Answer key={attempt+'-'+(first?2:1)} number={first?2:1}
        prompt={!first?topic.opening:first.length?topic.probe:topic.stretch} finish={first?setNext:setFirst}/>}
    </div>
  </main>;
}
