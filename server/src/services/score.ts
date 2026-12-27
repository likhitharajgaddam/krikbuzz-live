export type Delivery = {
  runs: number;
  extras: number;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
};

export type Score = {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
};

export function calculateScore(deliveries: Delivery[]): Score {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  for (const ball of deliveries) {
    runs += ball.totalRuns;
    wickets += ball.isWicket ? 1 : 0;
    if (ball.isLegal) legalBalls += 1;
  }
  const completeOvers = Math.floor(legalBalls / 6);
  const ballsInOver = legalBalls % 6;
  const overs = `${completeOvers}.${ballsInOver}`;
  return {
    runs,
    wickets,
    legalBalls,
    overs,
    runRate: legalBalls === 0 ? 0 : Number(((runs * 6) / legalBalls).toFixed(2)),
  };
}

export function formatOverNumber(overNumber: number, ballNumber: number): string {
  return `${overNumber}.${ballNumber}`;
}
