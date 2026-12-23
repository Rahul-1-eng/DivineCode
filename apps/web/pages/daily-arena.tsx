import Link from 'next/link';
import { useRouter } from 'next/router';
import { useSession } from 'next-auth/react';
import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon';
import { arenaKey, ArenaHistory, dailyPuzzle, isLevel, Level, LEVELS, parseAnswer, readHistory, recordResult, selectedDay, streak, utcDay } from '../lib/dailyArena';
import css from '../components/DailyArena.module.css';

const labels:Record<Level,{title:string;description:string}> = {
  starter:{title:'Starter',description:'Learn the fundamentals'},
  builder:{title:'Builder',description:'Think in patterns'},
  contender:{title:'Contender',description:'Sharpen your algorithm skills'}
};

function load(key:string|null,today:string):ArenaHistory{
  try{return key?readHistory(JSON.parse(localStorage.getItem(key)||'{}'),today):{};}catch{return {};}
}
export default function DailyArena(){
  const router=useRouter(),{data:session,status}=useSession();
  const [today,setToday]=useState('');
  useEffect(()=>{
    const tick=()=>setToday(utcDay());
    tick();const timer=setInterval(tick,30000);document.addEventListener('visibilitychange',tick);
    return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
  },[]);
  if(!router.isReady||!today||status==='loading')return <main className={css.page}><h1>Daily Arena</h1><p role="status">Opening your daily challenge…</p></main>;
  const key=arenaKey((session?.user as {id?:string}|undefined)?.id,status==='authenticated');
  const day=selectedDay(router.query.day,today);
  const first=isLevel(router.query.level)?router.query.level:'starter';
  return <Arena key={String(key)+':'+day+':'+first} storage={key} today={today} day={day} first={first}/>;
}
function Arena({storage,today,day,first}:{storage:string|null;today:string;day:string;first:Level}){
  const [history,setHistory]=useState(()=>load(storage,today));
  const [level,choose]=useState<Level>(first);
  const [notice,setNotice]=useState('');
  const [share,setShare]=useState('');
  const [temporary,setTemporary]=useState(!storage);
  const solvedToday=LEVELS.filter(l=>history[today]?.[l]==='solved').length;
  const puzzle=useMemo(()=>dailyPuzzle(day,level),[day,level]);
  const current=day===today;
  useEffect(()=>{
    const sync=(e:StorageEvent)=>{if(e.key===storage)setHistory(load(storage,today));};
    window.addEventListener('storage',sync);
    return()=>window.removeEventListener('storage',sync);
  },[storage,today]);
  function save(result:'solved'|'revealed'){
    const disk=storage?load(storage,today):{};
    const base=storage?{...history,...disk,[today]:{...history[today],...disk[today]}}:history;
    const next=recordResult(base,day,level,result,today);
    setHistory(next);
    if(storage)try{localStorage.setItem(storage,JSON.stringify(next));setTemporary(false);}catch{setTemporary(true);}
  }
  async function shareChallenge(){
    const url=location.origin+'/daily-arena?day='+encodeURIComponent(day)+'&level='+level;
    try{await navigator.clipboard.writeText(url);setShare('');setNotice('Challenge link copied. No account or progress details are shared.');}
    catch{setShare(url);setNotice('Copy this link to challenge a friend.');}
  }
  return <main className={css.page}>
    <header className={css.hero}>
      <div><p className={css.eyebrow}><span aria-hidden="true">◆</span> DIVINECODE · DAILY ARENA</p>
        <h1>One puzzle.<br/><em>One step stronger.</em></h1>
        <p>Start with a quick algorithm challenge, learn the reasoning and build a daily habit. Free, no sign-in needed; no AI or code execution required.</p>
        <div className={css.meta}><span><Icon name="code" size={17}/> {day} · UTC</span><span>{current?'Today’s challenge':'Archive · practice only'}</span></div>
      </div>
      <section className={css.score} aria-label="Your local challenge statistics">
        <span className={css.eyebrow}>YOUR MOMENTUM</span>
        <div><strong>{streak(history,today)}</strong><span> day streak</span></div>
        <div><strong>{solvedToday}/3</strong><span> levels solved today</span></div>
        <progress aria-label="Today's levels solved" max={3} value={solvedToday}/>
        <small>{temporary?'Progress is temporary in this tab.':'Progress stays on this device for this account or guest. Not a rating or verified result.'}</small>
      </section>
    </header>
    <section className={css.section} aria-labelledby="level-label">
      <h2 id="level-label">Choose your difficulty</h2>
      <p>Every level has its own puzzle. Try any level, in any order.</p>
      <div className={css.levels} role="group" aria-label="Difficulty">
        {LEVELS.map(l=><button key={l} type="button" aria-pressed={level===l} onClick={()=>{choose(l);setShare('');setNotice('');}}>
          <strong>{labels[l].title}</strong><span>{labels[l].description}</span>
          {current&&history[today]?.[l]&&<small>{history[today]?.[l]==='solved'?'Solved':'Solution revealed'}</small>}
        </button>)}
      </div>
    </section>
    <div className={css.grid}>
      <Challenge key={day+'/'+level} puzzle={puzzle} existing={current?history[today]?.[level]:undefined} current={current} save={save}/>
      <aside className={css.aside}>
        <div className={css.panel}><p className={css.eyebrow}>MAKE IT SOCIAL</p><h2>Challenge a friend</h2><p>Send the exact same puzzle and compare your reasoning. No personal data or results are in the link.</p>
          <button className={css.secondary} onClick={()=>void shareChallenge()}>Copy challenge link <span aria-hidden="true">↗</span></button>
          {share&&<label className={css.copy}>Challenge link<input readOnly value={share} onFocus={e=>e.target.select()}/></label>}
          {notice&&<p role="status">{notice}</p>}
          {!current&&<Link href="/daily-arena" prefetch={false}>Return to today's challenge →</Link>}
        </div>
        <div className={css.panel}><p className={css.eyebrow}>GO FURTHER</p><h2>Turn insight into skill</h2><p>Continue with a full practice set, a coding duel or a campus club challenge.</p>
          <Link href={'/training?topic='+encodeURIComponent(puzzle.topic)} prefetch={false} className={css.next}>Practice this topic <span aria-hidden="true">→</span></Link>
          <Link href="/contests/create" prefetch={false} className={css.next}>Build a coding round <span aria-hidden="true">→</span></Link>
          <Link href="/duel" prefetch={false} className={css.next}>Duel Arena <span aria-hidden="true">→</span></Link>
          <Link href="/clubs" prefetch={false} className={css.next}>Coding clubs <span aria-hidden="true">→</span></Link>
        </div>
        <p className={css.foot}>New puzzles arrive at 00:00 UTC (05:30 IST). Streaks count a correctly answered level before revealing its solution, once per day. Past shared puzzles are for practice.</p>
      </aside>
    </div>
  </main>;
}
function Challenge({puzzle,existing,current,save}:{puzzle:ReturnType<typeof dailyPuzzle>;existing?:'solved'|'revealed';current:boolean;save:(r:'solved'|'revealed')=>void}){
  const [answer,type]=useState(''),[result,mark]=useState<'solved'|'revealed'|undefined>(existing),[error,setError]=useState(''),[hint,showHint]=useState(false);
  function submit(e:React.FormEvent){
    e.preventDefault();if(result)return;
    const n=parseAnswer(answer);if(n===null){setError('Enter a whole number (for example, 7 or -3).');return;}
    if(n!==puzzle.answer){setError('Not quite. Try another approach, or open the hint.');return;}
    mark('solved');setError('');save('solved');
  }
  function reveal(){if(result)return;mark('revealed');setError('');save('revealed');}
  return <article className={css.challenge} aria-labelledby="challenge-title">
    <p className={css.eyebrow}>THE CHALLENGE · {puzzle.topic.toUpperCase()}</p><h2 id="challenge-title">{puzzle.title}</h2><p>{puzzle.question}</p>
    <div className={css.data}>{puzzle.data.map((line,i)=><code key={i}>{line}</code>)}</div>
    {!result&&<><form onSubmit={submit}>
      <label htmlFor="arena-answer">Your answer (integer)</label>
      <div className={css.answer}><input id="arena-answer" name="answer" value={answer} onChange={e=>{type(e.target.value);setError('');}} autoComplete="off" maxLength={8} aria-invalid={!!error} aria-describedby={error?'arena-error':undefined} placeholder="Enter a number"/>
      <button className={css.primary} type="submit">Check answer</button></div>
      {error&&<p id="arena-error" role="alert" className={css.error}>{error}</p>}
      </form>
      <div className={css.actions}><button type="button" className={css.secondary} aria-expanded={hint} aria-controls="arena-hint" onClick={()=>showHint(v=>!v)}>{hint?'Hide hint':'Need a hint?'}</button>
      <button type="button" className={css.secondary} onClick={reveal}>Reveal solution</button></div>
      <div hidden={!hint} id="arena-hint" className={css.hint}>{puzzle.hint}</div>
      <p className={css.foot}>Revealing the solution makes this level practice-only for today.</p></>}
    {result&&<div className={css.result} role="status">
      <strong>{result==='solved'?(current?'Correct! Level solved.':'Correct! Archive puzzle completed.'):'Solution revealed · practice only'}</strong>
      <p>Answer: <b>{puzzle.answer}</b></p><p>{puzzle.explanation}</p>
    </div>}
  </article>;
}
