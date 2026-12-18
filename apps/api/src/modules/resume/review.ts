import { evaluate, evaluationInput } from './evaluate';

type Answer = {
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[];
};
type Generate = (body: ReturnType<typeof evaluationInput>, timeout: number) => Promise<Answer>;

export async function reviewResume(resume: string, generate: Generate) {
  const deadline = Date.now() + 45000;
  const input = evaluationInput(resume);
  for (let attempt = 0; attempt < 2; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < 1000) break;
    const answer = await generate(input, remaining);
    const candidate = answer.candidates?.[0];
    if (Date.now() >= deadline || answer.promptFeedback?.blockReason ||
        !candidate || (candidate.finishReason && candidate.finishReason !== 'STOP')) break;
    const raw = candidate.content?.parts?.map(part => part.text || '').join('').trim();
    if (!raw) break;
    const json = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1] ?? raw;
    try {
      return evaluate(JSON.parse(json));
    } catch {
      // Retry only content validation. Parser errors may include private text.
    }
  }
  throw new Error('Unable to validate the résumé review.');
}
