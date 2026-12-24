import {useEffect,useRef,useState} from 'react';
import {useSession} from 'next-auth/react';
import {fetchApi} from '../lib/api';
import {ExternalPracticeResult,externalPracticePayload,ONLINE_PRIVACY_URL,practiceRuntime,readExternalPracticeResult} from '../lib/onlinePractice';

export default function OnlinePracticePanel({code,language,disabled=false}:{code:string;language:string;disabled?:boolean}){
  const {status,data:session}=useSession();
  const account=session?.user?.email;
  const [enabled,setEnabled]=useState(false);
  const [input,setInput]=useState('');
  const [consent,setConsent]=useState(false);
  const [result,setResult]=useState<ExternalPracticeResult|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const active=useRef<AbortController>();
  const runtime=practiceRuntime(language);
  useEffect(()=>{
    setEnabled(false);setConsent(false);setInput('');setResult(null);setError('');
    active.current?.abort();active.current=undefined;setBusy(false);
    if(status!=='authenticated'||!account)return;
    const ctrl=new AbortController();
    void fetchApi('/api/v2/submissions/online-practice',{signal:ctrl.signal,cache:'no-store'})
      .then(data=>{if(!ctrl.signal.aborted)setEnabled(data?.enabled===true);}).catch(()=>{});
    return ()=>{ctrl.abort();active.current?.abort();};
  },[status,account]);
  // The consent is specific to the source/input chosen, not a remembered preference.
  useEffect(()=>{
    setConsent(false);setResult(null);setError('');
    if(active.current){active.current.abort();active.current=undefined;setBusy(false);}
  },[code,language,input]);
  async function run(){
    if(active.current||disabled||!enabled||status!=='authenticated')return;
    const payload=externalPracticePayload(code,language,input,consent);
    if(!payload)return;
    setConsent(false);setResult(null);setError('');setBusy(true);
    const ctrl=new AbortController();active.current=ctrl;
    const timer=setTimeout(()=>ctrl.abort(),42000);
    try{
      const data=await fetchApi('/api/v2/submissions/online-practice',{method:'POST',body:JSON.stringify(payload),signal:ctrl.signal});
      if(!ctrl.signal.aborted){
        const parsed=readExternalPracticeResult(data,language);
        if(parsed)setResult(parsed);else setError('The external run result could not be verified.');
      }
    }catch(err){
      if(active.current===ctrl)setError(ctrl.signal.aborted?'Result timed out. Code may have reached the external provider. No automatic retry was made.':err instanceof Error?err.message:'The external runner is unavailable.');
    }finally{
      clearTimeout(timer);
      if(active.current===ctrl){active.current=undefined;setBusy(false);}
    }
  }
  if(!enabled||!runtime)return null;
  return <details style={{margin:12,padding:12,border:'1px solid var(--border-color)',borderRadius:12,background:'var(--bg-card)',color:'var(--text-main)'}}>
    <summary style={{cursor:'pointer',fontWeight:700}}>Optional external practice runner · ungraded</summary>
    <p>For your own public or non-sensitive code and custom input only. This runs separately from DivineCode's judge and cannot earn points, ratings, or accepted verdicts. Runtime: {runtime} (may differ from the official judge).</p>
    <label style={{display:'grid',gap:6}}>External practice input<textarea aria-label="External practice input" value={input} disabled={busy} onChange={e=>setInput(e.target.value)} maxLength={64000} style={{minHeight:72,width:'100%',boxSizing:'border-box',background:'var(--bg-panel-solid)',color:'var(--text-main)',border:'1px solid var(--border-color)',borderRadius:8,padding:8}}/></label>
    <label style={{display:'flex',gap:8,alignItems:'flex-start',margin:'12px 0'}}>
      <input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/>
      <span>I consent to sending the current editor source and this input to OnlineCompiler.io. It retains execution source, input and output for up to 365 days under its <a href={ONLINE_PRIVACY_URL} target="_blank" rel="noopener noreferrer" style={{color:'var(--accent-primary)'}}>privacy policy</a>. Runs are visible in the service account’s history and may be accessible to support subprocessors. I will not send secrets, private assessments or personal data.</span>
    </label>
    <button type="button" disabled={disabled||busy||!externalPracticePayload(code,language,input,consent)} onClick={run} style={{padding:'8px 12px',borderRadius:8,border:'1px solid var(--border-color)',background:'var(--bg-panel-solid)',color:'var(--text-main)'}}>{busy?'Running external practice…':'Run externally (ungraded)'}</button>
    {error&&<p role="alert">{error}</p>}
    {result&&<div aria-live="polite">
      <p><strong>Ungraded external result</strong> · {result.compiler} · {result.status==='completed'?'Process exited':'Program error'} · Exit code {result.exitCode}{result.signal!==null?' · Signal '+result.signal:''}</p>
      {result.truncated&&<p>Provider output was truncated; not a complete execution record.</p>}
      <strong>Standard output</strong><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:200,overflow:'auto'}}>{result.stdout||'(empty output)'}</pre>
      <strong>Standard error / compiler messages</strong><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:200,overflow:'auto'}}>{result.stderr||'(none)'}</pre>
    </div>}
  </details>;
}
