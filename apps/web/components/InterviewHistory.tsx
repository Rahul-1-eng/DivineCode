import {useEffect,useState} from 'react';
import {useSession} from 'next-auth/react';
import {fetchApi} from '../lib/api';
import css from './Learning.module.css';

type SessionRow={id:string;status:string;currentRound:number;createdAt:string;profile:{goal:string;field:string};rounds:{order:number;type:string;finalScore:number|null}[]};
export default function InterviewHistory(){
  const {data,status}=useSession();
  const [rows,setRows]=useState<SessionRow[]>();
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    setRows(undefined);
    if(status!=='authenticated')return;
    const controller=new AbortController();
    setError(false);
    fetchApi('/api/v2/learning/interviews',{signal:controller.signal,cache:'no-store'})
      .then(r=>{if(!controller.signal.aborted)setRows(r.sessions);})
      .catch(()=>{if(!controller.signal.aborted)setError(true);});
    return ()=>controller.abort();
  },[data?.user?.email,status,retry]);
  if(status!=='authenticated')return null;
  const latest=rows?.find(row=>row.status==='IN_PROGRESS');
  return <section className={css.sync} style={{textAlign:'left'}}>
    {latest && <p><a style={{color:'var(--accent-primary)'}} href={'/recruiter/session/'+latest.id}>Continue round {latest.currentRound} · {latest.profile.field} →</a></p>}
    <details>
      <summary>Recent interviews {rows?'('+rows.length+')':''}</summary>
      {error?<button onClick={()=>setRetry(n=>n+1)}>Retry history</button>:!rows?<p>Loading interviews…</p>:!rows.length?<p>Your first interview will appear here.</p>:
       rows.map(s=><article key={s.id} style={{borderTop:'1px solid var(--border-color)',padding:'12px 0'}}>
        <small>{new Date(s.createdAt).toLocaleDateString()} · {s.status.toLowerCase().replace('_',' ')}</small>
        <h3 style={{margin:'5px 0'}}>{s.profile.goal}</h3>
        <p>{s.rounds.map(r=>r.type.replace(/_/g,' ')+' '+(r.finalScore==null?'—':r.finalScore+'/100')).join(' · ')}</p>
        {s.status!=='ABANDONED' && <a style={{color:'var(--accent-primary)'}} href={'/recruiter/'+(s.status==='IN_PROGRESS'?'session':'report')+'/'+s.id}>{s.status==='IN_PROGRESS'?'Resume interview':'View feedback'} →</a>}
       <CoachAccess id={s.id}/>
       </article>)}
    </details>
  </section>;
}

function CoachAccess({id}:{id:string}){
  const [handle,edit]=useState('');
  const [busy,wait]=useState(false);
  const [notice,report]=useState('');
  async function change(revoke:boolean){
    wait(true);
    try{
      const granted=await fetchApi('/api/v2/recruiter/sessions/'+encodeURIComponent(id)+'/coach',{
        method:'POST',body:JSON.stringify(revoke?{revoke}:{username:handle.trim(),consent:true})});
      report(revoke?'Access revoked.':'Share the interview page link privately with '+granted.username+'. Access ends after one hour.');
    }catch(e:any){report(e.message);}
    finally{wait(false);}
  }
  return <details style={{marginTop:10}}>
    <summary>Recruiter access</summary>
    <p>One approved recruiter can read this interview, résumé, answers and feedback, and advance rounds for one hour. A new grant replaces the previous one.</p>
    <input aria-label="Approved recruiter handle" placeholder="Recruiter handle" value={handle} maxLength={80}
      onChange={e=>{edit(e.target.value);report('')}} style={{padding:9}}/>
    <button disabled={busy||!handle.trim()} onClick={()=>change(false)}>Grant one hour</button>
    <button disabled={busy} onClick={()=>change(true)}>Revoke access</button>
    <p role="status">{notice}</p>
  </details>;
}
