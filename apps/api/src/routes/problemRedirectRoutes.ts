import type {Request,Response} from 'express';
import {prisma} from '../prisma/client';
import {viewerFromRequest,canReadContestProblem,canSeeProblemMeta} from '../modules/contests/contestRules';
import {problemDifficulty} from '../modules/ratings/problemDifficulty';
import {cachedCodeforcesRatings} from '../modules/external-sync/codeforcesCatalog';
import {safeProblemHtml} from '../utils/safeProblemHtml';
import {publicTestcases} from '../utils/publicProblemData';
import {validateExternalProblemUrl} from '../utils/externalProblemUrl';
import {validateAuthoredProblemImage} from '../utils/authoredProblemImage';

// The actual V2 route invokes this handler. Keep standalone practice and
// scoped contest problem resolution on the same existing URL.
export async function getProblemRedirect(req:Request,res:Response){
    res.set('Cache-Control','private, no-store');
    const problem = await prisma.contestProblem.findUnique({
      where: { id: req.params.id },
      include: { problem: { include: { testcases: { where: { isPublic: true, type: 'SAMPLE' }, orderBy: {order:'asc'}, take: 30 } } },
        interviewQuestion: true,
        contest: { select: { createdById:true,status:true,startTime:true,endTime:true,hideProblemMetaDuringContest:true,participants:{select:{userId:true,isOfficial:true}} } } }
    });

    if (!problem) {
      const aiProblem = await prisma.aiProblemDataset.findUnique({
        where: { id: req.params.id }
      });

      if (aiProblem) {
        const difficultyEvidence=problemDifficulty({difficulty:aiProblem.difficulty,platform:aiProblem.platform,url:aiProblem.originalUrl},cachedCodeforcesRatings());
        return res.json({
          rating:difficultyEvidence.rating,difficulty:difficultyEvidence.label,difficultyEvidence,
          id: aiProblem.id,
          title: aiProblem.title,
          videoUrl: (aiProblem as any).videoUrl || null,
          type: 'INTERNAL',
          isMCQ: false,
          platform: aiProblem.platform || 'DIVINECODE',
          externalUrl: aiProblem.originalUrl || null,
          customDescription: safeProblemHtml(aiProblem.descriptionHtml),
          customTestCases: publicTestcases(aiProblem.testcases)
        });
      }

      const baseProblem = await prisma.problem.findUnique({
        where: { id: req.params.id },
        include: { testcases: {where:{isPublic:true,type:{not:'HIDDEN'}},orderBy:{order:'asc'}} }
      });

      if (baseProblem) {
        const viewer=viewerFromRequest(req);
        if(baseProblem.visibility!=='PUBLIC'&&(!viewer.userId||viewer.userId!==baseProblem.authorId))return res.status(404).json({error:'Problem not found'});
        const difficultyEvidence=problemDifficulty({rating:baseProblem.rating,platform:baseProblem.platform,url:baseProblem.url},cachedCodeforcesRatings());
        return res.json({
          rating:difficultyEvidence.rating,difficulty:difficultyEvidence.label,difficultyEvidence,
          id: baseProblem.id,
          title: baseProblem.title,
          videoUrl: (baseProblem as any).videoUrl || null,
          type: 'INTERNAL',
          isMCQ: false,
          platform: baseProblem.platform || 'DIVINECODE',
          externalUrl: baseProblem.url || null,
          customDescription: safeProblemHtml(baseProblem.description),
          customTestCases: publicTestcases(baseProblem.testcases)
        });
      }

      return res.status(404).json({ error: 'Problem not found' });
    }

    const viewer=viewerFromRequest(req),contest=problem.contest,now=new Date();
    if(!canReadContestProblem(contest,problem,viewer,now))return res.status(403).json({error:'Contest problem is not available until you have access.'});
    const showDifficulty=canSeeProblemMeta(contest,viewer,now);
    const difficultyEvidence=problemDifficulty({rating:problem.isMCQ?null:problem.problem?.rating,difficulty:problem.interviewQuestion?.difficulty,platform:problem.platform,url:problem.externalUrl||problem.problem?.url},cachedCodeforcesRatings(),showDifficulty);
    const attachedSamples=publicTestcases(problem.customTestCases);
    const authoredImage=validateAuthoredProblemImage(problem.imageUrl);
    const localDescription=typeof problem.customDescription==='string'?problem.customDescription.trim():'';
    const nativeDescription=localDescription&&localDescription!=='No description provided.'&&localDescription!==problem.titleSnapshot?problem.customDescription:problem.problem?.description||problem.customDescription;
    const response: any = {
      rating:difficultyEvidence.rating,difficulty:difficultyEvidence.label,difficultyEvidence,
      id: problem.id,
      title: problem.titleSnapshot,
      type: problem.isMCQ ? 'MCQ' : problem.externalUrl ? 'EXTERNAL' : 'INTERNAL',
      isMCQ: problem.isMCQ,
      platform: problem.platform,
      externalUrl: problem.externalUrl || null,
      customDescription: safeProblemHtml(nativeDescription),
      ...(authoredImage?{imageUrl:authoredImage}:{}),
      customTestCases: attachedSamples.length?attachedSamples:publicTestcases(problem.problem?.testcases)
    };

    if (problem.isMCQ && problem.interviewQuestion) {
      response.interviewQuestion = {
        id: problem.interviewQuestion.id,
        prompt: problem.interviewQuestion.prompt,
        options: problem.interviewQuestion.options || [],
        isMultiple: problem.interviewQuestion.isMultiple,
        mcqTimeLimitSeconds: problem.mcqTimeLimitSeconds
      };
    }

    if (problem.externalUrl && !problem.isMCQ) {
      // A server-side HEAD request cannot establish browser/account access.
      // The user opens the official site in their own browser, with no proxy.
      try { response.redirectUrl=validateExternalProblemUrl(problem.externalUrl);response.requiresRedirect=true; }
      catch { response.externalUrl=null;response.redirectUrl=null;response.requiresRedirect=false; }
    }

    res.json(response);
}
