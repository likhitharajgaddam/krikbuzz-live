import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../config/env.js";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: "FAN" | "ADMIN";
};

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function createToken(user: AuthUser): string {
  const options: SignOptions = { expiresIn: "7d" };
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    env.JWT_SECRET,
    options,
  );
}

export function verifyToken(token: string): AuthUser {
  const payload = jwt.verify(token, env.JWT_SECRET);
  if (typeof payload !== "object" || !payload.sub || !payload.email || !payload.role) {
    throw new Error("Invalid token");
  }
  return {
    id: String(payload.sub),
    name: "",
    email: String(payload.email),
    role: payload.role === "ADMIN" ? "ADMIN" : "FAN",
  };
}
