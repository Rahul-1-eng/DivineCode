import { guestDemosEnabled } from '../../lib/api';

const problems = [
  {
    title: 'Pair Sum',
    difficulty: 'Easy',
    topic: 'Arrays · Hash map',
    statement: 'Given an integer array and a target, return the indices of two distinct values whose sum equals the target. Exactly one answer exists.',
    input: 'nums = [2, 7, 11, 15], target = 9',
    output: '[0, 1]',
    hint: 'Store values already seen in a map. For each value, check whether its complement has appeared.'
  },
  {
    title: 'Balanced Brackets',
    difficulty: 'Easy',
    topic: 'Strings · Stack',
    statement: 'Given a string containing only (), {}, and [], determine whether every opening bracket is closed in the correct order.',
    input: 's = "{[()]}"',
    output: 'true',
    hint: 'Push opening brackets onto a stack and match each closing bracket against the top.'
  },
  {
    title: 'Shortest Grid Route',
    difficulty: 'Medium',
    topic: 'Graphs · BFS',
    statement: 'In a grid of open cells and walls, find the minimum number of moves from the top-left open cell to the bottom-right open cell. Moves are up, down, left, or right.',
    input: 'grid = [[0,0,1],[1,0,0],[0,0,0]]',
    output: '4',
    hint: 'Breadth-first search visits cells in nondecreasing distance from the start.'
  }
];

export default function PracticeDemoPage() {
  if (!guestDemosEnabled()) {
    return <main style={page}><h1>Practice demos are unavailable</h1><a href="/practice">Return to practice</a></main>;
  }

  return (
    <main style={page}>
      <header style={header}>
        <a href="/practice" style={link}>← Practice arena</a>
        <span style={tag}>Read-only sample set</span>
        <h1>Try a few problems</h1>
        <p>These curated examples are available without an account or a connection to the API. Submissions and judging are disabled in demo mode.</p>
      </header>
      <section style={list}>
        {problems.map(problem => (
          <article key={problem.title} style={card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <h2>{problem.title}</h2><span style={tag}>{problem.difficulty}</span>
            </div>
            <p style={{ color: 'var(--accent-primary)' }}>{problem.topic}</p>
            <p>{problem.statement}</p>
            <div style={example}><strong>Example input</strong><code>{problem.input}</code><strong>Expected output</strong><code>{problem.output}</code></div>
            <details><summary>Hint</summary><p>{problem.hint}</p></details>
          </article>
        ))}
      </section>
    </main>
  );
}

const page = { minHeight: '100vh', maxWidth: 1000, margin: '0 auto', padding: 'clamp(20px, 5vw, 56px)', color: 'var(--text-main)' } as const;
const header = { marginBottom: 32 } as const;
const list = { display: 'grid', gap: 18 } as const;
const card = { padding: 24, borderRadius: 18, border: '1px solid var(--border-color)', background: 'var(--bg-panel)', lineHeight: 1.65 } as const;
const tag = { display: 'inline-block', padding: '4px 10px', borderRadius: 999, border: '1px solid var(--border-color)', color: 'var(--accent-primary)', fontSize: 13 } as const;
const link = { color: 'var(--accent-primary)', textDecoration: 'none' } as const;
const example = { display: 'grid', gap: 8, padding: 14, margin: '16px 0', borderRadius: 10, background: 'var(--bg-card)' } as const;
