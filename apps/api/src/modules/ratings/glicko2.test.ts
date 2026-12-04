import { calculateGlicko2Ratings, calculateGlicko2Rating, previewGlicko2Placement } from './glicko2';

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

  it('calculates one player update without computing updates for the entire field', () => {
    const entries = [
      { userId: 'target', rank: 2 },
      { userId: 'winner', rank: 1 },
      { userId: 'loser', rank: 3 }
    ];
    expect(calculateGlicko2Rating(entries[0], entries))
      .toEqual(calculateGlicko2Ratings(entries)[0]);
  });

  it('previews a simulated placement against the field rating order', () => {
    const entries = [
      { userId: 'target', rating: 1500, rank: 1 },
      { userId: 'higher-rated', rating: 1800, rank: 2 },
      { userId: 'lower-rated', rating: 1200, rank: 3 }
    ];
    const firstPlace = previewGlicko2Placement(entries, 'target', 1);
    const lastPlace = previewGlicko2Placement(entries, 'target', 3);

    expect(firstPlace.ratingAfter).toBeGreaterThan(firstPlace.ratingBefore);
    expect(lastPlace.ratingAfter).toBeLessThan(lastPlace.ratingBefore);
    expect(() => previewGlicko2Placement(entries, 'target', 4))
      .toThrow('Predicted rank must be within the participant count');
    expect(() => previewGlicko2Placement(entries, 'missing', 1))
      .toThrow('Rated contest participant not found');
  });
});
