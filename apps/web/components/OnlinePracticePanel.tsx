import {useEffect,useRef,useState} from 'react';
import {useSession} from 'next-auth/react';
import {fetchApi} from '../lib/api';
import {ExternalPracticeResult,externalPracticePayload,externalPracticeIssue,ONLINE_PRIVACY_URL,practiceRuntime,readExternalPracticeResult} from '../lib/onlinePractice';

export default function OnlinePracticePanel({code,language,disabled=false,prominent=false}:{code:string;language:string;disabled?:boolean;prominent?:boolean}){
  const {status,data:session}=useSession();
  const account=session?.user?.email;
  const [enabled,setEnabled]=useState(false);
  const [input,setInput]=useState('');
  const [consent,setConsent]=useState<{code:string;language:string;input:string}|null>(null);
  const agreed=!!consent&&consent.code===code&&consent.language===language&&consent.input===input;
  const [result,setResult]=useState<ExternalPracticeResult|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const active=useRef<AbortController>();
  const runtime=practiceRuntime(language);
  useEffect(()=>{
    setEnabled(false);setConsent(null);setInput('');setResult(null);setError('');
    active.current?.abort();active.current=undefined;setBusy(false);
    if(status!=='authenticated'||!account)return;
    const ctrl=new AbortController();
    void fetchApi('/api/v2/submissions/online-practice',{signal:ctrl.signal,cache:'no-store'})
      .then(data=>{if(!ctrl.signal.aborted)setEnabled(data?.enabled===true);}).catch(()=>{});
    return ()=>{ctrl.abort();active.current?.abort();};
  },[status,account]);
  // The consent is specific to the source/input chosen, not a remembered preference.
  useEffect(()=>{
    setConsent(previous=>previous&&previous.code===code&&previous.language===language&&previous.input===input?previous:null);setResult(null);setError('');
    if(active.current){active.current.abort();active.current=undefined;setBusy(false);}
  },[code,language,input]);
  async function run(){
    if(active.current)return;
    if(disabled){setError('Wait for the current practice run to finish, then try again.');return;}
    if(!enabled||status!=='authenticated'){setError('External practice is not available. Sign in with a member account.');return;}
    const issue=externalPracticeIssue(code,language,input,agreed);
    if(issue){setError(issue);return;}
    const payload=externalPracticePayload(code,language,input,agreed);
    if(!payload){setError('Check the code, language, input and consent before running.');return;}
    setConsent(null);setResult(null);setError('');setBusy(true);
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
  if(!enabled)return null;
  const issue=externalPracticeIssue(code,language,input,agreed);
  const content=<>
    <p style={{margin:'6px 0',fontSize:14}}>Write your program in the {prominent?<a href="#standalone-source-code" style={{color:'var(--accent-primary)',fontWeight:700}}>source code editor below</a>:'main code editor'}, not in program input. For Python, try <code>print(6*7)</code>; leave program input empty unless your code reads stdin (for example <code>input()</code>).</p>
    <p style={{margin:'6px 0',fontSize:13,color:'var(--text-muted)'}}>Separate from the DivineCode judge: no accepted verdict, points or ratings. Runtime: {runtime||'select a supported language'}.</p>
    <label style={{display:'grid',gap:4,fontWeight:600}}>Program input (stdin only, optional)<textarea aria-label="External practice input" placeholder="Leave empty for print(6*7); type only values your program reads." value={input} disabled={busy} onChange={e=>setInput(e.target.value)} maxLength={64000} style={{minHeight:44,width:'100%',boxSizing:'border-box',resize:'vertical',background:'var(--bg-panel-solid)',color:'var(--text-main)',border:'1px solid var(--border-color)',borderRadius:8,padding:8,fontWeight:400}}/></label>
    <label style={{display:'flex',gap:8,alignItems:'flex-start',margin:'10px 0',fontSize:13}}>
      <input type="checkbox" checked={agreed} disabled={busy} onChange={e=>{setConsent(e.target.checked?{code,language,input}:null);setError('');}}/>
      <span>I consent to sending the current editor source and this input to OnlineCompiler.io. It retains execution source, input and output for up to 365 days under its <a href={ONLINE_PRIVACY_URL} target="_blank" rel="noopener noreferrer" style={{color:'var(--accent-primary)'}}>privacy policy</a>. Runs are visible in the service account’s history and may be accessible to support subprocessors. I will not send secrets, private assessments or personal data.</span>
    </label>
    <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center'}}>
      <button type="button" disabled={busy} onClick={run} style={{padding:'10px 16px',borderRadius:8,border:'1px solid var(--border-color)',background:'var(--accent-primary)',color:'var(--on-accent,#000)',fontWeight:700,cursor:busy?'wait':'pointer'}}>{busy?'Running external practice…':'Run practice (external)'}</button>
      <span role="status" style={{fontSize:13,color:'var(--text-muted)'}}>{busy?'Waiting for external execution…':disabled?'Wait for the other run to finish.':issue||'Ready to run your code externally.'}</span>
    </div>
    {error&&<p role="alert">{error}</p>}
    {result&&<div aria-live="polite">
      <p><strong>Ungraded external result</strong> · {result.compiler} · {result.status==='completed'?'Process exited':'Program error'} · Exit code {result.exitCode}{result.signal!==null?' · Signal '+result.signal:''}</p>
      {result.truncated&&<p>Provider output was truncated; not a complete execution record.</p>}
      <strong>Standard output</strong><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:200,overflow:'auto'}}>{result.stdout||'(empty output)'}</pre>
      <strong>Standard error / compiler messages</strong><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:200,overflow:'auto'}}>{result.stderr||'(none)'}</pre>
    </div>}
  </>;
  const panelStyle={margin:12,padding:12,border:'1px solid var(--accent-primary)',borderRadius:12,background:'var(--bg-card)',color:'var(--text-main)',minWidth:0};
  if(prominent)return <section aria-label="Optional external practice runner" style={panelStyle}><strong style={{fontSize:16}}>Optional external practice runner · ungraded</strong>{content}</section>;
  return <details style={panelStyle}><summary style={{cursor:'pointer',fontWeight:700}}>Optional external practice runner · ungraded</summary>{content}</details>;
}
