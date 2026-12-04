import { SimilarityReviewStatus } from '@prisma/client';
import { createSimilarityReviewUpdate, parseSimilarityReviewStatus } from './similarityReview';

describe('similarity review state', () => {
  it('accepts only known review statuses', () => {
    expect(parseSimilarityReviewStatus('REVIEWED')).toBe(SimilarityReviewStatus.REVIEWED);
    expect(parseSimilarityReviewStatus('DISMISSED')).toBe(SimilarityReviewStatus.DISMISSED);
    expect(parseSimilarityReviewStatus('approved')).toBeNull();
    expect(parseSimilarityReviewStatus(['REVIEWED'])).toBeNull();
  });

  it('clears reviewer details when reopening and records them on a review decision', () => {
    expect(createSimilarityReviewUpdate(SimilarityReviewStatus.PENDING, 'admin-1')).toEqual({
      reviewStatus: SimilarityReviewStatus.PENDING,
      reviewedAt: null,
      reviewedById: null
    });

    const reviewed = createSimilarityReviewUpdate(SimilarityReviewStatus.REVIEWED, 'admin-1');
    expect(reviewed.reviewStatus).toBe(SimilarityReviewStatus.REVIEWED);
    expect(reviewed.reviewedById).toBe('admin-1');
    expect(reviewed.reviewedAt).toBeInstanceOf(Date);
  });
});
