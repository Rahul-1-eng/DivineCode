import { z } from 'zod';

export const contestAnnouncementInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  message: z.string().trim().min(1).max(2000)
}).strict();

export const contestClarificationQuestionSchema = z.object({
  question: z.string().trim().min(1).max(2000)
}).strict();

export const contestClarificationAnswerSchema = z.object({
  answer: z.string().trim().min(1).max(2000)
}).strict();

export function parseContestAnnouncementInput(input: unknown) {
  return contestAnnouncementInputSchema.safeParse(input);
}

export function parseContestClarificationQuestion(input: unknown) {
  return contestClarificationQuestionSchema.safeParse(input);
}

export function parseContestClarificationAnswer(input: unknown) {
  return contestClarificationAnswerSchema.safeParse(input);
}
