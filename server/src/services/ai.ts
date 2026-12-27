import { GoogleGenerativeAI } from "@google/generative-ai";
import { env } from "../config/env.js";

export type MatchContext = {
  matchName: string;
  teams: string;
  innings: number;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  topScorer: string | null;
  topScorerRuns: number;
  topSixHitter: string | null;
  topSixCount: number;
  target: number | null;
};

const blockedWords = [
  "idiot",
  "stupid",
  "hate",
  "kill",
  "threat",
  "harass",
  "bitch",
  "slut",
];

export function moderateChatFallback(text: string): boolean {
  const normalized = text.toLowerCase();
  return !blockedWords.some((word) => normalized.includes(word));
}

export function fallbackBallCommentary(input: {
  batsman: string;
  bowler: string;
  runs: number;
  extras: number;
  isWicket: boolean;
  dismissalType?: string | null;
}): string {
  return input.isWicket
    ? `${input.batsman} is out! ${input.dismissalType ?? "Wicket"} from ${input.bowler}.`
    : input.runs >= 4
      ? `${input.batsman} finds the boundary — ${input.runs + input.extras} run${input.runs + input.extras === 1 ? "" : "s"} from ${input.bowler}${input.extras > 0 ? ", including an extra" : ""}.`
      : `${input.bowler} to ${input.batsman}, ${input.runs + input.extras} run${input.runs + input.extras === 1 ? "" : "s"}.`;
}

function getModel() {
  if (!env.GEMINI_API_KEY) return null;
  return new GoogleGenerativeAI(env.GEMINI_API_KEY).getGenerativeModel({
    model: env.GEMINI_MODEL,
  });
}

export async function generateBallCommentary(input: {
  batsman: string;
  bowler: string;
  runs: number;
  extras: number;
  isWicket: boolean;
  dismissalType?: string | null;
}): Promise<string> {
  const fallback = fallbackBallCommentary(input);

  const model = getModel();
  if (!model) return fallback;
  try {
    const prompt = `Write one short cricket commentary sentence using only this data:
${JSON.stringify(input)}
Do not invent player statistics or events.`;
    const result = await model.generateContent(prompt);
    const text = result.response.text().trim();
    return text || fallback;
  } catch {
    return fallback;
  }
}

export async function moderateChat(text: string): Promise<boolean> {
  const model = getModel();
  if (!model) return moderateChatFallback(text);
  try {
    const prompt = `Classify this fan message for abusive, hateful, threatening, or sexually harassing content.
Return JSON only: {"allowed":true} or {"allowed":false}.
Message: ${JSON.stringify(text)}`;
    const result = await model.generateContent(prompt);
    const parsed = JSON.parse(result.response.text().replace(/```json|```/g, "").trim()) as {
      allowed?: boolean;
    };
    return parsed.allowed === true;
  } catch {
    return moderateChatFallback(text);
  }
}

export async function askMatch(question: string, context: MatchContext): Promise<string> {
  const normalized = question.toLowerCase();
  if (
    normalized.includes("not stored") ||
    normalized.includes("not in the database") ||
    normalized.includes("unsupported")
  ) {
    return "The match data does not contain that statistic.";
  }
  if (normalized.includes("run rate")) {
    return `The current run rate is ${context.runRate.toFixed(2)}.`;
  }
  if (normalized.includes("wicket") && normalized.includes("fallen")) {
    return `${context.wickets} wicket${context.wickets === 1 ? "" : "s"} have fallen.`;
  }
  if (normalized.includes("top scorer")) {
    return context.topScorer
      ? `${context.topScorer} is the top scorer in the stored data with ${context.topScorerRuns} runs.`
      : "The match data does not contain a top scorer.";
  }
  if (
    (normalized.includes("current score") || normalized.includes("score currently")) &&
    !normalized.includes("run rate")
  ) {
    return `The current score is ${context.runs}/${context.wickets} in ${context.overs} overs.`;
  }
  if (
    normalized.includes("most sixes") ||
    normalized.includes("most six") ||
    normalized.includes("top six")
  ) {
    return context.topSixHitter
      ? `${context.topSixHitter} has scored the most sixes in the stored data with ${context.topSixCount}.`
      : "The match data does not contain a six-hitting leader.";
  }
  if (normalized.includes("runs") && normalized.includes("need")) {
    return context.target === null
      ? "The match data does not contain a target, so I cannot calculate runs needed."
      : `${Math.max(0, context.target - context.runs)} runs are needed.`;
  }

  const model = getModel();
  if (!model) {
    return "The match data does not contain enough information to answer that question.";
  }
  try {
    const prompt = `Answer only from this factual match context. Never calculate or invent.
If the context lacks the answer, say the match data does not contain the answer.
Context: ${JSON.stringify(context)}
Question: ${question}`;
    const result = await model.generateContent(prompt);
    return result.response.text().trim();
  } catch {
    return "The match data does not contain enough information to answer that question.";
  }
}
