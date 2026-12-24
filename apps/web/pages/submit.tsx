/**
 * @file submit.tsx
 * @author Rahul Kumar Sahoo
 * @description Page-level experience and view logic.
 */

import { CSSProperties, useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/router';
import { useSession } from 'next-auth/react';
import toast, { Toaster } from 'react-hot-toast';
import { fetchApi, openSubmissionSocket, waitForSubmissionStatus } from '../lib/api';
import SubmissionRecovery, {useSubmissionRecovery} from '../components/SubmissionRecovery';
import AuthoredProblemIllustration from '../components/AuthoredProblemIllustration';
import {NativeProblemStatement,OriginalProblemResource} from '../components/ProblemPresentation';
import {safeProblemSource} from '../lib/practiceResources';
import {hasNativeStatement} from '../lib/problemPresentation';
import {submitIds,submitEligibility,SUBMIT_LANGUAGES,mcqTimerSeconds,mcqSelection,validLegacyPayload} from '../lib/legacySubmit';

export async function getServerSideProps() { return { props: {} }; }

const starter = `#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    return 0;\n}\n`;

export default function SubmitPage() {
  const router = useRouter();
  const { contestId, problemId } = router.query;
  const { data: session, status } = useSession();
  
  const [contest, setContest] = useState<any>(null);
  const [problem, setProblem] = useState<any>(null);
  const ids=submitIds(contestId,problemId);
  const [loading,setLoading]=useState(true),[loadError,setLoadError]=useState(''),[retry,setRetry]=useState(0);
  const [now,setNow]=useState(Date.now());
  const [loadedKey,setLoadedKey]=useState('');
  const routeKey=ids?JSON.stringify([ids.contestId,ids.problemId,status,session?.user?.email]):'';
  const [authoredImage,setAuthoredImage]=useState<{key:string;image:string}|null>(null);
  const [redirectStatement,setRedirectStatement]=useState<{key:string;html:string}|null>(null);
  const [code, setCode] = useState(starter);
  const [language, setLanguage] = useState('cpp');
  const [selectedOptions, setSelectedOptions] = useState<number[]>([]);
  const [verdict, setVerdict] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [timeLeft, setTimeLeft] = useState(120);
  const recovery=useSubmissionRecovery(session?.user?.email,contestId,problemId);
  const autoSubmitted=useRef<string|null>(null);
  
  useEffect(()=>{
    if(!router.isReady||status==='loading')return;
    setContest(null);setProblem(null);setLoadedKey('');setLoadError('');setSelectedOptions([]);setVerdict(null);setTimeLeft(120);autoSubmitted.current=null;
    if(!ids){setLoading(false);return;}
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),20000);
    let active=true;setLoading(true);
    fetchApi('/api/v2/contests/'+encodeURIComponent(ids.contestId),{requireAuth:status==='authenticated',requireVerifiedAuth:status==='authenticated',signal:controller.signal,cache:'no-store'})
      .then(data=>{
        if(!active)return;
        if(data?.id!==ids.contestId||!Array.isArray(data.problems))throw Error('Unexpected contest response.');
        const p=data.problems.find((item:any)=>item?.id===ids.problemId);
        if(!p)throw Error('This problem is not part of the selected contest.');
        setContest(data);setProblem(p);setTimeLeft(mcqTimerSeconds(p));setLoadedKey(routeKey);
      })
      .catch(e=>{if(active)setLoadError(controller.signal.aborted?'Contest is taking too long to connect. Try again.':e.message||'Could not load the contest problem.');})
      .finally(()=>{clearTimeout(timer);if(active)setLoading(false);});
    return()=>{active=false;clearTimeout(timer);controller.abort();};
  },[router.isReady,routeKey,retry]);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  useEffect(()=>{setCode(starter);setLanguage('cpp');},[contestId,problemId,session?.user?.email]);
  useEffect(()=>{
    setAuthoredImage(null);setRedirectStatement(null);
    if(typeof problemId!=='string'||problem?.id!==problemId||problem.contentAvailable===false||status==='loading'||loadedKey!==routeKey)return;
    const controller=new AbortController();
    fetchApi('/api/v2/problems/'+encodeURIComponent(problemId)+'/redirect',{requireAuth:!!session,requireVerifiedAuth:!!session,signal:controller.signal,cache:'no-store'})
      .then(data=>{if(controller.signal.aborted||data?.id!==problemId)return;if(typeof data?.imageUrl==='string')setAuthoredImage({key:routeKey,image:data.imageUrl});if(typeof data?.customDescription==='string')setRedirectStatement({key:routeKey,html:data.customDescription});})
      .catch(()=>{});
    return ()=>controller.abort();
  },[problemId,problem?.id,routeKey,loadedKey]);

  const isMCQ = !!(problem?.isMCQ||problem?.interviewQuestionId);
  const mcq=problem?.interviewQuestion;
  const options=Array.isArray(mcq?.options)&&mcq.options.every((v:unknown)=>typeof v==='string')?mcq.options:[];
  const eligibility=loadedKey===routeKey&&!loading?submitEligibility(contest,problem,status==='authenticated',now):'Loading problem…';
  const requiresRedirect = problem?.requiresRedirect === true || Boolean(problem?.externalUrl);
  const officialUrl=safeProblemSource(problem?.externalUrl);

  const playSuccessAudio = () => {
    try {
      const audio = new Audio('/accepted.mp3');
      audio.volume = 0.8;
      audio.play().catch(() => {});
    } catch (e) {}
  };

  useEffect(() => {
    if(!isMCQ||eligibility||!recovery.ready||recovery.blocked||submitting||verdict||!options.length)return;
    if(timeLeft>0){const timer=setTimeout(()=>setTimeLeft(prev=>Math.max(0,prev-1)),1000);return()=>clearTimeout(timer);}
    if(!recovery.receipt&&autoSubmitted.current!==recovery.key){
      autoSubmitted.current=recovery.key;
      toast.error("Time's up!");
      void submitCode(true);
    }
  },[isMCQ,timeLeft,submitting,verdict,recovery.blocked,recovery.ready,recovery.key,recovery.receipt,eligibility,options.length]);

  async function submitCode(expired=false){
    if(requiresRedirect||loadedKey!==routeKey||submitEligibility(contest,problem,status==='authenticated',Date.now())||
       !validLegacyPayload(code,language,isMCQ,selectedOptions,options.length,expired)||(!expired&&isMCQ&&timeLeft<=0))return;
    if(submitting)return;
    const attempt=recovery.begin();if(!attempt)return;
    setSubmitting(true);setVerdict(null);
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),90000);
    try{
      const data=await fetchApi(`/api/v2/contests/${encodeURIComponent(ids!.contestId)}/submissions`,{method:'POST',requireVerifiedAuth:true,body:JSON.stringify({code:isMCQ?JSON.stringify(selectedOptions):code,language:isMCQ?'mcq':language,contestProblemId:ids!.problemId}),signal:controller.signal});
      if(!recovery.confirmed(attempt,data?.id))throw new Error('Missing submission reference.');
      let jData;
      if(data.queued===true){const socket=await openSubmissionSocket(data.id);try{jData=await waitForSubmissionStatus(data.id,{socket,signal:controller.signal});}finally{socket?.disconnect();}}
      else jData=await fetchApi(`/api/v2/submissions/${data.id}/judge?wait=true`,{method:'POST',requireVerifiedAuth:true,signal:controller.signal});
      const receipt=recovery.result(attempt,jData?.submission);
      if(!recovery.isCurrent(attempt))return;
      if(receipt?.state==='terminal'){
        setVerdict({verdict:receipt.verdict,message:jData?.submission?.judgeMessage});
        if(receipt.verdict==='ACCEPTED'){playSuccessAudio();toast.success('System Tests Passed!',{icon:'🏆'});}
        else toast.error('Final verdict received.');
      }else toast('Result pending. Use the submission receipt to check again.');
    }catch(e:any){
      if(recovery.isCurrent(attempt)&&e?.data?.code==='MEMBER_TOKEN_UNAVAILABLE'&&!attempt.receipt.submissionId){
        recovery.end(attempt);recovery.allowNew();toast.error('Your session could not be verified. No submission was sent. Sign in again.');
      }else if(recovery.isCurrent(attempt))toast.error(attempt.receipt.submissionId?'Result not confirmed. Check submission status.':'Delivery was not confirmed. Check contest submission history before trying again.');
    }finally{clearTimeout(timer);recovery.end(attempt);setSubmitting(false);}
  }

  if(!router.isReady)return <main style={page} role="status">Preparing submission page…</main>;
  if(!ids)return <main style={page}><h1>Select a contest problem</h1><p>Open a contest and select a problem before submitting.</p><a href="/contests">Browse contests ↗</a></main>;
  if(status==='loading'||loading||(!loadError&&loadedKey!==routeKey))return <main style={page} role="status">Loading contest problem…</main>;
  if(loadError||!contest||!problem)return <main style={page}><h1>Problem unavailable</h1><p role="alert">{loadError||'This problem could not be loaded.'}</p><button onClick={()=>setRetry(n=>n+1)} style={submitBtn}>Try again</button> · <a href={'/contests/'+encodeURIComponent(ids.contestId)}>Return to contest</a></main>;
  if(problem.contentAvailable===false)return <main style={page}><h1>Problem not available yet</h1><p>The contest has not opened, the problem is locked, or this account is not approved to view it.</p><button style={submitBtn} onClick={()=>setRetry(n=>n+1)}>Check access again</button> · <a href={'/contests/'+encodeURIComponent(ids.contestId)}>Return to contest</a><SubmissionRecovery recovery={recovery} contestId={contestId} busy={submitting}/></main>;
  const nativeHtml=[problem.customDescription,redirectStatement?.key===routeKey?redirectStatement.html:null].find(v=>typeof v==='string'&&hasNativeStatement(v))||'';
  const nativeText=typeof problem.problem?.statement==='string'?problem.problem.statement:'';


  return (
    <main style={page}>
      <Toaster />
      <div style={splitLayout}>
       <aside style={leftPanelStyle}>
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
    <h1>{problem?.title || 'Problem Description'}</h1>
  </div>
   
  <div style={problemArea}>
    <h2 style={{ color: 'var(--tone-ink, #fff)' }}>{isMCQ ? mcq?.prompt : 'Description'}</h2>
    
    {!isMCQ && (
       nativeHtml?<NativeProblemStatement html={nativeHtml} source={officialUrl}/>:<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{nativeText||'No native statement available.'}</p>
    )}

    {authoredImage&&authoredImage.key===routeKey && <AuthoredProblemIllustration image={authoredImage.image}/>}
    
    {requiresRedirect&&(officialUrl?<OriginalProblemResource source={officialUrl} native={!!(nativeHtml||nativeText)} contest/>:<p role="alert">The official source link could not be verified. Return to the contest for details.</p>)}

  </div>
</aside>

<section style={rightPanelStyle}>
  <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
    {isMCQ ? (
      <div style={{ padding: '20px', background: 'var(--light-base, #020617)', borderRadius: '8px', border: '1px solid var(--light-border, #334155)' }}>
        <h3 style={{ color: 'var(--tone-link, #67e8f9)', display: 'flex', justifyContent: 'space-between' }}>
            Select Answer 
            <span style={{ color: timeLeft < 30 ? 'var(--tone-danger, #ef4444)' : 'var(--tone-gold, #fbbf24)' }}>⏳ {Math.floor(timeLeft / 60)}:{(timeLeft % 60).toString().padStart(2, '0')}</span>
        </h3>
        {options.map((opt: string, i: number) => (
           <button key={i} aria-pressed={selectedOptions.includes(i)} disabled={!!eligibility||submitting||recovery.blocked||timeLeft===0} onClick={() => setSelectedOptions(prev=>mcqSelection(prev,i,!!mcq?.isMultiple))} style={selectedOptions.includes(i) ? selectedOptionStyle : optionStyle}>{opt}</button>
        ))}
      </div>
    ) : (
      <div style={{ flex: 1 }}>
        <h3 style={{ color: 'var(--tone-link, #67e8f9)', padding: '10px 0' }}>Coding Workspace</h3>
        {!requiresRedirect && <><label>Language <select aria-label="Submission language" value={language} onChange={e=>setLanguage(e.target.value)}>{SUBMIT_LANGUAGES.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><textarea aria-label="Submission code" maxLength={100000} value={code} onChange={(e) => setCode(e.target.value)} style={editor}/></>}
      </div>
    )}
  </div>
   
  <SubmissionRecovery recovery={recovery} contestId={contestId} busy={submitting}/>
  {requiresRedirect?officialUrl&&<a href={officialUrl} target="_blank" rel="noopener noreferrer" style={{...submitBtn,textAlign:'center'}}>Open official judge ↗</a>:<>
   {eligibility&&<p role="status">{eligibility} {status!=='authenticated'&&<a href="/signin">Sign in</a>}</p>}
   <button onClick={()=>void submitCode()} style={submitBtn} disabled={!!eligibility||submitting||recovery.blocked||!validLegacyPayload(code,language,isMCQ,selectedOptions,options.length)||(isMCQ&&timeLeft===0)}>
    {submitting?'Processing…':'Submit Response'}
   </button>
  </>}

  
  {verdict && (
    <div style={{...verdictBox, borderColor: verdict.verdict === 'ACCEPTED' ? '#22c55e' : '#ef4444', background: verdict.verdict === 'ACCEPTED' ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)'}}>
      <h3 style={{ color: verdict.verdict === 'ACCEPTED' ? 'var(--tone-positive, #22c55e)' : 'var(--tone-danger, #ef4444)' }}>{verdict.verdict}</h3>
      <p>{verdict.message}</p>
    </div>
  )}
</section>
      </div>
    </main>
  );
}

const page: CSSProperties = { minHeight: '100vh', background: 'var(--light-base, #020617)', color: 'var(--tone-ink, #fff)', padding: 20 };
const splitLayout: CSSProperties = { display: 'flex', flexWrap:'wrap', gap: 20 };
const leftPanelStyle: CSSProperties = { flex:'1 1 340px',minWidth:0 };
const rightPanelStyle: CSSProperties = { flex:'1 1 340px',minWidth:0, display: 'flex', flexDirection: 'column' };
const problemArea: CSSProperties = { background: 'var(--light-panel, #0f172a)', padding: 20, borderRadius: 12 };
const editor: CSSProperties = { height: '300px', background: 'var(--light-base, #020617)', color: 'var(--tone-ink, #fff)', width: '100%', marginTop: 20, padding: 10, fontFamily: 'monospace', borderRadius: 8, border: '1px solid var(--light-border, #334155)' };
const submitBtn: CSSProperties = { background: '#38bdf8', color: '#020617', padding: 12, border: 'none', cursor: 'pointer', marginTop: 10, borderRadius: 8, fontWeight: 'bold', fontSize: 16 };
const verdictBox: CSSProperties = { padding: 15, border: '1px solid var(--light-border, #334155)', marginTop: 15, borderRadius: 8, background: 'var(--light-panel, #0f172a)' };
const optionStyle: CSSProperties = { display: 'block', margin: '8px 0', padding: 12, background: 'var(--light-panel, #1e293b)', border: '1px solid var(--light-border, #334155)', color: 'var(--tone-ink, #fff)', borderRadius: 8, cursor: 'pointer', textAlign: 'left', width: '100%' };
const selectedOptionStyle: CSSProperties = { ...optionStyle, background: 'rgba(56, 189, 248, 0.2)', borderColor: '#38bdf8' };