import Explore,{Shortcuts,useShortcuts} from '../components/Explore';
import Link from 'next/link';
/**
 * @file index.tsx
 * @author Rahul Kumar Sahoo
 * @description Page-level experience and view logic.
 */

import { useCallback, useEffect, useState, useRef } from 'react';
import { useSession } from 'next-auth/react';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import Icon from '../components/Icon';
import AppearanceSettings from '../components/AppearanceSettings';
import NotificationBell from '../components/NotificationBell';
import Today from '../components/Today';
import MotivationPreview from '../components/MotivationPreview';
import ProgressPath from '../components/ProgressPath';
import { fetchApi } from '../lib/api';
import { getLiveContestSummaries, LiveContestSummary } from '../lib/homeContests';

const AnimatedBackground = dynamic(() => import('../components/AnimatedBackground'), { ssr: false });
const ActivityHeatmap = dynamic(() => import('../components/ActivityHeatmap'), { ssr: false });



const SupportChat=dynamic(()=>import('../components/SupportChat'),{ssr:false});

const DAILY_QUOTES = [
  "Revisit a problem you solved this week. Can you explain why your solution works?",
  "Try a small example by hand before you start coding.",
  "When a test fails, find the smallest input that still breaks your solution.",
  "Before you submit, check what happens with an empty input or a single element.",
  "Pick a problem from your last contest and try it again without the editorial.",
  "Explain your solution aloud. Which step would an interviewer ask about?",
  "Solve one problem two ways and compare the running times."
];

type Activity = {date:string;count:number};
const levelFor = (count:number) => count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 5 ? 3 : 4;
const transformSubmissionsToHeatmap = (submissions: any[]): any[] => {
  if (!submissions || submissions.length === 0) {
    return [];
  }

  const submissionsByDate: { [date: string]: number } = {};

  submissions.forEach((submission: any) => {
    if (submission.createdAt) {
      const dateStr = new Date(submission.createdAt).toISOString().split('T')[0];
      submissionsByDate[dateStr] = (submissionsByDate[dateStr] || 0) + 1;
    }
  });

  const heatmapData = Object.entries(submissionsByDate).map(([date, count]) => ({
    date,
    count,
    level: levelFor(count)
  }));

  return heatmapData;
};

export default function Home() {
  
  const { data: session, status } = useSession();
  const account = session?.user?.email;
  const [loaded, setProfile] = useState<{owner:string;username:string;coins:number;rating:number}|null>(null);
  const profile = account && loaded?.owner===account ? loaded : null;
  const [refresh, retry] = useState(0);
  const [rankingState,setRankingState] = useState('Loading leaderboard…');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [heatmapData, setHeatmapData] = useState<any[]>([]);
  const [heatmapLoading, setHeatmapLoading] = useState(false);
  const [topUsers, setTopUsers] = useState<any[]>([]);
  const [liveContests, setLiveContests] = useState<LiveContestSummary[]>([]);

  const shortcuts=useShortcuts();
  const [chatVisible,showChat]=useState(false);
  const [startedChat,startChat]=useState(false);
  const launcher=useRef<HTMLButtonElement>(null);
  const overflow=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!overflow.current?.contains(event.target)&&overflow.current)overflow.current.open=false;};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&overflow.current?.open){overflow.current.open=false;overflow.current.querySelector('summary')?.focus();}};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
  },[]);
  const closeChat=useCallback(()=>{
    showChat(false);
    requestAnimationFrame(()=>launcher.current?.focus({preventScroll:true}));
  },[]);
  const [liveEvents, setLiveEvents] = useState<string[]>([]);

  const navLinks = [
    ['AI Recruiter', '/recruiter'], // <-- Added the new premium tab
    ['Practice Hub', '/practice'], 
    ['Duel Arena', '/duel'], 
    ['Contests', '/contests'], 
    ['Community', '/community']
  ];

  const [quoteOfTheDay, setQuote] = useState(DAILY_QUOTES[0]);
  useEffect(() => {
    const controller = new AbortController();
    const rotate = () => setQuote(DAILY_QUOTES[new Date().getDay()]);
    rotate();
    const dayClock = setInterval(rotate,60000);
    if (process.env.NEXT_PUBLIC_HOME_LIVE_CONTESTS_ENABLED === 'true') {
      fetchApi('/api/v2/contests', { requireAuth:false,signal:controller.signal })
        .then((data) => {
          if (!controller.signal.aborted) setLiveContests(getLiveContestSummaries(data));
        })
        .catch(() => {});
    }

    return () => {
      controller.abort();
      clearInterval(dayClock);
    };
  }, []);

  const receiveTicker = useCallback((event:string)=>{
    if(typeof event==='string')setLiveEvents(prev=>[event,...prev].slice(0,10));
  },[]);

  useEffect(() => {
    setProfile(null);
    setProfileError(null);
    setHeatmapData([]);
    setTopUsers([]);
    if (!account) return;
    const controller = new AbortController();
    const {signal} = controller;
    setRankingState('Loading leaderboard…');
    fetchApi('/api/v2/leaderboard/global',{requireAuth:false,signal})
      .then(data=>{
        if(signal.aborted)return;
        if(!Array.isArray(data))throw Error();
        setTopUsers(data.slice(0,5));
        setRankingState('No rankings yet.');
      })
      .catch(()=>{if(!signal.aborted)setRankingState('Rankings are temporarily unavailable.');});

    setHeatmapLoading(true);
    fetchApi('/api/v2/profile/me?view=home',{signal})
      .then(data=>{
        if(signal.aborted)return;
        if(!data || Array.isArray(data))throw Error();
        // Older APIs return the complete profile during rolling deployments.
        const days=Array.isArray(data.activity)
          ? data.activity.map((day:Activity)=>({...day,level:levelFor(day.count)}))
          : transformSubmissionsToHeatmap(data.submissions);
        setHeatmapData(days);
        setProfile({owner:account,username:data.username,coins:data.coins,rating:data.rating});
      })
      .catch(()=>{if(!signal.aborted)setProfileError('Could not load your activity.');})
      .finally(()=>{if(!signal.aborted)setHeatmapLoading(false);});
    return ()=>controller.abort();
  },[account,refresh]);

  return (
    <>
      <Head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'WebSite',
              name: 'DivineCode',
              alternateName: 'DivineCode Pro',
              url: 'https://divine-code-web.vercel.app/',
              description: 'Competitive programming practice, live coding contests, coding duels, and AI technical interviews.',
            }),
          }}
        />
      </Head>
      <AnimatedBackground />

      <style dangerouslySetInnerHTML={{__html:`
        .glass-panel {
          background: var(--bg-panel) !important;
          backdrop-filter: blur(16px) saturate(180%) !important;
          -webkit-backdrop-filter: blur(16px) saturate(180%) !important;
          border: 1px solid var(--border-color) !important;
        }
        .dc-home-nav {position:relative;z-index:20}
        @media (min-width: 1024px) {
          .nav-items {flex:1;justify-content:flex-end!important}
          .nav-link {background:transparent!important;border-color:transparent!important}
          .nav-link:hover {color:var(--accent-primary)!important;background:var(--button-ghost-bg)!important}
        }
        .dc-headline span{color:var(--accent-primary)}
        .dc-daily-arena{display:flex;align-items:center;gap:11px;min-height:64px;padding:12px;margin:14px 0 0;color:var(--text-main);background:var(--bg-card);border:1px solid var(--dc-edge,var(--border-color));border-radius:13px;text-decoration:none;box-sizing:border-box;min-width:0}
        .dc-daily-arena:hover{border-color:var(--accent-primary)}
        .dc-daily-arena>span:nth-child(2){flex:1;min-width:0}
        .dc-daily-arena strong,.dc-daily-arena small{display:block;overflow-wrap:anywhere}
        .dc-daily-arena strong{color:var(--accent-primary);font-size:14px}
        .dc-daily-arena small{font-size:12px;color:var(--text-muted);line-height:1.45;margin-top:3px}
        .dc-daily-badge{flex-shrink:0;width:35px;height:35px;border-radius:10px;display:grid;place-items:center;color:var(--accent-primary);border:1px solid var(--border-color)}
        .dc-home-hero.glass-panel{position:relative;overflow:hidden;background:var(--bg-panel-solid)!important;box-shadow:var(--dc-lift)!important;border-color:var(--dc-edge)!important;backdrop-filter:none!important}
        .dc-home-hero:before{content:"";height:3px;position:absolute;top:0;left:0;right:0;background:var(--dc-line)}
        .dc-home-hero .hero-container{position:relative}
        .dc-home-hero .hero-left{min-width:0}
        .dc-home-side{display:grid;align-content:start;min-width:0;gap:0}
        .dc-home-hero .dc-headline{line-height:1.025!important}
        .dc-brand-kicker{display:inline-flex;gap:8px;align-items:center}
        .dc-brand-kicker:before{content:"";height:8px;width:8px;background:var(--accent-primary);transform:rotate(45deg);border-radius:2px}
        .dc-home-nav .dc-login{box-shadow:0 8px 24px color-mix(in srgb,var(--accent-primary) 12%,transparent)}
        .dc-home-nav .nav-link:focus-visible{color:var(--accent-primary)!important}
        .button-group a:first-child{box-shadow:0 8px 24px color-mix(in srgb,var(--accent-primary) 12%,transparent)}
        .dc-home-hero .dc-note{margin-top:18px}
        @media(max-width:480px){.dc-home-hero{padding:20px!important;border-radius:25px!important}}

        .dc-intro{color:var(--text-muted);font-size:clamp(16px,1.4vw,19px);line-height:1.6;max-width:42ch;margin:0 0 24px}

        .nav-items:has(.dc-account) .appearance-label{display:none}
        .nav-items .dc-account .dc-login{max-width:136px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;box-sizing:border-box}

        .dc-search{border:0;background:none;color:var(--text-main);display:grid;place-items:center;width:40px;height:40px;cursor:pointer;border-radius:12px}
        .dc-search:hover{background:var(--table-hover)}
        .dc-overflow{position:relative}
        .dc-overflow summary{display:flex;align-items:center;gap:6px;list-style:none;cursor:pointer;color:var(--text-main);min-height:44px;border:1px solid var(--border-color);border-radius:11px;padding:8px 10px;font-size:13px;font-weight:650;background:var(--bg-panel-solid)}
        .dc-overflow summary::-webkit-details-marker{display:none}
        .dc-overflow summary:hover,.dc-overflow[open] summary{border-color:var(--accent-primary)}
        .dc-overflow ul{list-style:none;margin:0;position:absolute;right:0;top:calc(100% + 8px);width:min(270px,calc(100vw - 24px));background:var(--bg-panel-solid);border:1px solid var(--dc-edge);border-radius:15px;padding:8px;box-shadow:var(--dc-lift);z-index:150}
        .dc-overflow li a{display:flex;min-height:44px;align-items:center;color:var(--text-main);text-decoration:none;font-size:14px;padding:10px;border-radius:9px}
        .dc-overflow li a:hover,.dc-overflow li a:focus-visible{background:var(--table-hover);color:var(--accent-primary)}
        .dc-overflow li:last-child{border-top:1px solid var(--border-color);margin-top:5px;padding-top:5px}
        .dc-rank{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;min-height:44px;background:var(--bg-card);border-radius:12px;border:1px solid var(--border-color);text-decoration:none;color:var(--text-main)}
        a.dc-rank:hover,a.dc-rank:focus-visible{background:var(--table-hover);border-color:var(--accent-primary)}
        @media(max-width:720px){.dc-overflow summary span{display:none}.dc-overflow summary{padding:7px!important;min-width:36px;justify-content:center}.dc-overflow ul{position:fixed;right:12px;top:78px}}
        @media(min-width:1251px){.dc-overflow summary{background:transparent;border-color:transparent}.dc-overflow summary span{display:none}}

        .dc-note{font-size:14px;line-height:1.6;color:var(--text-muted);margin:26px 0 0;padding:0 0 0 14px;border-left:2px solid var(--border-color)}
        .dc-note strong{display:block;color:var(--text-main)}
        .button-group{display:flex;gap:10px;flex-wrap:wrap}
        .button-group a{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:12px 16px;font-size:14px;font-weight:700;color:var(--text-main)!important;background:var(--bg-panel-solid);border:1px solid var(--border-color);text-decoration:none;border-radius:12px;transition:transform .18s,border-color .18s}
        .button-group a:first-child,.dc-home-nav .dc-login{background:var(--accent-primary);color:var(--on-accent,#062433)!important;border-color:transparent}
        .dc-login{padding:11px 16px;border-radius:11px;font-weight:700;font-size:14px;text-decoration:none}
        .button-group a:hover{border-color:var(--accent-primary)}
        @media(prefers-reduced-motion:no-preference){.button-group a:hover{transform:translateY(-2px)}}
        @media(max-width:1250px){.dc-home-nav .nav-items .nav-link{display:none}.dc-home-nav .nav-items{justify-content:flex-end!important}}
        @media(max-width:855px){.dc-home-nav{gap:6px!important}.dc-home-nav .nav-items{flex:1;gap:4px!important}.dc-home-nav .dc-account{justify-content:flex-end!important;gap:4px!important}.dc-login{padding:11px 12px;font-size:13px}}
        @media(max-width:720px){.dc-note{display:none}.dc-home-nav .dc-account{width:100%;margin:4px 0 0!important}.dc-home-nav{align-items:flex-start!important}.dc-home-nav .nav-items{flex:1 1 148px}.dc-home-nav .nav-items summary{padding:9px!important}}
        @media(max-width:720px){
          .dc-home-nav{display:grid!important;grid-template-columns:minmax(0,1fr) repeat(4,auto);align-items:center!important}
          .dc-home-nav .nav-items{display:contents!important}
          .dc-home-nav .dc-account{grid-column:1/-1;justify-content:space-between!important}
          .dc-home-nav .dc-account .dc-login{margin-left:auto;max-width:42vw}.dc-home-nav .nav-items>.dc-login,.dc-home-nav .nav-items>.skeleton-pulse{grid-column:1/-1;justify-self:end}
          .dc-home-nav .nav-link{display:none!important}
        }
        @media(max-width:380px){.dc-account a,.dc-account span{padding:8px!important}.dc-home-nav .dc-search{width:32px}.dc-home-nav{gap:2px!important}}
        
        .footer-link:hover { color: var(--accent-primary) !important; }
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: .4; } } 
        .skeleton-pulse { animation: pulse 1.5s cubic-bezier(0.4, 0, 0.6, 1) infinite; }
        
        .hero-container { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:clamp(24px,4vw,54px);align-items:start; }
        .button-group a { box-sizing:border-box; }
        .nav-items details[open] { z-index:150 !important; }
        @media (max-width: 900px) { .hero-container {grid-template-columns:minmax(0,1fr)} }
        @media (max-width: 768px) {
          .nav-items { gap: 8px !important; }
          .nav-link { display: none; }

          .hero-container { flex-direction: column !important; gap: 24px !important; }
          .hero-left { width: 100% !important; }
          .hero-right { width: 100% !important; }
          .button-group { flex-direction: column !important; width: 100% !important; }
          .button-group a { width: 100% !important; text-align: center !important; }
        }

        @media (max-width: 768px) {
          .nav-items details[open] div { position:fixed!important;top:90px!important;right:16px!important; }
  
        }
        @media (max-width: 480px) {
          main { padding: 16px 12px 80px !important; overflow-x: clip; }
          .nav-link { padding: 6px 8px !important; font-size: 11px !important; }
          .button-group a { padding: 10px 16px !important; font-size: 13px !important; }
          .feature-card { padding: 20px !important; }
        }
      `}}/>

      <main style={{ minHeight: '100vh', padding: 'clamp(16px, 4vw, 32px)', fontFamily: 'Inter, Arial, sans-serif', color: 'var(--text-main)', background: 'transparent', position: 'relative', zIndex: 1 }}>
        
        <nav className="dc-home-nav" style={{ maxWidth: 1200, margin: '0 auto 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          
          {/* The branded logo is included in the hero section. */}
          <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-main)', textDecoration: 'none', fontWeight: 900, fontSize: 'clamp(16px, 4vw, 24px)', letterSpacing: '-0.03em', flexShrink: 0 }}>
            <img 
              src="/divinecode.svg" 
              alt="" 
              style={{ 
                width: 'clamp(32px, 8vw, 44px)', 
                height: 'clamp(32px, 8vw, 44px)', 
                objectFit: 'contain',
                filter: 'drop-shadow(0 3px 5px #1375a522)' 
              }} 
            />
            <span>DivineCode</span>
          </Link>
          
          <div className="nav-items" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center' }}>
            {navLinks.map(([item, href]) => (
              <Link key={item} href={href} prefetch={false} className="nav-link" style={{ color: 'var(--text-muted)', textDecoration: 'none', padding: '8px 9px', borderRadius: 999, transition: '0.2s', fontSize: 'clamp(11px, 2vw, 14px)', fontWeight: 500, background: 'var(--button-ghost-bg)', border: '1px solid var(--button-ghost-border)' }} onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--accent-primary)'} onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--button-ghost-border)'}>{item}</Link>
            ))}

            <details ref={overflow} className="dc-overflow">
              <summary aria-label="Browse navigation"><Icon name="network" size={19}/><span>Explore</span></summary>
              <ul>{[['Daily practice','/training'],...navLinks,['All tools','#explore-title']].map(([label,href])=><li key={href}>
                <Link href={href} prefetch={false} onClick={()=>{if(overflow.current)overflow.current.open=false;}}>{label}</Link>
              </li>)}</ul>
            </details>
            <button aria-label="Find a page" title="Find a page (Ctrl K)" className="dc-search" onClick={()=>window.dispatchEvent(new Event('divinecode:search'))}><Icon name="search" size={20}/></button>
            <NotificationBell key={account||'public'} onTicker={receiveTicker}/>

            <AppearanceSettings inline />

            {status === 'loading' ? (
              <div className="skeleton-pulse" style={{ width: 120, height: 36, borderRadius: 999, background: 'var(--button-ghost-bg)' }} />
            ) : session ? (
              <div className="dc-account" style={{ display: 'flex', gap: 8, alignItems: 'center', marginLeft: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                {profile ? (
                  <>
                    <span style={{ padding: '6px 12px', borderRadius: 999, background: 'rgba(251,191,36,.1)', color: 'var(--tone-gold, #fbbf24)', fontWeight: 700, fontSize: 'clamp(10px, 2vw, 12px)', border: '1px solid rgba(251,191,36,0.2)' }}><Icon name="trophy" size={16}/> {profile.rating ?? '—'}</span>
                    <a href="/coins" title="Open the coin wallet — buy coins, redeem coupons" style={{ padding: '6px 12px', borderRadius: 999, background: 'var(--accent-glow)', color: 'var(--accent-primary)', fontWeight: 700, fontSize: 'clamp(10px, 2vw, 12px)', border: '1px solid var(--accent-glow)', textDecoration: 'none', cursor: 'pointer' }}><Icon name="wallet" size={16}/> {profile.coins || 0} +</a>
                  </>
                ) : profileError ? (
                  <span style={{ fontSize: '11px', color: 'var(--tone-danger, #ef4444)', padding: '6px 12px' }}>Activity unavailable</span>
                ) : (
                  <div className="skeleton-pulse" style={{ width: 100, height: 32, borderRadius: 999, background: 'var(--button-ghost-bg)' }} />
                )}
                <Link href="/profile" prefetch={false} className="dc-login">{profile?.username?.startsWith('guest_')?'Guest profile':profile?.username || session.user?.name?.split(' ')[0] || 'Dashboard'}</Link>
              </div>
            ) : (
              <Link href="/signin" prefetch={false} className="dc-login">Sign in</Link>
            )}
          </div>
        </nav>
        <Shortcuts pins={shortcuts.pins}/>

        {liveEvents.length>0 && <details style={{maxWidth:1200,margin:'0 auto 16px',fontSize:14}}>
          <summary style={{cursor:'pointer'}}>Arena updates · {liveEvents[0]}</summary>
          {liveEvents.slice(1).map((event,i)=><p key={i}>{event}</p>)}
        </details>}
        {liveContests.length > 0 && (
          <section aria-label="Contests live now" style={{ maxWidth: 1200, margin: '0 auto 24px', padding: '16px 20px', borderRadius: 16, border: '1px solid rgba(248,113,113,.35)', background: 'var(--bg-panel)', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <strong style={{ color: 'var(--tone-danger, #f87171)', whiteSpace: 'nowrap' }}>Live now</strong>
            {liveContests.map((contest) => (
              <a key={contest.id} href={`/contests/${encodeURIComponent(contest.id)}`} style={{ color: 'var(--text-main)', textDecoration: 'underline', textUnderlineOffset: 3 }}>
                {contest.title}
              </a>
            ))}
          </section>
        )}

        <section style={{ maxWidth: 1200, margin: '0 auto' }}>
          <div className="glass-panel dc-home-hero" style={{ padding: 'clamp(20px, 5vw, 48px)', borderRadius: 32, boxShadow: 'var(--light-shadow, 0 40px 120px rgba(0,0,0,0.1))' }}>
            
            <div className="hero-container">
              <div className="hero-left" style={{ flex: '1 1 100%', minWidth: 0 }}>
                <p className="dc-brand-kicker" style={{ color: 'var(--accent-primary)', fontWeight: 800, letterSpacing: '.15em', textTransform: 'uppercase', fontSize: 'clamp(10px, 2.5vw, 12px)', marginBottom: 16 }}>DivineCode Arena</p>
                <h1 className="dc-headline" style={{ fontSize: 'clamp(30px, 4.5vw, 60px)', lineHeight: 1, fontWeight: 900, letterSpacing: '-0.05em', margin: '0 0 20px', color: 'var(--text-main)' }}>Train today.<br /><span>Compete together.</span></h1>
                
                <p className="dc-intro">Build a daily problem set, race a friend in a duel, or rehearse your next interview.</p>
                <div className="button-group">
                  <Link prefetch={false} href="/training"><Icon name="code"/> Start daily practice</Link>
                  <Link prefetch={false} href="/recruiter"><Icon name="mic"/> Try a mock interview</Link>
                  <Link prefetch={false} href="/contests/create"><Icon name="add"/> Create a contest</Link>
                </div>
                <ProgressPath member={!!session}/>
                <Link href="/training#learning-compass" prefetch={false} className="dc-daily-arena">
                  <span className="dc-daily-badge"><Icon name="code" size={19}/></span>
                  <span><strong>Learning Compass · Your next step</strong><small>Pick a goal, track topic milestones and build a practice set based on your progress.</small></span>
                  <span aria-hidden="true">→</span>
                </Link>
                <Link href="/daily-arena" prefetch={false} className="dc-daily-arena">
                  <span className="dc-daily-badge"><Icon name="code" size={19}/></span>
                  <span><strong>Daily Arena · One challenge today</strong><small>One free algorithm puzzle. Build a streak, challenge a friend.</small></span>
                  <span aria-hidden="true">→</span>
                </Link>
                <p className="dc-note"><strong>Practice note</strong> {quoteOfTheDay}</p>
              </div>

              <div className="dc-home-side"><Today /><MotivationPreview /></div>
            </div>
            <div style={{marginTop:session ? 28 : 0}}>
              <div className="hero-right">
                {session && profile ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <ActivityHeatmap data={heatmapData} loading={heatmapLoading} />
                    
                    <div style={{ background: 'var(--bg-panel)', borderRadius: 24, padding: 'clamp(16px, 3vw, 24px)', border: '1px solid var(--border-color)', position: 'relative', overflow: 'hidden', width: '100%' }}>
                      <h3 style={{ margin: '0 0 16px', color: 'var(--text-main)', fontSize: 'clamp(13px, 2vw, 16px)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ color: 'var(--tone-gold, #fbbf24)' }}>★</span> Global leaderboard
                      </h3>
                      
                      {topUsers.length === 0 ? (
                        <p style={{ color: 'var(--text-muted)', fontSize: 'clamp(12px, 2vw, 14px)' }}>{rankingState}</p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          {topUsers.map((u, i) => {
                            const hasUsername = Boolean(u.username && !u.username.startsWith('user_'));

                            const row=(
                                <>
                                  <div style={{ display:'flex',alignItems:'center',gap:10,minWidth:0 }}>
                                    <strong style={{color:i===0?'var(--tone-gold,#fbbf24)':i===2?'var(--dc-bronze)':'var(--text-muted)',fontSize:'clamp(11px,2vw,13px)'}}>#{i+1}</strong>
                                    <span style={{color:'var(--text-main)',fontWeight:600,fontSize:'clamp(11px,2vw,13px)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{hasUsername?u.username:u.name}</span>
                                  </div>
                                  <span style={{color:'var(--accent-primary)',fontWeight:800,fontSize:'clamp(11px,2vw,13px)',flexShrink:0}}>{u.rating ?? '—'}</span>
                                </>
                            );
                            const key=u.id||u.username||'rank-'+i;
                            return hasUsername
                              ? <Link className="dc-rank" key={key} prefetch={false} href={'/u/'+encodeURIComponent(u.username)}>{row}</Link>
                              : <div className="dc-rank" key={key}>{row}</div>;
                          })}
                        </div>
                      )}
                      
                      <div style={{ marginTop: 16, textAlign: 'center' }}>
                        <a href="/leaderboard" style={{ color: 'var(--text-muted)', fontSize: 'clamp(11px, 2vw, 12px)', textDecoration: 'none', fontWeight: 'bold' }}>View Full Leaderboard →</a>
                      </div>
                    </div>
                  </div>
                ) : session ? (
                  <div style={{ background: 'var(--bg-panel)', borderRadius: 24, padding: 'clamp(20px, 4vw, 32px)', border: '1px solid var(--border-color)', textAlign: 'center' }}>
                    {profileError ? (
                      <p style={{ color: 'var(--tone-danger, #ef4444)', fontSize: 'clamp(12px, 2vw, 14px)', margin: 0 }}>{profileError} <button onClick={()=>retry(n=>n+1)} style={{cursor:'pointer',color:'var(--accent-primary)',border:0,background:'none'}}>Try again</button></p>
                    ) : (
                      <p style={{ color: 'var(--text-muted)', fontSize: 'clamp(12px, 2vw, 14px)', margin: 0 }}>Loading your activity…</p>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        <section aria-label="Engineering Studio" style={{maxWidth:1200,margin:'24px auto 0'}}>
          <Link href="/studio" prefetch={false} className="dc-daily-arena">
            <span className="dc-daily-badge"><Icon name="code" size={19}/></span><span><strong>Engineering Studio · Watch, explore, explain</strong><small>Free narrated mini-lessons on system design and AI. Interactive walkthroughs, captions and career guidance.</small></span><span aria-hidden="true">→</span>
          </Link>
        </section>
        <Explore {...shortcuts}/>
      </main>

      <div style={{position:'fixed',bottom:'clamp(12px,3vw,28px)',right:'clamp(12px,3vw,28px)',zIndex:50}}>
        {startedChat&&<SupportChat key={account||'public'} open={chatVisible} close={closeChat}/>}
        {!chatVisible&&<button aria-label="Open support chat" title="Ask about DivineCode" ref={launcher}
          onClick={()=>{startChat(true);showChat(true);}}
          style={{width:52,height:52,display:'grid',placeItems:'center',background:'var(--accent-primary)',color:'var(--on-accent,#062433)',cursor:'pointer',border:'2px solid var(--bg-panel-solid)',borderRadius:18,boxShadow:'0 8px 24px #0002'}}>
          <Icon name="chat" size={25}/>
        </button>}
      </div>
     <footer style={{ background: 'var(--bg-panel)', borderTop: '1px solid var(--border-color)', padding: 'clamp(24px, 5vw, 60px) clamp(12px, 3vw, 20px)', marginTop: '40px', backdropFilter: 'blur(10px)', position: 'relative', zIndex: 10 }}>
        <div style={{ maxWidth: 1180, margin: '0 auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'clamp(24px, 4vw, 40px)' }}>
          <div>
            <h3 style={{ color: 'var(--text-main)', fontSize: 'clamp(14px, 2.5vw, 18px)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
              <img src="/divinecode.svg" alt="" style={{ width: 28, height: 28, objectFit: 'contain' }} /> 
              DivineCode
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: 'clamp(12px, 2vw, 13px)', lineHeight: 1.6 }}>Practice, compete and prepare for technical interviews.</p>
          </div>

          <div>
            <h4 style={{ color: 'var(--text-main)', marginBottom: 12, fontSize: 'clamp(12px, 2vw, 14px)' }}>Features</h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[['Mashup Arena', '/contests'], ['1v1 Duels', '/duel'], ['AI Workspace', '/practice'], ['Interview Prep', '/interview']].map(([label, href]) => (
                <li key={href}><a href={href} className="footer-link" style={{ color: 'var(--text-muted)', textDecoration: 'none', transition: '0.2s', fontSize: 'clamp(11px, 2vw, 12px)' }}>{label}</a></li>
              ))}
            </ul>
          </div>

          <div>
            <h4 style={{ color: 'var(--text-main)', marginBottom: 12, fontSize: 'clamp(12px, 2vw, 14px)' }}>Resources</h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[
                ['Connection check', '/status'],
                ['GitHub Repository', 'https://github.com/Rahul-1-eng/DivineCode'], 
                ['Architecture Docs', 'https://github.com/Rahul-1-eng/DivineCode/blob/main/README.md'], 
                ['Deployment Guide', 'https://github.com/Rahul-1-eng/DivineCode/blob/main/DEPLOYMENT.md']
              ].map(([label, href]) => (
                <li key={label}>
                  <a href={href} target="_blank" rel="noreferrer" className="footer-link" style={{ color: 'var(--text-muted)', textDecoration: 'none', transition: '0.2s', fontSize: 'clamp(11px, 2vw, 12px)' }}>
                    {label} ↗
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div style={{ maxWidth: 1180, margin: '24px auto 0', paddingTop: 16, borderTop: '1px solid var(--border-color)', textAlign: 'center', color: 'var(--text-muted)', fontSize: 'clamp(10px, 2vw, 12px)' }}>
          &copy; {new Date().getFullYear()} DivineCode. All rights reserved.
        </div>
      </footer>
    </>
  );
}