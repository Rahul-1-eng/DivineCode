import {starterPlan} from '../lib/starterPlan';
import ProjectWalkthrough from "../components/ProjectWalkthrough";
import AccountCopy from '../components/AccountCopy';
import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { fetchApi } from '../lib/api';

type Milestone = { title: string; explanation: string; steps: string[]; check: string; videoSearch: string; exercise: string };
export type Plan = { title: string; explanation: string; analogy: string; outcome: string; prerequisites: string[]; architecture: { name: string; responsibility: string }[]; milestones: Milestone[]; pitfalls: string[] };
type Mode = 'krishna' | 'drona' | 'arjun';
const modes: { id: Mode; title: string; description: string; symbol: string }[] = [
  { id: 'krishna', title: 'Krishna', description: 'Patient guidance, analogies and strategy', symbol: '✦' },
  { id: 'drona', title: 'Drona', description: 'Structured lessons, discipline and checkpoints', symbol: '◈' },
  { id: 'arjun', title: 'Arjun', description: 'Independent challenges and focused practice', symbol: '◎' },
];
const samples = ['Build a real-time coding platform', 'Learn Docker from scratch', 'Build a full-stack expense tracker', 'Understand system design'];

export default function ProjectMentor() {
  const { status, data: session } = useSession();
  const storageKey = session?.user?.email ? "divinecode-project-plan-v1:" + session.user.email : null;
  const [topic, setTopic] = useState('');
  const [mode, setMode] = useState<Mode>('krishna');
  const [level, setLevel] = useState('beginner');
  const [days, setDays] = useState(14);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [done, setDone] = useState<number[]>([]);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [ready, setReady] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    setReady(true);
    setPlan(null);setDone([]);setActive(0);setTopic('');setBusy(false);setError('');setMode('krishna');setLevel('beginner');setDays(14);
    try { const saved = JSON.parse(storageKey ? localStorage.getItem(storageKey) || 'null' : 'null'); if (saved?.plan?.milestones?.length) { setPlan(saved.plan);setMode(saved.mode||'krishna');setDays(saved.days||14);setLevel(saved.level||'beginner'); setDone(saved.done || []); setTopic(saved.topic || ''); } } catch {}
    return () => { abort.current?.abort();abort.current=null;window.speechSynthesis?.cancel(); };
  }, [storageKey]);
  function save(next: Plan, completed: number[]) {
    try { if (storageKey) localStorage.setItem(storageKey, JSON.stringify({ plan: next, done: completed, topic,level,mode,days })); } catch {}
  }
  function stopSpeech() { window.speechSynthesis?.cancel(); setSpeaking(false); }
  async function generate() {
    if (busy || abort.current || topic.trim().length < 3) return;
    if (status !== 'authenticated') return setError('Sign in first to create your personalized plan.');
    setError(''); setBusy(true); stopSpeech();
    const controller = new AbortController(); abort.current = controller;
    const timeout = setTimeout(() => controller.abort(), 65000);
    try {
      const result = await fetchApi('/api/v2/ai/project/plan', { method:'POST', body:JSON.stringify({ topic, mode, level, days }), signal:controller.signal });
      if(abort.current!==controller||controller.signal.aborted)return;
      if (!result?.plan?.milestones?.length) throw new Error('The mentor returned an incomplete plan. Please retry.');
      setPlan(result.plan); setDone([]); setActive(0); save(result.plan, []);
    } catch (e: any) { if(abort.current!==controller)return; if (e.name === 'AbortError') setError('Planning took too long or was cancelled.'); else setError(e.message || 'Unable to generate a plan.'); }
    finally { clearTimeout(timeout);if(abort.current===controller){abort.current=null;setBusy(false);} }
  }
  const milestone = plan?.milestones[active];
  function startOffline(){
    if(busy || topic.trim().length<3)return;
    if(plan && !confirm('Replace this plan with a starter workshop?'))return;
    const next=starterPlan(topic,mode,days);
    stopSpeech();setPlan(next);setDone([]);setActive(0);setError('');save(next,[]);
  }
  function speak() {
    if (!milestone || !('speechSynthesis' in window)) return;
    if (speaking) return stopSpeech();
    const speech = new SpeechSynthesisUtterance([milestone.title, milestone.explanation, ...milestone.steps, milestone.check].join('. '));
    speech.rate = .9; speech.onend = () => setSpeaking(false); speech.onerror = () => setSpeaking(false);
    setSpeaking(true); window.speechSynthesis.speak(speech);
  }
  function toggleDone() {
    if (!plan) return;
    const next = done.includes(active) ? done.filter(i => i !== active) : [...done, active];
    setDone(next); save(plan, next);
  }
  return <main className="mentor">
    <header className="bar"><Link href="/">DivineCode</Link><span>Project Mentor</span><Link href="/practice">Practice Hub ↗</Link></header>
    <section className="hero"><div className="eyebrow">YOUR GUIDED LEARNING WORKSPACE</div><h1>From curiosity<br/><em>to creation.</em></h1><p>Understand any technical topic, plan a real project, learn each step, and verify what you build.</p></section>
    {storageKey && <AccountCopy key={storageKey} kind="project" value={plan && !busy ? {topic,mode,level,days,plan,done}:null} restore={copy=>{
      abort.current?.abort();abort.current=null;setBusy(false);stopSpeech();setTopic(copy.topic);setMode(copy.mode);setDays(copy.days);setLevel(copy.level);
      setActive(0);setPlan(copy.plan);setDone(copy.done);setError('');
      try{localStorage.setItem(storageKey,JSON.stringify(copy));}catch{}
    }}/>}
    <section className="panel form">
      <label htmlFor="topic">What do you want to build or understand?</label>
      <textarea id="topic" disabled={busy} value={topic} onChange={e=>setTopic(e.target.value)} placeholder="e.g. A scalable real-time coding platform using WebSockets" maxLength={250} rows={3}/>
      <div className="samples">{samples.map(s=><button type="button" key={s} disabled={busy} onClick={()=>setTopic(s)}>{s}</button>)}</div>
      <h2>Choose your learning style</h2><div className="modes">{modes.map(m=><button key={m.id} disabled={busy} aria-pressed={mode===m.id} className={mode===m.id?'selected':''} onClick={()=>setMode(m.id)}><span className="symbol">{m.symbol}</span><strong>{m.title}</strong><small>{m.description}</small></button>)}</div>
      <div className="controls"><label>Experience<select disabled={busy} value={level} onChange={e=>setLevel(e.target.value)}><option value="beginner">Beginner — from the basics</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label><label>Time budget (days)<input type="number" min={1} max={90} disabled={busy} value={days} onChange={e=>setDays(Math.min(90,Math.max(1,Number(e.target.value)||1)))}/></label></div>
      <button className="primary" disabled={busy||topic.trim().length<3} onClick={generate}>{busy?'Preparing your learning plan…':'Generate my project plan'}</button>
      {busy&&<button onClick={()=>abort.current?.abort()}>Cancel</button>}
      {error&&<div role="alert" className="recovery"><strong>AI plan unavailable</strong><p>{error}</p>{plan&&<p>Your current project and progress are unchanged.</p>}<div className="media"><a href="/status" target="_blank" rel="noreferrer">Check connection ↗</a>{status!=='authenticated'&&<Link href="/signin">Sign in</Link>}</div></div>}
      <button disabled={busy||topic.trim().length<3} onClick={startOffline}>Use an offline workshop</button>
      <p>Start with a four-step template for building a demo. It uses your topic and time budget without sending them to an AI service.</p>
    </section>
    {plan&&<section className="result">
      <div className="panel"><ProjectWalkthrough plan={plan}/></div>
      <div className="panel"><div className="eyebrow">YOUR PROJECT BLUEPRINT</div><h2>{plan.title}</h2><p>{plan.explanation}</p><blockquote>{plan.analogy}</blockquote><h3>What you will achieve</h3><p>{plan.outcome}</p><h3>Prerequisites</h3><ul>{plan.prerequisites.map((p,i)=><li key={i}>{p}</li>)}</ul>
      <h3>System map</h3><div className="architecture">{plan.architecture.map((node,i)=><div className="node" key={i}><strong>{node.name}</strong><span>{node.responsibility}</span></div>)}</div></div>
      <div className="lesson-grid"><aside className="panel"><h3>Milestones</h3><progress value={done.length} max={plan.milestones.length}/><p>{done.length} of {plan.milestones.length} complete</p>{plan.milestones.map((m,i)=><button className={active===i?'selected':''} key={i} onClick={()=>{stopSpeech();setActive(i)}} aria-current={active===i?'step':undefined}>{done.includes(i)?'✓':String(i+1).padStart(2,'0')} · {m.title}</button>)}</aside>
      {milestone&&<article className="panel"><div className="eyebrow">MILESTONE {active+1}</div><h2>{milestone.title}</h2><p>{milestone.explanation}</p><div className="media"><button onClick={speak} disabled={!ready||!('speechSynthesis' in window)}>{speaking?'■ Stop narration':'▶ Listen to explanation'}</button><a href={'https://www.youtube.com/results?search_query='+encodeURIComponent(milestone.videoSearch)} target="_blank" rel="noreferrer">Find video tutorials ↗</a></div><h3>Build it step by step</h3><ol>{milestone.steps.map((step,i)=><li key={i}>{step}</li>)}</ol><h3>Practice challenge</h3><p>{milestone.exercise}</p><h3>Verify your work</h3><p>{milestone.check}</p><button className="primary" onClick={toggleDone}>{done.includes(active)?'Mark incomplete':'Mark milestone complete'}</button></article>}</div>
      <div className="panel"><h3>Common pitfalls</h3><ul>{plan.pitfalls.map((p,i)=><li key={i}>{p}</li>)}</ul><button onClick={()=>{if(confirm('Clear this saved plan from this browser?')){stopSpeech();setPlan(null);setDone([]);if(storageKey)localStorage.removeItem(storageKey);}}}>Clear saved plan</button></div>
    </section>}
    <style jsx>{`
      .mentor{max-width:1100px;margin:auto;padding:24px 20px 80px;font-family:Inter,system-ui,sans-serif;color:var(--text-main)}
      .bar{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px;margin-bottom:70px}.bar a{color:var(--accent-primary);text-decoration:none;font-weight:700}.bar span{color:var(--text-muted)}
      .hero{margin:0 auto 32px;max-width:760px;text-align:center}.eyebrow{letter-spacing:.14em;font-size:11px;font-weight:750;color:var(--accent-primary)}h1{font-size:clamp(44px,8vw,86px);line-height:1;letter-spacing:-.06em;margin:18px 0}h1 em{color:var(--accent-primary);font-style:normal}p{line-height:1.7;color:var(--text-muted)}h2{font-size:clamp(22px,4vw,32px);letter-spacing:-.03em}h3{margin-top:24px}li{line-height:1.75;margin:8px 0}
      .panel{background:var(--bg-panel);border:1px solid var(--border-color);border-radius:22px;padding:clamp(18px,4vw,32px);box-shadow:0 20px 60px #02061712;min-width:0}.form{max-width:850px;margin:auto}.form label{display:block;font-weight:700;margin-bottom:8px}.form textarea,.controls input,.controls select{width:100%;box-sizing:border-box;border:1px solid var(--border-color);border-radius:12px;background:var(--bg-card);color:var(--text-main);font:inherit;padding:14px;resize:vertical}
      button,.media a{font:inherit;cursor:pointer;border:1px solid var(--border-color);border-radius:10px;background:var(--bg-card);color:var(--text-main);padding:10px 14px;line-height:1.35;text-decoration:none}button:hover,.media a:hover{border-color:var(--accent-primary)}button:disabled{opacity:.5;cursor:not-allowed}.samples,.media{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.samples button{font-size:12px}.modes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.modes button{text-align:left;padding:18px;display:grid;gap:8px}.selected{outline:2px solid var(--accent-primary);outline-offset:-2px;background:var(--table-hover)}.symbol{color:var(--accent-primary);font-size:22px}small{color:var(--text-muted);line-height:1.5}.controls{display:grid;grid-template-columns:2fr 1fr;gap:16px;margin:20px 0}.controls label{font-size:14px}.controls input,.controls select{margin-top:6px}.primary{background:var(--accent-primary);color:var(--bg-panel-solid);font-weight:750;border:none;width:100%;padding:15px}.recovery{margin:14px 0;padding:16px;border:1px solid var(--border-color);border-radius:12px;background:var(--bg-card)}.error{color:#ef4444}.result{display:grid;gap:18px;margin-top:34px}.architecture{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.node{border-top:3px solid var(--accent-primary);background:var(--bg-card);padding:15px;border-radius:10px;display:grid;gap:8px}.node span{color:var(--text-muted);font-size:13px}blockquote{margin:20px 0;border-left:3px solid var(--accent-primary);padding:8px 18px;color:var(--text-main);line-height:1.7}.lesson-grid{display:grid;grid-template-columns:260px minmax(0,1fr);gap:18px}.lesson-grid aside button{text-align:left;display:block;width:100%;margin:8px 0}progress{width:100%;accent-color:var(--accent-primary)}@media(max-width:660px){.bar{margin-bottom:38px;flex-wrap:wrap}.modes,.controls,.lesson-grid{grid-template-columns:1fr}.modes button{padding:12px}.mentor{padding:24px 14px 60px}}
    `}</style>
  </main>;
}
