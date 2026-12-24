import { z } from 'zod';

type Viewer = { userId?: string; email?: string };
const requestSchema = z.object({ consent: z.literal(true), masterSolution: z.string().min(1).max(16000).refine(s => !!s.trim() && Buffer.byteLength(s) <= 32000) }).strict();
const boundedString = (s: unknown, max: number): s is string => typeof s === 'string' && !s.includes('\0') && Buffer.byteLength(s) <= max;

export function previewMember(viewer: Viewer) {
  return !!viewer.userId && !!viewer.email && !viewer.email.toLowerCase().endsWith('@guest.invalid');
}

export function canPreviewContestCases(viewer: Viewer, row: any, now = new Date()) {
  const contest = row?.contest, problem = row?.problem;
  const ownedCanonical = !!row?.problemId && row.problemId === problem?.id &&
    problem.authorId === viewer.userId && problem.source === 'INTERNAL' &&
    problem.platform === 'DIVINECODE' && !problem.url;
  const ownedLocal = !row?.problemId && !problem && row?.addedById === viewer.userId &&
    typeof row?.customDescription === 'string' && !!row.customDescription.trim();
  return !!(previewMember(viewer) && contest?.createdById === viewer.userId &&
    ['DRAFT', 'SCHEDULED'].includes(contest.status) && new Date(contest.startTime).getTime() > now.getTime() &&
    (ownedCanonical || ownedLocal) && row.platform === 'DIVINECODE' &&
    !row.isMCQ && !row.interviewQuestionId && !row.requiresRedirect && !row.externalUrl);
}

export function normalizeCaseDraft(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  const cases = new Map<string, { input: string; expectedOutput: string; explanation: string }>();
  const conflicts = new Set<string>();
  for (const row of raw.slice(0, 100)) {
    if (!boundedString(row?.input, 4096) || !boundedString(row?.expectedOutput, 4096) || !row.expectedOutput.trim()) continue;
    const candidate = { input: row.input, expectedOutput: row.expectedOutput, explanation: boundedString(row.explanation, 1024) ? row.explanation : '' };
    const previous = cases.get(candidate.input);
    if (previous && previous.expectedOutput !== candidate.expectedOutput) conflicts.add(candidate.input);
    else if (!previous) cases.set(candidate.input, candidate);
  }
  let bytes = 0;
  return [...cases.values()].filter(row => !conflicts.has(row.input)).filter(row => {
    const size = Buffer.byteLength(row.input) + Buffer.byteLength(row.expectedOutput) + Buffer.byteLength(row.explanation);
    if (bytes + size > 48000) return false;
    bytes += size;
    return true;
  }).slice(0, 20);
}

export async function previewContestCases(viewer: Viewer, id: string, body: unknown, deps: {
  load: (id: string, owner: string) => Promise<any>;
  generate: (statement: string, solution: string) => Promise<unknown>;
  now?: () => Date;
}) {
  const fail = (status: number, error: string) => ({status, body: {error}});
  if (!viewer.userId) return fail(401, 'Sign in first.');
  if (!previewMember(viewer)) return fail(403, 'A member account is required.');
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success || !id || id.length > 160) return fail(400, 'Explicit consent and a bounded reference solution are required.');
  const now = deps.now || (() => new Date());
  const row = await deps.load(id, viewer.userId);
  if (!canPreviewContestCases(viewer, row, now())) return fail(404, 'An eligible owned, pre-start problem was not found.');
  const statement = row.customDescription || row.problem?.description;
  if (!boundedString(statement, 48000) || statement.length > 24000 || !statement.trim()) return fail(400, 'A readable bounded problem statement is required.');
  let raw: unknown;
  try { raw = await deps.generate(statement, parsed.data.masterSolution); }
  catch { return fail(503, 'AI draft generation is currently unavailable.'); }
  const latest = await deps.load(id, viewer.userId);
  if (!canPreviewContestCases(viewer, latest, now()) || latest.problemId !== row.problemId || (latest.customDescription || latest.problem?.description) !== statement)
    return fail(409, 'Problem or contest changed during generation. No drafts were saved.');
  const testcases = normalizeCaseDraft(raw);
  if (!testcases.length) return fail(422, 'No usable draft cases were produced. Review the reference solution or write cases manually.');
  return { status: 200, body: { success: true, draftOnly: true, requiresReview: true, testcases } };
}
