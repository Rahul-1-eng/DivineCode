import { evaluate, evaluationInput } from './evaluate';

type Answer = {
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
};
type Generate = (body: ReturnType<typeof evaluationInput>, timeout: number) => Promise<Answer>;
type Failure = 'provider'|'timeout'|'blocked'|'empty'|'incomplete'|'invalid';
export class ResumeReviewError extends Error {
  constructor(readonly reason:Failure, readonly httpStatus?:number) {
    super('Unable to complete the résumé review.');
    this.name='ResumeReviewError';
  }
}

export async function reviewResume(resume: string, generate: Generate) {
  const deadline = Date.now() + 45000;
  let failure:Failure='invalid';
  let correction=false;
  for (let attempt = 0; attempt < 2; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < 1000) throw new ResumeReviewError('timeout');
    let answer:Answer;
    try { answer=await generate(evaluationInput(resume,correction),remaining); }
    catch(error:unknown) {
      const status=(error as {response?:{status?:unknown}})?.response?.status;
      // Provider availability failure is retried once within the original
      // request budget. Never repeat rate-limit/auth/safety failures, or a timeout.
      if(attempt===0 && typeof status==='number' && [502,503,504].includes(status)
        && deadline-Date.now()>2000){
        await new Promise(resolve=>setTimeout(resolve,300));
        continue;
      }
      throw new ResumeReviewError(Date.now()>=deadline?'timeout':'provider',
        typeof status==='number'&&Number.isInteger(status)&&status>=100&&status<=599?status:undefined);
    }
    if(Date.now()>=deadline)throw new ResumeReviewError('timeout');
    const candidate = answer?.candidates?.[0];
    if (answer?.promptFeedback?.blockReason) throw new ResumeReviewError('blocked');
    if (!candidate) throw new ResumeReviewError('empty');
    if (candidate.finishReason === 'MAX_TOKENS') {
      failure='incomplete'; correction=true;
      continue;
    }
    // Do not retry content filtering, safety, recitation or other non-success terminations.
    if (candidate.finishReason && candidate.finishReason !== 'STOP') throw new ResumeReviewError('blocked');
    const raw = candidate.content?.parts?.filter(part=>!part.thought&&typeof part.text==='string')
      .map(part=>part.text).join('').trim();
    if (!raw) { failure='empty'; correction=true; continue; }
    const json = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1] ?? raw;
    try { return evaluate(JSON.parse(json)); }
    catch { failure='invalid'; correction=true; }
  }
  throw new ResumeReviewError(failure);
}
