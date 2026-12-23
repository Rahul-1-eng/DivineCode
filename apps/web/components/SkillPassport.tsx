import {useEffect,useRef,useState} from 'react';
import {fetchApi} from '../lib/api';
import css from './SkillPassport.module.css';

export type Topic={topic:string;tried:number;solved:number};
export type Report={
  period:{from:string;to:string;days:number};source:string;attempts:number;acceptedAttempts:number;
  distinctProblems:number;uniqueSolved:number;untagged:number;lastAccepted:string|null;
  sampleLimit:number;truncated:boolean;topicCount:number;topics:Topic[];focus:Topic[];
};

export default function SkillPassport({onEvidence}:{onEvidence?:(report:Report)=>void}={}){
  const [report,setReport]=useState<Report>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const active=useRef<AbortController>();
  useEffect(()=>()=>{active.current?.abort();active.current=undefined;},[]);
  async function load(){
    if(active.current)return;
    const ctrl=new AbortController();
    active.current=ctrl;setBusy(true);setError('');
    const timeout=setTimeout(()=>ctrl.abort(),20000);
    try{
      const result=await fetchApi('/api/v2/training/evidence',{signal:ctrl.signal,cache:'no-store'});
      if(!result||!Array.isArray(result.topics)||!Array.isArray(result.focus)||typeof result.uniqueSolved!=='number')
        throw Error('Unexpected evidence response. Check the API version.');
      if(active.current===ctrl){setReport(result);onEvidence?.(result);}
    }catch(e:any){
      if(active.current===ctrl)setError(e.name==='AbortError'?'Evidence took too long to load. Try again.':e.message||'Evidence unavailable.');
    }finally{
      clearTimeout(timeout);
      if(active.current===ctrl){active.current=undefined;setBusy(false);}
    }
  }
  return <section id="skill-passport" className={css.card} aria-label="Private Skill Passport">
    <div className={css.top}><div>
      <small>PROOF OF PRACTICE · PRIVATE</small>
      <h2>Skill Passport</h2>
      <p>See what your recent judged submissions demonstrate. No AI calls, no public sharing.</p>
    </div><button type="button" disabled={busy} onClick={()=>void load()}>{busy?'Loading evidence…':report?'Refresh evidence':'View my evidence'}</button></div>
    {error&&<p role="alert">{error}</p>}
    <div aria-live="polite">{busy&&<p role="status">Reading your judged history…</p>}</div>
    {report&&<>
      <div className={css.stats}>
        <div><strong>{report.uniqueSolved}</strong><span>distinct problems solved</span></div>
        <div><strong>{report.distinctProblems}</strong><span>distinct problems tried</span></div>
        <div><strong>{report.attempts}</strong><span>judged attempts</span></div>
        <div><strong>{report.acceptedAttempts}</strong><span>accepted attempts</span></div>
      </div>
      <p>Recent {report.period.days} days · DivineCode internal judge · latest {report.sampleLimit} eligible attempts maximum.
      {report.truncated?' This sample is capped; older results are not included.':''}</p>
      {report.lastAccepted&&<p>Last acceptance: {new Date(report.lastAccepted).toLocaleDateString()}</p>}
      {!report.attempts?<p>No eligible judged submissions yet. Start with a problem in the <a href="/practice">practice hub</a>. No skill score has been assumed.</p>:<>
        {report.topics.length>0&&<div className={css.topics}>
          <div><h3>Topic evidence</h3>{report.topics.map(t=><div className={css.topic} key={t.topic}>
            <span>{t.topic} <small>· {t.solved}/{t.tried} distinct problems</small></span>
            <progress value={t.solved} max={t.tried} aria-label={t.topic+' distinct solved'}/>
          </div>)}{report.topicCount>report.topics.length&&<p>Showing {report.topics.length} of {report.topicCount} topics.</p>}</div>
          <div><h3>Suggested focus</h3>{report.focus.length?<ul>{report.focus.map(t=><li key={t.topic}>{t.topic}: revisit {t.tried-t.solved} unsolved problem{t.tried-t.solved===1?'':'s'}.</li>)}</ul>:<p>There is not enough distinct evidence to identify a reliable weak topic. Keep practicing.</p>}
          <a href="/practice">Practice coding →</a></div>
        </div>}
        {report.untagged>0&&<p>{report.untagged} distinct problem{report.untagged===1?' has':'s have'} no recorded topic, so it is excluded from the topic breakdown.</p>}
      </>}
      <p className={css.note}>Only completed internal coding submissions outside live contests are included. External ratings, self-marked notebook progress, judge outages, and submissions flagged for review are excluded. These counts are not a certification, hiring prediction, or proof of independent authorship.</p>
    </>}
  </section>;
}
