import {getApiBaseUrlForClient} from '../../lib/api';
import { getApiSocketToken, keepSocketAuthFresh } from '../../lib/api';
/**
 * @file [id].tsx (Workspace)
 * @author Rahul Kumar Sahoo
 * @description Unified IDE workspace supporting local code execution, live socket code synchronization, 
 * AI video/voice assistance, and collaborative terminal features.
 */
import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/router';
import { useSession } from 'next-auth/react';
import dynamic from 'next/dynamic';
import { io, Socket } from 'socket.io-client';
import { useTheme } from 'next-themes';
import VoiceInterviewer from '../../components/VoiceInterviewer';
import { fetchApi } from '../../lib/api';
import PracticeVideoPanel from '../../components/PracticeVideoPanel';
import {safeProblemSource,problemHasNativeText,comparePracticeOutput,practiceNoteKey,parsePracticeNotes} from '../../lib/practiceResources';

const Editor = dynamic(() => import('../../lib/monaco'), { ssr: false, loading: () => <div style={{padding: 20, color: 'var(--text-muted)'}}>Provisioning Editor Environment...</div> });
const API_BASE_URL = getApiBaseUrlForClient();

interface Problem {
  id?: string;
  title: string;
  videoUrl?: string;
  difficulty?: string;
  rating?: number;
  descriptionHtml?: string;
  description?: string;
  content?: string;
  originalUrl?: string;
  platform?: string;
  testcases?: string | { input?: string; stdin?: string; expectedOutput?: string; output?: string }[];
  error?: boolean;
}

interface ExecutionResult {
  verdict: string;
  runtimeMs?: number;
  compileError?: string;
  stdout?: string;
  stderr?: string;
}

interface ChatPost {
  author: string;
  message: string;
  timestamp: string;
}

export default function ProblemWorkspace() {
  const router = useRouter();
  const { id } = router.query;
  const { data: session,status } = useSession();
  const { resolvedTheme } = useTheme();

  const [problem, setProblem] = useState<Problem | null>(null);
  const [loadedRoute,setLoadedRoute] = useState<string>();
  const [code, setCode] = useState('// Competitive Programming Workspace Initialized\n');
  const [language, setLanguage] = useState('cpp');
  const [problemLoadError, setProblemLoadError] = useState('');
  const [outputs, setOutputs] = useState<ExecutionResult[]>([]);
  const [running, setRunning] = useState(false);
  const [isKitsMenuOpen, setIsKitsMenuOpen] = useState(false);
  
  const [workspaceTab, setWorkspaceTab] = useState<'problem' | 'video' | 'discuss' | 'voice'>('problem');
  const [consoleTab, setConsoleTab] = useState<'output' | 'mentor'>('output');

  const [aiAnalysis, setAiAnalysis] = useState('');
  const [analyzing, setAnalyzing] = useState(false);

  const [discussionInput, setDiscussionInput] = useState('');
  const [posts, setPosts] = useState<ChatPost[]>([]);

  const [socket, setSocket] = useState<Socket | null>(null);

  const [customInput, setCustomInput] = useState('');
  const [expectedOutput,setExpectedOutput]=useState('');
  const [copyNotice,setCopyNotice]=useState('');
  const [customMatch,setCustomMatch]=useState<boolean|null>(null);
  const [isTerminalMode, setIsTerminalMode] = useState(false);

  // Ready-to-go snippets prioritizing competitive programming setups
  const battleKits = [
    { name: 'IICPC Fast IO Boilerplate (C++)', code: '#include <bits/stdc++.h>\nusing namespace std;\n\n#define int long long\n#define pb push_back\n#define all(x) (x).begin(), (x).end()\n\nvoid solve() {\n    // Implementation here\n}\n\nint32_t main() {\n    ios_base::sync_with_stdio(0); cin.tie(0); cout.tie(0);\n    int t = 1; cin >> t;\n    while(t--) solve();\n    return 0;\n}' },
    { name: 'Segment Tree Template', code: '// Segment Tree (Point Update, Range Query)\nconst int N = 1e5+5;\nint tree[4*N];\n\nvoid build(int node, int start, int end) {\n    if(start == end) return;\n    int mid = (start + end) / 2;\n    build(2*node, start, mid);\n    build(2*node+1, mid+1, end);\n    tree[node] = tree[2*node] + tree[2*node+1];\n}' },
    { name: 'Graph BFS/DFS Skeleton', code: 'vector<int> adj[100005];\nbool vis[100005];\n\nvoid dfs(int node) {\n    vis[node] = true;\n    for(int child : adj[node]) {\n        if(!vis[child]) dfs(child);\n    }\n}' }
  ];

  const playSuccessAudio = () => {
    try {
      const audio = new Audio('/accepted.mp3');
      audio.volume = 0.6;
      audio.play().catch(() => {});
    } catch (e) {}
  };

  const noteKey=practiceNoteKey(typeof id==='string'?id:undefined,status,(session?.user as {id?:string}|undefined)?.id);
  const [loadedNoteKey,setLoadedNoteKey]=useState<string|null>(null);
  useEffect(()=>{
    setPosts([]);setDiscussionInput('');
    if(!noteKey){setLoadedNoteKey(null);return;}
    try{setPosts(parsePracticeNotes(localStorage.getItem(noteKey)));}catch{setPosts([]);}
    setLoadedNoteKey(noteKey);
  },[noteKey]);
  useEffect(()=>{
    if(noteKey&&loadedNoteKey===noteKey)try{localStorage.setItem(noteKey,JSON.stringify(posts.slice(-100)));}catch{}
  },[noteKey,loadedNoteKey,posts]);

  useEffect(() => {
    if (!id) return;
    
    // Connect to synchronization socket for live collaboration
    const newSocket = io(API_BASE_URL, { auth: cb => { void getApiSocketToken().then(token => cb({ token })); }, transports: ['websocket', 'polling'], reconnection: true, reconnectionDelayMax: 5000, timeout: 10000 });
    setSocket(newSocket);
    const stopAuthRefresh = keepSocketAuthFresh(newSocket);
    newSocket.on('connect', () => newSocket.emit('join-workspace', id));

    newSocket.on('remote-code-update', (newCode: string) => {
      setCode(newCode);
    });

    // Cancel stale metadata when navigation leaves this workspace.
    const ctrl = new AbortController(); let active = true;
    const routeId=String(id);
    setOutputs([]);setCustomMatch(null);setCustomInput('');setExpectedOutput('');setCopyNotice('');
    fetchApi(`/api/v2/problems/${encodeURIComponent(routeId)}/redirect`,{signal:ctrl.signal})
      .then(data => {
        if(!active)return;
        if (data && data.title) {
          const rawTestcases = data.customTestCases || data.testcases || [];
          let parsedTestcases: any[] = [];

          try {
            if (typeof rawTestcases === 'string') {
              parsedTestcases = JSON.parse(rawTestcases);
            } else if (Array.isArray(rawTestcases)) {
              parsedTestcases = rawTestcases;
            }
          } catch {
            parsedTestcases = [];
          }

          setIsTerminalMode(parsedTestcases.length === 0);
          setProblemLoadError('');
          // No placeholder text when the description is missing — a fake
          // description made hasDescription true and hid the external-site
          // fallback (the "View Original Problem" link never appeared).
          const realDescription = data.description || data.customDescription || '';
          setProblem({
            id: data.id,
            title: data.title,
            videoUrl: data.videoUrl,
            difficulty: data.difficulty,
            rating: data.rating,
            descriptionHtml: realDescription,
            description: realDescription,
            content: realDescription,
            testcases: rawTestcases,
            originalUrl: safeProblemSource(data.redirectUrl) || safeProblemSource(data.externalUrl),
            platform: data.platform,
          });
          setLoadedRoute(routeId);
        } else {
          throw new Error('Invalid schema mapping returned from API');
        }
      })
      .catch((err) => {
        if(!active || ctrl.signal.aborted)return;
        setLoadedRoute(routeId);
        console.error('[ProblemWorkspace] Fetch error:', err);
        setProblemLoadError(err.message || 'Unable to load this practice problem.');
        setProblem({ 
          error: true, 
          title: 'Problem Not Found', 
          description: `Could not load problem: ${err.message}` 
        });
      });

    // Extremely important: Detach socket listener on unmount to prevent rapid memory leaks
    return () => {
      active=false; ctrl.abort();
      newSocket.off('remote-code-update');
      stopAuthRefresh(); newSocket.disconnect();
    };
  }, [id, session]);

  const publicSamples=useMemo(()=>{
    if(!problem?.testcases)return [];
    try{const list=typeof problem.testcases==='string'?JSON.parse(problem.testcases):problem.testcases;
      return Array.isArray(list)?list.filter(tc=>tc&&typeof tc==='object'&&tc.isPublic!==false&&tc.type!=='HIDDEN').slice(0,30).map(tc=>({input:tc.input??tc.stdin??'',output:tc.expectedOutput??tc.output??''})):[];}
    catch{return [];}
  },[problem]);

  async function runCode() {
    if (!problem || problem.error) return;
    setRunning(true);
    setCustomMatch(null);
    setConsoleTab('output');
    
    try {
      let data;
      
      // Route code execution to the proper isolated docker container context
      if (isTerminalMode) {
        data = await fetchApi('/api/v2/submissions/execute-raw', {
          method: 'POST',
          body: JSON.stringify({
            code,
            language,
            stdin: customInput
          })
        });
        
        if(expectedOutput.trim()&&['EXECUTED','ACCEPTED'].includes(data.verdict)&&typeof data.stdout==='string')setCustomMatch(comparePracticeOutput(data.stdout,expectedOutput));
        setOutputs([{
          verdict: data.verdict,
          stdout: data.stdout,
          stderr: data.stderr,
          compileError: data.compileError,
          runtimeMs: data.runtimeMs
        }]);
      } else {
        data = await fetchApi('/api/v2/submissions/run-samples', {
          method: 'POST',
          body: JSON.stringify({ 
            problemId: problem.id, 
            code, 
            language 
          })
        });
        
        setOutputs(data.results || []);
        if(data.truncated) setCopyNotice('The first '+data.results.length+' public samples ran. Use the official judge for complete validation.');
        
        const allAccepted = data.results?.length > 0 && data.results.every((r: ExecutionResult) => r.verdict === 'ACCEPTED');
        if (allAccepted) {
          playSuccessAudio();
        }
      }
    } catch (err: any) {
      console.error('[ProblemWorkspace] Run code error:', err);
      alert(`Execution fault: ${err.message}`);
    } finally {
      setRunning(false);
    }
  }

  const invokeAIProfiler = async () => {
    if (!problem || problem.error) return;
    setAnalyzing(true);
    setConsoleTab('mentor');
    try {
      const prompt = `Please explain the optimal approach for this problem step-by-step and provide deep optimization hints.\n\nTitle: ${problem.title}\n\nMy Code:\n${code}`;
      const resData = await fetchApi('/api/v2/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: prompt, history: [] })
      });
      
      setAiAnalysis(resData.reply || 'The AI analysis service did not return a response. Your editor is still available for manual problem solving.');
    } catch (err: any) {
      setAiAnalysis(`The AI analysis service is unavailable right now. You can still use the editor and the problem description. ${err.message || ''}`.trim());
    } finally {
      setAnalyzing(false);
    }
  };

  const submitComment = () => {
    if (!discussionInput.trim()) return;
    setPosts(prev => [...prev.slice(-99), { author: 'You', message: discussionInput.trim().slice(0,2000), timestamp: new Date().toLocaleString() }]);
    setDiscussionInput('');
  };

  const handleEditorChange = (value: string | undefined) => {
    const val = value || '';
    setCode(val);
    if (socket) socket.emit('local-code-update', { roomId: id, code: val });
  };

  if (!problem || loadedRoute!==String(id)) return (
    <main style={{ padding: 40, background: 'var(--bg-main)', color: 'var(--text-main)', height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 50, height: 50, borderTop: '3px solid var(--accent-primary)', borderRadius: '50%', animation: 'spin 1s linear infinite' }}/>
      <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
    </main>
  );

  // Every value here is a valid Monaco language id, so no remapping needed.
  const monacoLanguage = language;
  const problemDescriptionHtml = problem.descriptionHtml || problem.description || problem.content || '';
  const hasDescription = problemHasNativeText(problemDescriptionHtml);
  const editorTheme = resolvedTheme === 'light' ? 'light' : 'vs-dark';

  return (
    <main className="workspace-container">
      <style>{`
        .workspace-container {
          display: flex;
          height: 100vh;
          background: var(--bg-main);
          font-family: Inter, sans-serif;
          flex-direction: row;
        }
        .workspace-left {
          width: 45%;
          border-right: 1px solid var(--border-color);
          background: var(--bg-panel);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }
        .workspace-right {
          width: 55%;
          display: flex;
          flex-direction: column;
        }
        .practice-resource-card {background:var(--bg-card);border:1px solid var(--border-color);border-radius:16px;padding:18px;color:var(--text-main);line-height:1.55;margin:14px 0;min-width:0;overflow-wrap:anywhere}
        .practice-statement img{max-width:100%;height:auto;display:block;margin:12px auto}
        .practice-resource-card p {color:var(--text-muted);font-size:14px}
        .practice-resource-action,.practice-resource-option {display:inline-flex;align-items:center;justify-content:center;min-height:44px;box-sizing:border-box;padding:10px 14px;border-radius:10px;font:inherit;font-weight:650;cursor:pointer;text-decoration:none}
        .practice-resource-action {background:var(--accent-primary);color:var(--on-accent,#062433)!important;border:1px solid transparent}
        .practice-resource-option {background:var(--bg-panel-solid);color:var(--text-main);border:1px solid var(--border-color);text-align:left}
        .practice-resource-option[aria-pressed=true] {border-color:var(--accent-primary);color:var(--accent-primary)}
        @media(prefers-reduced-motion:no-preference){.practice-resource-action,.practice-resource-option{transition:border-color .18s,transform .18s}.practice-resource-action:hover,.practice-resource-option:hover{transform:translateY(-1px);border-color:var(--accent-primary)}}
        .mobile-scroll-x {
          display: flex;
          overflow-x: auto;
          white-space: nowrap;
        }
        .mobile-scroll-x::-webkit-scrollbar {
          height: 4px;
        }
        .mobile-scroll-x::-webkit-scrollbar-thumb {
          background: var(--border-color);
          border-radius: 4px;
        }
        @media (max-width: 768px) {
          .workspace-container {
            flex-direction: column;
            height: auto;
            min-height: 100vh;
          }
          .workspace-left {
            width: 100%;
            border-right: none;
            border-bottom: 4px solid var(--border-color);
            height: 60vh;
          }
          .workspace-right {
            width: 100%;
            height: 90vh;
          }
        }
      `}</style>
      
      <section className="workspace-left">
        <div style={{ padding: '16px 24px', background: 'var(--bg-main)', borderBottom: '1px solid var(--border-color)' }}>
           <a href="/practice" style={{ color: 'var(--accent-primary)', textDecoration: 'none', fontWeight: 900, display: 'inline-block' }}>← Practice Hub</a>
        </div>
        
        <div className="mobile-scroll-x" style={{ background: 'var(--bg-main)', borderBottom: '1px solid var(--border-color)' }}>
          {[['problem', 'Problem Details'], ['video', '🎬 Video Solution'], ['discuss', '💬 Discussion Threads'], ['voice', '🎙️ Voice AI']].map(([tId, title]) => (
            <button key={tId} onClick={() => setWorkspaceTab(tId as any)} aria-pressed={workspaceTab===tId} style={{ flex: '1 0 auto', padding: 14, background: workspaceTab === tId ? 'var(--bg-panel-solid)' : 'transparent', color: workspaceTab === tId ? 'var(--accent-primary)' : 'var(--text-muted)', border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 13, letterSpacing: 0.5 }}>{title}</button>
          ))}
        </div>

        <div style={{ flex: 1, padding: 24, overflowY: 'auto' }}>
          {workspaceTab === 'problem' && (
            <>
              <h1 style={{ color: 'var(--text-main)', fontSize: 'clamp(20px, 4vw, 24px)', margin: '0 0 8px' }}>{problem.title}</h1>
              {problemLoadError && (
                <div style={{ marginBottom: 12, padding: '10px 12px', borderRadius: 8, background: 'rgba(248,113,113,0.12)', color: 'var(--tone-danger, #fda4af)', border: '1px solid rgba(248,113,113,0.3)', fontSize: 13 }}>
                  {problemLoadError}
                </div>
              )}
              {!problem.error && <div style={{ color: 'var(--accent-primary)', fontSize: 13, marginBottom: 20 }}>Complexity Floor: {problem.difficulty || problem.rating || 'Unrated'}</div>}
              
              {hasDescription ? (
                <><div className="practice-statement" style={{ color: 'var(--text-main)', lineHeight: 1.6 }} dangerouslySetInnerHTML={{ __html: problemDescriptionHtml }} />{problem.originalUrl&&<p><a href={problem.originalUrl} target="_blank" rel="noopener noreferrer" style={{color:'var(--accent-primary)'}}>Open original problem ↗</a></p>}</>
              ) : problem.originalUrl ? (
                <section className="practice-resource-card" aria-label="Original problem resource">
                  <strong style={{color:'var(--accent-primary)',fontSize:15}}>Native statement unavailable</strong>
                  <p>Some coding platforms don’t permit their statement inside another website. Open the official problem in a separate tab; your editor, sample-run and terminal tools remain here. Sign in on that platform directly to submit against its official tests. DivineCode never imports your external account credentials.</p>
                  <div style={{display:'flex',gap:10,flexWrap:'wrap'}}><a href={problem.originalUrl} target="_blank" rel="noopener noreferrer" className="practice-resource-action">Open original problem ↗</a><button className="practice-resource-option" onClick={()=>setWorkspaceTab('video')}>Find walkthroughs</button></div>
                </section>
              ) : (
                <div style={{ padding: 30, background: 'var(--accent-glow)', borderRadius: 12, border: '1px solid var(--accent-primary)', textAlign: 'center', marginTop: 20 }}>
                   <h3 style={{ color: 'var(--text-main)', margin: '0 0 10px' }}>Problem Details Hidden</h3>
                   <p style={{ color: 'var(--text-muted)', margin: 0 }}>This problem has no stored description or source link yet. The workspace remains fully usable for code practice.</p>
                </div>
              )}

              {problem.originalUrl&&<section className="practice-resource-card" aria-label="Official judge workflow">
                <strong>Practice here, submit officially</strong><p>Use the accessible public samples or your own test input. A local pass is not the platform’s acceptance. For Codeforces or LeetCode, open the official site in a new tab, sign in there yourself, paste your code and submit through its judge. Hidden tests stay on the source platform. Follow the official contest rules.</p>
                <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className="practice-resource-option" onClick={async()=>{try{await navigator.clipboard.writeText(code);setCopyNotice('Code copied. Paste it into the official editor.')}catch{setCopyNotice('Clipboard is unavailable. Select and copy your code in the editor manually.')}}}>Copy my code</button><a className="practice-resource-action" href={problem.originalUrl} target="_blank" rel="noopener noreferrer">Open official judge ↗</a></div>
                {copyNotice&&<p role="status">{copyNotice}</p>}
              </section>}
              {publicSamples.length>0&&!isTerminalMode&&<section className="practice-resource-card" aria-label="Public sample tests"><strong>Public sample tests · {publicSamples.length}</strong>
                {publicSamples.map((sample,i)=><details key={i} open={i===0}><summary>Sample {i+1}</summary><strong>Input</strong><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{sample.input||'(empty input)'}</pre><strong>Expected output</strong><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{sample.output||'(empty output)'}</pre></details>)}
                <p>These are visible examples, not hidden tests or proof of an official accepted submission.</p></section>}

              {isTerminalMode && (
                <div style={{ marginTop: 24, padding: 16, borderRadius: 12, background: 'var(--bg-card)', border: '2px solid var(--accent-primary)' }}>
                  <strong style={{ display: 'block', marginBottom: 8, color: 'var(--accent-primary)' }}>🖥️ Terminal Mode</strong>
                  <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '0 0 8px' }}>No predefined test cases mapped in DB. Pass standard STDIN parameters below:</p>
                  <label style={{display:'block',fontWeight:700,marginBottom:5}}>Custom input</label><textarea aria-label="Custom input"
                    placeholder="Enter STDIN here...\nExample:\n5\n1 2 3 4 5"
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    style={{
                      width: '100%',
                      height: 120,
                      background: 'var(--bg-panel-solid)',
                      color: 'var(--text-main)',
                      border: '1px solid var(--border-color)',
                      borderRadius: 8,
                      padding: 12,
                      fontFamily: 'monospace',
                      fontSize: 13,
                      outline: 'none',
                      resize: 'vertical',
                      boxSizing: 'border-box'
                    }}
                  />
                  <label style={{display:'grid',gap:6,marginTop:12,color:'var(--text-main)',fontWeight:650}}>Expected output (optional)<textarea aria-label="Expected output (optional)" value={expectedOutput} onChange={e=>{setExpectedOutput(e.target.value);setCustomMatch(null);}} placeholder="Paste the output you expect from your custom test" style={{width:'100%',minHeight:74,boxSizing:'border-box',padding:10,background:'var(--bg-panel-solid)',color:'var(--text-main)',border:'1px solid var(--border-color)',borderRadius:8}}/></label>
                  {customMatch!==null&&<p role="status" style={{color:customMatch?'var(--tone-positive)':'var(--tone-danger)'}}>{customMatch?'Custom output matches your expectation.':'Custom output differs from your expectation.'} This is not an official judge verdict.</p>}

                </div>
              )}
            </>
          )}

          {!problem.error && <PracticeVideoPanel key={loadedRoute} active={workspaceTab==='video'} title={problem.title} source={problem.originalUrl} platform={problem.platform} videoUrl={problem.videoUrl}/>}

          {workspaceTab === 'discuss' && (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              <h2 style={{ color: 'var(--text-main)', margin: '0 0 15px 0' }}>Practice discussion & private notes</h2>
              <p style={{color:'var(--text-muted)',fontSize:13}}>Notes are saved on this device for your current account or guest session. They are not published as community messages.</p>
              <div className="practice-resource-card"><strong>Practice tip</strong><p>Before submitting, check edge cases, bounds and the intended complexity.</p></div>
              <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
                {loadedNoteKey===noteKey&&posts.map((p, idx) => (
                  <div key={idx} style={{ background: 'var(--bg-card)', padding: 16, borderRadius: 12, border: '1px solid var(--border-color)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}><strong style={{ color: 'var(--accent-primary)' }}>{p.author}</strong><span style={{ color: 'var(--text-muted)' }}>{p.timestamp}</span></div>
                    <div style={{ color: 'var(--text-main)', fontSize: 14, lineHeight: 1.5 }}>{p.message}</div>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <input aria-label="Private practice note" maxLength={2000} value={discussionInput} onChange={e => setDiscussionInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && submitComment()} placeholder="Write your approach privately..." style={{ flex: 1, padding: 12, borderRadius: 8, background: 'var(--bg-panel-solid)', border: '1px solid var(--border-color)', color: 'var(--text-main)', outline: 'none' }} />
                <button onClick={submitComment} style={{ background: 'var(--accent-primary)', color: 'var(--on-accent, #000)', border: 'none', padding: '0 20px', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }}>Save note</button>
              </div>
            </div>
          )}

          {workspaceTab === 'voice' && problem?.id && (
             <VoiceInterviewer
                currentQuestion={{ ...problem, id: problem.id }}
                code={code}
                onSuccess={() => playSuccessAudio()}
             />
          )}

        </div>
      </section>

      <section className="workspace-right">
        <div style={{ padding: '12px 16px', background: 'var(--bg-main)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', flexWrap: 'wrap', gap: 10 }}>
          
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            {/* Labels mirror the exact Wandbox compilers the judge runs
                (WANDBOX_COMPILERS) — no advertised language is fake. */}
            <select value={language} onChange={e => setLanguage(e.target.value)} style={{ background: 'var(--bg-panel-solid)', color: 'var(--text-main)', border: '1px solid var(--border-color)', padding: '8px 12px', borderRadius: 8, outline: 'none', cursor: 'pointer' }}>
              <option value="cpp">C++ (GCC 13.2)</option>
              <option value="c">C (GCC 13.2)</option>
              <option value="python">Python 3.13</option>
              <option value="java">Java (JDK 22)</option>
              <option value="javascript">JavaScript (Node 20)</option>
            </select>

            <div style={{ position: 'relative' }}>
              <button 
                onClick={() => setIsKitsMenuOpen(!isKitsMenuOpen)}
                style={{ background: 'var(--accent-glow)', color: 'var(--accent-primary)', border: '1px solid var(--accent-glow)', padding: '8px 16px', borderRadius: 8, fontWeight: 'bold', cursor: 'pointer' }}>
                🎒 Battle-Kits ▼
              </button>
              
              {isKitsMenuOpen && (
                <div style={{ position: 'absolute', top: 45, left: 0, width: 280, background: 'var(--bg-panel-solid)', border: '1px solid var(--border-color)', borderRadius: 12, boxShadow: 'var(--light-shadow, 0 10px 30px rgba(0,0,0,0.2))', zIndex: 100, overflow: 'hidden' }}>
                  <div style={{ padding: '10px 15px', background: 'var(--bg-main)', borderBottom: '1px solid var(--border-color)', fontSize: 12, color: 'var(--text-muted)', fontWeight: 'bold' }}>INJECT TEMPLATE</div>
                  {battleKits.map((kit, i) => (
                    <button 
                      key={i} 
                      onClick={() => { setCode(kit.code); setIsKitsMenuOpen(false); }}
                      style={{ display: 'block', width: '100%', padding: '12px 15px', textAlign: 'left', background: 'transparent', border: 'none', color: 'var(--text-main)', cursor: 'pointer', borderBottom: '1px solid var(--border-color)' }}
                      onMouseEnter={e => e.currentTarget.style.background = 'var(--accent-glow)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      ⚡ {kit.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <button onClick={runCode} disabled={running || problem?.error} style={{ background: running || problem?.error ? 'var(--border-color)' : 'linear-gradient(135deg,#a5b4fc,#22d3ee)', color: '#000', border: 'none', padding: '8px 24px', borderRadius: 8, fontWeight: 900, cursor: problem?.error ? 'not-allowed' : 'pointer', boxShadow: '0 0 15px var(--accent-glow)', opacity: problem?.error ? 0.85 : 1 }}>
            {running ? 'Compiling...' : isTerminalMode ? '▶ Run Code' : 'Submit Job ▶'}
          </button>
        </div>
        
        <div style={{ height: '60%' }}>
          <Editor height="100%" theme={editorTheme} language={monacoLanguage} value={code} onChange={handleEditorChange} options={{ fontSize: 15, minimap: { enabled: false }, padding: { top: 16 } }} />
        </div>
        
        <div style={{ height: '40%', background: 'var(--bg-main)', borderTop: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column' }}>
          <div className="mobile-scroll-x" style={{ background: 'var(--bg-panel-solid)' }}>
            <button onClick={() => setConsoleTab('output')} style={{ flex: '1 0 auto', padding: '12px 20px', background: consoleTab === 'output' ? 'var(--bg-panel-solid)' : 'transparent', color: consoleTab === 'output' ? 'var(--accent-primary)' : 'var(--text-main)', border: 'none', borderTop: consoleTab === 'output' ? '2px solid var(--accent-primary)' : '2px solid transparent', cursor: 'pointer', fontWeight: 'bold' }}>Console Output</button>
            <button onClick={() => setConsoleTab('mentor')} style={{ flex: '1 0 auto', padding: '12px 20px', background: consoleTab === 'mentor' ? 'var(--bg-panel-solid)' : 'transparent', color: consoleTab === 'mentor' ? 'var(--accent-primary)' : 'var(--text-main)', border: 'none', borderTop: consoleTab === 'mentor' ? '2px solid var(--accent-primary)' : '2px solid transparent', cursor: 'pointer', fontWeight: 'bold' }}>AI Profiler</button>
            <button onClick={invokeAIProfiler} disabled={analyzing || problem?.error} style={{ marginLeft: 'auto', flex: '0 0 auto', background: analyzing || problem?.error ? 'var(--border-color)' : 'var(--accent-primary)', color: analyzing || problem?.error ? 'var(--text-main)' : 'var(--on-accent, #000)', border: 'none', padding: '0 20px', fontWeight: 700, cursor: problem?.error ? 'not-allowed' : 'pointer', opacity: problem?.error ? 0.5 : 1 }}>{analyzing ? 'Analyzing...' : 'Run Stack Analysis'}</button>
          </div>
          <div style={{ flex: 1, padding: 16, overflowY: 'auto' }}>
            {consoleTab === 'output' ? (
              <>
                {outputs.length === 0 && <p style={{ color: 'var(--text-muted)' }}>Execute program block to monitor standard output hooks.</p>}
                {outputs.map((out, idx) => (
                  <div key={idx} style={{ marginBottom: 12, padding: 12, borderRadius: 8, background: ['EXECUTED','ACCEPTED'].includes(out.verdict) ? 'rgba(74,222,128,0.1)' : 'rgba(239,68,68,0.1)' }}>
                    {isTerminalMode ? (
                      <>
                        <strong style={{ color: 'var(--text-main)' }}>Execution Status: </strong>
                        <span style={{ color: ['EXECUTED','ACCEPTED'].includes(out.verdict) ? 'var(--tone-positive, #4ade80)' : 'var(--tone-danger, #ef4444)', fontWeight: 'bold' }}>{out.verdict}</span>
                        {out.runtimeMs && <span style={{ color: 'var(--text-muted)', marginLeft: 8 }}>({out.runtimeMs}ms)</span>}
                        
                        {out.stdout && (
                          <>
                            <h4 style={{ color: 'var(--text-muted)', marginTop: 12 }}>STDOUT:</h4>
                            <pre style={{ color: 'var(--text-main)', background: 'var(--bg-panel-solid)', padding: 12, borderRadius: 6, whiteSpace: 'pre-wrap', margin: 0 }}>{out.stdout}</pre>
                          </>
                        )}
                        
                        {out.stderr && (
                          <>
                            <h4 style={{ color: 'var(--tone-danger, #ef4444)', marginTop: 12 }}>STDERR:</h4>
                            <pre style={{ color: 'var(--tone-danger, #ef4444)', background: 'var(--bg-panel-solid)', padding: 12, borderRadius: 6, whiteSpace: 'pre-wrap', margin: 0 }}>{out.stderr}</pre>
                          </>
                        )}
                        
                        {out.compileError && (
                          <>
                            <h4 style={{ color: 'var(--tone-danger, #ef4444)', marginTop: 12 }}>Compilation Fault:</h4>
                            <pre style={{ color: 'var(--tone-danger, #ef4444)', background: 'var(--bg-panel-solid)', padding: 12, borderRadius: 6, whiteSpace: 'pre-wrap', margin: 0 }}>{out.compileError}</pre>
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        <strong style={{ color: 'var(--text-main)' }}>Sys-Test {idx + 1}: </strong>
                        <span style={{ color: out.verdict === 'ACCEPTED' ? 'var(--tone-positive, #4ade80)' : 'var(--tone-danger, #ef4444)', fontWeight: 'bold' }}>{out.verdict}</span>
                        {out.runtimeMs && <span style={{ color: 'var(--text-muted)', marginLeft: 8 }}>({out.runtimeMs}ms)</span>}
                        {out.compileError && <pre style={{ color: 'var(--tone-danger, #ef4444)', marginTop: 12, whiteSpace: 'pre-wrap', fontSize: 13, background: 'var(--bg-panel-solid)', padding: 12, borderRadius: 6 }}>{out.compileError}</pre>}
                      </>
                    )}
                  </div>
                ))}
              </>
            ) : (
              <div style={{ paddingTop: 10 }}>
                {aiAnalysis ? (
                  <div style={{ color: 'var(--text-main)', fontSize: 15, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                    {aiAnalysis}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', marginTop: 20 }}>
                    <h3 style={{ color: 'var(--accent-primary)', marginTop: 0 }}>🤖 Interactive Stack Explainer</h3>
                    <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>Execute the Profiler to dissect edge cases and Time Complexity gaps against constraints.</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}