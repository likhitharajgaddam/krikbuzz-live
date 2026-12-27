import { AppError } from "../lib/errors.js";

const attempts = new Map<string, number[]>();

export function sanitizeChatText(text: string): string {
  return text.replace(/[\u0000-\u001F\u007F]/g, "").trim();
}

export function enforceChatRateLimit(userId: string): void {
  const now = Date.now();
  const windowStart = now - 10_000;
  const timestamps = (attempts.get(userId) ?? []).filter((time) => time > windowStart);
  if (timestamps.length >= 5) {
    throw new AppError(429, "Too many messages. Please wait.", "RATE_LIMITED");
  }
  timestamps.push(now);
  attempts.set(userId, timestamps);
}
