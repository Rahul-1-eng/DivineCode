import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { fetchApi } from '../../../lib/api';

const ranklistEnabled = process.env.NEXT_PUBLIC_CONTEST_RANKLIST_ENABLED === 'true';

type RanklistEntry = {
  participantId: string;
  rank: number | null;
  displayName: string;
  teamName: string | null;
  score: number;
  solved: number;
  penalty: number;
  ratingBefore: number | null;
  ratingAfter: number | null;
  contestGlickoRatingBefore: number | null;
  contestGlickoRatingAfter: number | null;
};

export default function ContestRanklistPage() {
  const router = useRouter();
  const contestId = typeof router.query.id === 'string' ? router.query.id : '';
  const [contest, setContest] = useState<any>(null);
  const [items, setItems] = useState<RanklistEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadPage = useCallback(async (cursor?: string) => {
    if (!contestId) return;
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ limit: '50' });
      if (cursor) query.set('cursor', cursor);
      const result = await fetchApi(
        `/api/v2/contests/${encodeURIComponent(contestId)}/ranklist?${query.toString()}`,
        { requireAuth: false }
      );
      if (!Array.isArray(result.items)) throw new Error('Ranklist response was invalid.');
      setContest(result.contest);
      setItems((previous) => cursor ? [...previous, ...result.items] : result.items);
      setNextCursor(typeof result.nextCursor === 'string' ? result.nextCursor : null);
    } catch (loadError: any) {
      setError(loadError.message || 'Could not load the contest ranklist.');
    } finally {
      setLoading(false);
    }
  }, [contestId]);

  useEffect(() => {
    if (router.isReady && ranklistEnabled) void loadPage();
  }, [router.isReady, loadPage]);

  if (!ranklistEnabled) {
    return <main style={pageStyle}><h1>Contest ranklists are unavailable</h1><a href="/contests">Return to contests</a></main>;
  }

  return (
    <main style={pageStyle}>
      <nav style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
        <a href={`/contests/${encodeURIComponent(contestId)}`} style={linkStyle}>← Contest room</a>
        <a href="/contests" style={linkStyle}>Contest arena</a>
      </nav>
      <header style={{ margin: '32px 0 24px' }}>
        <p style={{ color: 'var(--tone-violet, #818cf8)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: 1.5 }}>Final standings</p>
        <h1 style={{ fontSize: 'clamp(30px, 6vw, 46px)', margin: '8px 0' }}>{contest?.title || 'Contest ranklist'}</h1>
        {contest && <p style={{ color: 'var(--tone-label, #94a3b8)' }}>{new Date(contest.startTime).toLocaleString()} · {contest.durationMinutes} min · {contest.isRated ? 'Rated' : 'Unrated'}</p>}
      </header>
      {error && <section role="alert" style={panelStyle}><p>{error}</p><button onClick={() => void loadPage()} style={buttonStyle}>Retry</button></section>}
      {loading && <p role="status" style={{ color: 'var(--tone-label, #94a3b8)' }}>Loading final standings…</p>}
      {!loading && !error && items.length === 0 && <section style={panelStyle}>No official standings are available for this contest.</section>}
      {items.length > 0 && (
        <div style={{ overflowX: 'auto', border: '1px solid rgba(148,163,184,.2)', borderRadius: 14 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
            <thead>
              <tr>{['Rank', 'Participant', 'Score', 'Solved', 'Penalty', 'Classic rating', 'Glicko-2'].map((heading) => (
                <th key={heading} scope="col" style={thStyle}>{heading}</th>
              ))}</tr>
            </thead>
            <tbody>
              {items.map((entry) => (
                <tr key={entry.participantId}>
                  <td style={tdStyle}><strong>{entry.rank ? `#${entry.rank}` : '—'}</strong></td>
                  <td style={tdStyle}>{entry.displayName}{entry.teamName ? <small style={{ display: 'block', color: 'var(--tone-label, #94a3b8)' }}>{entry.teamName}</small> : null}</td>
                  <td style={tdStyle}>{Math.round(entry.score)}</td>
                  <td style={tdStyle}>{entry.solved}</td>
                  <td style={tdStyle}>{entry.penalty}</td>
                  <td style={tdStyle}>{entry.ratingAfter ?? '—'}</td>
                  <td style={tdStyle}>{typeof entry.contestGlickoRatingAfter === 'number' ? Math.round(entry.contestGlickoRatingAfter) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {nextCursor && !loading && <button type="button" onClick={() => void loadPage(nextCursor)} style={{ ...buttonStyle, marginTop: 16 }}>Load more</button>}
    </main>
  );
}

const pageStyle = { minHeight: '100vh', maxWidth: 1120, margin: '0 auto', padding: '24px clamp(16px, 4vw, 32px)', color: 'var(--tone-ink, #f8fafc)' };
const linkStyle = { color: 'var(--tone-violet, #a5b4fc)', textDecoration: 'none' };
const panelStyle = { background: 'var(--light-panel, rgba(15,23,42,.86))', border: '1px solid rgba(148,163,184,.2)', borderRadius: 16, padding: 20 };
const thStyle = { textAlign: 'left' as const, padding: 14, color: 'var(--tone-violet, #a5b4fc)', background: 'var(--light-panel, rgba(15,23,42,.95))', borderBottom: '1px solid rgba(148,163,184,.2)' };
const tdStyle = { padding: 14, color: 'var(--tone-ink, #e2e8f0)', borderBottom: '1px solid rgba(148,163,184,.12)' };
const buttonStyle = { background: '#6366f1', color: '#fff', border: 0, borderRadius: 9, padding: '10px 16px', cursor: 'pointer', fontWeight: 700 };
