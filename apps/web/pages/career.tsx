import {useEffect,useRef,useState} from 'react';
import {useSession} from 'next-auth/react';
import Link from 'next/link';
import {fetchApi} from '../lib/api';
import {decodePlan,emptyPlan,planKey,shareSummary,toggleTask,tracks,validateEvidence} from '../lib/careerCompass';
import type {Evidence,Plan,Track} from '../lib/careerCompass';
import css from '../components/CareerCompass.module.css';

export default function Career(){
  const {data,status}=useSession();
  if(status==='loading')return <main className={css.main} role="status">Opening Career Compass…</main>;
  const key=planKey(data?.user as {id?:string;email?:string|null}|undefined,!!data);
  return <Workspace key={key||'unidentified-account'} storage={key} signedIn={!!data}/>;
}
function Workspace({storage,signedIn}:{storage:string|null;signedIn:boolean}){
  const [plan,setPlan]=useState<Plan>(emptyPlan);
  const [ready,setReady]=useState(false);
  const [storageError,setStorageError]=useState(false);
  const [evidence,setEvidence]=useState<Evidence>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [include,setInclude]=useState(false);
  const [preview,setPreview]=useState(false);
  const [notice,setNotice]=useState('');
  const active=useRef<AbortController>();
  useEffect(()=>{
    function sync(){try{setPlan(storage?decodePlan(localStorage.getItem(storage)):emptyPlan());setStorageError(!storage);}
      catch{setStorageError(true);}}
    sync();setReady(true);
    const onStorage=(e:StorageEvent)=>{if(e.key===storage||e.key===null)sync();};
    window.addEventListener('storage',onStorage);
    return()=>{window.removeEventListener('storage',onStorage);active.current?.abort();active.current=undefined;};
  },[storage]);
  function persist(next:Plan){
    setPlan(next);setNotice('');
    try{if(!storage)throw Error();localStorage.setItem(storage,JSON.stringify(next));setStorageError(false);}
    catch{setStorageError(true);}
  }
  async function readEvidence(){
    if(active.current)return;
    const ctrl=new AbortController();active.current=ctrl;setBusy(true);setError('');setEvidence(undefined);setInclude(false);setNotice('');
    const timer=setTimeout(()=>ctrl.abort(),20000);
    try{
      const result=validateEvidence(await fetchApi('/api/v2/training/evidence',{signal:ctrl.signal,cache:'no-store'}));
      if(!result)throw Error('Unexpected evidence response. Try again later.');
      if(active.current===ctrl)setEvidence(result);
    }catch(e:any){if(active.current===ctrl)setError(ctrl.signal.aborted?'Evidence took too long to load. Try again.':e.message||'Evidence unavailable.');}
    finally{clearTimeout(timer);if(active.current===ctrl){active.current=undefined;setBusy(false);}}
  }
  const track=tracks[plan.track],done=plan.done[plan.track]||[];
  const next=track.tasks.find(t=>!done.includes(t.id));
  const minutes=track.tasks.filter(t=>!done.includes(t.id)).reduce((sum,t)=>sum+t.minutes,0);
  const summary=shareSummary(plan,include?evidence:undefined);
  async function copy(){
    try{await navigator.clipboard.writeText(summary);setNotice('Summary copied. Share it only with someone you choose.');}
    catch{setNotice('Clipboard unavailable. Select and copy the preview below.');}
  }
  return <main className={css.main}>
    <header className={css.hero}>
      <div><small>CAREER COMPASS · PRIVATE BY DEFAULT</small><h1>Turn preparation into evidence.</h1>
      <p>Choose a career direction, build a practical preparation routine, and show what you can actually do. No predicted hiring score and no automatic sharing.</p></div>
      <div className={css.gauge}><strong>{done.length}<span> / {track.tasks.length}</span></strong><progress value={done.length} max={track.tasks.length} aria-label="Self-reported preparation progress"/><span>Preparation activities marked complete</span></div>
    </header>
    <section className={css.card} aria-label="Career direction">
      <h2>01 · Choose a direction</h2><div className={css.roles} role="group" aria-label="Career tracks">
      {(Object.keys(tracks) as Track[]).map(key=><button type="button" key={key} aria-pressed={plan.track===key} disabled={!ready} onClick={()=>persist({...plan,track:key})}><strong>{tracks[key].title}</strong><span>{tracks[key].description}</span></button>)}</div>
      <p>Your checklist is saved on this browser{signedIn?' for this account':''}. Switching tracks keeps each checklist separate. No résumé, interview response or private notes are stored here.</p>
      {storageError&&<p role="alert">Browser storage unavailable. Your changes last only while this page is open.</p>}
    </section>
    <div className={css.grid}>
      <section className={css.card} aria-label="Preparation plan">
        <h2>02 · Your preparation plan</h2>
        <p>{next?'Next: '+next.title+' · about '+minutes+' minutes remaining.':'All activities marked complete. Review and repeat whenever useful.'} Estimates are guides, not deadlines.</p>
        {track.tasks.map((t,i)=><article key={t.id} className={css.task}>
          <label><input type="checkbox" disabled={!ready} checked={done.includes(t.id)} onChange={()=>persist(toggleTask(plan,t.id))}/><span><strong>{String(i+1).padStart(2,'0')} · {t.title}</strong><small>{t.detail} · {t.minutes} min</small></span></label>
          <Link href={t.href}>Open tool ↗</Link></article>)}
        <p className={css.muted}>Progress is self-reported. Reviewing a résumé or choosing a tool does not automatically mark it complete.</p>
        <Link href="/recruiter">Optional AI mock interview (check eligibility and price) →</Link>
      </section>
      <section className={css.card} aria-label="Judged practice evidence">
        <h2>03 · Practice evidence</h2><p>Compare your checklist with recent results from DivineCode’s internal judge. External platform results and live contests are excluded.</p>
        {signedIn?<button disabled={busy} onClick={()=>void readEvidence()} type="button">{busy?'Loading evidence…':evidence?'Refresh evidence':'Load my judged evidence'}</button>:<p><Link href="/signin?next=career">Sign in</Link> to load your private judged results. You can use all preparation tools without loading evidence.</p>}
        {error&&<p role="alert">{error}</p>}
        {evidence&&<div aria-live="polite">
          <div className={css.stats}><div><strong>{evidence.uniqueSolved}</strong><span>distinct solved</span></div><div><strong>{evidence.distinctProblems}</strong><span>distinct tried</span></div><div><strong>{evidence.attempts}</strong><span>judged attempts</span></div></div>
          <p>Recent {evidence.days} days · latest {evidence.sampleLimit} eligible attempts maximum. {evidence.truncated?'Sample capped; older attempts excluded.':''}</p>
          {!evidence.attempts?<p>No eligible results yet. This is not a zero skill score.</p>:evidence.focus.length?<><h3>Suggested practice focus</h3><ul>{evidence.focus.map((t,i)=><li key={i}>{t.topic}: revisit {t.tried-t.solved} unsolved distinct problems.</li>)}</ul><Link href="/training">Build a practice set →</Link></>:<p>Not enough distinct topic evidence to recommend a weak area.</p>}
        </div>}
        <p className={css.muted}>Judged results are not independent-authorship verification or a hiring prediction. Evidence stays in this tab unless you choose to include it in a copied summary.</p>
      </section>
    </div>
    <section className={css.card} aria-label="Shareable preparation summary">
      <h2>04 · Share only what you choose</h2><p>Prepare a plain-text summary for a mentor or interviewer. It contains no name, account ID, résumé, interview transcript, code or private notes. No public profile is created.</p>
      {evidence&&<label className={css.consent}><input type="checkbox" checked={include} onChange={e=>{setInclude(e.target.checked);setNotice('');}}/> Include my recent judged-practice counts</label>}
      <button type="button" onClick={()=>{setPreview(!preview);setNotice('');}}>{preview?'Hide summary preview':'Preview summary'}</button>
      {preview&&<><label className={css.preview}>Summary preview<textarea readOnly rows={7} value={summary} onFocus={e=>e.target.select()}/></label><button onClick={()=>void copy()} type="button">Copy this summary</button></>}
      <p role="status">{notice}</p>
    </section>
    <nav className={css.links} aria-label="Continue preparing"><Link href="/training">Daily practice</Link><Link href="/resume">Résumé review</Link><Link href="/recruiter/warmup">Interview warm-up</Link><Link href="/studio">Engineering Studio</Link></nav>
  </main>;
}
