import Link from 'next/link';
import { useState } from 'react';
import { useDailyStory } from '../components/MotivationPreview';
import { releaseDate, stories, Story } from '../lib/motivation';
import css from '../components/Motivation.module.css';

export default function Motivation() {
  const schedule = useDailyStory();
  const [selected, select] = useState('');
  const available = schedule?.available ?? stories.slice(0,1);
  const active = available.find(story => story.id === selected) ?? schedule?.story ?? stories[0];
  const past = available.filter(story => story.id !== active.id);
  const activeIndex = stories.indexOf(active);
  const current = schedule?.story.id === active.id;
  const label = current ? schedule?.status === 'today' ? (active.comicOnly?'Today’s comic':'Today’s film') : schedule?.status === 'latest' ? 'Latest story' : 'Premiere story' : 'From the archive';

  return <main className={css.page}>
    <header className={css.header}>
      <div className={css.kicker}>DIVINECODE / MOTIVATION</div>
      <h1>Small stories.<br/><em>Lasting courage.</em></h1>
      <p>A short illustrated story, a moment to reflect, and one action you can take today. Designed to help you grow, not to keep you scrolling.</p>
      <div className={css.meta}><span>Original short films</span><span>Free · no sign-in</span><span>New daily during this series</span></div>
    </header>
    <section className={css.feature} aria-labelledby="featured-story">
      <div>
        <p className={css.kicker}>{label} · {active.theme}</p>
        <h2 id="featured-story">{active.title}</h2>
        {active.credit && <p className={css.credit}>{active.credit}</p>}
        <Film key={active.id} story={active}/>
      </div>
      <article className={css.action}>
        <p className={css.kicker}>REFLECT</p>
        <h3>What the story teaches</h3>
        <p>{active.lesson}</p>
        <hr/>
        <p className={css.kicker}>TAKE ONE STEP</p>
        <p>{active.action}</p>
        <Link href="/training" prefetch={false} className={css.cta}>Start focused practice →</Link>
        <p className={css.quiet}>No score, coins or streak required. Take a break when you need one.</p>
      </article>
    </section>
    <section className={css.archive} aria-labelledby="archive-title">
      <div><p className={css.kicker}>RETURN WHEN IT HELPS</p><h2 id="archive-title">Story archive</h2>
        <p className={css.quiet}>New stories unlock at midnight IST on their scheduled day. Previously released stories stay available.</p></div>
      {schedule && !current && <button type="button" className={css.back} onClick={()=>select('')}>Return to {schedule.status==='today'?'today’s': 'latest'} film</button>}
      {past.length ? <div className={css.archiveGrid}>{past.slice().reverse().map(story=><button key={story.id} type="button" onClick={()=>select(story.id)}>
        <img src={'/motivation/'+story.id+'.jpg'} alt="" loading="lazy" width={960} height={540}/>
        <span><small>{releaseDate(stories.indexOf(story))} · {story.theme}</small><strong>{story.title}</strong></span>
      </button>)}</div> : <p className={css.quiet}>The archive grows as each new film is released.</p>}
      {schedule?.status==='latest' && <p className={css.quiet}>No new story is scheduled for today. The archive remains available.</p>}
    </section>
  </main>;
}

function Film({story}:{story:Story}) {
  const [mode,setMode]=useState<'watch'|'read'>(story.comicOnly?'read':'watch');
  const [failed,fail]=useState(false);
  return <>
    <div className={css.controls} aria-label="Story format" role="group">
      {!story.comicOnly && <button type="button" aria-pressed={mode==='watch'} onClick={()=>{setMode('watch');fail(false)}}>Watch film</button>}
      <button type="button" aria-pressed={mode==='read'} onClick={()=>setMode('read')}>Read comic</button>
    </div>
    {mode==='watch' && !failed && <video className={css.video} controls playsInline preload="none" poster={'/motivation/'+story.id+'.jpg'} aria-label={'Narrated film: '+story.title} onError={()=>fail(true)}>
      <source src={'/motivation/'+story.id+'.mp4'} type="video/mp4" onError={()=>fail(true)}/>
      <track kind="captions" label="English" srcLang="en" src={'/motivation/'+story.id+'.vtt'} default/>
      Your browser cannot play the film. Read the story below.
    </video>}
    {failed && <p role="status">The film could not load. Explore the illustrated comic and complete story below.</p>}
    {story.comicOnly && <p className={css.quiet}>This story is available as an illustrated comic; video rendering was unavailable.</p>}
    {(mode==='read'||failed) ? <div><img className={css.comic} src={'/motivation/'+story.id+'.comic.jpg'} alt={'Four illustrated panels: '+story.title} width={960} height={540} loading="lazy"/><ol className={css.transcript}>{story.scenes.map(s=><li key={s.heading}><strong>{s.heading}</strong><p>{s.narration}</p></li>)}</ol></div> :
      <details className={css.details}><summary>Read the transcript</summary><ol className={css.transcript}>{story.scenes.map(s=><li key={s.heading}><strong>{s.heading}</strong><p>{s.narration}</p></li>)}</ol></details>}
    <p className={css.quiet}>{story.source==='ai'?'AI-assisted original fable. ':''}{story.comicOnly?'Illustrated story.':'Illustrated fable with synthetic narration.'} Playback is always optional.</p>
  </>;
}
