import rateLimit from 'express-rate-limit';
import { previewContestCases, previewMember } from '../modules/problems/contestCasePreview';
import { viewerFromRequest } from '../modules/contests/contestRules';
import { safeProblemHtml } from '../utils/safeProblemHtml';
import {problemDifficulty} from '../modules/ratings/problemDifficulty';
import {cachedCodeforcesRatings} from '../modules/external-sync/codeforcesCatalog';
import { publicTestcases } from '../utils/publicProblemData';
/**
 * @file aiRoutes.ts
 * @author Rahul Kumar Sahoo
 * @description Route handlers for AI-driven features including chat, test-case generation, and performance analysis.
 */
import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../prisma/client';
import { generateTestCasesWithAI, debugCodeWithAI, generateToughTestCases, analyzeUserWeaknesses, PLATFORM_GUIDE } from '../modules/ai/aiService';
import { geminiGenerateContent, geminiConfigured } from '../modules/ai/geminiKeys';
import { resolvedViewerFromRequest } from '../modules/contests/contestRules';
import { isMostlyEnglish } from '../utils/language';

export const aiRouter = Router();

// Chat model chain mirrors the recruiter engine: configured model first, then
// known-good fallbacks. gemini-flash-latest regularly 503s under "high demand"
// spikes — without a fallback the chat dead-airs until the browser aborts.
const CHAT_MODEL_CHAIN = Array.from(new Set([
  (process.env.AI_MODEL || '').trim(),
  'gemini-flash-latest',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-2.5-flash-lite'
].filter(Boolean)));

// Keep the whole fallback sequence inside the browser’s 55 second deadline.
const CHAT_TIMEOUT_MS = 12000;

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<any>;

function asyncRoute(handler: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res, next).catch(next);
  };
}

aiRouter.post('/ai/chat', asyncRoute(async (req, res) => {
  const { message, history, image } = req.body;
  if (!geminiConfigured()) return res.json({ reply: "AI chat is currently unavailable. Please try again later." });

  try {
    const contents = [];
    
    if (Array.isArray(history)) {
       history.forEach(msg => {
          contents.push({
             role: msg.role === 'user' ? 'user' : 'model',
             parts: [{ text: msg.text || msg.content || msg.parts?.[0]?.text || '' }]
          });
       });
    }
    
    const currentParts: any[] = [];
    if (message) currentParts.push({ text: message });
    else if (!message && image) currentParts.push({ text: 'Please analyze this image and answer any related questions.' });

    if (image) {
        const mimeType = image.match(/data:(.*?);base64/)?.[1] || 'image/jpeg';
        const base64Data = image.replace(/^data:image\/\w+;base64,/, "");
        currentParts.push({ inlineData: { data: base64Data, mimeType } });
    }

    contents.push({ role: 'user', parts: currentParts });

    // The guide makes the chat useful for "how does the platform work" questions
    // (coins, free interviews, UPI bookings), not just algorithm help.
    let lastErr: any = null;
    const deadline = Date.now() + 48000;
    let attempts = 0;
    for (const modelName of CHAT_MODEL_CHAIN) {
      const remaining = deadline - Date.now();
      if (remaining < 1000 || res.destroyed) break;
      attempts++;
      try {
        // Key pool rotates automatically on quota errors — no redeploy needed.
        const data = await geminiGenerateContent(modelName, {
          systemInstruction: { parts: [{ text: PLATFORM_GUIDE }] },
          contents
        }, Math.min(remaining, CHAT_TIMEOUT_MS));

        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text || !String(text).trim()) throw new Error('Empty candidate (possible safety block).');
        if (attempts > 1) console.info('[AI Chat] Recovered on attempt', attempts);
        return res.json({ reply: String(text) });
      } catch (e: any) {
        lastErr = e;
        const status = e?.response?.status;
        console.warn('[AI Chat] Attempt failed', attempts, Number.isInteger(status) ? status : 'no response');
        // Auth/key problems affect every model in the chain — stop immediately.
        if (status === 400 || status === 401 || status === 403) break;
        // 404 (unknown model), 429 (quota), 5xx (overload), timeout → next model.
      }
    }
    throw lastErr || new Error('All chat models failed.');
  } catch (e: any) {
    console.error('[AI Chat] Unavailable', Number.isInteger(e.response?.status) ? e.response.status : 'No usable response');
    res.json({ reply: "AI Service Error: Failed to generate a response. The model may be rate-limited or unavailable." });
  }
}));

aiRouter.post('/analyze-weaknesses', asyncRoute(async (req, res) => {
  const viewer = await resolvedViewerFromRequest(req, true);
  if (!viewer.userId) return res.status(401).json({ error: 'Unauthorized' });

  const subs = await prisma.submission.findMany({ 
    where: { userId: viewer.userId, verdict: { not: 'ACCEPTED' } },
    take: 5
  });

  const analysis = await analyzeUserWeaknesses(subs.map(s => ({ 
    problemTitle: s.contestProblemId || 'Unknown', 
    code: s.code, 
    verdict: s.verdict 
  })));

  res.json({ success: true, analysis });
}));

aiRouter.post('/ai/generate-testcases', asyncRoute(async (req, res) => {
  const { problemDescription } = req.body;
  
  if (!problemDescription) {
    return res.status(400).json({ error: 'Problem description or image payload required' });
  }

  try {
    const testcases = await generateToughTestCases(problemDescription);
    if (!testcases || testcases.length === 0) {
      return res.status(500).json({ error: 'Failed to generate testcases from the provided input' });
    }
    res.json({ success: true, testcases });
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'AI Generation Failed' });
  }
}));

aiRouter.get('/ai-dataset', asyncRoute(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const search = String(req.query.search || '').trim();

  const whereClause: any = search ? {
    OR: [
      { title: { contains: search, mode: 'insensitive' } },
      { tags: { has: search } }
    ]
  } : {};

  const rawProblems = await prisma.aiProblemDataset.findMany({
    where: whereClause,
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * limit,
    take: limit
  });

  // Safety net for legacy rows imported before the English-only filter:
  // downgrade non-English statements to redirect-only so no Japanese/Chinese
  // text ever reaches the question UI, and drop rows whose very title is CJK.
  const problems = rawProblems
    .filter(p => isMostlyEnglish(p.title))
    .map(p => {
      const difficultyEvidence=problemDifficulty({difficulty:p.difficulty,platform:p.platform,url:p.originalUrl},cachedCodeforcesRatings());
      return {...p,rating:difficultyEvidence.rating,difficulty:difficultyEvidence.label||p.difficulty,difficultyEvidence,
        descriptionHtml:isMostlyEnglish(p.descriptionHtml||'')?safeProblemHtml(p.descriptionHtml):'',testcases:publicTestcases(p.testcases)};
    });

  const totalFilteredCount = await prisma.aiProblemDataset.count({ where: whereClause });
  const totalCount = await prisma.aiProblemDataset.count(); 
  
  res.json({ 
    success: true, 
    count: totalFilteredCount,
    totalCount: totalCount, 
    message: `${totalFilteredCount} matching DSA and System Design questions loaded.`, 
    problems,
    totalPages: Math.ceil(totalFilteredCount / limit),
    currentPage: page
  });
}));

const casePreviewLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 3,
  keyGenerator: req => viewerFromRequest(req).userId!,
  standardHeaders: true, legacyHeaders: false,
  message: {error: 'Too many draft requests. Try again in ten minutes.'}
});
// Global ceiling in addition to individual limits; one Render API process.
const casePreviewGlobalLimiter = rateLimit({
  windowMs:10*60*1000,limit:30,keyGenerator:()=> 'contest-case-preview-global',
  standardHeaders:false,legacyHeaders:false,
  message:{error:'AI draft capacity is busy. Try again in ten minutes.'}
});
aiRouter.post(['/problems/:id/generate-ai-testcases', '/problems/:id/preview-ai-testcases'],
  (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    const viewer = viewerFromRequest(req);
    if (!viewer.userId) return res.status(401).json({error:'Sign in first.'});
    if (!previewMember(viewer)) return res.status(403).json({error:'A member account is required.'});
    next();
  }, casePreviewLimiter, casePreviewGlobalLimiter, asyncRoute(async (req, res) => {
    const result = await previewContestCases(viewerFromRequest(req), req.params.id, req.body, {
      load: (id, owner) => prisma.contestProblem.findFirst({
        where: { id, contest: {createdById:owner}, OR:[{problem:{authorId:owner}},{problemId:null,addedById:owner}] },
        select: {id:true,problemId:true,addedById:true,platform:true,externalUrl:true,requiresRedirect:true,isMCQ:true,interviewQuestionId:true,customDescription:true,
          contest:{select:{createdById:true,status:true,startTime:true}},
          problem:{select:{id:true,authorId:true,source:true,platform:true,description:true,url:true}}}
      }),
      generate: generateTestCasesWithAI
    });
    return res.status(result.status).json(result.body);
  }));

// Recommendations must actually relate to the contest. Scores the dataset
// against the contest problems' tags and title words instead of dumping the
// newest rows (which surfaced unrelated "false" questions), and drops entries
// with neither a real link nor a usable description (dead recommendations).
async function recommendProblemsForContest(contestId: string, count: number) {
  const contestProblems = await prisma.contestProblem.findMany({
    where: { contestId },
    include: { problem: true }
  });

  const tagPool = new Set<string>();
  const titleWords = new Set<string>();
  for (const cp of contestProblems) {
    (cp.problem?.tags || []).forEach(t => tagPool.add(String(t).toLowerCase()));
    String(cp.titleSnapshot || cp.problem?.title || '')
      .toLowerCase().split(/[^a-z]+/)
      .filter(w => w.length > 3)
      .forEach(w => titleWords.add(w));
  }

  const candidates = await prisma.aiProblemDataset.findMany({
    take: 300,
    orderBy: { createdAt: 'desc' }
  });

  const scored = candidates
    .filter(p => p.originalUrl || (p.descriptionHtml && p.descriptionHtml.replace(/<[^>]*>/g, '').trim().length > 40))
    .map(p => {
      const tagHits = (p.tags || []).filter(t => tagPool.has(String(t).toLowerCase())).length;
      const titleHits = String(p.title).toLowerCase().split(/[^a-z]+/).filter(w => titleWords.has(w)).length;
      return { p, score: tagHits * 3 + titleHits };
    })
    .sort((a, b) => b.score - a.score);

  // Only fall back to unrelated-but-valid problems when nothing matches at all.
  const pool = scored.some(s => s.score > 0) ? scored.filter(s => s.score > 0) : scored;
  return pool.slice(0, count).map(({ p }) => ({
    ...p,
    requiresRedirect: p.platform !== 'DIVINECODE' && !!p.originalUrl,
    externalUrl: p.originalUrl,
    link: p.originalUrl || '#'
  }));
}

aiRouter.post('/contests/:id/ai-recommendations', asyncRoute(async (req, res) => {
  const recommendations = await recommendProblemsForContest(req.params.id, 3);
  res.json({ success: true, recommendations });
}));

aiRouter.post('/contests/:id/recommend-problems', asyncRoute(async (req, res) => {
  const recommendations = await recommendProblemsForContest(req.params.id, 2);
  res.json({ success: true, recommendations });
}));

aiRouter.post('/contests/:id/problems/:problemId/ai-debug', asyncRoute(async (req, res) => {
  const viewer=await resolvedViewerFromRequest(req);
  if(!viewer.userId) return res.status(401).json({error:'Sign in required.'});
  const entry=await prisma.contestParticipant.findUnique({
    where:{contestId_userId:{contestId:req.params.id,userId:viewer.userId}},
    select:{isOfficial:true,contest:{select:{isRated:true,status:true,problems:{where:{id:req.params.problemId},select:{id:true}}}}}
  });
  if(!entry?.isOfficial || !entry.contest.problems.length || !['RUNNING','FROZEN','ENDED'].includes(entry.contest.status))
    return res.status(403).json({error:'Join this contest before requesting assistance.'});
  if(entry.contest.isRated && entry.contest.status!=='ENDED')
    return res.status(403).json({error:'AI debugging opens after this rated round ends.'});
  const { userCode, problemDescription } = req.body;
  const aiDebugData = await debugCodeWithAI(userCode, problemDescription);
  if (!aiDebugData || !aiDebugData.hint) {
      return res.status(500).json({ error: "AI failed to generate a debug response." });
  }
  res.json({ success: true, aiDebugData });
}));