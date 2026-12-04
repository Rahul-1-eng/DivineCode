import { calculateGlicko2Ratings } from './glicko2';

describe('calculateGlicko2Ratings', () => {
  it('moves a higher-placed player up and a lower-placed player down', () => {
    const updates = calculateGlicko2Ratings([
      { userId: 'winner', rank: 1 },
      { userId: 'loser', rank: 2 }
    ]);

    expect(updates[0].ratingAfter).toBeGreaterThan(updates[0].ratingBefore);
    expect(updates[1].ratingAfter).toBeLessThan(updates[1].ratingBefore);
    expect(updates[0].deviationAfter).toBeLessThan(updates[0].deviationBefore);
    expect(updates.every((update) => Number.isFinite(update.volatilityAfter))).toBe(true);
  });

  it('treats tied ranks symmetrically for equal starting ratings', () => {
    const updates = calculateGlicko2Ratings([
      { userId: 'a', rank: 1 },
      { userId: 'b', rank: 1 }
    ]);

    expect(updates[0].ratingAfter).toBeCloseTo(updates[1].ratingAfter, 8);
    expect(updates[0].deviationAfter).toBeCloseTo(updates[1].deviationAfter, 8);
  });

  it('does not compare teammates or change ratings when there are no opponents', () => {
    const updates = calculateGlicko2Ratings([
      { userId: 'a', rank: 1, teamId: 'team-1', rating: 1600, deviation: 80 },
      { userId: 'b', rank: 2, teamId: 'team-1', rating: 1450, deviation: 120 }
    ]);

    expect(updates[0].ratingAfter).toBe(1600);
    expect(updates[0].deviationAfter).toBe(80);
    expect(updates[1].ratingAfter).toBe(1450);
    expect(updates[1].deviationAfter).toBe(120);
  });
});
