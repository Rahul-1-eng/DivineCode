export type DuelRatingChange = {
  old: number;
  new: number;
  delta: number;
};

export function calculateDuelEloChanges(ratingA: number, ratingB: number, scoreA: 0 | 0.5 | 1) {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  const expectedB = 1 - expectedA;
  const deltaA = Math.round(32 * (scoreA - expectedA));
  const deltaB = Math.round(32 * ((1 - scoreA) - expectedB));

  const playerA: DuelRatingChange = { old: ratingA, new: ratingA + deltaA, delta: deltaA };
  const playerB: DuelRatingChange = { old: ratingB, new: ratingB + deltaB, delta: deltaB };
  return { playerA, playerB };
}
