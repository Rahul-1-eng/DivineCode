import { z } from 'zod';

export const recruiterTurnInputSchema = z.object({
  userResponse: z.string().min(1).max(4000),
  codeSnapshot: z.string().max(4000).optional(),
  executionResult: z.string().max(1200).optional()
});
export const recruiterTurnRequestIdSchema = z.string().uuid();

const scoreSchema = z.preprocess(
  (value) => typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
  z.number().finite().transform((value) => Math.max(0, Math.min(100, Math.round(value))))
);

const boundedStringList = z.array(z.string().trim().min(1).max(500)).max(20).transform((items) => items.slice(0, 6)).default([]);

const recruiterTurnEvaluationFields = z.object({
  speech: z.string().trim().min(10).max(2000),
  technicalScore: scoreSchema,
  fluencyScore: scoreSchema,
  concludeRound: z.boolean(),
  roundPassed: z.boolean().nullable().optional(),
  correctnessScore: scoreSchema.optional(),
  complexityScore: scoreSchema.optional(),
  communicationScore: scoreSchema.optional(),
  hintProvided: z.boolean().optional()
});

function normalizeRecruiterTurnEvaluation<T extends { concludeRound: boolean; roundPassed?: boolean | null }>(evaluation: T) {
  return {
  ...evaluation,
  roundPassed: evaluation.concludeRound ? evaluation.roundPassed === true : null
  };
}

export const recruiterTurnEvaluationSchema = recruiterTurnEvaluationFields.transform(normalizeRecruiterTurnEvaluation);

export const recruiterScorecardTurnEvaluationSchema = recruiterTurnEvaluationFields.extend({
  correctnessScore: scoreSchema,
  complexityScore: scoreSchema,
  communicationScore: scoreSchema,
  hintProvided: z.boolean()
}).transform(normalizeRecruiterTurnEvaluation);

export const sessionReportSchema = z.object({
  verdictSummary: z.string().trim().min(20).max(2000),
  hireRecommendation: z.enum(['STRONG_HIRE', 'HIRE', 'LEAN_HIRE', 'NO_HIRE']),
  overallScore: scoreSchema,
  strengths: boundedStringList,
  weaknesses: boundedStringList,
  roundAnalysis: z.array(z.object({
    round: z.coerce.number().int().min(1).max(3),
    headline: z.string().trim().min(1).max(120),
    analysis: z.string().trim().min(1).max(1000)
  })).max(10).transform((items) => items.slice(0, 3)).default([]),
  actionPlan: boundedStringList
});

export type ValidatedRecruiterTurnEvaluation = z.infer<typeof recruiterTurnEvaluationSchema>;
export type ValidatedRecruiterScorecardTurnEvaluation = z.infer<typeof recruiterScorecardTurnEvaluationSchema>;
export type ValidatedSessionReport = z.infer<typeof sessionReportSchema>;
