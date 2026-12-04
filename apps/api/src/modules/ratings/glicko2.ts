const RATING_SCALE = 173.7178;
const DEFAULT_RATING = 1500;
const DEFAULT_DEVIATION = 350;
const DEFAULT_VOLATILITY = 0.06;
const TAU = 0.5;
const EPSILON = 0.000001;

export type Glicko2Entry = {
  userId: string;
  rating?: number | null;
  deviation?: number | null;
  volatility?: number | null;
  rank: number;
  teamId?: string | null;
};

export type Glicko2Update = {
  userId: string;
  ratingBefore: number;
  ratingAfter: number;
  deviationBefore: number;
  deviationAfter: number;
  volatilityBefore: number;
  volatilityAfter: number;
};

function g(phi: number) {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

function expectedScore(mu: number, opponentMu: number, opponentPhi: number) {
  return 1 / (1 + Math.exp(-g(opponentPhi) * (mu - opponentMu)));
}

function volatilityAfter(phi: number, variance: number, delta: number, volatility: number) {
  const a = Math.log(volatility * volatility);
  const f = (x: number) =>
    (Math.exp(x) * (delta * delta - phi * phi - variance - Math.exp(x))) /
      (2 * Math.pow(phi * phi + variance + Math.exp(x), 2)) -
    (x - a) / (TAU * TAU);

  let lower = a;
  let upper: number;
  if (delta * delta > phi * phi + variance) {
    upper = Math.log(delta * delta - phi * phi - variance);
  } else {
    let step = 1;
    while (f(a - step * TAU) < 0) step += 1;
    upper = a - step * TAU;
  }

  let fLower = f(lower);
  let fUpper = f(upper);
  while (Math.abs(upper - lower) > EPSILON) {
    const candidate = lower + ((lower - upper) * fLower) / (fUpper - fLower);
    const fCandidate = f(candidate);
    if (fCandidate * fUpper <= 0) {
      lower = upper;
      fLower = fUpper;
    } else {
      fLower /= 2;
    }
    upper = candidate;
    fUpper = fCandidate;
  }
  return Math.exp(lower / 2);
}

export function calculateGlicko2Rating(entry: Glicko2Entry, entries: Glicko2Entry[]): Glicko2Update {
  const ratingBefore = entry.rating ?? DEFAULT_RATING;
  const deviationBefore = entry.deviation ?? DEFAULT_DEVIATION;
  const volatilityBefore = entry.volatility ?? DEFAULT_VOLATILITY;
  const mu = (ratingBefore - DEFAULT_RATING) / RATING_SCALE;
  const phi = deviationBefore / RATING_SCALE;

  const opponents = entries.filter((opponent) =>
    opponent.userId !== entry.userId &&
    !(entry.teamId && opponent.teamId === entry.teamId)
  );

  if (!opponents.length) {
    return {
      userId: entry.userId,
      ratingBefore,
      ratingAfter: ratingBefore,
      deviationBefore,
      deviationAfter: deviationBefore,
      volatilityBefore,
      volatilityAfter: volatilityBefore
    };
  }

  const opponentResults = opponents.map((opponent) => {
    const opponentRating = opponent.rating ?? DEFAULT_RATING;
    const opponentDeviation = opponent.deviation ?? DEFAULT_DEVIATION;
    const opponentMu = (opponentRating - DEFAULT_RATING) / RATING_SCALE;
    const opponentPhi = opponentDeviation / RATING_SCALE;
    const score = entry.rank < opponent.rank ? 1 : entry.rank === opponent.rank ? 0.5 : 0;
    return {
      opponentMu,
      opponentPhi,
      score,
      expected: expectedScore(mu, opponentMu, opponentPhi)
    };
  });

  const variance = 1 / opponentResults.reduce(
    (sum, result) => sum + Math.pow(g(result.opponentPhi), 2) * result.expected * (1 - result.expected),
    0
  );
  const delta = variance * opponentResults.reduce(
    (sum, result) => sum + g(result.opponentPhi) * (result.score - result.expected),
    0
  );
  const volatility = volatilityAfter(phi, variance, delta, volatilityBefore);
  const phiStar = Math.sqrt(phi * phi + volatility * volatility);
  const phiAfter = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / variance);
  const muAfter = mu + phiAfter * phiAfter * opponentResults.reduce(
    (sum, result) => sum + g(result.opponentPhi) * (result.score - result.expected),
    0
  );

  return {
    userId: entry.userId,
    ratingBefore,
    ratingAfter: muAfter * RATING_SCALE + DEFAULT_RATING,
    deviationBefore,
    deviationAfter: phiAfter * RATING_SCALE,
    volatilityBefore,
    volatilityAfter: volatility
  };
}

export function calculateGlicko2Ratings(entries: Glicko2Entry[]): Glicko2Update[] {
  return entries.map((entry) => calculateGlicko2Rating(entry, entries));
}

export function previewGlicko2Placement(
  entries: Glicko2Entry[],
  userId: string,
  predictedRank: number
): Glicko2Update {
  if (!Number.isInteger(predictedRank) || predictedRank < 1 || predictedRank > entries.length) {
    throw new Error('Predicted rank must be within the participant count');
  }
  const target = entries.find((entry) => entry.userId === userId);
  if (!target) throw new Error('Rated contest participant not found');

  const opponents = entries
    .filter((entry) => entry.userId !== userId)
    .sort((left, right) =>
      (right.rating ?? DEFAULT_RATING) - (left.rating ?? DEFAULT_RATING) ||
      left.userId.localeCompare(right.userId)
    );
  const simulatedOpponents = opponents.map((entry, index) => ({
    ...entry,
    rank: index + 1 >= predictedRank ? index + 2 : index + 1
  }));
  return calculateGlicko2Rating({ ...target, rank: predictedRank }, simulatedOpponents);
}
