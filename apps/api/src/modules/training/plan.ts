import { z } from 'zod';
import type { CatalogProblem } from '../external-sync/codeforcesCatalog';

const problemId = z.string().regex(/^[1-9]\d{0,4}[A-Z]\d?$/);
export const selectionSchema = z.array(problemId).min(1).max(26).refine(ids => new Set(ids).size === ids.length);
export const planSchema = z.object({
  day: z.string().regex(/^\d{4}-\d\d-\d\d$/),
  target: z.number().int().min(800).max(3500).multipleOf(100),
  size: z.union([z.literal(3), z.literal(5), z.literal(7)]),
  topic: z.string().trim().max(45).default(''),
  round: z.number().int().min(0).max(9999).default(0),
  exclude: z.array(problemId).max(180).default([])
}).strict();
type Settings = z.infer<typeof planSchema>;
type Reference = { externalId: string | null; externalUrl: string | null };
type Attempt = { contestProblem: Reference | null; verdict: string };

export function catalogId(problem: Reference | null) {
  const id = problem?.externalId?.trim().toUpperCase() || '';
  if (problemId.safeParse(id).success) return id;
  const match = problem?.externalUrl?.match(/^https?:\/\/(?:www\.)?codeforces\.com\/(?:problemset\/problem\/(\d+)|contest\/(\d+)\/problem)\/([A-Z]\d?)(?:[/?#]|$)/i);
  const key = match && (match[1] || match[2]) + match[3].toUpperCase();
  return key && problemId.safeParse(key).success ? key : undefined;
}

export function missedProblems(problems: (Reference & { id: string })[], solved: string[]) {
  const done = new Set(solved);
  return [...new Set(problems.filter(p => !done.has(p.id)).map(catalogId).filter(Boolean))];
}

function hash(text: string) {
  let seed = 2166136261;
  for (const c of text) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  return seed >>> 0;
}

// The provider catalog is immutable for the lifetime of each cache entry.
const indexes = new WeakMap<CatalogProblem[], Map<string, CatalogProblem>>();
export function indexCatalog(rows: CatalogProblem[]) {
  let index = indexes.get(rows);
  if (!index) {
    index = new Map(rows.map(p => [p.id, p]));
    indexes.set(rows, index);
  }
  return index;
}

export function buildPlan(rows: CatalogProblem[], settings: Settings, attempts: Attempt[]) {
  const index = indexCatalog(rows);
  const history = new Map<string,boolean>();
  for (const row of attempts) {
    const id = catalogId(row.contestProblem);
    if (!id || !index.has(id)) continue;
    history.set(id, history.get(id) || row.verdict === 'ACCEPTED');
  }
  const topics = new Map<string, { topic:string; tried:number; solved:number }>();
  const retry: CatalogProblem[] = [];
  const skipped = new Set(settings.exclude);
  for (const [id, solved] of history) {
    const p = index.get(id)!;
    if (solved) skipped.add(id);
    else if (!skipped.has(id)) retry.push(p);
    for (const topic of new Set(p.tags)) {
      const item = topics.get(topic) || { topic, tried:0, solved:0 };
      item.tried++;
      if (solved) item.solved++;
      topics.set(topic,item);
    }
  }
  const focus = [...topics.values()].filter(t => t.tried >= 2 && t.tried > t.solved)
    .sort((a,b) => a.solved/a.tried - b.solved/b.tried || b.tried-a.tried || a.topic.localeCompare(b.topic)).slice(0,3);
  const { target, size, topic, day, round } = settings;
  // Codeforces IDs approximate recency. Prefer the latest 60 matching problems
  // per difficulty while retaining older rows when the chosen tag is sparse.
  const seed = day + '/' + round + '/';
  const counts = new Map<number,number>();
  const pool = rows.filter(p => !skipped.has(p.id) && Math.abs(p.rating-target) <= 200 && (!topic || p.tags.includes(topic)))
    .sort((a,b) => b.contestId-a.contestId || a.index.localeCompare(b.index))
    .filter(p => {
      const count = counts.get(p.rating) || 0;
      counts.set(p.rating,count+1);
      return count<60 || history.get(p.id)===false;
    })
    .map(p => ({ p, tie: hash(seed+p.id) }));
  const problems: CatalogProblem[] = [];
  const used = new Set<number>();
  for (let i=0; i<size && pool.length; i++) {
    const desired = target + 100*Math.round(2*i/(size-1)-1);
    let winner = -1;
    let best = Infinity;
    for (let j=0; j<pool.length; j++) {
      const { p, tie } = pool[j];
      const needsPractice = !topic && focus.some(t => p.tags.includes(t.topic));
      const cost = Math.abs(p.rating-desired) + (used.has(p.contestId) ? 50 : 0)
        - (needsPractice ? 15 : 0) - (history.get(p.id) === false && !i ? 25 : 0) + tie/2**32;
      if (cost < best) { best=cost; winner=j; }
    }
    const [{p}] = pool.splice(winner,1);
    problems.push(p);
    used.add(p.contestId);
  }
  return { problems:problems.sort((a,b) => a.rating-b.rating), retry:retry.slice(0,12), focus,
    solved:[...history.values()].filter(Boolean).length, tried:history.size };
}
