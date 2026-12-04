import { guestDemosEnabled } from '../../lib/api';

const standings = [
  { rank: 1, name: 'AlgoAurora', solved: 3, penalty: 28 },
  { rank: 2, name: 'StackSmith', solved: 2, penalty: 19 },
  { rank: 3, name: 'GraphGarden', solved: 2, penalty: 34 }
];

const problems = [
  { label: 'A', title: 'Warm-up Sum', score: 100, topic: 'Arrays', level: 'Easy' },
  { label: 'B', title: 'Bracket Balance', score: 200, topic: 'Stacks', level: 'Easy' },
  { label: 'C', title: 'Shortest Route', score: 300, topic: 'Graphs', level: 'Medium' }
];

export default function ContestDemoPage() {
  if (!guestDemosEnabled()) {
    return <main style={page}><h1>Contest demos are unavailable</h1><a href="/contests">Return to contests</a></main>;
  }

  return (
    <main style={page}>
      <header style={{ marginBottom: 28 }}>
        <a href="/contests" style={link}>← Contests arena</a>
        <p style={{ color: 'var(--accent-primary)', fontWeight: 700 }}>READ-ONLY SAMPLE</p>
        <h1>Mini Algorithm Sprint</h1>
        <p style={{ color: 'var(--text-muted)' }}>A sample contest experience with three curated tasks and example standings. This demo is static: it does not register contestants, submit code, or affect ratings.</p>
      </header>
      <section style={grid}>
        <article style={card}>
          <h2>Problems</h2>
          {problems.map(problem => (
            <div key={problem.label} style={problemRow}>
              <strong>{problem.label}. {problem.title}</strong>
              <span>{problem.score} points · {problem.level} · {problem.topic}</span>
              <a href="/practice/demo" style={link}>View practice examples</a>
            </div>
          ))}
        </article>
        <article style={card}>
          <h2>Sample ranklist</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead><tr><th style={cell}>Rank</th><th style={cell}>Player</th><th style={cell}>Solved</th><th style={cell}>Penalty</th></tr></thead>
            <tbody>{standings.map(row => <tr key={row.rank}><td style={cell}>{row.rank}</td><td style={cell}>{row.name}</td><td style={cell}>{row.solved}</td><td style={cell}>{row.penalty}</td></tr>)}</tbody>
          </table>
        </article>
      </section>
    </main>
  );
}

const page = { minHeight: '100vh', maxWidth: 1100, margin: '0 auto', padding: 'clamp(20px, 5vw, 56px)', color: 'var(--text-main)' } as const;
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 18 } as const;
const card = { padding: 24, borderRadius: 18, border: '1px solid var(--border-color)', background: 'var(--bg-panel)' } as const;
const problemRow = { display: 'grid', gap: 6, padding: '14px 0', borderBottom: '1px solid var(--border-color)' } as const;
const cell = { padding: '10px 6px', borderBottom: '1px solid var(--border-color)' } as const;
const link = { color: 'var(--accent-primary)', textDecoration: 'none' } as const;
