import ContestShortlist from '../components/ContestShortlist';
import {appendSelection} from '../lib/contestSelection';
import PracticeBreak from '../components/PracticeBreak';
import AccountCopy from '../components/AccountCopy';
import Coach from '../components/Coach';
import SkillPassport, {Report} from '../components/SkillPassport';
import LearningCompass from '../components/LearningCompass';
import learning from '../components/Learning.module.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/router';
import { fetchApi } from '../lib/api';
import { Choices, Entry, localDay, Notebook, notebookKey, problemUrl, readNotebook, record, SetData } from '../lib/training';
import { CatalogProblem, LABELS, TOPICS } from '../components/ProblemCatalog';
import Skyline from '../components/Skyline';
import css from '../components/Training.module.css';
import {WorkshopSession,WorkshopShare} from '../components/Workshop';
import {workshopMinutes,workshopMatches,type WorkshopMinutes} from '../lib/workshop';
import {canRecoverSharedSet,currentSavedSet,forgetSharedSet,loadSavedSharedSet,publicSharedSet,saveSharedSet} from '../lib/sharedPracticeCache';

const tabs = ['Today','Retry','Saved','Review'] as const;
type Tab = typeof tabs[number];

export default function Training() {
  const {data:session,status} = useSession();
  const router = useRouter();
  if (!router.isReady || status==='loading') return <main className={css.wrap} role="status">Opening practice…</main>;
  const ids = router.query.set === undefined ? '' : String(router.query.set || 'invalid');
  const storage = notebookKey(session?.user);
  const topic=router.query.topic;
  const preset=!ids && typeof topic==='string' && TOPICS.includes(topic)?topic:'';
  const workshop=ids?workshopMinutes(router.query.workshop):undefined;
  return <Workspace preset={preset} key={storage+'/'+ids+'/'+preset+'/'+(workshop||'')} storage={storage} signedIn={!!session} ids={ids} workshop={workshop} review={router.query.view==='review'}/>;
}

function Workspace({storage, signedIn, ids, review, preset, workshop}:{preset:string; storage:string; signedIn:boolean; ids:string; review:boolean;workshop?:WorkshopMinutes}) {
  const [book,setBook] = useState(() => readNotebook(storage));
  const [evidence,setEvidence]=useState<Report>();
  const evidenceRows=useMemo(()=>evidence?[...evidence.topics,...evidence.focus]:undefined,[evidence]);
  const [options,setOptions] = useState(()=>preset?{...book.choices,topic:preset}:book.choices);
  const [now,setNow] = useState(()=>new Date());
  const today = localDay(now);
  const [contestSelection,setContestSelection]=useState<CatalogProblem[]>([]);
  const [tab,setTab] = useState<Tab>(review?'Review':'Today');
  const [shared,setShared] = useState<SetData>();
  const [savedShared,setSavedShared]=useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [localError,setLocalError] = useState(false);
  const [busy,setBusy] = useState(false);
  const [copy,setCopy] = useState('');
  const active = useRef<AbortController>();
  const latest = useRef(book);
  const data = ids ? (savedShared && shared && !currentSavedSet(shared,now.getTime()) ? undefined : shared) : book.daily?.day===today ? book.daily.data : undefined;
  const values = Object.values(book.entries);
  const due = values.filter(e => e.due && e.due<=today).length;
  const reviewList = values.filter(e=>e.due).sort((a,b)=>a.due!.localeCompare(b.due!));
  const problems = tab==='Today' ? data?.problems || [] : tab==='Retry' ? data?.retry || []
    : tab==='Saved' ? values.filter(e=>e.saved || e.note).map(e=>e.problem) : reviewList.map(e=>e.problem);

  const selection = problems.slice(0,26).map(p=>p.id).join(',');
  const total = data?.problems.length || 0;
  const done = data?.problems.filter(p=>book.entries[p.id]?.done).length || 0;

  function persist(next:Notebook) {
    latest.current=next;
    setBook(next);
    try { localStorage.setItem(storage,JSON.stringify(next)); setLocalError(false); }
    catch { setLocalError(true); }
  }
  async function load(choices:Choices, fresh=false) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);setError('');setCopy('');setNotice('');
    const timeout = setTimeout(()=>controller.abort(),16000);
    try {
      const exclude = Object.values(latest.current.entries).filter(e=>e.done)
        .sort((a,b)=>b.done!.localeCompare(a.done!)).map(e=>e.problem.id);
      if (fresh) exclude.unshift(...(data?.problems || []).map(p=>p.id));
      const result:SetData = ids
        ? await fetchApi('/api/v2/training/set?ids='+encodeURIComponent(ids),{requireAuth:false,signal:controller.signal})
        : await fetchApi('/api/v2/training/plan',{method:'POST',requireAuth:signedIn,signal:controller.signal,
            body:JSON.stringify({...choices,day:today,exclude:Array.from(new Set(exclude)).slice(0,180)})});
      if (controller!==active.current) return;
      if (!result || !Array.isArray(result.problems)) throw new Error('Unexpected response. Check the API connection.');
      if (ids) {
        const safe=publicSharedSet(ids,result);
        try {saveSharedSet(localStorage,storage,ids,safe);} catch {}
        if(!safe)throw new Error('The practice catalog returned an invalid set. Try again.');
        setShared(safe);setSavedShared(false);
      }
      else {
        if (fresh && !result.problems.length && total) {setNotice('No other matches. Keeping your current set.');return;}
        persist({...latest.current,choices,daily:{day:today,data:result}});
        setOptions(choices);
      }
    } catch (e:any) {
      if(controller===active.current){
        if(ids){
          let recovered:SetData|undefined;
          try{
            if(canRecoverSharedSet(e))recovered=loadSavedSharedSet(localStorage,storage,ids);
            else forgetSharedSet(localStorage,storage,ids);
          }catch{}
          setShared(recovered);setSavedShared(!!recovered);
        }
        setError(e.name==='AbortError'?'The practice catalog took too long to respond.':e.message || 'Practice is unavailable.');
      }
    } finally { clearTimeout(timeout);if (controller===active.current) setBusy(false); }
  }
  useEffect(()=>{
    if (!data) load(preset?{...latest.current.choices,topic:preset}:latest.current.choices);
    const update = () => { if (!document.hidden) setNow(new Date()); };
    const timer = setInterval(update,60000);
    const sync = (event:StorageEvent) => {
      if(event.key!==storage) return;
      latest.current=readNotebook(storage);
      setBook(latest.current);
      setOptions(latest.current.choices);
    };
    window.addEventListener('storage',sync);
    document.addEventListener('visibilitychange',update);
    return ()=>{ active.current?.abort();active.current=undefined;clearInterval(timer);
      window.removeEventListener('storage',sync);document.removeEventListener('visibilitychange',update); };
  },[today,storage,ids]);
  function mark(problem:CatalogProblem,action:Parameters<typeof record>[1]) {
    const entries = {...latest.current.entries};
    const changed = record(entries[problem.id] || {problem},action);
    if (!changed.saved && !changed.done && !changed.due && !changed.note) delete entries[problem.id];
    else entries[problem.id]=changed;
    persist({...latest.current,entries});
    setCopy('');
    setNotice(action==='review'||action==='repeat' ? 'Next review on '+changed.due+'.' : '');
  }
  async function share() {
    const link = location.origin+'/training?set='+selection;
    try { await navigator.clipboard.writeText(link);setNotice('Practice link copied. Only problem IDs are shared.'); }
    catch {setCopy(link);}
  }
  function build(choices:Choices) {
    setTab('Today');
    load({...choices,round:0});
  }
  return <main className={css.wrap}>
    <nav><a href="/">DivineCode</a><a href="/practice">Practice hub</a><a href="/career">Career Compass</a><a href="/daily-arena">Daily Arena</a><a href="/brahmastras">Brahmastras</a><a href="/contests">Contests</a><a href="/clubs">Clubs</a></nav>
    <header className={css.banner}>
      <div>
        <small>{now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}</small>
        <h1>{ids?'Shared set':'Daily practice'}</h1>
        <p>{total ? done+' of '+total+' complete' : 'Pick a topic and a rating to start.'} · {due} due for review</p>
        {total>0 && <progress value={done} max={total} aria-label="Set completion"/>}
      </div>
      <Skyline hour={now.getHours()+now.getMinutes()/60} progress={total ? done/total : 0}/>
    </header>
    {savedShared && data && <p className={css.savedCatalog} role="status"><strong>Saved public set · connection recovery</strong><br/>These are the exact problems previously loaded on this device. Ratings or availability may have changed. You can use your private timer and notes; solving still requires Codeforces.</p>}
    {workshop && data && (workshopMatches(ids,data.problems.map(p=>p.id))?<WorkshopSession storage={storage} ids={ids} minutes={workshop} done={done} total={total}/>:<p role="alert">Workshop timer unavailable: the catalog could not resolve the exact shared set. You can still practice available problems.</p>)}
    {!ids && <LearningCompass book={book} data={data} evidence={evidenceRows} storage={storage} today={today} signedIn={signedIn} busy={busy} start={(topic,target,size)=>{build({...options,topic,target,size});document.getElementById('practice-problems')?.scrollIntoView({block:'start'});}} review={()=>{setTab('Review');document.getElementById('practice-problems')?.scrollIntoView({block:'start'});}}/>}
    {signedIn && !ids && <SkillPassport onEvidence={setEvidence}/>}
    {!ids && <Coach book={book} data={data} start={(topic,target,size)=>build({...options,topic,target,size})}/>}
    {signedIn && !ids && <AccountCopy kind="notebook" value={{choices:book.choices,entries:book.entries}} restore={copy=>{
      active.current?.abort();persist(copy);setOptions(copy.choices);setTab('Today');void load(copy.choices);
    }}/>}
    {preset && data && options.topic!==book.choices.topic && <p role="status">Your current set is still here. Choose Build set to switch to {LABELS[options.topic]||options.topic}. Your notes and saved problems will stay.</p>}
    {ids ? <a href="/training">← Back to my daily practice</a> :
      <form className={css.filters} onSubmit={e=>{e.preventDefault();build(options)}}>
        <label>Topic<select value={options.topic} onChange={e=>setOptions({...options,topic:e.target.value})}>
          {Array.from(new Set([...TOPICS,options.topic])).map(t=><option key={t} value={t}>{LABELS[t]||t}</option>)}
        </select></label>
        <label>Target rating<select value={options.target} onChange={e=>setOptions({...options,target:+e.target.value})}>
          {Array.from({length:28},(_,i)=>800+i*100).map(n=><option key={n}>{n}</option>)}
        </select></label>
        <label>Set size<select value={options.size} onChange={e=>setOptions({...options,size:+e.target.value})}>
          {[3,5,7].map(n=><option value={n} key={n}>{n} problems</option>)}
        </select></label>
        <button className={css.primary} disabled={busy}>Build set</button>
      </form>}
    <div className={css.grid}>
      <section id="practice-problems" className={css.panel} aria-label="Practice problems">
        <div className={css.tabs}>{tabs.filter(t=>!ids || t!=='Retry').map(t=><button key={t} aria-pressed={tab===t} onClick={()=>{setTab(t);setCopy('');setNotice('');}}>{ids&&t==='Today'?'Shared':t}{t==='Review'&&due>0?' ('+due+')':''}</button>)}</div>
        {busy && <p role="status">Looking up rated Codeforces problems…</p>}
        {error && <p role="alert">{savedShared && data?'Could not refresh the catalog.':error} <a href="/status" target="_blank" rel="noreferrer">Check connection ↗</a> <button disabled={busy} onClick={()=>load(options)}>Try again</button></p>}
        {error && !busy && !problems.length && tab==='Today' && !ids && <PracticeBreak key={options.topic} topic={options.topic}/>}
        {localError && <p role="alert">Storage is unavailable. Progress will only last until you leave this page.</p>}
        {notice && <p role="status">{notice}</p>}
        {copy && <label>Copy practice link<input value={copy} readOnly onFocus={e=>e.target.select()}/></label>}
        {tab==='Today' && !ids && data && <p>{LABELS[book.choices.topic]||book.choices.topic} · {Math.max(800,book.choices.target-200)}–{Math.min(3500,book.choices.target+200)} rating{total>0 && total<book.choices.size?' · Only '+total+' available':''}</p>}
        {(problems.length>0||contestSelection.length>0)&&<ContestShortlist problems={contestSelection} onRemove={id=>setContestSelection(prev=>prev.filter(p=>p.id!==id))} onClear={()=>setContestSelection([])}/>}
        {problems.length>0 && <div className={css.actions}>
          <a href={'/clubs?set='+selection}>Club challenge</a>
          <button onClick={share}>Copy set link</button>
          <a href={'/contests/create?set='+selection}>Use in contest →</a>
          {!ids && tab==='Today' && <button disabled={busy} onClick={()=>load({...book.choices,round:(book.choices.round+1)%10000},true)}>Different problems</button>}
          {problems.length>26 && <small>Links use the first 26 problems.</small>}
        </div>}
        {tab==='Today' && problems.length>0 && !busy && !error && !workshop && <WorkshopShare key={selection} selection={selection}/>}
        {!problems.length && !busy && (!error || tab==='Saved'||tab==='Review') && <p className={css.empty}>
          {tab==='Review'?'Schedule a review on a problem to return to it tomorrow.':tab==='Saved'?'Save a problem to keep it here.':tab==='Retry'?
            signedIn?'No missed problems found in your recent synced submissions.':'Sign in to revisit missed problems from finished contests.':
            'No matches in this rating range. Try a different topic or target.'}</p>}
        {problems.map((p,i)=>{
          const e:Entry = book.entries[p.id] || {problem:p};
          return <article className={css.row} key={p.id}>
            <div className={css.title}><span>{String(i+1).padStart(2,'0')}</span>
              <a href={problemUrl(p.id)} target="_blank" rel="noreferrer">{p.id} · {p.title} ↗</a><strong>{p.rating}</strong>
            </div>
            <div className={css.actions}>
              <button aria-pressed={contestSelection.some(c=>c.id===p.id)} disabled={contestSelection.length>=26&&!contestSelection.some(c=>c.id===p.id)} onClick={()=>setContestSelection(prev=>prev.some(c=>c.id===p.id)?prev.filter(c=>c.id!==p.id):appendSelection(prev,[p]))}>{contestSelection.some(c=>c.id===p.id)?'Remove from shortlist':'Select for contest'}</button>
              <button aria-pressed={!!e.done} onClick={()=>mark(p,'complete')}>{e.done?'✓ Done':'Mark done'}</button>
              <button aria-pressed={!!e.saved} onClick={()=>mark(p,'save')}>{e.saved?'Unsave':'Save'}</button>
              {!e.due ? <button onClick={()=>mark(p,'review')}>Review tomorrow</button> : <>
                <small>{e.due<=today?'Review due':'Review '+e.due}</small>
                {e.due<=today && <button onClick={()=>mark(p,'repeat')}>Reviewed</button>}
                <button onClick={()=>mark(p,'clear')}>Stop reviews</button>
              </>}
              <details><summary>Show tags</summary><p>{p.tags.join(' · ') || 'No tags'}</p></details>
            </div>
            <details className={learning.note}>
              <summary>{e.note?'Review your mistake':'Add a mistake note'}</summary>
              <textarea aria-label={'Note for '+p.id} maxLength={1000} placeholder="What went wrong? Which case will you try first next time?" value={e.note||''} onChange={event=>{
                const note=event.target.value;
                const entries={...latest.current.entries,[p.id]:{...e,note}};
                if(!note && !e.done && !e.saved && !e.due && tab!=='Saved')delete entries[p.id];
                persist({...latest.current,entries});
              }}/>
              <small>Find notes in Saved. Set links never include notes.</small>
            </details>
          </article>;
        })}
        {data && <p><small>Codeforces catalog · {new Date(data.fetchedAt).toLocaleString()}{savedShared?' · Saved on this device':data.stale || Date.now()-data.fetchedAt>=900000?' · Cached':''}</small></p>}
      </section>
      <aside className={css.side}>
        <section className={css.panel}>
          <h2>Last 7 days</h2>
          <div className={css.week}>{Array.from({length:7},(_,i)=>{
            const date = localDay(now,i-6);
            const n = values.filter(e=>e.done===date).length;
            return <div key={date} title={date}><strong data-active={!!n}>{n}</strong><small>{new Date(date+'T12:00:00').toLocaleDateString(undefined,{weekday:'short'})}</small></div>;
          })}</div>
          <p>Checkmarks and reminders are saved locally. They never change your rating.</p>
        </section>
        {!ids && <section className={css.panel}>
          <h2>Contest practice</h2>
          {data?.personalized ? <>
            <p>{data.solved} of {data.tried} distinct problems accepted in up to 500 recent judged Codeforces submissions from finished contests.</p>
            {data.focus?.map(f=><button key={f.topic} disabled={busy} onClick={()=>build({...options,topic:f.topic})}>Practice {LABELS[f.topic]||f.topic} · {f.solved}/{f.tried}</button>)}
            <p>Retry lists up to 12 missed problems. Refresh after a contest to bring in new results.</p>
            <button disabled={busy} onClick={()=>load(book.choices)}>Refresh from history</button>
          </> : <p>{signedIn?'Waiting for your synced contest history.':<><a href="/signin">Sign in</a> for recommendations from past contests.</>}</p>}
        </section>}
        <section className={css.panel}><h2>How to review</h2><p>Solve on Codeforces before revealing tags. If you needed a hint, schedule a review. Revisit the idea after 1, 3, 7 and then 14 days.</p></section>
      </aside>
    </div>
  </main>;
}
