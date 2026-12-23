import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/router';
import {checkLesson,careerSources,careers,Lesson,lessons} from '../lib/studio';
import css from '../components/Studio.module.css';

export default function Studio(){
  const router=useRouter();
  const [selected,setSelected]=useState(lessons[0].id);
  const [role,setRole]=useState(careers[0].id);
  useEffect(()=>{
    if(!router.isReady)return;
    if(typeof router.query.lesson==='string'&&lessons.some(l=>l.id===router.query.lesson))setSelected(router.query.lesson);
  },[router.isReady,router.query.lesson]);
  const lesson=lessons.find(l=>l.id===selected)||lessons[0];
  const career=careers.find(r=>r.id===role)||careers[0];
  return <main className={css.page}>
    <header className={css.hero}>
      <div><p className={css.kicker}>◆ DIVINECODE / ENGINEERING STUDIO</p><h1>See how it works.<br/><em>Explain why it works.</em></h1>
        <p>Watch original narrated micro-lessons, step through the architecture, and test your understanding. Build practical skills you can explain in an interview.</p>
        <div className={css.tags}><span>3 short lessons</span><span>Captions + transcript</span><span>Free · no sign-in</span></div>
      </div>
      <aside className={css.heroAside}><div className={css.wave} aria-hidden="true">{[1,2,3,4,5,6,7,8,9].map((x,i)=><span key={x} style={{height:[24,42,66,39,80,48,62,31,18][i]}}/>)}</div><strong>Watch. Explore. Explain.</strong><p>Play audio only when you want it. The diagrams and written lessons work without video.</p></aside>
    </header>
    <section aria-labelledby="studio-pick" className={css.section}>
      <div className={css.sectionHead}><h2 id="studio-pick">Engineering in motion</h2><p>Choose a practical pattern. Each video is under 25 seconds and has a readable equivalent.</p></div>
      <div className={css.selectLessons} role="group" aria-label="Select an engineering lesson">{lessons.map((l,i)=><button key={l.id} type="button" aria-pressed={lesson.id===l.id} onClick={()=>setSelected(l.id)}>
        <span className={css.kicker}>0{i+1} / {l.category}</span><strong>{l.title}</strong><span>{l.description}</span>
      </button>)}</div>
      <LessonLab key={lesson.id} lesson={lesson}/>
    </section>
    <section id="career-signals" className={css.section} aria-labelledby="career-heading">
      <div className={css.sectionHead}><p className={css.kicker}>CAREER SIGNALS / Reviewed 23 Dec 2026</p><h2 id="career-heading">Build what interviewers can evaluate</h2>
        <p>Different employers and roles have different criteria. These practical tracks are informed by published interview guidance and an employer skills survey, not a guarantee of selection.</p></div>
      <div className={css.roles} role="group" aria-label="Career track">{careers.map(r=><button type="button" key={r.id} aria-pressed={r.id===role} onClick={()=>setRole(r.id)}>{r.title}</button>)}</div>
      <article className={css.career}>
        <div><h3>{career.title}</h3><ul>{career.skills.map(s=><li key={s}>{s}</li>)}</ul></div>
        <div><h3>Proof to prepare</h3><p>{career.evidence}</p><Link href={career.href} prefetch={false} className={css.primary}>{career.label} →</Link></div>
      </article>
      <div className={css.links}><Link href="/recruiter/warmup" prefetch={false}>Free interview warm-up →</Link><Link href="/resume" prefetch={false}>Resume review →</Link><Link href="/recruiter/book" prefetch={false}>Find a human recruiter →</Link></div>
      <details className={css.panel}><summary>Official sources and context</summary><ul className={css.sources}>{careerSources.map(s=><li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title} ↗</a><p>{s.summary}</p></li>)}</ul></details>
    </section>
  </main>;
}

function LessonLab({lesson}:{lesson:Lesson}){
  const [step,setStep]=useState(0),[playing,play]=useState(false),[choice,choose]=useState<number|null>(null),[checked,check]=useState(false),[videoError,failVideo]=useState(false),[mediaMode,setMediaMode]=useState<'video'|'audio'|'text'>('video');
  const scene=lesson.scenes[step];
  useEffect(()=>{
    if(!playing)return;
    if(step===lesson.scenes.length-1){play(false);return;}
    const timer=setTimeout(()=>setStep(s=>s+1),2200);
    return()=>clearTimeout(timer);
  },[playing,step,lesson.scenes.length]);
  function jump(n:number){play(false);setStep(Math.max(0,Math.min(lesson.scenes.length-1,n)));}
  function start(){if(playing)play(false);else{if(step===lesson.scenes.length-1)setStep(0);play(true);}}
  return <div className={css.lab}>
    <article className={css.panel} aria-labelledby="watch-heading">
      <h3 id="watch-heading">01 · Watch the lesson</h3>
      <p className={css.muted}>Original animated video with synthetic narration. Playback never starts automatically.</p>
      <div className={css.controls} role="group" aria-label="Lesson media mode">
        {(['video','audio','text'] as const).map(mode=><button key={mode} type="button" aria-pressed={mode===mediaMode} onClick={()=>{setMediaMode(mode);failVideo(false);}}>{mode==='video'?'Watch video':mode==='audio'?'Listen only':'Read only'}</button>)}
      </div>
      {mediaMode==='video'&&<video key={lesson.id} className={css.video} aria-label={lesson.title+' narrated video lesson'} controls playsInline preload="none" poster={'/studio/'+lesson.id+'.jpg'} onError={()=>failVideo(true)}>
        <source src={'/studio/'+lesson.id+'.mp4'} type="video/mp4"/>
        <track kind="captions" label="English" srcLang="en" src={'/studio/'+lesson.id+'.vtt'} default/>
        Your browser cannot play this video. Use the written lesson below.
      </video>}
      {mediaMode==='audio'&&<audio className={css.audio} aria-label={lesson.title+' audio-only narration'} controls preload="none" onError={()=>failVideo(true)} src={'/studio/'+lesson.id+'.mp3'}>Use the transcript below.</audio>}
      {mediaMode==='text'&&<p className={css.muted}>Read-only mode. No media is downloaded.</p>}
      {videoError&&<p role="status">The media could not load. The transcript and interactive walkthrough are still available.</p>}
      <details className={css.transcript}><summary>Read the full transcript</summary><ol>{lesson.scenes.map(s=><li key={s.title}><strong>{s.title}</strong><p>{s.narration}</p></li>)}</ol></details>
      <p className={css.muted}>Further reading: <a href={lesson.source.url} target="_blank" rel="noopener noreferrer">{lesson.source.label} ↗</a></p>
    </article>
    <article className={css.panel} aria-labelledby="explore-heading">
      <h3 id="explore-heading">02 · Step through the architecture</h3>
      <p className={css.muted}>Follow the highlighted components and read what happens at each step. This is an illustrative architecture, not a live service.</p>
      <div className={css.diagram} data-playing={playing} role="img" aria-label={scene.title+'. Active components: '+scene.active.map(i=>lesson.nodes[i]).join(', ')+'. '+scene.caption}>
        {lesson.nodes.map((n,i)=><span key={n} className={css.node} data-active={scene.active.includes(i)}>{n}{scene.active.includes(i)&&<small aria-hidden="true">●</small>}</span>)}
      </div>
      <div className={css.stage} aria-live="polite"><small>STEP {step+1} OF {lesson.scenes.length}</small><h4>{scene.title}</h4><p>{scene.caption}</p>
        <p className={css.muted}>Path: {lesson.nodes[scene.from]} → {lesson.nodes[scene.to]}</p></div>
      <div className={css.controls}><button type="button" onClick={()=>jump(step-1)} disabled={step===0}>Previous</button>
        <button type="button" onClick={start}>{playing?'Pause steps':'Play steps'}</button>
        <button type="button" onClick={()=>jump(step+1)} disabled={step===lesson.scenes.length-1}>Next</button></div>
      <div className={css.dots} role="group" aria-label="Jump to lesson step">{lesson.scenes.map((s,i)=><button key={s.title} aria-label={'Step '+(i+1)+': '+s.title} aria-pressed={step===i} onClick={()=>jump(i)}>{i+1}</button>)}</div>
      <p className={css.muted}>All steps can be navigated by keyboard.</p>
    </article>
    <article className={css.panel+' '+css.quiz} aria-labelledby="quiz-title">
      <h3 id="quiz-title">03 · Explain what you learned</h3><fieldset><legend>{lesson.question}</legend>
        {lesson.options.map((o,i)=><label className={css.option} key={o}><input type="radio" name={'quiz-'+lesson.id} checked={choice===i} onChange={()=>{choose(i);check(false);}}/>{o}</label>)}
      </fieldset>
      <button type="button" className={css.primary} disabled={choice===null} onClick={()=>check(true)}>Check my understanding</button>
      {checked&&choice!==null&&<div className={css.feedback} role="status"><strong>{checkLesson(lesson,choice)?'Correct.':'Not quite. Review the reasoning.'}</strong><p>{lesson.explanation}</p></div>}
      <p className={css.muted}>Self-check only. No coins, rating or verified interview score is awarded.</p>
    </article>
  </div>;
}
