type PracticeProblem = { id: string; difficulty?: unknown; difficultyEvidence?: unknown };

const bands = [
  { name: 'Easy', title: 'Warm-up' },
  { name: 'Medium', title: 'Builder' },
  { name: 'Hard', title: 'Arena' },
] as const;

export function dailyPracticePicks<T extends PracticeProblem>(problems: T[], day: string) {
  const unique = new Map<string, T>();
  for (const p of problems) {
    if (p && typeof p.id === 'string' && p.id && !unique.has(p.id)) unique.set(p.id, p);
  }
  const shuffled = Array.from(unique.values()).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  let seed = 0;
  for (let i = 0; i < day.length; i++) seed = (seed * 31 + day.charCodeAt(i)) >>> 0;
  for (let i = shuffled.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor(seed / 4294967296 * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const selected: {problem: T; title: string}[] = [];
  const seen = new Set<string>();
  for (const band of bands) {
    const problem = shuffled.find(p => {
      const evidence = p.difficultyEvidence as {state?: unknown} | undefined;
      return !seen.has(p.id) && evidence?.state !== 'hidden' &&
        typeof p.difficulty === 'string' && p.difficulty.toLowerCase() === band.name.toLowerCase();
    });
    if (problem) {
      selected.push({problem, title: band.title});
      seen.add(problem.id);
    }
  }
  for (const problem of shuffled) {
    if (selected.length === 3) break;
    if (seen.has(problem.id)) continue;
    selected.push({problem, title: 'More practice'});
    seen.add(problem.id);
  }
  return selected;
}
