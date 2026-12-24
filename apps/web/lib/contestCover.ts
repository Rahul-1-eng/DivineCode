export type CoverInput = { id?: string; title?: string; isRated?: unknown; communityRated?: unknown; mcqCount?: unknown; codingProblemsCount?: unknown };
export type CoverKind = 'arena' | 'official' | 'community' | 'practice';
export type CoverMotif = 'graph' | 'sequence' | 'circuit' | 'grid' | 'mixed' | 'brackets';
const motifs: CoverMotif[] = ['graph','sequence','circuit','grid','brackets'];
function stableHash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
function positive(value: unknown) { return typeof value === 'number' && Number.isFinite(value) && value > 0; }
export function contestCover(input: CoverInput, arena = false) {
  const title = typeof input.title === 'string' ? input.title : '';
  const seed = stableHash((typeof input.id === 'string' ? input.id : '') + '\0' + title);
  const kind: CoverKind = arena ? 'arena' : input.isRated === true ? (input.communityRated === true ? 'community' : 'official') : 'practice';
  const format = positive(input.mcqCount) ? (positive(input.codingProblemsCount) ? 'mixed' : 'quiz') : positive(input.codingProblemsCount) ? 'coding' : 'unspecified';
  let motif: CoverMotif = motifs[seed % motifs.length];
  if (arena || format === 'mixed') motif = 'mixed';
  else if (format === 'quiz') motif = 'grid';
  else if (/\b(graphs?|trees?|bfs|dfs|shortest path|network)\b/i.test(title)) motif = 'graph';
  else if (/\b(array|arrays|sort|sorting|sequence|binary search)\b/i.test(title)) motif = 'sequence';
  else if (/\b(bit|bits|xor|binary|math|number theory)\b/i.test(title)) motif = 'circuit';
  else if (/\b(dp|dynamic programming|matrix|grid|grids)\b/i.test(title)) motif = 'grid';
  return { kind, motif, format, variant: seed % 7 };
}
