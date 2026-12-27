import { z } from "zod";
import { config } from "dotenv";

config({ path: "../.env" });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().default("postgresql://localhost:5432/krikbuzz"),
  JWT_SECRET: z.string().min(16).default("development-secret-change-me"),
  CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
  FRONTEND_URL: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-2.0-flash"),
});

export const env = envSchema.parse(process.env);

export function productionOrigin(value: string): string {
  if (/^https?:\/\//i.test(value)) return value.replace(/\/$/, "");
  return `https://${value.replace(/\/$/, "")}`;
}

export function frontendOrigin(): string {
  return productionOrigin(env.FRONTEND_URL ?? env.CLIENT_ORIGIN);
}
