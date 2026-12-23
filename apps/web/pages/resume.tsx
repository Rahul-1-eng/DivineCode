import {useEffect,useMemo,useRef,useState} from 'react';
import {useSession} from 'next-auth/react';
import {fetchApi} from '../lib/api';
import {checkResume} from '../lib/resumeCheck';
import css from '../components/Resume.module.css';

type Review={
  total:number; max:number; points:number; categories:{label:string;score:number;max:number;evidence:string}[];
  bonuses:{label:string;points:number;evidence:string}[];deductions:{total:number;reasons:string};
  strengths:string[];improvements:string[];
};

export default function Resume(){
  const {data,status}=useSession();
  if(status==='loading')return <main className={css.main} role="status">Opening résumé review…</main>;
  return <Workspace key={data?.user?.email||'local'} signedIn={!!data}/>;
}
function Workspace({signedIn}:{signedIn:boolean}){
  const [text,edit]=useState('');
  const [job,setJob]=useState('');
  const [consent,agree]=useState(false);
  const [error,notify]=useState('');
  const [busy,loading]=useState('');
  const [report,review]=useState<Review>();
  const request=useRef<AbortController>();
  const resultTitle=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(report)resultTitle.current?.focus();},[report]);
  const result=useMemo(()=>checkResume(text,job),[text,job]);
  const count=result.checks.filter(c=>c.ok).length;
  const enough=text.trim().length>=60;
  useEffect(()=>()=>request.current?.abort(),[]);
  function update(value:string){edit(value);review(undefined);agree(false);notify('');}
  async function submit(file?:File){
    if(request.current || busy)return;
    notify('');
    if(file && (file.size>2097152 || !/\.pdf$/i.test(file.name)))return notify('Choose a PDF up to 2 MB.');
    if(file && text && !confirm('Replace your current text with this PDF?'))return;
    const ctrl=new AbortController();
    request.current=ctrl;
    const timeout=setTimeout(()=>ctrl.abort(),file?18000:55000);
    loading(file?'Reading your PDF…':'Checking the five rubric categories…');
    try{
      const form=new FormData();
      if(file)form.append('resume',file);
      const response=await fetchApi('/api/v2/resume/'+(file?'extract':'review'),{
        method:'POST',signal:ctrl.signal,body:file?form:JSON.stringify({resume:text,consent}),cache:'no-store'
      });
      if(ctrl.signal.aborted)return;
      if(file && typeof response?.text==='string')update(response.text);
      else if(!file && Array.isArray(response?.categories))review(response);
      else notify('This feature requires the matching DivineCode API version.');
    }catch(e:any){notify(e.name==='AbortError'?'The request timed out. Your text is still here.':e.message||'The review could not be completed. Your text is still here.');}
    finally{clearTimeout(timeout);if(request.current===ctrl)request.current=undefined;loading('');}
  }
  return <main className={css.main}>
    <nav><a href="/">DivineCode</a><a href="/career">Career Compass</a><a href="/recruiter">Mock interview →</a></nav>
    <header><small>CAREER PRACTICE</small><h1>Résumé review</h1>
      <p>See what a text reader picks up. Compare your skills with a vacancy, then decide whether to request a deeper review.</p></header>
    <div className={css.grid}>
      <section>
        <div className={css.row}><h2>Your résumé</h2><button disabled={!!busy} onClick={()=>{update('');setJob('');}}>Clear all</button></div>
        <p>Pasted text stays in this tab until you request AI review. Nothing is saved in your profile.</p>
        {signedIn?<details><summary>Import a PDF</summary>
          <p>Upload sends the file to DivineCode for text extraction only. Review the text before sharing it further. Up to six pages and 2 MB.</p>
          <input aria-label="Résumé PDF" type="file" accept="application/pdf,.pdf" disabled={!!busy}
            onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void submit(file);}}/></details>:
          <p><a href="/signin?next=resume">Sign in</a> for PDF extraction and AI review. You can paste text below without an account.</p>}
        <label>Résumé text<textarea aria-label="Résumé text" value={text} disabled={!!busy} rows={10} maxLength={24000} onChange={e=>update(e.target.value)}
          placeholder="Paste the text as it appears when copied from your PDF."/></label>
        <p>{text.trim()?text.trim().split(/\s+/).length:0} words · {text.length} / 24,000 characters</p>
        <label>Job description (optional)<textarea rows={5} maxLength={15000} value={job} onChange={e=>setJob(e.target.value)} placeholder="Paste the responsibilities and qualifications."/></label>
      </section>
      <div>
        <section>
          <small>IN THIS BROWSER</small><h2>Readability check</h2>
          {!enough?<p>Add at least 60 characters to see your checklist.</p>:<>
          <div className={css.row}><strong>{count} of 5 signals found</strong><progress max={5} value={count}/></div>
          {result.checks.map(c=><div key={c.label} className={css.item}><strong>{c.ok?'✓ Found':'Check'} · {c.label}</strong>{!c.ok&&<p>{c.hint}</p>}</div>)}
          <p>Simple text rules can miss equivalent wording. These signals do not predict selection.</p>
          {job.trim()&&<><h3>Job keywords</h3>{!result.requested.length?<p>No supported skills detected in this description.</p>:<>
            <p>Found {result.found.length} of {result.requested.length} recognised terms.</p>
            {!!result.found.length&&<p><strong>Matched</strong> · {result.found.join(', ')}</p>}
            {!!result.missing.length&&<p><strong>Review</strong> · {result.missing.join(', ')}. Include only skills you can demonstrate.</p>}
          </>}</>}
          </>}
        </section>
        <section>
          <small>OPTIONAL AI REVIEW</small><h2>Software engineering intern</h2>
          <p>Uses the published <a href="https://github.com/interviewstreet/hiring-agent/tree/e0ece80339bb97f16730e430025b7c41b0ba20af/roles/software_engineering_intern" target="_blank" rel="noreferrer">Hiring Agent rubric</a>. This is an independent practice score out of 130. It cannot tell you whether an employer will shortlist you.</p>
          <p>Only the résumé text is evaluated. No GitHub or blog lookups. Remove private details before continuing.</p>
          {signedIn&&<><label className={css.choice}><input type="checkbox" checked={consent} disabled={!enough||!!busy} onChange={e=>agree(e.target.checked)}/>
            Send my current résumé text to DivineCode and its configured Gemini provider for this review.</label>
          <button className={css.primary} disabled={!enough||!consent||!!busy} onClick={()=>void submit()}>Review with Hiring Agent rubric</button></>}
        </section>
      </div>
    </div>
    <div aria-live="polite">{busy&&<p role="status">{busy}</p>}{error&&<p role="alert">{error} <a href="/status" target="_blank" rel="noreferrer">Check connection ↗</a></p>}</div>
    {report&&<section aria-label="Rubric report">
      <div className={css.row}><h2 ref={resultTitle} tabIndex={-1}>Practice score · {report.total} / {report.max}</h2><button onClick={()=>window.print()}>Print report</button></div>
      {report.categories.map(c=><div className={css.item} key={c.label}>
        <div className={css.row}><strong>{c.label} · {c.score} / {c.max}</strong><progress value={c.score} max={c.max}/></div><p>{c.evidence}</p></div>)}
      <h3>Bonus +{report.points} · capped at 20</h3>
      {report.bonuses.map(item=><p key={item.label}>{item.label} +{item.points} · {item.evidence}</p>)}
      <p>Deductions −{report.deductions.total} · {report.deductions.reasons}</p>
      <h3>Keep</h3><ul>{report.strengths.map((s,i)=><li key={i}>{s}</li>)}</ul>
      <h3>Revise next</h3><ul>{report.improvements.map((s,i)=><li key={i}>{s}</li>)}</ul>
    </section>}
  </main>;
}
