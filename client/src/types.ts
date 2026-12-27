export type Role = "FAN" | "ADMIN";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
};

export type Score = {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
};

export type Ball = {
  id: string;
  matchId: string;
  cycle: number;
  seq: number;
  innings: number;
  overNumber: number;
  ballNumber: number;
  batsman: string;
  bowler: string;
  runs: number;
  extras: number;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  dismissalType: string | null;
  commentary: string | null;
  createdAt: string;
};

export type Match = {
  id: string;
  name: string;
  teamA: string;
  teamB: string;
  status: "LIVE" | "COMPLETED" | "UPCOMING";
  currentInnings: number;
  cycle: number;
  createdAt: string;
  score: Score;
};

export type Prediction = {
  id: string;
  cycle: number;
  innings: number;
  over: number;
  bucket: "0-5" | "6-10" | "11+";
  points: number;
  createdAt: string;
};

export type LeaderboardEntry = {
  userId: string;
  name: string;
  points: number;
  correct: number;
  rank: number;
};

export type ChatMessage = {
  id: string;
  userId: string;
  text: string;
  createdAt: string;
  user: { id: string; name: string };
};
