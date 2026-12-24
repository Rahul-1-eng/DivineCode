/**
 * @file index.tsx
 * @author Rahul Kumar Sahoo
 * @description Page-level experience and view logic.
 */

import { CSSProperties, useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { motion } from 'framer-motion';
import { fetchApi, fetchApiWithRetry, guestDemosEnabled, phase0RecoveryEnabled } from '../../lib/api';
import ContextLoader, { ServerWakingBanner } from '../../components/ContextLoader';
import ContestCover from '../../components/ContestCover';
import PublicShare from '../../components/PublicShare';

const contestHistoryEnabled = process.env.NEXT_PUBLIC_CONTEST_HISTORY_ENABLED === 'true';

function getDynamicStatus(contest: any) {
  const start = new Date(contest.startTime).getTime();
  const end = start + (contest.durationMinutes * 60000);
  const now = Date.now();
  if (now > end) return 'ENDED';
  if (now >= start) return 'RUNNING';
  return 'SCHEDULED';
}

// Keep card identity stable across the periodic status refresh; otherwise
// lazy cover requests and loading state restart on every render.
const ContestCard = ({ contest }: { contest: any }) => (
    <motion.article whileHover={{scale:1.01,borderColor:'var(--accent-primary)'}} style={{...cardStyle,minWidth:0}}>
      <a href={`/contests/${encodeURIComponent(contest.id)}`} aria-label={`Open contest: ${contest.title}`} style={{display:'block',textDecoration:'none'}}>
      <ContestCover contest={contest}/>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ margin: 0, color: 'var(--text-main)', fontSize: 20 }}>{contest.title}</h3>
        <strong style={{fontSize:13,color:'var(--accent-primary)'}}>{contest.isRated ? (contest.communityRated?'Community rated':'Official rated') : 'Unrated'}</strong>
        {getDynamicStatus(contest) === 'RUNNING' && <span style={badgeLive}>🔴 Live</span>}
        {getDynamicStatus(contest) === 'SCHEDULED' && <span style={badgeScheduled}>⏳ Scheduled</span>}
        {getDynamicStatus(contest) === 'ENDED' && <span style={badgeEnded}>✅ Ended</span>}
      </div>
      {contest.difficultyEvidence?.state==='estimated' && <p title={contest.difficultyEvidence.source} style={{color:'var(--text-muted)',fontSize:13,margin:'0 0 10px'}}>Estimated difficulty ~{contest.difficultyEvidence.median} · {contest.difficultyEvidence.known}/{contest.difficultyEvidence.total} rated coding problems</p>}
      {contest.difficultyEvidence?.state==='insufficient' && <p style={{color:'var(--text-muted)',fontSize:13,margin:'0 0 10px'}}>Difficulty estimate needs more problem data</p>}
      <p style={{ color: 'var(--text-muted)', fontSize: 14, margin: '0 0 16px 0', minHeight: 40, lineHeight: 1.5 }}>
        {contest.description || 'No description provided.'}
      </p>
      <div style={{ display: 'flex', gap: 16, color: 'var(--text-main)', fontSize: 13, flexWrap: 'wrap' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>⏱️ {contest.durationMinutes} mins</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>👥 {contest.membersCount || 0} Players</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>📝 {contest.problemsCount || 0} Problems</span>
      </div>
    </a>
    <PublicShare item={contest}/>
    </motion.article>
  );

export default function ContestsList() {
  const { data: session, status } = useSession();
  const [contests, setContests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [serverWaking, setServerWaking] = useState(false);
  const [, setClockTick] = useState(0);

  const loadContests = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    setServerWaking(false);
    try {
      const request = phase0RecoveryEnabled() ? fetchApiWithRetry : fetchApi;
      const data = await request('/api/v2/contests', { requireAuth: !!session });
      if (Array.isArray(data)) {
        setContests(data);
      } else {
        setLoadError('The contest service returned an unexpected response. Retry, or explore the read-only sample contest.');
      }
    } catch (err) {
      console.error('Failed to load contests:', err);
      setLoadError('The contest service is unavailable right now. Retry, or explore the read-only sample contest.');
    } finally {
      setLoading(false);
      setServerWaking(false);
    }
  }, [session]);

  useEffect(() => {
    if (status === 'loading') return;

    let active = true;
    const wakingTimer = window.setTimeout(() => {
      if (active) setServerWaking(true);
    }, 3000);
    loadContests().finally(() => window.clearTimeout(wakingTimer));
    return () => {
      active = false;
      window.clearTimeout(wakingTimer);
    };
  }, [loadContests, status, loadAttempt]);

  // Re-evaluate Live/Scheduled/Ended badges every 30s so a contest flips to
  // "Live" the moment its start time passes — no refresh needed.
  useEffect(() => {
    const t = setInterval(() => setClockTick(n => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const running = contests.filter(c => getDynamicStatus(c) === 'RUNNING');
  const scheduled = contests.filter(c => getDynamicStatus(c) === 'SCHEDULED');
  const ended = contests.filter(c => getDynamicStatus(c) === 'ENDED');


  return (
    <main style={pageStyle}>
      <nav style={navStyle}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-main)', textDecoration: 'none', fontWeight: 900, fontSize: 'clamp(18px, 4vw, 24px)' }}>
          <img src="/divinecode.svg" alt="" style={{ width: 32, height: 32, objectFit: 'contain' }} />
          DivineCode Arena
        </a>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          {contestHistoryEnabled && session && <a href="/contests/history" style={primaryBtn}>My history</a>}
          <a href="/contests/create" style={primaryBtn}>+ Create Mashup</a>
          <div style={{ background: 'var(--bg-panel-solid)', padding: '8px 16px', borderRadius: 20, color: 'var(--text-main)', border: '1px solid var(--border-color)', fontSize: 14, fontWeight: 'bold' }}>
            {session?.user?.name || 'Guest'}
          </div>
        </div>
      </nav>

      <section style={{ maxWidth: 1120, margin: '0 auto' }}>
        <div style={{ padding: 'clamp(20px, 4vw, 40px) 0', borderBottom: '1px solid var(--border-color)', marginBottom: 40 }}>
          <h1 style={{ fontSize: 'clamp(32px, 6vw, 48px)', margin: '0 0 16px 0', color: 'var(--text-main)' }}>Verified Arena</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 'clamp(14px, 2.5vw, 18px)', maxWidth: 600, lineHeight: 1.6 }}>
            Compete in synchronized coding contests with live standings and reviewable similarity signals.
          </p>
          <ContestCover contest={{id:'verified-arena'}} arena/>
          <p style={{fontSize:13,color:'var(--text-muted)',margin:'12px 0 0'}}>Contest rating eligibility and problem difficulty are separate. Estimated difficulty never changes your earned rating.</p>
        </div>

        {phase0RecoveryEnabled() && <ServerWakingBanner visible={loading && serverWaking} onRetry={() => setLoadAttempt(attempt => attempt + 1)} />}
        {loadError && phase0RecoveryEnabled() && (
          <div role="alert" style={{ marginBottom: 20, padding: 18, borderRadius: 14, border: '1px solid rgba(248, 113, 113, 0.4)', background: 'rgba(248, 113, 113, 0.08)', color: 'var(--text-main)' }}>
            <p style={{ margin: '0 0 12px', color: 'var(--text-muted)' }}>{loadError}</p>
            <button type="button" onClick={() => setLoadAttempt(attempt => attempt + 1)} style={{ ...primaryBtn, border: 0, cursor: 'pointer' }}>Retry contests</button>
            {guestDemosEnabled() && <a href="/contests/demo" style={{ ...primaryBtn, marginLeft: 10 }}>View sample contest</a>}
          </div>
        )}
        {loading ? (
          <ContextLoader context="contest" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 40 }}>
            
            {running.length > 0 && (
              <div>
                <h2 style={{ color: 'var(--tone-danger, #f87171)', display: 'flex', alignItems: 'center', gap: 8 }}><span style={pulseDot} /> Live Now</h2>
                <div style={gridStyle}>
                  {running.map(c => <ContestCard key={c.id} contest={c} />)}
                </div>
              </div>
            )}

            {scheduled.length > 0 && (
              <div>
                <h2 style={{ color: 'var(--tone-gold, #fbbf24)', margin: '0 0 20px 0' }}>⏳ Upcoming Contests</h2>
                <div style={gridStyle}>
                  {scheduled.map(c => <ContestCard key={c.id} contest={c} />)}
                </div>
              </div>
            )}

            {ended.length > 0 && (
              <div>
                <h2 style={{ color: 'var(--text-muted)', margin: '0 0 20px 0' }}>📚 Past Contests & Practice</h2>
                <div style={gridStyle}>
                  {ended.map(c => <ContestCard key={c.id} contest={c} />)}
                </div>
              </div>
            )}

            {contests.length === 0 && !loadError && (
              <div style={{ textAlign: 'center', padding: '60px 20px', background: 'var(--bg-panel)', borderRadius: 24, border: '1px dashed var(--border-color)' }}>
                <h3 style={{ color: 'var(--text-main)', fontSize: 24, margin: '0 0 10px 0' }}>No Contests Found</h3>
                <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>There are currently no active or scheduled mashups in the arena.</p>
                <a href="/contests/create" style={primaryBtn}>Create the first one</a>
                {guestDemosEnabled() && <a href="/contests/demo" style={{ ...primaryBtn, marginLeft: 10 }}>Try the sample contest</a>}
              </div>
            )}

          </div>
        )}
      </section>

      {/* Global Footer appended to match the rest of the application */}
      <footer style={{ background: 'var(--bg-panel)', borderTop: '1px solid var(--border-color)', padding: 'clamp(24px, 5vw, 60px) clamp(12px, 3vw, 20px)', marginTop: '60px', backdropFilter: 'blur(10px)', position: 'relative', zIndex: 10, borderRadius: '24px 24px 0 0' }}>
        <div style={{ maxWidth: 1180, margin: '0 auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'clamp(24px, 4vw, 40px)' }}>
          <div>
            <h3 style={{ color: 'var(--text-main)', fontSize: 'clamp(14px, 2.5vw, 18px)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
              <img src="/divinecode.svg" alt="" style={{ width: 28, height: 28, objectFit: 'contain' }} /> 
              DivineCode
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: 'clamp(12px, 2vw, 13px)', lineHeight: 1.6 }}>The ultimate OS for competitive programmers.</p>
          </div>

          <div>
            <h4 style={{ color: 'var(--text-main)', marginBottom: 12, fontSize: 'clamp(12px, 2vw, 14px)' }}>Features</h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[['Mashup Arena', '/contests'], ['1v1 Duels', '/duel'], ['AI Workspace', '/practice'], ['Interview Prep', '/interview']].map(([label, href]) => (
                <li key={href}><a href={href} style={{ color: 'var(--text-muted)', textDecoration: 'none', transition: '0.2s', fontSize: 'clamp(11px, 2vw, 12px)' }}>{label}</a></li>
              ))}
            </ul>
          </div>

          <div>
            <h4 style={{ color: 'var(--text-main)', marginBottom: 12, fontSize: 'clamp(12px, 2vw, 14px)' }}>Resources</h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[
                ['GitHub Repository', 'https://github.com/Rahul-1-eng/DivineCode'], 
                ['Architecture Docs', 'https://github.com/Rahul-1-eng/DivineCode/blob/main/README.md'], 
                ['Deployment Guide', 'https://github.com/Rahul-1-eng/DivineCode/blob/main/DEPLOYMENT.md']
              ].map(([label, href]) => (
                <li key={label}>
                  <a href={href} target="_blank" rel="noreferrer" style={{ color: 'var(--text-muted)', textDecoration: 'none', transition: '0.2s', fontSize: 'clamp(11px, 2vw, 12px)' }}>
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
    </main>
  );
}

// Styles
const pageStyle: CSSProperties = { minHeight: '100vh', padding: 'clamp(16px, 4vw, 32px)', fontFamily: 'Inter, sans-serif', color: 'var(--text-main)', background: 'var(--bg-main)', boxSizing: 'border-box' };
const navStyle: CSSProperties = { maxWidth: 1120, margin: '0 auto 40px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 };
const gridStyle: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%,320px), 1fr))', gap: 20 };
const cardStyle: CSSProperties = { background: 'var(--bg-card)', border: '1px solid var(--border-color)', padding: 24, borderRadius: 20, cursor: 'pointer', transition: 'border-color 0.2s', boxShadow: 'var(--light-shadow, 0 10px 30px rgba(0,0,0,0.05))' };
const primaryBtn: CSSProperties = { background: 'var(--accent-primary)', color: 'var(--on-accent, #000)', padding: '10px 20px', borderRadius: 999, fontWeight: 'bold', textDecoration: 'none', display: 'inline-block', fontSize: 14 };

const badgeLive: CSSProperties = { background: 'rgba(248, 113, 113, 0.1)', color: 'var(--tone-danger, #f87171)', padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(248, 113, 113, 0.4)', fontSize: 12, fontWeight: 'bold' };
const badgeScheduled: CSSProperties = { background: 'rgba(251, 191, 36, 0.1)', color: 'var(--tone-gold, #fbbf24)', padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(251, 191, 36, 0.4)', fontSize: 12, fontWeight: 'bold' };
const badgeEnded: CSSProperties = { background: 'var(--bg-panel-solid)', color: 'var(--text-muted)', padding: '4px 10px', borderRadius: 8, border: '1px solid var(--border-color)', fontSize: 12, fontWeight: 'bold' };

const pulseDot: CSSProperties = { display: 'inline-block', width: 10, height: 10, background: '#f87171', borderRadius: '50%', boxShadow: '0 0 10px #f87171' };