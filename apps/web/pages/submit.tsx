import {getApiBaseUrlForClient} from '../lib/api';
import { fetchApiResponse } from '../lib/api';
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

export async function getServerSideProps() { return { props: {} }; }

const API_BASE_URL = getApiBaseUrlForClient();
const API_V2_BASE_URL = `${API_BASE_URL}/api/v2`;

const starter = `#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    return 0;\n}\n`;

function viewerQuery(session: any) {
  const query = new URLSearchParams();
  if (session?.user?.email) query.set('viewerEmail', session.user.email);
  if (session?.user?.name) query.set('viewerName', session.user.name);
  return query.toString() ? `?${query.toString()}` : '';
}

export default function SubmitPage() {
  const router = useRouter();
  const { contestId, problemId } = router.query;
  const { data: session, status } = useSession();
  
  const [contest, setContest] = useState<any>(null);
  const [problem, setProblem] = useState<any>(null);
  const [proxiedHtml, setProxiedHtml] = useState<string>('');
  const [authoredImage,setAuthoredImage]=useState<{id:string;image:string}|null>(null);
  const [code, setCode] = useState(starter);
  const [language, setLanguage] = useState('cpp');
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [verdict, setVerdict] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [timeLeft, setTimeLeft] = useState(120);
  const recovery=useSubmissionRecovery(session?.user?.email,contestId,problemId);
  const autoSubmitted=useRef<string|null>(null);
  
  useEffect(() => {
    if (!contestId || status === 'loading') return;
    fetchApiResponse(`${API_V2_BASE_URL}/contests/${contestId}${viewerQuery(session)}`)
      .then((r) => r.json())
      .then((data) => { 
        setContest(data); 
        const p = data.problems?.find((p: any) => p.id === problemId);
        
        if (p && p.interviewQuestion) {
          p.mcqData = p.interviewQuestion;
        }
        
        setProblem(p);
        if (p?.externalUrl && p?.requiresRedirect) {
           fetchApiResponse(`${API_V2_BASE_URL}/proxy/problem?url=${encodeURIComponent(p.externalUrl)}`)
             .then(res => res.json())
             .then((data) => { if (data.html) setProxiedHtml(data.html); })
             .catch(() => {});
        }
      })
      .catch(() => null);
  }, [contestId, problemId, session, status]);

  useEffect(()=>{
    setAuthoredImage(null);
    if(typeof problemId!=='string'||problem?.id!==problemId||status==='loading')return;
    const controller=new AbortController();
    fetchApi('/api/v2/problems/'+encodeURIComponent(problemId)+'/redirect',{requireAuth:!!session,signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted&&typeof data?.imageUrl==='string')setAuthoredImage({id:problemId,image:data.imageUrl});})
      .catch(()=>{});
    return ()=>controller.abort();
  },[problemId,problem?.id,status,session]);

  const isMCQ = !!problem?.interviewQuestionId;
  const requiresRedirect = problem?.requiresRedirect === true || Boolean(problem?.externalUrl);

  const playSuccessAudio = () => {
    try {
      const audio = new Audio('/accepted.mp3');
      audio.volume = 0.8;
      audio.play().catch(() => {});
    } catch (e) {}
  };

  useEffect(() => {
    if (isMCQ && timeLeft > 0) {
      const timer = setTimeout(() => setTimeLeft(prev => prev - 1), 1000);
      return () => clearTimeout(timer);
    } else if (isMCQ && timeLeft === 0 && !submitting && !verdict && !recovery.blocked && autoSubmitted.current!==recovery.key) {
      autoSubmitted.current=recovery.key;
      toast.error("Time's up!");
      submitCode();
    }
  }, [isMCQ, timeLeft, submitting, verdict,recovery.blocked,recovery.key]);

  async function submitCode() {
   if (requiresRedirect && problem?.externalUrl) {
    toast.success("Redirecting to external platform...");
    window.location.href = problem.externalUrl;
    return;
   }

    if(submitting)return;
    const attempt=recovery.begin();if(!attempt)return;
    setSubmitting(true);setVerdict(null);
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),90000);
    try{
      const data=await fetchApi(`/api/v2/contests/${contestId}/submissions`,{method:'POST',body:JSON.stringify({code:isMCQ?String(selectedOption):code,language:isMCQ?'mcq':language,contestProblemId:problemId}),signal:controller.signal});
      if(!recovery.confirmed(attempt,data?.id))throw new Error('Missing submission reference.');
      let jData;
      if(data.queued===true){const socket=await openSubmissionSocket(data.id);try{jData=await waitForSubmissionStatus(data.id,{socket,signal:controller.signal});}finally{socket?.disconnect();}}
      else jData=await fetchApi(`/api/v2/submissions/${data.id}/judge?wait=true`,{method:'POST',signal:controller.signal});
      const receipt=recovery.result(attempt,jData?.submission);
      if(!recovery.isCurrent(attempt))return;
      if(receipt?.state==='terminal'){
        setVerdict({verdict:receipt.verdict,message:jData?.submission?.judgeMessage});
        if(receipt.verdict==='ACCEPTED'){playSuccessAudio();toast.success('System Tests Passed!',{icon:'🏆'});}
        else toast.error('Final verdict received.');
      }else toast('Result pending. Use the submission receipt to check again.');
    }catch{
      if(recovery.isCurrent(attempt))toast.error(attempt.receipt.submissionId?'Result not confirmed. Check submission status.':'Delivery was not confirmed. Check contest submission history before trying again.');
    }finally{clearTimeout(timer);recovery.end(attempt);setSubmitting(false);}
  }

  if (status === 'loading') return <main style={page}>Checking auth...</main>;

  return (
    <main style={page}>
      <Toaster />
      <div style={splitLayout}>
       <aside style={leftPanelStyle}>
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
    <h1>{problem?.title || 'Problem Description'}</h1>
  </div>
   
  <div style={problemArea}>
    <h2 style={{ color: 'var(--tone-ink, #fff)' }}>{isMCQ ? problem?.mcqData?.prompt : 'Description'}</h2>
    
    {!isMCQ && (
       <div dangerouslySetInnerHTML={{ __html: proxiedHtml || problem?.customDescription || problem?.description || problem?.problem?.description || 'No description provided.' }} />
    )}

    {authoredImage&&authoredImage.id===problemId && <AuthoredProblemIllustration image={authoredImage.image}/>}
    
    {requiresRedirect && (
      <div style={{ marginTop: 20, padding: 15, background: 'rgba(56, 189, 248, 0.1)', border: '1px solid #38bdf8', borderRadius: 8, textAlign: 'center' }}>
        <a href={problem.externalUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--tone-ink, #fff)', textDecoration: 'underline' }}>View Original Problem ↗</a>
      </div>
    )}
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
        {problem?.mcqData?.options?.map((opt: string, i: number) => (
           <button key={i} onClick={() => setSelectedOption(i)} style={selectedOption === i ? selectedOptionStyle : optionStyle}>{opt}</button>
        ))}
      </div>
    ) : (
      <div style={{ flex: 1 }}>
        <h3 style={{ color: 'var(--tone-link, #67e8f9)', padding: '10px 0' }}>Coding Workspace</h3>
        {!requiresRedirect && <textarea value={code} onChange={(e) => setCode(e.target.value)} style={editor} />}
      </div>
    )}
  </div>
   
  <SubmissionRecovery recovery={recovery} contestId={contestId} busy={submitting}/>
  <button onClick={submitCode} style={submitBtn} disabled={submitting || (!requiresRedirect && recovery.blocked)}>
    {requiresRedirect ? 'Open Platform to Submit ↗' : submitting ? 'Processing...' : 'Submit Response'}
  </button>
  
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