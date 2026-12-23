import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/router';
import {useSession} from 'next-auth/react';
import {localDay,notebookKey,readNotebook} from '../lib/training';
import {drill,Drill,Log,parseLog,Pattern,patterns,patternFor,recommended,recordDrill,validSeed} from '../lib/brahmastras';
import AstraArt from '../components/AstraArt';
import AstraBoard from '../components/AstraBoard';
import s from '../components/Brahmastras.module.css';

const glyphs=[
  'M3 8h18v8H3zM9 5v14M15 5v14',
  'M2 12h7m-4-4 4 4-4 4m17-4h-7m4-4-4 4 4 4',
  'M12 3v18M3 8h5v8H3m18-8h-5v8h5',
  'M4 20v-4h4v4m2 0v-9h4v9m2 0V5h4v15',
  'M3 18h6v-6h6V6h6M4 10l6-6M4 4h6v6',
  'M12 3l9 16H3zM12 3v10M3 19l9-6 9 6'
];
function seed(){return 1+Math.floor(Math.random()*0xffffffff);}
function format(seconds:number){
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
function Clock({start}:{start:number}){
  const [now,setNow]=useState(start);
  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[]);
  return <span role="timer">{format(Math.max(0,Math.floor((now-start)/1000)))}</span>;
}

type Result={problem:Drill;correct:boolean;given:string};
type Sprint={questions:Drill[];results:Result[];start:number;elapsed?:number};

function Studio({storage,initial,shared}:{storage:string;initial?:Pattern;shared?:number}){
  const key=storage+':brahmastras:v1';
  const [log,setLog]=useState<Log>(()=>{
    try{return parseLog(localStorage.getItem(key));}catch{return {};}
  });
  const [day,setDay]=useState(()=>localDay());
  const [focus]=useState(()=>{
    const book=readNotebook(storage);
    return book.daily?.data?.focus?.[0]?.topic||book.choices.topic;
  });
  const order=recommended(log,day,focus);
  const [problem,setProblem]=useState(()=>{
    const first=initial||order[0];
    return drill(first.id,shared||log[first.id]?.missed||seed());
  });
  const [sprint,setSprint]=useState<Sprint>();
  const [guided,setGuided]=useState(false);
  const [answer,type]=useState('');
  const [hint,setHint]=useState(false);
  const [trace,setTrace]=useState(false);
  const [result,setResult]=useState<Result>();
  const [error,setError]=useState('');
  const [copy,setCopy]=useState('');
  const [temporary,setTemporary]=useState(false);
  const section=useRef<HTMLHeadingElement>(null);
  const version=useRef(0);
  const checked=useRef(false);
  const pattern=patternFor(problem.id)!;
  const done=sprint?.elapsed!==undefined;
  const review=order.filter(p=>log[p.id]?.due && log[p.id]!.due<=day);
  const tried=patterns.filter(p=>log[p.id]).length;

  useEffect(()=>{
    const sync=(event:StorageEvent)=>{
      if(event.key===key||event.key===null)setLog(parseLog(event.newValue));
    };
    const update=()=>setDay(localDay());
    const tick=setInterval(update,60000);
    window.addEventListener('storage',sync);
    document.addEventListener('visibilitychange',update);
    return ()=>{clearInterval(tick);window.removeEventListener('storage',sync);document.removeEventListener('visibilitychange',update);};
  },[key]);
  function focusQuestion(){
    requestAnimationFrame(()=>section.current?.focus());
  }
  function open(next:Drill,run?:Sprint){
    version.current++;checked.current=false;
    setProblem(next);setSprint(run);setGuided(false);setHint(false);setTrace(false);
    setResult(undefined);type('');setError('');setCopy('');
    focusQuestion();
  }
  function practise(p:Pattern){
    open(drill(p.id,log[p.id]?.missed||seed()));
  }
  function launch(){
    const pool=order.filter(p=>!log[p.id]||log[p.id]!.due>day);
    const due=order.filter(p=>log[p.id]&&log[p.id]!.due<=day);
    // Practise recent mistakes first, then mix in a fresh combination.
    while(due.length<3){
      due.push(...pool.splice(Math.floor(Math.random()*pool.length),1));
    }
    const questions=due.slice(0,3).map(p=>drill(p.id,log[p.id]?.missed||seed()));
    open(questions[0],{questions,results:[],start:Date.now()});
  }
  function check(){
    if(checked.current)return;
    if(!/^\d{1,4}$/.test(answer.trim())){
      setError('Enter a whole number from 0 to 9999.');return;
    }
    checked.current=true;
    const correct=Number(answer)===problem.answer;
    const outcome={correct,problem,given:answer.trim()};
    const now=new Date();
    let next=recordDrill(log,problem,correct,now);
    try{
      if(!temporary)next=recordDrill(parseLog(localStorage.getItem(key)),problem,correct,now);
      localStorage.setItem(key,JSON.stringify(next));
      setTemporary(false);
    }catch{setTemporary(true);}
    setLog(next);setDay(localDay(now));setError('');
    if(sprint){
      const results=[...sprint.results,outcome];
      if(results.length<sprint.questions.length){
        open(sprint.questions[results.length],{...sprint,results});
      }else{
        setSprint({...sprint,results,elapsed:Math.max(0,Math.floor((now.getTime()-sprint.start)/1000))});
        focusQuestion();
      }
      return;
    }
    setResult(outcome);
  }
  async function share(){
    const url=location.origin+'/brahmastras?pattern='+problem.id+'&seed='+problem.seed;
    const id=version.current;
    try{await navigator.clipboard.writeText(url);if(version.current===id)setCopy('Problem link copied.');}
    catch{if(version.current===id)setCopy(url);}
  }
  return <main className={s.page}>
    <header className={s.banner}>
      <AstraArt/>
      <div className={s.intro}>
        <span className={s.kicker}>DivineCode <span> &nbsp; / &nbsp; Algorithm practice</span></span>
        <h1>Brahmastras</h1>
        <p>Learn six patterns by solving small problems. Watch each move, then try it yourself.</p>
        <p><a href="/studio" style={{color:'var(--accent-primary)'}}>Explore narrated system design and AI lessons →</a></p>
        {!sprint&&<button className={s.gold} onClick={launch}>Start Arjun’s sprint <span aria-hidden="true">↗</span></button>}
        <small>{sprint?'Arjun’s sprint · ':''}3 timed questions · Unrated</small>
      </div>
    </header>
    <div className={s.layout}>
      <aside>
        <div className={s.line}><h2>Patterns</h2><span>{tried} / 6 tried</span></div>
        <div className={s.patterns}>
          {patterns.map((p,i)=>{
            const item=log[p.id];
            return <button key={p.id} aria-pressed={!sprint&&p.id===pattern.id} disabled={!!sprint&&!done} onClick={()=>practise(p)}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round"><path d={glyphs[i]}/></svg>
              <span>{p.name}<small>{item?item.solved+' / '+item.tried+' correct'+(item.missed?' · Retry':item.due<=day?' · Due':''):'New'}</small></span>
            </button>;
          })}
        </div>
        <p>{review.length?review.length+' to review today':'Reviews return after 1, 3, 7 and 14 days.'}</p>
        {!sprint&&review.length>0&&<button className={s.link} onClick={()=>practise(review[0])}>Review {review[0].name} →</button>}
      </aside>
      {done&&sprint?<article className={s.panel}>
        <div className={s.eyebrow}>Arjun’s sprint · {format(sprint.elapsed!)}</div>
        <h2 ref={section} tabIndex={-1}>{sprint.results.filter(r=>r.correct).length} of 3 correct</h2>
        <p>Review a pattern or try another sprint. Your contest rating stays the same.</p>
        {sprint.results.map(r=>{
          const p=patternFor(r.problem.id)!;
          return <div className={s.summary} key={p.id}>
            <strong>{p.name} · {r.correct?'Correct':'Try again'}</strong>
            <p>You entered {r.given}. The answer is {r.problem.answer}. {r.correct?p.rule:p.trap}</p>
            <button onClick={()=>{open(r.problem);setTrace(true);setGuided(true);}}>Walk through {p.name}</button>
            {!r.correct&&<button onClick={()=>open(r.problem)}>Retry problem</button>}
          </div>;
        })}
        <button className={s.primary} onClick={launch}>Start another sprint</button>
      </article>:<article className={s.panel}>
        <div className={s.line}>
          <span className={s.eyebrow}>{sprint?'Arjun · '+(sprint.results.length+1)+' of 3':pattern.name}</span>
          {sprint?<><Clock start={sprint.start}/><button className={s.link} onClick={()=>open(problem)}>Exit sprint</button></>:
            <button className={s.link} onClick={share}>Copy challenge link ↗</button>}
        </div>
        {copy&&<p role="status">{copy}</p>}
        <h2 tabIndex={-1} ref={section}>{problem.question}</h2>
        <AstraBoard key={problem.id+problem.seed} problem={problem} trace={trace}/>
        {!sprint&&<div className={s.tools}>
          <button aria-expanded={hint} onClick={()=>{setHint(!hint);setGuided(true);}}>Krishna’s hint</button>
          <button aria-expanded={trace} onClick={()=>{setTrace(!trace);setGuided(true);if(!trace)focusQuestion();}}>Drona’s walkthrough</button>
        </div>}
        {hint&&<p className={s.explain}>{pattern.clue}</p>}
        {trace&&<p className={s.explain}>{pattern.rule} <strong>{pattern.cost}</strong></p>}
        {!result?<form onSubmit={event=>{event.preventDefault();check();}}>
          <label htmlFor="answer">Your answer</label>
          <div className={s.entry}>
            <input id="answer" name="answer" inputMode="numeric" maxLength={6} autoComplete="off" value={answer}
              onChange={e=>{type(e.target.value);setError('');}} aria-invalid={!!error} aria-describedby={error?'invalid':undefined} placeholder="Enter a number"/>
            <button className={s.primary}>{sprint?sprint.results.length===2?'Finish sprint':'Submit & next':'Check answer'}</button>
          </div>
          {error&&<p id="invalid" role="alert">{error}</p>}
        </form>:<div>
          <div role="status" className={s.explain}>
            <strong>{result.correct?(guided?'Correct with guidance · ':'Correct · ')+problem.answer:'You entered '+result.given+'. The answer is '+problem.answer+'.'}</strong>
            <p>{result.correct?pattern.rule:pattern.trap}</p>
            {result.correct&&guided&&<p>Try the next example without help to check your recall.</p>}
            {result.correct&&!log[problem.id]?.missed?<small>Next review · {log[problem.id]?.due}</small>:<small>Saved for review today.</small>}
          </div>
          <div className={s.tools}>
            {!result.correct&&<button onClick={()=>open(problem)}>Retry this example</button>}
            <button className={s.primary} onClick={()=>open(drill(problem.id,seed()))}>New example →</button>
            <button onClick={()=>practise(order.find(p=>p.id!==problem.id)!)}>Next pattern</button>
          </div>
          <div className={s.code}>
            <strong>Try the solution in the playground</strong>
            <p>Open an editable example with three tests. Your saved code stays separate.</p>
            <div className={s.tools}>{['cpp','python'].map(lang=>
              <a key={lang} href={'/judge?pattern='+problem.id+'&seed='+problem.seed+'&lang='+lang} target="_blank" rel="noopener noreferrer">
                Open {lang==='cpp'?'C++':'Python'} ↗
              </a>)}</div>
          </div>
        </div>}
        {!sprint&&<div className={s.bottom}>
          {!result&&<button className={s.link} onClick={()=>open(drill(problem.id,seed()))}>{problem.edges?'Shuffle map':'Shuffle numbers'}</button>}
          <Link href={'/training?topic='+encodeURIComponent(pattern.tag)} prefetch={false}>Practise the topic on Codeforces →</Link>
        </div>}
      </article>}
    </div>
    <footer>{temporary?'Storage is unavailable. Keep this page open to retain progress.':'Progress stays in this browser for this account or guest. Shared links contain only the exercise.'} <Link href="/training" prefetch={false}>Daily practice</Link></footer>
  </main>;
}

export default function Brahmastras(){
  const {data,status}=useSession();
  const router=useRouter();
  if(!router.isReady||status==='loading')return <main className={s.page} role="status">
    <header className={s.banner}><AstraArt/><div className={s.intro}>
      <span className={s.kicker}>DivineCode</span><h1>Brahmastras</h1><p>Opening your algorithm practice…</p>
    </div></header>
  </main>;
  const storage=notebookKey(data?.user);
  const initial=patternFor(router.query.pattern);
  const n=typeof router.query.seed==='string'&&/^\d{1,10}$/.test(router.query.seed)?Number(router.query.seed):0;
  const shared=initial&&validSeed(n)?n:undefined;
  return <Studio key={storage+':'+initial?.id+':'+shared} storage={storage} initial={initial} shared={shared}/>;
}
