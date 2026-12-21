import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { localDay, notebookKey, readNotebook } from '../lib/training';
import { fetchApi } from '../lib/api';
import Link from 'next/link';
import Skyline from './Skyline';
import styles from './Today.module.css';

type Event = {id:number;name:string;startTimeSeconds:number};

function countdown(ms:number) {
  const minutes = Math.ceil(ms/60000);
  const days = Math.floor(minutes/1440), hours = Math.floor(minutes%1440/60);
  return days ? days+'d '+hours+'h' : hours ? hours+'h '+minutes%60+'m' : minutes+' min';
}

export default function Today() {
  const {data:session,status} = useSession();
  const [now,setNow] = useState<Date>();
  const [events,setEvents] = useState<Event[]>([]);
  const [state,setState] = useState('Loading schedule…');
  const [book,setBook] = useState<ReturnType<typeof readNotebook>>();
  const key = notebookKey(session?.user);
  useEffect(() => {
    const update = () => {
      if (document.hidden) return;
      setNow(new Date());
      if (status !== 'loading') setBook(readNotebook(key));
    };
    update();
    const clock = setInterval(update,30000);
    document.addEventListener('visibilitychange',update);
    window.addEventListener('storage',update);
    window.addEventListener('pageshow',update);
    return () => {
      clearInterval(clock);
      document.removeEventListener('visibilitychange',update);
      window.removeEventListener('storage',update);
      window.removeEventListener('pageshow',update);
    };
  },[key,status]);
  useEffect(() => {
    const controller = new AbortController();
    let nextRefresh = 0;
    let pending = false;
    const refresh = async () => {
      if (document.hidden || pending || Date.now() < nextRefresh) return;
      pending = true;
      try {
        const data = await fetchApi('/api/v2/proxy/live-contests',{requireAuth:false,signal:controller.signal});
        if (!data?.success || !Array.isArray(data.contests)) throw new Error();
        if (!controller.signal.aborted) {
          nextRefresh = Date.now() + 60000;
          setEvents(data.contests.filter((event:Event)=>event&&Number.isSafeInteger(event.id)&&
            event.id>0&&typeof event.name==='string'&&Number.isFinite(event.startTimeSeconds))
            .sort((a:Event,b:Event)=>a.startTimeSeconds-b.startTimeSeconds));
          setState(data.stale ? 'Cached schedule' : 'Schedule');
        }
      } catch {
        nextRefresh = Date.now() + 10000;
        if (!controller.signal.aborted) setState('Schedule unavailable');
      } finally { pending = false; }
    };
    refresh();
    const interval = setInterval(refresh,300000);
    document.addEventListener('visibilitychange',refresh);
    return () => { controller.abort(); clearInterval(interval); document.removeEventListener('visibilitychange',refresh); };
  },[]);
  const hour = now ? now.getHours()+now.getMinutes()/60 : 12;
  const day = now && localDay(now);
  const entry = book?.daily?.day===day ? book?.daily : undefined;
  const rows = entry?.data.problems || [];
  const total = rows.length;
  const done = rows.filter(p=>book?.entries[p.id]?.done).length;
  const due = Object.values(book?.entries || {}).filter(e=>e.due && day && e.due<=day).length;
  const upcoming = now ? events.filter(e=>e.startTimeSeconds*1000>now.getTime()) : [];
  const next = upcoming[0];
  const greeting = hour<5 ? 'Still coding' : hour<12 ? 'Good morning' : hour<17 ? 'Good afternoon' : 'Good evening';
  const name = session?.user?.name==='Hiring Manager' ? 'guest' : session?.user?.name?.split(' ')[0];
  return <aside className={styles.card} aria-label="Today at DivineCode">
    <Skyline hour={hour} progress={total ? done/total : 0}/>
    <div className={styles.body}>
      <div className={styles.line}><strong>{now ? greeting+(name?', '+name:'') : 'Today'}</strong>
        <time>{now?.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})}</time></div>
      <div className={styles.line}>
        <Link prefetch={false} href="/training">{total ? done===total ? 'Set complete' : 'Resume practice' : 'Start daily practice'} →</Link>
        <Link prefetch={false} href="/brahmastras">Brahmastras →</Link>
        {(!total||done===total)&&!due&&<Link href="/recruiter/warmup" prefetch={false}>Interview warm-up →</Link>}
        {total>0 && <span>{done} of {total} done</span>}
        {due>0 && <Link prefetch={false} href="/training?view=review">{due} due for review</Link>}
      </div>
      {total>0 && <progress aria-label="Daily set" value={done} max={total}/>}
      <div className={styles.event}>
        {next && now ? <>
          <small>{state==='Schedule'?'Up next on Codeforces':state} · in {countdown(next.startTimeSeconds*1000-now.getTime())}</small>
          <a href={'https://codeforces.com/contest/'+next.id} target="_blank" rel="noreferrer">{next.name} ↗</a>
          <time>{new Date(next.startTimeSeconds*1000).toLocaleString(undefined,{weekday:'short',hour:'numeric',minute:'2-digit',timeZoneName:'short'})}</time>
          {upcoming.length>1 && <details><summary>More contests</summary>{upcoming.slice(1).map(e=><a key={e.id} href={'https://codeforces.com/contest/'+e.id} target="_blank" rel="noreferrer">{e.name} · {new Date(e.startTimeSeconds*1000).toLocaleString()}</a>)}</details>}
        </> : <div className={styles.line}><small>{state==='Schedule'?'No upcoming Codeforces rounds':state}</small><Link prefetch={false} href="/contests">DivineCode contests →</Link></div>}
      </div>
    </div>
  </aside>;
}
