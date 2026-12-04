import { SimilarityReviewStatus } from '@prisma/client';

export function parseSimilarityReviewStatus(value: unknown): SimilarityReviewStatus | null {
  if (
    value === SimilarityReviewStatus.PENDING ||
    value === SimilarityReviewStatus.REVIEWED ||
    value === SimilarityReviewStatus.DISMISSED
  ) {
    return value;
  }
  return null;
}

export function createSimilarityReviewUpdate(
  status: SimilarityReviewStatus,
  reviewerId?: string
) {
  const isPending = status === SimilarityReviewStatus.PENDING;
  return {
    reviewStatus: status,
    reviewedAt: isPending ? null : new Date(),
    reviewedById: isPending ? null : reviewerId || null
  };
}
