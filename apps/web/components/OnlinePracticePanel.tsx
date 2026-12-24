import {useEffect,useRef,useState} from 'react';
import {useSession} from 'next-auth/react';
import {ApiError,fetchApi} from '../lib/api';
import {ExternalPracticeResult,externalPracticePayload,externalPracticeIssue,externalCaseOutcome,ONLINE_PRIVACY_URL,practiceRuntime,readExternalPracticeResult} from '../lib/onlinePractice';

type Access='checking'|'ready'|'unavailable'|'auth'|'guest'|'signedout';
const path='/api/v2/submissions/online-practice';
export default function OnlinePracticePanel({code,language,disabled=false,prominent=false,caseExample}:{code:string;language:string;disabled?:boolean;prominent?:boolean;caseExample?:{stdin:string;expectedOutput:string}}){
  const {status,data:session}=useSession();
  const account=session?.user?.email;
  const member=status==='authenticated'&&!!account&&!account.toLowerCase().endsWith('@guest.invalid');
  const [access,setAccess]=useState<Access>('checking');
  const [check,setCheck]=useState(0);
  const [customInput,setInput]=useState('');
  const input=caseExample?.stdin??customInput;
  const expected=caseExample?.expectedOutput??'';
  const [consent,setConsent]=useState<{code:string;language:string;input:string;expected:string}|null>(null);
  const agreed=!!consent&&consent.code===code&&consent.language===language&&consent.input===input&&consent.expected===expected;
  const [completed,setCompleted]=useState<{value:ExternalPracticeResult;code:string;language:string;input:string;expected:string}|null>(null);
  const result=completed&&completed.code===code&&completed.language===language&&completed.input===input&&completed.expected===expected?completed.value:null;
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const active=useRef<AbortController>();
  const runtime=practiceRuntime(language);
  useEffect(()=>{
    setConsent(null);setInput('');setCompleted(null);setError('');
    active.current?.abort();active.current=undefined;setBusy(false);
  },[status,account]);
  useEffect(()=>{
    setConsent(null);
    if(status==='loading'){setAccess('checking');return;}
    if(!member){setAccess(status==='authenticated'?'guest':'signedout');return;}
    setAccess('checking');setError('');
    const ctrl=new AbortController();
    void fetchApi(path,{signal:ctrl.signal,cache:'no-store',requireVerifiedAuth:true})
      .then(data=>{if(!ctrl.signal.aborted)setAccess(data?.enabled===true?'ready':'unavailable');})
      .catch(err=>{if(!ctrl.signal.aborted)setAccess(err instanceof ApiError&&[401,403].includes(err.status)?'auth':'unavailable');});
    return ()=>ctrl.abort();
  },[status,account,member,check]);
  useEffect(()=>{
    setConsent(previous=>previous&&previous.code===code&&previous.language===language&&previous.input===input&&previous.expected===expected?previous:null);
    setCompleted(null);setError('');
    if(active.current){active.current.abort();active.current=undefined;setBusy(false);}
  },[code,language,input,expected]);
  useEffect(()=>()=>active.current?.abort(),[]);
  async function run(){
    if(active.current)return;
    if(disabled){setError('Wait for the current practice run to finish, then try again.');return;}
    if(access!=='ready'||!member){setError('Verify your member account before sending code.');return;}
    const issue=externalPracticeIssue(code,language,input,agreed);
    if(issue){setError(issue);return;}
    const payload=externalPracticePayload(code,language,input,agreed);
    if(!payload){setError('Check the source, language, input and consent.');return;}
    setConsent(null);setCompleted(null);setError('');setBusy(true);
    const ctrl=new AbortController();active.current=ctrl;
    // Token acquisition may take up to 20s; provider execution up to 35s.
    const timer=setTimeout(()=>ctrl.abort(),60000);
    try{
      const data=await fetchApi(path,{method:'POST',body:JSON.stringify(payload),signal:ctrl.signal,requireVerifiedAuth:true});
      if(!ctrl.signal.aborted){
        const parsed=readExternalPracticeResult(data,language);
        if(parsed)setCompleted({value:parsed,code,language,input,expected});else setError('The external run result could not be verified.');
      }
    }catch(err){
      if(active.current===ctrl){
        if(err instanceof ApiError&&[401,403].includes(err.status)){
          setAccess('auth');setError('Member session could not be verified. Reconnect or sign in again, then give fresh consent. No automatic execution retry was made.');
        }else setError(ctrl.signal.aborted?'Result timed out. Code may have reached the external provider. No automatic retry was made.':err instanceof Error?err.message:'The external runner is unavailable.');
      }
    }finally{
      clearTimeout(timer);
      if(active.current===ctrl){active.current=undefined;setBusy(false);}
    }
  }
  if(!prominent && !caseExample && access!=='ready' && access!=='auth')return null;
  const issue=externalPracticeIssue(code,language,input,agreed);
  const stateText:Record<Access,string>={checking:'Checking member access…',ready:'Connected',unavailable:'Runner unavailable',auth:'Reconnect account',guest:'Member sign-in required',signedout:'Member sign-in required'};
  const ready=access==='ready'&&member;
  const authText=access==='auth'?'Your member session could not be verified. Recheck the connection first; if it still fails, sign in again.':access==='guest'?'Guest sessions cannot use the external runner. Sign in with your own account.':access==='signedout'?'Sign in with your own account to use external practice.':access==='unavailable'?'The external runner is not available right now. You can keep editing or use the DivineCode judge.':'';
  const body=<>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}>
      <h3 style={{fontSize:17,margin:0}}>{caseExample?'External case practice':'External practice'}</h3>
      <span style={{fontSize:11,fontWeight:800,padding:'4px 9px',border:'1px solid var(--border-color)',borderRadius:999,color:ready?'var(--accent-primary)':'var(--text-muted)'}}>{stateText[access]}</span>
    </div>
    <p style={{fontSize:13,margin:'7px 0 12px',color:'var(--text-muted)'}}>Run your own non-sensitive code · ungraded, no points or ratings. Runtime: <strong style={{color:'var(--text-main)'}}>{runtime||'select language'}</strong>.</p>
    {!ready?<div style={{background:'var(--bg-panel-solid)',borderRadius:10,padding:12}}>
      <p role="status" style={{fontSize:13,margin:'0 0 8px'}}>{authText||stateText[access]}</p>
      {member&&access!=='checking'&&<button type="button" onClick={()=>{setConsent(null);setCheck(c=>c+1);}} style={secondary}>Recheck connection</button>}
      {['auth','guest','signedout'].includes(access)&&<a href="/signin?next=judge" style={{color:'var(--accent-primary)',fontWeight:700,marginLeft:member?12:0}}>Sign in again</a>}
    </div>:<>
      {caseExample?<div style={{padding:10,borderRadius:8,background:'var(--bg-panel-solid)',fontSize:13}}>
        <strong>Selected visible test case</strong>
        <p style={{margin:'4px 0'}}>Source comes from the editor; stdin comes from this case. Expected output stays in your browser. Only this one case runs.</p>
        <span style={{color:'var(--text-muted)'}}>Input: {input===''?'empty':'provided'} · Expected: {expected===''?'none':'provided'}.</span>
      </div>:<><label style={{display:'grid',gap:4,fontSize:13,fontWeight:700}}>Program input (stdin only, optional)
        <textarea aria-label="External practice input" placeholder="Leave empty unless your program reads input." value={input} disabled={busy} onChange={e=>setInput(e.target.value)} maxLength={64000} rows={2} style={{minHeight:44,width:'100%',boxSizing:'border-box',resize:'vertical',background:'var(--bg-panel-solid)',color:'var(--text-main)',border:'1px solid var(--border-color)',borderRadius:8,padding:8,fontWeight:400,fontFamily:'monospace'}}/>
      </label>
      <p style={{color:'var(--text-muted)',fontSize:12,margin:'5px 0 10px'}}>Enter only values read by your program. Write source code in the editor.</p></>}
      <div style={{background:'var(--bg-panel-solid)',border:'1px solid var(--border-color)',borderRadius:10,padding:10,margin:'8px 0 12px'}}>
        <label style={{display:'flex',gap:8,alignItems:'flex-start',fontSize:13,lineHeight:1.45}}>
          <input type="checkbox" checked={agreed} disabled={busy} onChange={e=>{setConsent(e.target.checked?{code,language,input,expected}:null);setError('');}}/>
          <span>I consent to sending this source and input to OnlineCompiler.io. Code, input and output are retained for up to 365 days. No secrets, personal data, hidden tests or private assessments.</span>
        </label>
        <p style={{fontSize:11,color:'var(--text-muted)',margin:'6px 0 0 24px'}}>Runs can be seen in the operator's account history and by support subprocessors. <a href={ONLINE_PRIVACY_URL} target="_blank" rel="noopener noreferrer" style={{color:'var(--accent-primary)'}}>Privacy policy</a>.</p>
      </div>
      <button type="button" disabled={busy} onClick={run} style={{width:'100%',padding:'11px 16px',borderRadius:9,border:0,background:'var(--accent-primary)',color:'var(--on-accent,#000)',fontWeight:800,cursor:busy?'wait':'pointer'}}>{busy?'Running external practice…':caseExample?'Run selected case (external)':'Run practice (external)'}</button>
      <p role="status" style={{fontSize:12,color:'var(--text-muted)',margin:'6px 0'}}>{busy?'Waiting for external execution…':disabled?'Wait for the other run to finish.':issue||'Ready to run your code externally.'}</p>
    </>}
    {caseExample&&<p style={{fontSize:11,color:'var(--text-muted)',margin:'6px 0'}}>Shared practice limits: 10 runs per member/day, 100/day across the platform, at most 2 starts per 40 seconds. No bulk or automatic reruns.</p>}
    {error&&<p role="alert" style={{borderLeft:'3px solid var(--tone-danger,#ef4444)',padding:'8px 10px',fontSize:13,background:'var(--bg-panel-solid)'}}>{error}</p>}
    {result&&<section aria-label="External practice output" aria-live="polite" style={{marginTop:14,border:'1px solid var(--border-color)',borderRadius:10,padding:12,background:'var(--bg-panel-solid)'}}>
      <strong>{caseExample?externalCaseOutcome(result,expected):'Ungraded external result'}</strong><p style={{fontSize:12,margin:'4px 0 10px',color:'var(--text-muted)'}}>{result.compiler} · {result.status==='completed'?'Process exited':'Program error'} · Exit {result.exitCode}{result.signal!==null?' · Signal '+result.signal:''}</p>
      {result.truncated&&<p style={{fontSize:12}}>Provider output was truncated; not a complete execution record.</p>}
      <strong style={{fontSize:12}}>Standard output</strong><pre style={terminal}>{result.stdout||'(empty output)'}</pre>
      <strong style={{fontSize:12}}>Standard error / compiler messages</strong><pre style={terminal}>{result.stderr||'(none)'}</pre>
    </section>}
  </>;
  const panelStyle={padding:16,border:'1px solid var(--border-color)',borderTop:'3px solid var(--accent-primary)',borderRadius:12,background:'var(--bg-card)',color:'var(--text-main)',minWidth:0,alignSelf:'start' as const};
  if(caseExample)return <section aria-label="External test case practice" style={{...panelStyle,margin:10}}>{body}</section>;
  if(prominent)return <section id="external-practice" aria-label="Optional external practice runner" style={panelStyle}>{body}</section>;
  return <details style={{...panelStyle,margin:12}}><summary style={{cursor:'pointer',fontWeight:700}}>Optional external practice runner · ungraded</summary>{body}</details>;
}
const secondary={padding:'8px 10px',border:'1px solid var(--border-color)',borderRadius:8,background:'var(--bg-card)',color:'var(--text-main)',cursor:'pointer',fontWeight:700};
const terminal={whiteSpace:'pre-wrap' as const,overflowWrap:'anywhere' as const,maxHeight:180,overflow:'auto',padding:8,borderRadius:6,background:'var(--bg-main)',fontSize:13,margin:'5px 0 10px'};
