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
       </article>)}
    </details>
  </section>;
}
