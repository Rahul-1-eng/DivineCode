/**
 * @file create.tsx
 * @author Rahul Kumar Sahoo
 * @description Page-level experience and view logic.
 */

import { CSSProperties, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useSession } from 'next-auth/react';
import toast, { Toaster } from 'react-hot-toast';
import { fetchApi } from '../../lib/api';
import ContestRoundProfile from '../../components/ContestRoundProfile';
import {appendSelection,orderedIds} from '../../lib/contestSelection';
import ProblemCatalog, { CatalogProblem } from '../../components/ProblemCatalog';
import QuestionBuilder from '../../components/QuestionBuilder';
import ContestCover from '../../components/ContestCover';
import ContestCoverEditor,{blankCover} from '../../components/ContestCoverEditor';
import { blankCase,blankQuestion,questionIssue,publishedQuestionCases } from '../../lib/questionBuilder';
import {useReferralAdminCapability,PILOT_APPROVAL} from '../../components/ReferralAdminReview';

export default function GlobalNavigationAndMashupCreator() {
  const router = useRouter();
  const { data: session } = useSession();
  const referralCapability=useReferralAdminCapability(session?.user?.email||undefined);
  const [pilotApproved,setPilotApproved]=useState(false);
  useEffect(()=>{setPilotApproved(false);},[session?.user?.email]);


  const [navTab, setNavTab] = useState<'mashup' | 'duel' | 'interview'>('mashup');
  const [step, setStep] = useState(1);

  const [contestMode, setContestMode] = useState<'SOLO' | 'GROUP'>('GROUP');
  const [activeTab, setActiveTab] = useState<'CATALOG' | 'URL' | 'CUSTOM' | 'MCQ'>('CATALOG');
  const [isRated,setIsRated] = useState(true);
  const [title, setTitle] = useState('Coding contest');
  const [duration, setDuration] = useState(120);
  const [startTimeStr, setStartTimeStr] = useState('');
  
  const [urlProblem, setUrlProblem] = useState('');

  const [customDraft,setCustomDraft]=useState(blankQuestion);
  const [builderBusy,setBuilderBusy]=useState(false);
  const [builderRevision,setBuilderRevision]=useState(0);
  const member=!!session?.user?.email&&!session.user.email.toLowerCase().endsWith('@guest.invalid');

  const [mcqPrompt, setMcqPrompt] = useState('');
  const [mcqOptions, setMcqOptions] = useState(['', '']);
  const [mcqCorrect, setMcqCorrect] = useState<number[]>([]);
  const [mcqTimeLimit, setMcqTimeLimit] = useState(120); 
  
  const [compiledProblems, setCompiledProblems] = useState<any[]>([]);
  const [coverDraft,setCoverDraft]=useState(blankCover);
  const [coverBusy,setCoverBusy]=useState(false);
  const previewContest={id:'new-contest',title,isRated,communityRated:isRated,mcqCount:compiledProblems.filter(p=>p.isMCQ).length,codingProblemsCount:compiledProblems.filter(p=>!p.isMCQ).length};

  
  const [isCreating, setIsCreating] = useState(false);
  const [loadingContext, setLoadingContext] = useState('');

  const [incoming,setIncoming] = useState<CatalogProblem[]>([]);
  const [included,setIncluded] = useState<string[]>([]);
  const [importBusy,setImportBusy] = useState(false);
  const [importRetry,setImportRetry] = useState(0);
  const inFlight=useRef(false);
  const [importError,setImportError] = useState('');
  useEffect(() => {
    if(!router.isReady)return;
    if(!router.query.set){setIncoming([]);setIncluded([]);setImportError('');setImportBusy(false);return;}
    const controller = new AbortController();
    const ids=orderedIds(String(router.query.set).split(','));
    setIncoming([]);setIncluded([]);setImportError('');
    if(!ids.length){setImportBusy(false);setImportError('Invalid set: no valid Codeforces problem IDs.');return;}
    setImportBusy(true);
    let active=true;
    const timer=setTimeout(()=>{if(active){controller.abort();setImportError('Could not load this practice set in time.');setImportBusy(false);}},20000);
    fetchApi('/api/v2/training/set?ids='+encodeURIComponent(ids.join(',')),{requireAuth:false,signal:controller.signal})
      .then(data=>{
        if(controller.signal.aborted)return;
        if(!Array.isArray(data?.problems))throw Error('Unexpected practice set response.');
        const results=appendSelection([],data.problems).filter(p=>ids.includes(p.id)).sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id));
        setIncoming(results);setIncluded(results.map(p=>p.id));
        if(results.length!==ids.length)setImportError('Some requested problems could not be found. Review the available ones before importing.');
      })
      .catch(err=>{if(active&&!controller.signal.aborted)setImportError(err?.name==='AbortError'?'Could not load this practice set in time.':'Could not open this practice set.');})
      .finally(()=>{clearTimeout(timer);if(!controller.signal.aborted)setImportBusy(false);});
    return ()=>{active=false;clearTimeout(timer);controller.abort();};
  },[router.isReady,router.query.set,importRetry]);

  function addCatalogProblems(problems: CatalogProblem[]) {
    const unique=appendSelection([],problems).filter(p=>!compiledProblems.some(existing=>existing.catalogId===p.id||existing.url===p.url));
    const accepted=unique.slice(0,Math.max(0,26-compiledProblems.length));
    if(!accepted.length){toast.error('Problem already added or contest set is full (26 problems).');return false;}
    setCompiledProblems(prev=>[...prev,...accepted.filter(p=>!prev.some(existing=>existing.catalogId===p.id||existing.url===p.url)).slice(0,Math.max(0,26-prev.length)).map(p=>({type:'URL',url:p.url,catalogId:p.id,displayTitle:p.id+' · '+p.title,title:p.title,rating:p.rating,generateAiTests:false}))]);
    toast.success('Added '+accepted.length+(accepted.length===1?' problem':' problems'));
    return true;
  }

  function importPractice(unrated:boolean){
    if(!addCatalogProblems(incoming.filter(p=>included.includes(p.id))))return;
    if(unrated)setIsRated(false);
    setIncoming([]);setIncluded([]);setStep(2);
  }

  function queueProblem() {
    if(activeTab==='CUSTOM'&&builderBusy)return toast.error('Wait for the question builder to finish.');
    if (compiledProblems.length >= 26) return toast.error('A contest can contain at most 26 problems.');
    let payload: any = { type: activeTab };
    
    if (activeTab === 'URL') {
      let finalUrl = urlProblem.trim();
      if (!finalUrl.startsWith('http') && /^\d+\s*[a-zA-Z][0-9]?$/.test(finalUrl)) {
         const clean = finalUrl.replace(/\s+/g, '').toUpperCase();
         const num = clean.match(/^\d+/)?.[0];
         const letter = clean.match(/[A-Z0-9]+$/)?.[0];
         finalUrl = `https://codeforces.com/problemset/problem/${num}/${letter}`;
      } else if (!finalUrl.startsWith('http')) {
         return toast.error('Enter a valid URL or Codeforces Code (e.g., 800A)');
      }

      if (compiledProblems.some(p => p.url === finalUrl)) return toast.error('Problem already included.');
      payload.url = finalUrl;
      payload.title = finalUrl.split('/').pop() || 'External Problem';
      payload.displayTitle = payload.title;
      payload.generateAiTests = false;
      
    } else if (activeTab === 'CUSTOM') {
      const issue=questionIssue(customDraft,member);
      if(issue)return toast.error(issue);
      payload.title=customDraft.title.trim();
      payload.customData={
        title:payload.title,description:customDraft.description,imageUrl:customDraft.imageUrl||null,
        testcases:publishedQuestionCases(customDraft.tests),time:customDraft.timeLimit,generateAiTests:false
      };
      payload.displayTitle=payload.title;
    } else if (activeTab === 'MCQ') {
      const trimmedPrompt = mcqPrompt.trim();
      const trimmedOptions = mcqOptions.map(opt => opt.trim());
      const validOptions = trimmedOptions.filter(opt => opt.length > 0);
      if (!trimmedPrompt) return toast.error('Enter MCQ question text');
      if (validOptions.length < 2) return toast.error('Provide at least two answer options');
      if (mcqCorrect.length === 0 || trimmedOptions.some(o => !o) || mcqCorrect.some(i => i < 0 || i >= trimmedOptions.length)) return toast.error('Fill every option and select at least one valid correct answer');
      payload.isMCQ = true;
      payload.title = `Theory MCQ: ${trimmedPrompt.substring(0, 40)}`;
      payload.mcqTimeLimitSeconds = mcqTimeLimit;
      payload.mcqData = { prompt: trimmedPrompt, options: trimmedOptions, correctIndices: mcqCorrect, timeLimit: mcqTimeLimit };
      payload.displayTitle = payload.title;
    } else {
      return toast.error('Unknown problem type');
    }
    
    setCompiledProblems([...compiledProblems, payload]);
    setUrlProblem(''); setBuilderBusy(false);setCustomDraft(blankQuestion());setBuilderRevision(v=>v+1);
    setMcqPrompt(''); setMcqCorrect([]); setMcqOptions(['', '']);
    toast.success("Problem appended to contest batch queue!");
  }

  const removeProblem = (index: number) => {
    setCompiledProblems((prev) => prev.filter((_, i) => i !== index));
    toast.success("Problem removed from queue.");
  };

  const moveProblem = (index: number, direction: 'UP' | 'DOWN') => {
    if (direction === 'UP' && index === 0) return;
    if (direction === 'DOWN' && index === compiledProblems.length - 1) return;
    const newArr = [...compiledProblems];
    const temp = newArr[index];
    newArr[index] = newArr[direction === 'UP' ? index - 1 : index + 1];
    newArr[direction === 'UP' ? index - 1 : index + 1] = temp;
    setCompiledProblems(newArr);
  };

  const editProblem = (index: number) => {
    const p = compiledProblems[index];
    removeProblem(index); 
    setActiveTab(p.type);
    
    if (p.type === 'URL') {
        setUrlProblem(p.url);

    }
    if (p.type === 'CUSTOM') {
      setBuilderBusy(false);setBuilderRevision(v=>v+1);
      setCustomDraft({title:p.customData.title,description:p.customData.description,imageUrl:p.customData.imageUrl||'',
        timeLimit:p.customData.time||0,tests:p.customData.testcases.length?p.customData.testcases.map(c=>({...c,emptyOutput:c.expectedOutput===''})):[blankCase()],reviewed:false});
    }
    if (p.type === 'MCQ') {
      setMcqPrompt(p.mcqData.prompt);
      setMcqOptions(p.mcqData.options);
      setMcqCorrect(p.mcqData.correctIndices);
      setMcqTimeLimit(p.mcqData.timeLimit);
    }
    toast("Problem loaded into editor. Make changes and append.", { icon: '✍️' });
  };

  async function createContest() {
    if(inFlight.current)return;
    if (!session?.user?.email) return toast.error("Session still loading or you are not logged in.");
    if (compiledProblems.length === 0) return toast.error("Add at least one problem.");
    if(coverBusy)return toast.error('Wait for your artwork to finish processing.');
    if(coverDraft.image&&(!member||!coverDraft.consent))return toast.error('Review and consent to the optional artwork in Contest Details, or discard it.');
    if (!title.trim() || !Number.isInteger(duration) || duration < 10 || duration > 1440 || (startTimeStr && Number.isNaN(Date.parse(startTimeStr)))) return toast.error("Enter a contest title, valid start time and duration of 10–1440 minutes.");
    const allCatalog = compiledProblems.every(p => p.catalogId);
    const usePilot=pilotApproved&&!!referralCapability;
    if(pilotApproved&&!referralCapability)return toast.error('Referral pilot approval is no longer available.');
    if(usePilot&&(contestMode!=='SOLO'||!startTimeStr||Date.parse(startTimeStr)<Date.now()+10*60_000||compiledProblems.length<2||compiledProblems.length>10||compiledProblems.some(p=>p.type!=='CUSTOM')))
      return toast.error('Referral pilot requires a future solo contest with 2–10 reviewed native coding problems.');

    
    inFlight.current=true;setIsCreating(true);
    setLoadingContext('Creating contest shell...');

    try {
      const contest = await fetchApi('/api/v2/contests', {
        method: 'POST',
        body: JSON.stringify({ 
          title: title.trim(),
          isRated,
          ...(coverDraft.image?{cover:{image:coverDraft.image,consent:true}}:{}),
          ...(allCatalog ? { catalogProblemIds:compiledProblems.map(p=>p.catalogId) } : {}),
          ...(usePilot?{referralPilotApproval:PILOT_APPROVAL,problems:compiledProblems.map(p=>({...p.customData}))}:{}),
          durationMinutes: duration, 
          type: contestMode === 'SOLO' ? 'SOLO' : 'GROUP', 
          startTime: startTimeStr ? new Date(startTimeStr).toISOString() : undefined,
          ownerEmail: session.user.email,
          ownerName: session.user.name || 'Admin',
          members: [{ 
              email: session.user.email, 
              displayName: session.user.name || 'Admin', 
              teamName: contestMode === 'GROUP' ? 'Admin Team' : 'Individuals' 
          }]
        })
      });
      
      toast.success(`Contest Created! Invite Code: ${contest.inviteCode}`, { duration: 10000 });
      if(coverDraft.image&&!contest.hasCustomCover)toast.error('Contest created, but the cover could not be confirmed. You can retry from its edit page.',{duration:9000});

      let failedAny = false;

      for (let i = 0; !allCatalog && !usePilot && i < compiledProblems.length; i++) {
        setLoadingContext(`Adding problem ${i + 1}/${compiledProblems.length}...`);
        try {
          await fetchApi(`/api/v2/contests/${contest.id}/problems/mashup`, {
            method: 'POST', 
            body: JSON.stringify(compiledProblems[i])
          });
        } catch (err) {
          failedAny = true;
          toast.error(`Failed to add '${compiledProblems[i].displayTitle}'`);
        }
      }
      
      if (!failedAny) toast.success("Mashup fully synchronized!");
      else toast.error("Mashup created, but some problems failed.", { duration: 6000 });
      
      router.push(`/contests/${contest.id}`);
    } catch (err: any) {
      toast.error(err.message || "Could not create contest shell.");
      inFlight.current=false;setIsCreating(false);
    } 
  }

  return (
    <div style={page}>
      <Toaster />
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes pulseGlow { 0% { box-shadow: 0 0 0 0 var(--accent-glow); } 70% { box-shadow: 0 0 0 20px transparent; } 100% { box-shadow: 0 0 0 0 transparent; } }
        @keyframes spin { 100% { transform: rotate(360deg); } }
      `}} />

      {isCreating && (
        <div style={overlay}>
          <div style={overlayModal}>
            <div style={{ width: 50, height: 50, border: '4px solid var(--border-color)', borderTopColor: 'var(--accent-primary)', borderRadius: '50%', margin: '0 auto 20px', animation: 'spin 1s linear infinite, pulseGlow 2s infinite' }} />
            <h2 style={{ color: 'var(--text-main)', marginBottom: 10 }}>Creating contest</h2>
            <p style={{ color: 'var(--accent-primary)', fontWeight: 'bold' }}>{loadingContext}</p>
          </div>
        </div>
      )}

      <nav style={{ display: 'flex', gap: 15, background: 'var(--bg-panel-solid)', padding: '15px 22px 15px 72px', borderBottom: '1px solid var(--border-color)', overflowX: 'auto', whiteSpace: 'nowrap' }}>
        <button onClick={() => setNavTab('mashup')} style={navTab === 'mashup' ? actNav : pasNav}>Contest builder</button>
        <button onClick={() => { setNavTab('duel'); router.push('/duel'); }} style={navTab === 'duel' ? actNav : pasNav}>Live duels</button>
        <button onClick={() => { setNavTab('interview'); router.push('/interview'); }} style={navTab === 'interview' ? actNav : pasNav}>Interview practice</button>
      </nav>

      {navTab === 'mashup' && (
        <div style={{ maxWidth: 1240, margin: '32px auto', background: 'var(--bg-panel)', borderRadius: 16, border: '1px solid var(--border-color)', overflow: 'hidden', boxShadow: 'var(--light-shadow, 0 20px 40px rgba(0,0,0,0.2))' }}>
          
          <div style={{ display: 'flex', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-panel-solid)', flexWrap: 'wrap' }}>
            {[1, 2, 3].map(num => (
              <button type="button" key={num} aria-current={step===num?'step':undefined} onClick={() => setStep(num)} style={{border:'none',background:'transparent', flex: '1 1 auto', padding: 20, textAlign: 'center', cursor: 'pointer', borderBottom: step === num ? '3px solid var(--accent-primary)' : '3px solid transparent', color: step === num ? 'var(--accent-primary)' : 'var(--text-muted)', fontWeight: 'bold', transition: '0.3s' }}>
                Step {num}: {num === 1 ? 'Contest Details' : num === 2 ? 'Select Problems' : 'Review & Launch'}
              </button>
            ))}
          </div>

          <div style={{ padding: 'clamp(20px, 4vw, 40px)' }}>
            <div style={{marginBottom:22,padding:16,border:'1px solid var(--border-color)',borderRadius:12,background:'var(--bg-card)'}}>
              <label style={{display:'flex',alignItems:'center',gap:10,fontWeight:700}}>
                <input type="checkbox" checked={isRated} onChange={e=>setIsRated(e.target.checked)} style={{width:18,height:18,accentColor:'var(--accent-primary)'}}/>
                Rated contest
              </label>
              <p style={{margin:'6px 0 0',fontSize:14,color:'var(--text-muted)'}}>{isRated
                ? 'Member-hosted rounds affect community Elo. Admins and problem setters host official rated rounds. You need an opponent for your rating to change.'
                : 'Practice only. This contest will not affect Elo.'}</p>
            </div>
            {importBusy&&<p role="status">Loading selected practice questions…</p>}
            {importError&&<p role="alert">{importError} <button type="button" style={pasNav} onClick={()=>setImportRetry(n=>n+1)}>Retry import</button> <a href="/training" style={{color:'var(--accent-primary)'}}>Back to practice</a></p>}
            {incoming.length>0&&<aside aria-label="Import practice selection" style={{border:'1px solid var(--border-color)',background:'var(--bg-panel-solid)',padding:16,borderRadius:16,marginBottom:22}}>
              <strong>Practice set · {included.length} of {incoming.length} selected</strong>
              <p style={{color:'var(--text-muted)'}}>Review the lineup, then import it. Use unrated practice for rehearsals; keep your current setting for a rated round.</p>
              <div style={{display:'grid',gap:8,margin:'12px 0',maxHeight:260,overflow:'auto'}}>{incoming.map(p=><label key={p.id} style={{display:'flex',alignItems:'center',gap:10,padding:'8px 10px',border:'1px solid var(--border-color)',borderRadius:8,overflowWrap:'anywhere'}}>
                <input type="checkbox" checked={included.includes(p.id)} onChange={()=>setIncluded(prev=>prev.includes(p.id)?prev.filter(id=>id!==p.id):[...prev,p.id])}/><span style={{flex:1}}>{p.id} · {p.title}</span><small>{p.rating}</small>
              </label>)}</div>
              <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                <button type="button" style={ghostBtn} disabled={!included.length} onClick={()=>importPractice(false)}>Import practice set</button>
                <button type="button" style={actNav} disabled={!included.length} onClick={()=>importPractice(true)}>Import as unrated practice</button>
                <button type="button" style={pasNav} onClick={()=>{setIncoming([]);setIncluded([]);}}>Dismiss</button>
              </div>
            </aside>}
            {/* Render the selected step immediately. Entrance motion is purely visual; it must never block navigation. */}
            <style jsx>{`
              @media (prefers-reduced-motion: no-preference) {
                .dc-contest-step {animation: dcContestEnter .18s ease-out both}
              }
              @keyframes dcContestEnter {from{opacity:.65;transform:translateX(-8px)}to{opacity:1;transform:translateX(0)}}
            `}</style>
              {step === 1 && (
                <div className="dc-contest-step" key="step1">
                  <h2 style={{ color: 'var(--text-main)', marginTop: 0 }}>Contest details</h2>
                  <p style={{color:'var(--text-muted)',lineHeight:1.6}}>Choose your round format. Start with a duration preset or customize it yourself.</p>
                  <div role="group" aria-label="Round duration presets" style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:20}}>{[30,60,90,120,180].map(m=><button type="button" key={m} aria-pressed={duration===m} style={duration===m?actNav:ghostBtn} onClick={()=>setDuration(m)}>{m} min</button>)}</div>
                  <div style={{ display: 'flex', gap: 10, marginBottom: 25, background: 'var(--bg-panel-solid)', padding: 10, borderRadius: 8, flexWrap: 'wrap' }}>
                    <button onClick={() => setContestMode('SOLO')} style={{ flex: 1, padding: 10, borderRadius: 6, fontWeight: 'bold', border: 'none', cursor: 'pointer', background: contestMode === 'SOLO' ? 'var(--accent-primary)' : 'transparent', color: contestMode === 'SOLO' ? 'var(--on-accent, #000)' : 'var(--text-muted)' }}>👤 Solo Standings</button>
                    <button onClick={() => setContestMode('GROUP')} style={{ flex: 1, padding: 10, borderRadius: 6, fontWeight: 'bold', border: 'none', cursor: 'pointer', background: contestMode === 'GROUP' ? 'var(--accent-primary)' : 'transparent', color: contestMode === 'GROUP' ? 'var(--on-accent, #000)' : 'var(--text-muted)' }}>👥 Team Mode</button>
                  </div>
                  <label style={{ color: 'var(--text-muted)', fontWeight: 'bold' }}>Contest Title</label>
                  <input value={title} onChange={e => setTitle(e.target.value)} style={{...inputBox, marginBottom: 20}} />
                  <div style={{marginBottom:20}}><ContestCoverEditor contest={previewContest} member={member} value={coverDraft} onChange={setCoverDraft} onBusyChange={setCoverBusy}/></div>
                  
                  <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 200px' }}><label style={{ color: 'var(--text-muted)', fontWeight: 'bold' }}>Duration (mins)</label><input type="number" value={duration} onChange={e => setDuration(Number(e.target.value))} style={inputBox} /></div>
                    <div style={{ flex: '1 1 200px' }}><label style={{ color: 'var(--text-muted)', fontWeight: 'bold' }}>Start Time</label><input type="datetime-local" value={startTimeStr} onChange={e => setStartTimeStr(e.target.value)} style={inputBox} /></div>
                  </div>
                  <button onClick={() => { if (!title.trim() || !Number.isInteger(duration) || duration < 10 || duration > 1440 || (startTimeStr && Number.isNaN(Date.parse(startTimeStr)))) return toast.error("Enter a title, valid start time and duration of 10–1440 minutes."); setStep(2); }} style={{ ...primaryBtn, width: '100%', marginTop: 30 }}>Next: Add Problems →</button>
                </div>
              )}

              {step === 2 && (
                <div className="dc-contest-step" key="step2" style={{ display: 'flex', gap: 30, flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 520px', minWidth: 0 }}>
                     <div style={{ display: 'flex', gap: 10, marginBottom: 20, borderBottom: '1px solid var(--border-color)', paddingBottom: 10, overflowX: 'auto' }}>
                       {['CATALOG', 'URL', 'CUSTOM', 'MCQ'].map(t => (
                         <button key={t} onClick={() => setActiveTab(t as any)} style={{ padding: '8px 16px', background: activeTab === t ? 'var(--accent-primary)' : 'var(--bg-card)', color: activeTab === t ? 'var(--on-accent, #000)' : 'var(--text-main)', border: '1px solid var(--border-color)', borderRadius: 6, fontWeight: 'bold', cursor: 'pointer' }}>{({ CATALOG:'Suggested',URL:'Link',CUSTOM:'Custom',MCQ:'MCQ' } as Record<string,string>)[t]}</button>
                       ))}
                     </div>
                     
                     {activeTab === 'CATALOG' && <ProblemCatalog selectedIds={compiledProblems.flatMap(p=>p.catalogId?[p.catalogId]:[])} onAdd={addCatalogProblems}/>}
                     {activeTab === 'URL' && (
                       <div>
                          <input value={urlProblem} onChange={e => setUrlProblem(e.target.value)} style={inputBox} placeholder="Paste Link or Codeforces Code (e.g. 1500A)" />
                          <p>External problems use their official judge and available public examples. AI-generated candidates are available for owned custom problems before a contest starts.</p>
                       </div>
                     )}
                     
                     {activeTab === 'CUSTOM' && <QuestionBuilder key={builderRevision} value={customDraft} onChange={setCustomDraft} member={member} onBusyChange={setBuilderBusy}/>}

                     {activeTab === 'MCQ' && (
                       <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                         <input value={mcqPrompt} onChange={e => setMcqPrompt(e.target.value)} style={inputBox} placeholder="Question Option Evaluation Prompt" />
                         <label style={{ fontSize: 12, fontWeight: 'bold', color: 'var(--text-muted)' }}>Time Limit (Seconds)</label>
                         <input type="number" value={mcqTimeLimit} onChange={e => setMcqTimeLimit(Number(e.target.value))} style={inputBox} placeholder="e.g. 120" />
                         <p style={{fontSize: 12, color: 'var(--text-muted)', margin: 0}}>Check the box next to correct options.</p>
                         {mcqOptions.map((o, idx) => (
                           <div key={idx} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                             <input type="checkbox" checked={mcqCorrect.includes(idx)} onChange={() => setMcqCorrect(prev => prev.includes(idx) ? prev.filter(x => x !== idx) : [...prev, idx])} style={{transform: 'scale(1.5)', cursor: 'pointer'}} />
                             <input value={o} onChange={e => { const n = [...mcqOptions]; n[idx] = e.target.value; setMcqOptions(n); }} style={{...inputBox, marginTop: 0}} placeholder={`Option ${String.fromCharCode(65+idx)}`} />
                           </div>
                         ))}
                         <button onClick={() => setMcqOptions([...mcqOptions, ''])} style={{...ghostBtn, alignSelf: 'flex-start'}}>+ Add Option</button>
                       </div>
                     )}

                     {activeTab !== 'CATALOG' && <button disabled={activeTab==='CUSTOM'&&builderBusy} onClick={queueProblem} style={{ ...primaryBtn, width: '100%', marginTop: 25 }}>Add problem</button>}
                     <button onClick={() => setStep(1)} style={{ ...ghostBtn, width: '100%', marginTop: 15, color: 'var(--text-muted)', borderColor: 'var(--border-color)' }}>← Back to Details</button>
                  </div>

                  <div style={{ flex: '1 1 280px', minWidth: 0, background: 'var(--bg-panel-solid)', padding: 20, borderRadius: 12, border: '1px solid var(--border-color)' }}>
                    <h3 style={{ color: 'var(--accent-primary)', marginTop: 0 }}>Selected problems ({compiledProblems.length})</h3>
                    <ContestRoundProfile problems={compiledProblems} duration={duration}/>
                    {referralCapability&&<section aria-label="Review referral pilot" style={{marginTop:16,border:'1px solid var(--border-color)',padding:12,borderRadius:10}}>
                      <label><input type="checkbox" checked={pilotApproved} onChange={e=>setPilotApproved(e.target.checked)}/> Approve fixed-policy referral pilot for this new contest</label>
                      <p>5 potential coins per verified first invite, maximum 3 per referrer and 100 total. Registration and opt-in before start; both players must make genuine internal attempts on two distinct coding questions with different code, at least one minute apart. Coins are pending until the ended campaign is manually reviewed and approved. No cash-out.</p>
                      <p>Use 2–10 reviewed custom coding questions and a solo contest beginning in 10 minutes to 30 days. Changing the schedule invalidates referral reward eligibility. Normal contests are unaffected.</p>
                      {!referralCapability.settlementEnabled&&<p>Wallet settlement is currently disabled.</p>}
                    </section>}
                    {compiledProblems.length === 0 && <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>No problems added yet.</p>}
                    {compiledProblems.map((p, i) => (
                      <div key={i} style={{ padding: 10, background: 'var(--bg-card)', borderRadius: 6, margin: '8px 0', border: '1px solid var(--border-color)' }}>
                        <span style={{ fontWeight: 'bold', color: 'var(--text-main)', overflowWrap:'anywhere' }}>{i + 1}. {p.displayTitle}</span>{p.rating && <div style={{fontSize:12,color:'var(--text-muted)',marginTop:4}}>Codeforces · {p.rating} rating</div>}
                        <div style={{ display: 'flex', gap: 5, justifyContent: 'flex-end', marginTop: 10 }}>
                          <button aria-label={'Move problem '+(i+1)+' up'} onClick={() => moveProblem(i, 'UP')} disabled={i === 0} style={iconBtn}>↑</button>
                          <button aria-label={'Move problem '+(i+1)+' down'} onClick={() => moveProblem(i, 'DOWN')} disabled={i === compiledProblems.length - 1} style={iconBtn}>↓</button>
                          {!p.catalogId && <button onClick={() => editProblem(i)} style={{...iconBtn, color: 'var(--accent-primary)', borderColor: 'var(--accent-primary)'}}>Edit</button>}
                          <button aria-label={'Remove problem '+(i+1)} onClick={() => removeProblem(i)} style={{...iconBtn, color: 'var(--tone-danger, #f87171)', borderColor: '#f87171'}}>✕</button>
                        </div>
                      </div>
                    ))}
                    <button disabled={compiledProblems.length===0} onClick={() => setStep(3)} style={{ ...ghostBtn, width: '100%', marginTop: 20, background: 'var(--accent-glow)', border: '1px solid var(--accent-primary)' }}>Review contest →</button>
                  </div>
                </div>
              )}

              {/* STEP 3: Review */}
              {step === 3 && (
                <div className="dc-contest-step" key="step3" style={{ textAlign: 'center' }}>
                  <h2 style={{ color: 'var(--text-main)', marginTop: 0 }}>Final Review</h2>
                  <div style={{ background: 'var(--bg-panel-solid)', padding: 24, borderRadius: 12, display: 'inline-block', textAlign: 'left', width: '100%', maxWidth: 500, marginBottom: 30, border: '1px solid var(--border-color)', boxSizing: 'border-box' }}>
                    <ContestCover contest={previewContest} large preview={coverDraft.image||undefined}/>
                    <p style={{fontSize:12,color:'var(--text-muted)'}}>{coverDraft.image?(coverDraft.consent?'Uploaded artwork will be published with your contest.':'Artwork consent is missing; return to Contest Details or discard the selection.'):'Generated artwork preview; final theme may vary with the contest ID.'}</p>
                    <p style={{ margin: '8px 0', color: 'var(--text-main)' }}><strong style={{ color: 'var(--text-muted)' }}>Title:</strong> {title}</p>
                    <p style={{ margin: '8px 0', color: 'var(--text-main)' }}><strong style={{ color: 'var(--text-muted)' }}>Mode:</strong> {contestMode}</p>
                    <p style={{ margin: '8px 0', color: 'var(--text-main)' }}><strong style={{ color: 'var(--text-muted)' }}>Duration:</strong> {duration} mins</p>
                    <p style={{ margin: '8px 0', color: 'var(--text-main)' }}><strong style={{ color: 'var(--text-muted)' }}>Total Problems:</strong> {compiledProblems.length}</p>
                    <p><strong>Scoring:</strong> {isRated?'Rated':'Unrated practice'}</p>
                    <ContestRoundProfile problems={compiledProblems} duration={duration}/>
                    <ol aria-label="Final question order" style={{paddingLeft:22,textAlign:'left',overflowWrap:'anywhere'}}>{compiledProblems.map((p,i)=><li key={i} style={{margin:'8px 0'}}>{p.displayTitle} {p.rating?'· '+p.rating:''}</li>)}</ol>
                  </div>
                  <br/>
                  <div style={{ display: 'flex', gap: 15, justifyContent: 'center', flexWrap: 'wrap' }}>
                    <button onClick={() => setStep(2)} style={{ ...ghostBtn }}>← Go Back</button>
                    <button disabled={isCreating||!compiledProblems.length} onClick={createContest} style={{ background: '#10b981', color: '#fff', padding: '12px 30px', borderRadius: 8, fontWeight: 'bold', border: 'none', cursor: 'pointer', fontSize: 16 }}>Create contest</button>
                  </div>
                </div>
              )}

          </div>
        </div>
      )}
    </div>
  );
}

const page: CSSProperties = { minHeight: '100vh', background: 'var(--bg-main-gradient)', color: 'var(--text-main)', fontFamily: 'Inter, system-ui, sans-serif', boxSizing: 'border-box' };
const actNav: CSSProperties = { padding: '10px 15px', background: 'var(--accent-primary)', color: 'var(--on-accent, #000)', borderRadius: 6, fontWeight: 'bold', border: 'none', cursor: 'pointer', whiteSpace: 'nowrap' };
const pasNav: CSSProperties = { padding: '10px 15px', background: 'transparent', color: 'var(--text-muted)', borderRadius: 6, border: 'none', cursor: 'pointer', whiteSpace: 'nowrap' };
const inputBox = { width: '100%', padding: '12px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '8px', color: 'var(--text-main)', boxSizing: 'border-box' as const, marginTop: 5, outline: 'none' };
const primaryBtn = { background: 'var(--accent-primary)', color: 'var(--on-accent, #000)', border: 'none', padding: '12px', borderRadius: '8px', fontWeight: 'bold' as const, cursor: 'pointer' };
const ghostBtn = { background: 'transparent', color: 'var(--accent-primary)', border: '1px solid var(--accent-primary)', padding: '8px 12px', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' as const };
const iconBtn = { background: 'transparent', border: '1px solid var(--border-color)', color: 'var(--text-muted)', padding: '4px 8px', borderRadius: 4, cursor: 'pointer', fontSize: 12 };
const overlay: CSSProperties = { position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.85)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999, flexDirection: 'column' as const };
const overlayModal = { background: 'var(--bg-panel-solid)', padding: 40, borderRadius: 12, border: '1px solid var(--accent-primary)', textAlign: 'center' as const, boxShadow: '0 0 30px var(--accent-glow)' };
