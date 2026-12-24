import {practiceRuntime} from '../lib/onlinePractice';
import OnlinePracticePanel from '../components/OnlinePracticePanel';
import {safeProblemSource} from '../lib/practiceResources';
import {fetchApiResponse, getApiBaseUrlForClient} from '../lib/api';
/**
 * @file judge.tsx
 * @author Rahul Kumar Sahoo
 * @description Page-level experience and view logic.
 */

import { CSSProperties, useState, useEffect, useRef } from 'react';
import Head from 'next/head';
import {useRouter} from 'next/router';
import {drill, patternFor, validSeed} from '../lib/brahmastras';
import {example} from '../lib/patternExamples';
import { motion, AnimatePresence } from 'framer-motion';
import toast, { Toaster } from 'react-hot-toast';

const API_BASE_URL = getApiBaseUrlForClient();
const API_V2_BASE_URL = `${API_BASE_URL}/api/v2`;

type TestCase = { id: string; origin:'custom'|'public'|'generated'; input: string; expectedOutput: string; output: string; status: 'idle' | 'running' | 'passed' | 'failed' | 'error' | 'executed' };

export default function JudgePage() {
  const router=useRouter();
  // The static page and the first browser render must match even on a direct visit.
  const [mounted,setMounted]=useState(false);
  useEffect(()=>setMounted(true),[]);
  if(!mounted||!router.isReady)return <main role="status">Opening playground…</main>;
  const pattern=patternFor(router.query.pattern);
  const seed=typeof router.query.seed==='string' && /^\d{1,10}$/.test(router.query.seed)?Number(router.query.seed):0;
  const lang=router.query.lang;
  if(pattern && validSeed(seed) && (lang==='cpp'||lang==='python')){
    const problem=drill(pattern.id,seed);
    return <Playground key={pattern.id+seed+lang} sample={example(problem,lang)}
      title={pattern.name} back={'/brahmastras?pattern='+pattern.id+'&seed='+seed}/>;
  }
  return <Playground key="draft"/>;
}

function Playground({sample,title,back}:{sample?:ReturnType<typeof example>;title?:string;back?:string}){
  const [temporary,markTemporary]=useState(false);
  const [code,setCode]=useState(()=>{
    if(sample)return sample.code;
    try{return localStorage.getItem('divinecode_playground_code')||'';}catch{return '';}
  });
  const [language,setLanguage]=useState<string>(()=>{
    if(sample)return sample.language;
    try{return localStorage.getItem('divinecode_playground_lang')||'cpp';}catch{return 'cpp';}
  });
  const running=useRef<AbortController>();
  const [busy,setBusy]=useState(false);
  const [activeTab, setActiveTab] = useState<'cph' | 'ai'>('cph');
  const [testcases,setTestcases]=useState<TestCase[]>(()=>
    (sample?.cases||[{input:'',expectedOutput:''}]).map((item,i)=>({...item,id:String(i+1),origin:sample?'public':'custom',output:'',status:'idle'})));
  const [externalCaseId,setExternalCaseId]=useState<string|null>(null);
  const [cfUrl, setCfUrl] = useState('');
  const [externalProblemLink,setExternalProblemLink]=useState('');
  const [imageBase64, setImageBase64] = useState('');
  
  const [isFetchingSamples, setIsFetchingSamples] = useState(false);
  const [aiGenDesc, setAiGenDesc] = useState('');
  const [aiGenLoading, setAiGenLoading] = useState(false);
  const [globalLoadingText, setGlobalLoadingText] = useState('');

  useEffect(()=>()=>running.current?.abort(),[]);
  useEffect(()=>{
    if(sample)return;
    try{
      localStorage.setItem('divinecode_playground_code',code);
      localStorage.setItem('divinecode_playground_lang',language);
    }catch{markTemporary(true);}
  },[code,language,sample]);

  function clearResults(){
    setTestcases(items=>items.some(tc=>tc.status!=='idle')?items.map(tc=>({...tc,status:'idle',output:''})):items);
  }
  function changeCase(index:number,field:'input'|'expectedOutput',value:string){
    setTestcases(items=>items.map((tc,i)=>i===index?{...tc,[field]:value,status:'idle',output:''}:tc));
  }

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const target = e.target as HTMLTextAreaElement;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const val = target.value;

    if (!busy && e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) {
      clearResults();
      e.preventDefault();
      setCode(val.substring(0, start) + '  ' + val.substring(end));
      setTimeout(() => { target.selectionStart = target.selectionEnd = start + 2; }, 0);
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setImageBase64(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  async function runTests(cases:TestCase[]){
    if(!code.trim())return toast.error('Enter some code first.');
    if(running.current||!cases.length)return;
    const controller=new AbortController();
    running.current=controller;
    setBusy(true);
    try{
      for(const test of cases){
        if(controller.signal.aborted)break;
        const report=(status:TestCase['status'],output:string)=>{
          if(!controller.signal.aborted)setTestcases(all=>all.map(tc=>tc.id===test.id?{...tc,status,output}:tc));
        };
        report('running','');
        const request=new AbortController();
        const abort=()=>request.abort();
        controller.signal.addEventListener('abort',abort,{once:true});
        const timeout=setTimeout(abort,30000);
        try{
          const response=await fetchApiResponse(API_V2_BASE_URL+'/execute',{
            method:'POST',signal:request.signal,headers:{'Content-Type':'application/json'},
            body:JSON.stringify({sourceCode:code,language,input:test.input,expectedOutput:test.expectedOutput.trim()?test.expectedOutput:undefined})
          });
          if(!response.ok){
            report('error',response.status===429?'Too many runs. Try again shortly.':'Judge request failed (HTTP '+response.status+').');
            break;
          }
          const data=await response.json();
          if(!['ACCEPTED','WRONG_ANSWER','EXECUTED'].includes(data?.verdict)||typeof data.stdout!=='string'){
            report('error',data?.compileError||data?.stderr||'The judge returned no result.');
            if(data?.verdict==='COMPILATION_ERROR'||data?.verdict==='JUDGE_ERROR')break;
            continue;
          }
          // The execution API returns plain text. Only the judge can confirm a match.
          report(data.verdict==='ACCEPTED'?'passed':data.verdict==='WRONG_ANSWER'?'failed':'executed',
            data.stdout||'(empty output)');
        }catch{
          report('error',request.signal.aborted?'The run timed out. Please retry.':'The judge could not finish this run.');
          break;
        }finally{
          clearTimeout(timeout);
          controller.signal.removeEventListener('abort',abort);
        }
      }
    }finally{running.current=undefined;setBusy(false);}
  }

  const handleFetchCPHSamples = async () => {
    if (!cfUrl) return toast.error('Enter a URL');
    const source=safeProblemSource(cfUrl);if(!source)return toast.error('Enter an official HTTPS problem URL.');setExternalProblemLink(source);
    setGlobalLoadingText('Attempting standard extraction...');
    setIsFetchingSamples(true);
    
    try {
      const res = await fetchApiResponse(`${API_V2_BASE_URL}/proxy/problem?url=${encodeURIComponent(cfUrl)}`);
      const data = await res.json();
      const official=safeProblemSource(data.url)||safeProblemSource(cfUrl);
      if(official)setExternalProblemLink(official);
      if (data.requiresRedirect) {
         toast.error("Public samples are unavailable here. Open the official problem or enter your own test cases.");
         return;
      }
      if (!res.ok || !Array.isArray(data.testcases)) throw new Error();
      const newCases:TestCase[]=data.testcases.filter((c:any)=>c&&typeof c.input==='string'&&typeof c.expectedOutput==='string').slice(0,30).map((c:any,i:number)=>({id:Date.now().toString()+i,origin:'public',input:c.input,expectedOutput:c.expectedOutput,output:'',status:'idle' as const}));
      if(!newCases.length){toast.error("No public sample tests found. Your current tests were preserved.");return;}
      setExternalCaseId(null);setTestcases(newCases);
      toast.success(newCases.length+" public sample cases loaded.");
    } catch (error) {
      toast.error("Public examples unavailable. Enter your own cases or open the official source.");
    } finally {
      setIsFetchingSamples(false);
    }
  };

  const handleGenerateTestcases = async () => {
    if (!aiGenDesc && !imageBase64) return toast.error("Upload an image or paste description.");
    setGlobalLoadingText('AI is generating hidden test cases...');
    setAiGenLoading(true);
    
    try {
      const payload = imageBase64 ? `Analyze this problem image and extract tricky edge test cases. Image Data: ${imageBase64}` : aiGenDesc;
      
      const res = await fetchApiResponse(`${API_V2_BASE_URL}/ai/generate-testcases`, {
        method: 'POST', 
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ problemDescription: payload })
      });
      const data = await res.json();
      if (res.ok && data.testcases) {
        const generated: TestCase[] = data.testcases.map((tc: any, i: number) => ({
          id: 'gen' + i, origin:'generated', input: tc.input, expectedOutput: tc.expectedOutput, output: '', status: 'idle' as const
        }));
        setExternalCaseId(null);setTestcases(generated);
        setActiveTab('cph');
        toast.success("AI generated hidden test cases!");
      } else {
        toast.error(data.error || "AI generation failed.");
      }
    } catch (e) {
      toast.error("Network error.");
    } finally { 
      setAiGenLoading(false); 
    }
  };

  return (
    <main style={{...page, minHeight: '100vh', height: 'auto'}}>
      <Head><title>Universal Judge | DivineCode</title></Head>
      <Toaster position="top-center" toastOptions={{ style: { background: 'var(--bg-panel-solid)', color: 'var(--text-main)', border: '1px solid var(--border-color)' } }} />

      <AnimatePresence>
        {(isFetchingSamples || aiGenLoading) && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.85)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: "linear" }} style={{ width: 64, height: 64, border: '5px solid var(--border-color)', borderTopColor: 'var(--accent-primary)', borderRadius: '50%' }} />
            <motion.h2 style={{ color: 'var(--accent-primary)', marginTop: 24, fontSize: 24 }}>{globalLoadingText}</motion.h2>
          </motion.div>
        )}
      </AnimatePresence>

      <header style={headerBar}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 15 }}>
          <a href="/" style={brand}>← DivineCode</a>
          <strong style={{ color: 'var(--text-main)', fontSize: 18 }}>Universal Playground</strong>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap:'wrap' }}>
          <a href="#external-practice" style={{...selectBox,textDecoration:'none',display:'inline-flex',alignItems:'center'}}>External practice ↓</a>
          <button disabled={busy||!testcases.length} onClick={()=>runTests(testcases)} style={runBtn}>{busy?'Running…':'Run All Tests (DivineCode judge) ▶'}</button>
        </div>
      </header>
      {sample&&<section style={{...paneHeader,lineHeight:1.65}}>
        <a href={back} style={brand}>← {title}</a>
        <p>{sample.format} The first case matches your exercise. The others use different inputs.</p>
        <span>Temporary example · Your draft is safe. Run sends your code and input to the execution provider.</span>
      </section>}

      <div style={{padding:12,display:'grid',gap:14,maxWidth:1500,margin:'0 auto',width:'100%',boxSizing:'border-box'}}>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,390px),1fr))',gap:14,alignItems:'start'}}>
          <section style={{minWidth:0,background:'var(--bg-panel)',borderRadius:12,border:'1px solid var(--border-color)',overflow:'hidden'}}>
            <div style={{...paneHeader,display:'flex',justifyContent:'space-between',gap:10,alignItems:'center',flexWrap:'wrap'}}>
              <div><strong>Source code</strong><div style={{fontSize:12,color:'var(--text-muted)'}}>{sample?'Temporary example':temporary?'Storage unavailable':'Autosaves in this browser'}</div></div>
              <label style={{display:'grid',gap:3,fontSize:12,color:'var(--text-muted)'}}>Language
                <select disabled={busy} aria-label="Language" value={language} onChange={e=>{setLanguage(e.target.value);clearResults();}} style={selectBox}>
                  <option value="cpp">C++</option><option value="python">Python</option><option value="java">Java</option>
                </select>
              </label>
            </div>
            <div style={{padding:'8px 12px',display:'flex',gap:8,flexWrap:'wrap',justifyContent:'space-between',fontSize:12,color:'var(--text-muted)'}}>
              <span>External runtime: <strong>{practiceRuntime(language)||'unsupported'}</strong></span>
              <span>{language==='python'?<>Example: <code>print(6*7)</code></>:language==='java'?<>Use <code>class Main</code> with <code>main</code>.</>:<>Start with <code>int main()</code>.</>}</span>
            </div>
            {language!=='python'&&/^print\([^\n{};]*\)\s*$/.test(code.trim())&&<div role="status" style={{margin:'0 12px 8px',padding:8,borderRadius:8,border:'1px solid var(--border-color)',display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',fontSize:12,color:'var(--text-muted)'}}>This looks like Python code; the selected language is {language==='java'?'Java':'C++'}. <button type="button" disabled={busy} onClick={()=>{setLanguage('python');clearResults();}} style={{...selectBox,fontSize:12,cursor:'pointer'}}>Switch to Python</button></div>}
            <textarea id="standalone-source-code" aria-label="Source code" readOnly={busy} value={code} onChange={e=>{setCode(e.target.value);clearResults();}} onKeyDown={handleEditorKeyDown} style={codeEditor} spellCheck={false} placeholder={language==='python'?'# Write your Python solution here…':'// Write your '+(language==='java'?'Java':'C++')+' solution here…'}/>
          </section>
          <OnlinePracticePanel code={code} language={language} prominent/>
        </div>

        <section style={{minWidth:0,background:'var(--bg-panel)',borderRadius:12,border:'1px solid var(--border-color)',display:'flex',flexDirection:'column'}}>
          <div style={tabsHeader}>
            <button style={activeTab === 'cph' ? activeTabStyle : inactiveTabStyle} onClick={() => setActiveTab('cph')}>Platform Cases</button>
            <button style={activeTab === 'ai' ? activeTabStyle : inactiveTabStyle} onClick={() => setActiveTab('ai')}>AI OCR & Generation</button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto' }}>
            {activeTab === 'cph' && (
              <>
                <div style={{ padding: 15, background: 'var(--bg-panel-solid)' }}>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <input aria-label="Problem URL" type="text" value={cfUrl} onChange={(e) => setCfUrl(e.target.value)} placeholder="Paste any problem URL..." style={inputBox} />{externalProblemLink&&<a href={externalProblemLink} target="_blank" rel="noopener noreferrer" style={{color:'var(--accent-primary)',fontWeight:700}}>Open official problem ↗</a>}
                    <button disabled={busy} onClick={handleFetchCPHSamples} style={fetchBtn}>Extract Data</button>
                  </div>
                </div>

                <div style={{ padding: 15 }}>
                  <p style={{fontSize:13,color:'var(--text-muted)',margin:'0 0 10px'}}>If the DivineCode judge is unavailable, choose external practice for one visible custom or public case. The expected output is compared locally; no official verdict or rating is awarded.</p>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 15 }}>
                     {testcases.map((tc, idx) => (
                        <div key={`dot-${idx}`} style={{ width: 10, height: 10, borderRadius: '50%', background: tc.status === 'passed' ? '#22c55e' : tc.status === 'failed' || tc.status === 'error' ? '#ef4444' : tc.status === 'running' ? '#eab308' : 'var(--text-muted)' }} title={`Test ${idx+1}`} />
                     ))}
                  </div>

                  {testcases.map((tc, idx) => (
                    <div key={tc.id} style={tcCard}>
                      <div style={tcHeader}>
                        <strong style={{ color: 'var(--text-main)' }}>Test Case {idx + 1}</strong>
                        <span role="status" style={{ color: tc.status === 'passed' ? 'var(--tone-positive, #4ade80)' : tc.status === 'failed' || tc.status === 'error' ? 'var(--tone-danger, #f87171)' : 'var(--tone-gold, #eab308)', fontWeight: 'bold' }}>{tc.status.toUpperCase()}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 10, padding: 10, flexWrap: 'wrap' }}>
                        <div style={{ flex: '1 1 200px' }}><div style={tcLabel}>Input</div><textarea readOnly={busy} aria-label={'Input '+(idx+1)} value={tc.input} onChange={e=>changeCase(idx,'input',e.target.value)} style={tcBox} /></div>
                        <div style={{ flex: '1 1 200px' }}><div style={tcLabel}>Expected</div><textarea readOnly={busy} aria-label={'Expected output '+(idx+1)} value={tc.expectedOutput} onChange={e=>changeCase(idx,'expectedOutput',e.target.value)} style={tcBox} /></div>
                      </div>
                      <div style={{ padding: '0 10px 10px' }}>
                        <div style={tcLabel}>Actual Output (DivineCode judge)</div>
                        <pre style={{...tcBox, height: 60, margin: 0, overflow: 'auto', background: tc.status === 'failed' ? 'rgba(248,113,113,0.1)' : 'var(--bg-main)'}}>{tc.output}</pre>
                      </div>
                      <button disabled={busy} onClick={() => runTests([tc])} style={{ width: '100%', padding: 10, background: 'var(--bg-panel-solid)', color: 'var(--text-main)', border: 'none', borderTop: '1px solid var(--border-color)', cursor: 'pointer', fontWeight: 'bold', transition: '0.2s' }} onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-card)'} onMouseLeave={e => e.currentTarget.style.background = 'var(--bg-panel-solid)'}>
                        {tc.status === 'running' ? 'Running...' : '▶ Run this case (DivineCode judge)'}
                      </button>
                      {tc.origin!=='generated'?<>
                        <button type="button" disabled={busy} aria-expanded={externalCaseId===tc.id} onClick={()=>setExternalCaseId(old=>old===tc.id?null:tc.id)} style={{...secondaryBtn,margin:'8px 10px',border:'1px solid var(--accent-primary)',color:'var(--accent-primary)'}}>{externalCaseId===tc.id?'Close external case practice':'Practice this case externally (ungraded)'}</button>
                        {externalCaseId===tc.id&&<OnlinePracticePanel key={tc.id} code={code} language={language} disabled={busy} caseExample={{stdin:tc.input,expectedOutput:tc.expectedOutput}}/>}
                      </>:<p style={{fontSize:12,color:'var(--text-muted)',margin:'8px 10px'}}>AI-generated or hidden-labelled test cases are not eligible for external case practice. Add your own non-sensitive custom case instead.</p>}
                    </div>
                  ))}
                  <button disabled={busy} onClick={() => setTestcases([...testcases, { id: Date.now().toString(), origin:'custom', input: '', expectedOutput: '', output: '', status: 'idle' as const }])} style={{...secondaryBtn, width: '100%'}}>+ Add Custom Test Case</button>
                </div>
              </>
            )}

            {activeTab === 'ai' && (
              <div style={{ padding: 15 }}>
                <div style={tcCard}>
                  <div style={tcHeader}><strong style={{ color: 'var(--text-main)' }}>🧠 AI Image OCR / Text Generation</strong></div>
                  <div style={{ padding: 15 }}>
                    <div style={{ border: '1px dashed var(--accent-primary)', padding: 15, borderRadius: 8, textAlign: 'center', marginBottom: 15, background: 'var(--bg-card)' }}>
                      <p style={{ margin: '0 0 10px', color: 'var(--text-muted)' }}>Upload a screenshot of a problem</p>
                      <input aria-label="Upload problem image" type="file" accept="image/*" onChange={handleImageUpload} style={{ color: 'var(--text-main)' }} />
                    </div>
                    {imageBase64 && <img src={imageBase64} alt="Preview" style={{ width: '100%', maxHeight: 150, objectFit: 'contain', marginBottom: 10 }} />}
                    <textarea aria-label="Problem description" value={aiGenDesc} onChange={e => setAiGenDesc(e.target.value)} placeholder="...Or paste problem description text here" style={{...tcBox, height: 80, marginBottom: 10}} />
                    <button disabled={busy} onClick={handleGenerateTestcases} style={{...runBtn, width: '100%'}}>Extract & Generate Hidden Cases</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

const page: CSSProperties = { display: 'flex', flexDirection: 'column', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontFamily: 'Inter, sans-serif' };
const headerBar: CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 24px', backgroundColor: 'var(--bg-panel-solid)', borderBottom: '1px solid var(--border-color)', zIndex: 10, flexWrap: 'wrap', gap: 10 };
const brand: CSSProperties = { color: 'var(--accent-primary)', textDecoration: 'none', fontWeight: 'bold' };
const runBtn: CSSProperties = { background: 'var(--accent-primary)', border: 'none', color: 'var(--on-accent, #000)', padding: '10px 20px', borderRadius: 8, fontWeight: 'bold', cursor: 'pointer' };
const selectBox: CSSProperties = { background: 'var(--bg-panel)', color: 'var(--text-main)', border: '1px solid var(--border-color)', padding: '10px', borderRadius: 8, outline: 'none', fontWeight: 'bold' };
const paneHeader: CSSProperties = { padding: '12px 20px', background: 'var(--bg-panel-solid)', fontWeight: 'bold', fontSize: 14, color: 'var(--text-muted)', borderBottom: '1px solid var(--border-color)' };
const codeEditor: CSSProperties = { width: '100%', height: 'clamp(250px,34vh,420px)', minHeight:220, display:'block', background: 'var(--bg-main)', color: 'var(--text-main)', border: 'none', outline: 'none', fontFamily: 'monospace', fontSize: 15, resize: 'none', padding: 15, boxSizing: 'border-box' };
const inputBox: CSSProperties = { flex: 1, padding: 10, borderRadius: 8, border: '1px solid var(--border-color)', background: 'var(--bg-card)', color: 'var(--text-main)', outline: 'none' };
const fetchBtn: CSSProperties = { background: 'var(--border-color)', color: 'var(--text-main)', border: 'none', padding: '0 15px', borderRadius: 8, fontWeight: 'bold', cursor: 'pointer' };
const tabsHeader: CSSProperties = { display: 'flex', background: 'var(--bg-panel-solid)', flexWrap: 'wrap' };
const activeTabStyle: CSSProperties = { flex: 1, background: 'var(--bg-panel)', border: 'none', color: 'var(--accent-primary)', padding: '12px', borderTop: '2px solid var(--accent-primary)', cursor: 'pointer', fontWeight: 'bold', whiteSpace: 'nowrap' };
const inactiveTabStyle: CSSProperties = { flex: 1, background: 'transparent', border: 'none', color: 'var(--text-muted)', padding: '12px', borderTop: '2px solid transparent', cursor: 'pointer', whiteSpace: 'nowrap' };
const tcCard: CSSProperties = { background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: 8, overflow: 'hidden', marginBottom: 15 };
const tcHeader: CSSProperties = { background: 'var(--bg-panel-solid)', padding: '8px 12px', display: 'flex', justifyContent: 'space-between', fontSize: 13, borderBottom: '1px solid var(--border-color)' };
const tcBox: CSSProperties = { width: '100%', height: 80, background: 'var(--bg-main)', border: '1px solid var(--border-color)', borderRadius: 6, color: 'var(--text-main)', fontFamily: 'monospace', padding: 8, fontSize: 13, resize: 'vertical', boxSizing: 'border-box' };
const tcLabel: CSSProperties = { fontSize: 12, color: 'var(--text-muted)', marginBottom: 4, display: 'block', fontWeight: 'bold' };
const secondaryBtn: CSSProperties = { background: 'var(--bg-panel-solid)', color: 'var(--text-main)', border: '1px solid var(--border-color)', padding: '10px 16px', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold' };
