import axios from 'axios';
import { z } from 'zod';

export const catalogQuery = z.object({
  topic: z.string().trim().max(40).default(''),
  q: z.string().trim().max(100).default(''),
  min: z.coerce.number().int().min(800).max(3500).default(800),
  max: z.coerce.number().int().min(800).max(3500).default(3500),
  sort: z.enum(['recent', 'popular', 'difficulty']).default('recent'),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(30).default(15),
}).refine(q => q.min <= q.max, { message: 'Minimum rating must not exceed maximum.' });
export type CatalogQuery = z.infer<typeof catalogQuery>;
export type CatalogProblem = { id: string; contestId: number; index: string; title: string; rating: number; tags: string[]; solvedCount: number; url: string };
type Catalog = { problems: CatalogProblem[]; fetchedAt: number };
const FRESH_MS = 15 * 60_000;
const STALE_MS = 24 * 60 * 60_000;
let cached: Catalog | undefined;
let loading: Promise<Catalog> | undefined;
let retryAfter = 0;

export function normalizeCatalog(result: any): CatalogProblem[] {
  if (!Array.isArray(result?.problems) || !Array.isArray(result?.problemStatistics)) throw new Error('Invalid Codeforces catalog');
  const solves = new Map<string, number>();
  for (const s of result.problemStatistics) {
    if (Number.isInteger(s?.contestId) && typeof s.index === 'string' && Number.isInteger(s.solvedCount) && s.solvedCount >= 0) solves.set(s.contestId + s.index, s.solvedCount);
  }
  const problems = new Map<string, CatalogProblem>();
  for (const p of result.problems) {
    if (!Number.isInteger(p?.contestId) || p.contestId <= 0 || p.contestId >= 100000 || typeof p.index !== 'string' || !/^[A-Z][0-9]?$/.test(p.index) || typeof p.name !== 'string' || !p.name.trim() || !Number.isInteger(p.rating) || p.rating < 800 || p.rating > 3500 || p.type !== 'PROGRAMMING') continue;
    const id = p.contestId + p.index;
    problems.set(id, { id, contestId: p.contestId, index: p.index, title: p.name.slice(0, 200), rating: p.rating, tags: Array.isArray(p.tags) ? p.tags.filter((t: unknown) => typeof t === 'string').slice(0, 20) : [], solvedCount: solves.get(id) ?? 0, url: 'https://codeforces.com/problemset/problem/' + p.contestId + '/' + p.index });
  }
  if (!problems.size) throw new Error('Empty Codeforces catalog');
  return Array.from(problems.values());
}

export function filterCatalog(problems: CatalogProblem[], query: CatalogQuery) {
  const search = query.q.toLowerCase();
  const tag = query.topic.toLowerCase();
  const matches = problems.filter(p => p.rating >= query.min && p.rating <= query.max && (!tag || p.tags.includes(tag)) && (!search || p.title.toLowerCase().includes(search) || p.id.toLowerCase().includes(search)));
  // Contest IDs approximate publication order, not a verified publication timestamp.
  const recent = (a: CatalogProblem, b: CatalogProblem) => b.contestId - a.contestId || a.index.localeCompare(b.index);
  matches.sort((a,b) => query.sort === 'popular' ? b.solvedCount - a.solvedCount || recent(a,b) : query.sort === 'difficulty' ? a.rating - b.rating || recent(a,b) : recent(a,b));
  return { total: matches.length, problems: matches.slice(query.offset, query.offset + query.limit), nextOffset: query.offset + query.limit < matches.length ? query.offset + query.limit : null };
}

export async function getCodeforcesCatalog(): Promise<Catalog> {
  const now = Date.now();
  if (cached && now - cached.fetchedAt < FRESH_MS) return cached;
  if (now < retryAfter) {
    if (cached && now - cached.fetchedAt < STALE_MS) return cached;
    throw new Error('Codeforces catalog temporarily unavailable');
  }
  if (!loading) loading = (async () => {
    try {
      const { data } = await axios.get('https://codeforces.com/api/problemset.problems', { timeout: 9500, maxRedirects: 0, maxContentLength: 24 * 1024 * 1024 });
      if (data?.status !== 'OK') throw new Error('Codeforces request failed');
      const result = { problems: normalizeCatalog(data.result), fetchedAt: Date.now() };
      cached = result;
      retryAfter = 0;
      return result;
    } catch {
      retryAfter = Date.now() + 60_000;
      if (cached && Date.now() - cached.fetchedAt < STALE_MS) return cached;
      throw new Error('Codeforces catalog temporarily unavailable');
    } finally { loading = undefined; }
  })();
  return loading;
}

export async function resolveCatalogProblems(ids: string[]): Promise<CatalogProblem[]> {
  if (ids.length < 1 || ids.length > 26 || new Set(ids).size !== ids.length || ids.some(id => !/^\d+[A-Z][0-9]?$/.test(id))) throw new Error('Invalid or duplicate catalog problem IDs');
  const catalog = await getCodeforcesCatalog();
  const byId = new Map(catalog.problems.map(p => [p.id, p]));
  return ids.map(id => {
    const problem = byId.get(id);
    if (!problem) throw new Error('Catalog problem no longer available: ' + id);
    return problem;
  });
}

export function catalogContestInput(p: CatalogProblem) {
  return { title: p.title, platform: 'CODEFORCES', externalId: p.id, url: p.url, description: 'Solve this problem on Codeforces. Link your Codeforces handle to sync results.', points: 100 };
}
