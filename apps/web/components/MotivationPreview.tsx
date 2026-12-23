import Link from 'next/link';
import { useEffect, useState } from 'react';
import { storySchedule } from '../lib/motivation';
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
  const schedule = useDailyStory();
  return <Link href="/motivation" prefetch={false} className={css.preview}>
    <span className={css.previewIcon} aria-hidden="true">▶</span>
    <span><strong>{schedule?.status === 'today' ? 'Today’s story' : 'Daily motivation'}{schedule ? ' · ' + schedule.story.title : ''}</strong>
      <small>A short illustrated film and one practical step outside your comfort zone.</small></span>
    <span aria-hidden="true">→</span>
  </Link>;
}
