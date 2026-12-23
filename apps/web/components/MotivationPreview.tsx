import Link from 'next/link';
import { useEffect, useState } from 'react';
import { storySchedule, Story } from '../lib/motivation';
import css from './Motivation.module.css';

export function useDailyStory() {
  const [schedule, setSchedule] = useState<ReturnType<typeof storySchedule> | null>(null);
  useEffect(() => {
    const update = () => setSchedule(storySchedule());
    update();
    const timer = window.setInterval(update, 30_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return schedule;
}

export default function MotivationPreview() {
  const schedule=useDailyStory();
  if(!schedule)return <Link href="/motivation" prefetch={false} className={css.preview}>
    <span className={css.previewIcon} aria-hidden="true">▶</span>
    <span><strong>Daily motivation</strong><small>A short illustrated story and one practical step.</small></span>
    <span aria-hidden="true">→</span>
  </Link>;
  return <StoryTeaser key={schedule.story.id} story={schedule.story} today={schedule.status==='today'}/>;
}
function StoryTeaser({story,today}:{story:Story;today:boolean}){
  const [playing,setPlaying]=useState(false);
  const [failed,setFailed]=useState(false);
  return <section className={css.homeStory} aria-label="Daily motivation">
    <Link href="/motivation" prefetch={false} className={css.preview}>
      <img className={css.previewThumb} src={'/motivation/'+story.id+'.jpg'} alt="" width={960} height={540} loading="lazy"/>
      <span><strong>{today?'Today’s story':'Daily motivation'} · {story.title}</strong>
        <small>{story.scenes[0].heading}. A short story and one practical step.</small></span>
      <span aria-hidden="true">→</span>
    </Link>
    {!story.comicOnly && !failed && <button type="button" className={css.teaserButton} onClick={()=>setPlaying(v=>!v)} aria-expanded={playing}>
      {playing?'Close preview':'▶ Watch short film'}
    </button>}
    {playing&&!failed&&<video className={css.homeVideo} controls autoPlay playsInline preload="none" aria-label={'Homepage preview: '+story.title} poster={'/motivation/'+story.id+'.jpg'} onError={()=>setFailed(true)}>
      <source src={'/motivation/'+story.id+'.mp4'} type="video/mp4" onError={()=>setFailed(true)}/>
      <track kind="captions" label="English" srcLang="en" src={'/motivation/'+story.id+'.vtt'} default/>
    </video>}
    {(story.comicOnly||failed)&&<Link className={css.teaserButton} href="/motivation">Read illustrated comic →</Link>}
  </section>;
}
