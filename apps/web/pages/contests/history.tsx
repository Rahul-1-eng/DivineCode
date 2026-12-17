import { useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { fetchApi } from '../../lib/api';

const contestHistoryEnabled = process.env.NEXT_PUBLIC_CONTEST_HISTORY_ENABLED === 'true';
const contestRanklistEnabled = process.env.NEXT_PUBLIC_CONTEST_RANKLIST_ENABLED === 'true';

type ContestHistoryItem = {
  id: string;
  title: string;
  startTime: string;
  durationMinutes: number;
  type: string;
  isRated: boolean;
  rank: number | null;
  score: number;
  solved: number;
  ratingBefore: number | null;
  ratingAfter: number | null;
  contestGlickoRatingBefore: number | null;
  contestGlickoRatingAfter: number | null;
};

export default function ContestHistoryPage() {
  const { status } = useSession();
  const [items, setItems] = useState<ContestHistoryItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  const loadPage = useCallback(async (cursor?: string) => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ limit: '20' });
      if (cursor) query.set('cursor', cursor);
      const result = await fetchApi(`/api/v2/contests/history?${query.toString()}`);
      if (!Array.isArray(result.items)) throw new Error('Contest history response was invalid.');
      setItems((previous) => cursor ? [...previous, ...result.items] : result.items);
      setNextCursor(typeof result.nextCursor === 'string' ? result.nextCursor : null);
    } catch (loadError: any) {
      setError(loadError.message || 'Could not load your contest history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (status === 'authenticated' && contestHistoryEnabled) void loadPage();
  }, [status, retry, loadPage]);

  if (!contestHistoryEnabled) {
    return (
      <main style={pageStyle}>
        <h1>Contest history is unavailable</h1>
        <a href="/contests">Return to contests</a>
      </main>
    );
  }

  return (
    <main style={pageStyle}>
      <nav style={navStyle}>
        <a href="/contests" style={linkStyle}>← Contest arena</a>
        <a href="/" style={linkStyle}>DivineCode</a>
      </nav>
      <header style={{ margin: '36px 0 24px' }}>
        <p style={{ color: 'var(--tone-violet, #818cf8)', fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase' }}>Your competition record</p>
        <h1 style={{ fontSize: 'clamp(32px, 6vw, 48px)', margin: '8px 0' }}>Contest history</h1>
        <p style={{ color: 'var(--tone-label, #94a3b8)', lineHeight: 1.6 }}>Official finishes, standings, and rating snapshots from completed contests.</p>
      </header>

      {status === 'loading' && <p role="status">Checking your sign-in…</p>}
      {status === 'unauthenticated' && (
        <section style={panelStyle}>
          <p>Sign in to see your personal contest history.</p>
          <a href="/signin" style={buttonStyle}>Sign in</a>
        </section>
      )}
      {error && (
        <section role="alert" style={{ ...panelStyle, borderColor: 'rgba(248,113,113,.5)' }}>
          <p>{error}</p>
          <button type="button" onClick={() => setRetry((value) => value + 1)} style={buttonStyle}>Retry</button>
        </section>
      )}
      {status === 'authenticated' && !loading && !error && items.length === 0 && (
        <section style={panelStyle}>
          <h2>No completed contests yet</h2>
          <p style={{ color: 'var(--tone-label, #94a3b8)' }}>Join an official contest and your results will appear here after it is finalized.</p>
          <a href="/contests" style={buttonStyle}>Browse contests</a>
        </section>
      )}

      <div style={{ display: 'grid', gap: 14 }}>
        {items.map((item) => {
          const eloDelta = item.ratingBefore !== null && item.ratingAfter !== null
            ? item.ratingAfter - item.ratingBefore
            : null;
          const glickoDelta = item.contestGlickoRatingBefore !== null && item.contestGlickoRatingAfter !== null
            ? item.contestGlickoRatingAfter - item.contestGlickoRatingBefore
            : null;
          return (
            <article key={item.id} style={panelStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
                <div>
                  <a href={`/contests/${encodeURIComponent(item.id)}`} style={titleStyle}>{item.title}</a>
                  <p style={{ margin: '8px 0', color: 'var(--tone-label, #94a3b8)' }}>
                    {new Date(item.startTime).toLocaleDateString()} · {item.durationMinutes} min · {item.type}
                  </p>
                  {contestRanklistEnabled && (
                    <a href={`/contests/${encodeURIComponent(item.id)}/ranklist`} style={{ color: 'var(--tone-violet, #a5b4fc)', fontSize: 13 }}>
                      View public ranklist
                    </a>
                  )}
                </div>
                <strong style={{ color: 'var(--tone-violet, #c4b5fd)', fontSize: 20 }}>
                  {item.rank ? `Rank #${item.rank}` : 'Rank unavailable'}
                </strong>
              </div>
              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', color: 'var(--tone-label, #cbd5e1)', fontSize: 14 }}>
                <span>Score: {Math.round(item.score)}</span>
                <span>Solved: {item.solved}</span>
                {eloDelta !== null && <span>Classic rating: {item.ratingAfter} ({eloDelta >= 0 ? '+' : ''}{eloDelta})</span>}
                {glickoDelta !== null && <span>Glicko-2: {Math.round(item.contestGlickoRatingAfter!)} ({glickoDelta >= 0 ? '+' : ''}{glickoDelta.toFixed(1)})</span>}
                {!item.isRated && <span>Unrated</span>}
              </div>
            </article>
          );
        })}
      </div>

      {loading && <p role="status" style={{ color: 'var(--tone-label, #94a3b8)' }}>Loading contest results…</p>}
      {nextCursor && !loading && (
        <button type="button" onClick={() => void loadPage(nextCursor)} style={{ ...buttonStyle, marginTop: 18 }}>
          Load more results
        </button>
      )}
    </main>
  );
}

const pageStyle = { minHeight: '100vh', maxWidth: 1000, margin: '0 auto', padding: '24px clamp(16px, 4vw, 32px)', color: 'var(--tone-ink, #f8fafc)' };
const navStyle = { display: 'flex', justifyContent: 'space-between', gap: 16 };
const linkStyle = { color: 'var(--tone-violet, #a5b4fc)', textDecoration: 'none' };
const panelStyle = { background: 'var(--light-panel, rgba(15,23,42,.86))', border: '1px solid rgba(148,163,184,.2)', borderRadius: 16, padding: 20 };
const titleStyle = { color: 'var(--tone-ink, #f8fafc)', fontSize: 20, fontWeight: 700, textDecoration: 'none' };
const buttonStyle = { display: 'inline-block', background: '#6366f1', color: '#fff', border: 0, borderRadius: 9, padding: '10px 16px', cursor: 'pointer', textDecoration: 'none', fontWeight: 700 };
