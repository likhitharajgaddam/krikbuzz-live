import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors.js";
import { verifyToken, type AuthUser } from "../lib/auth.js";

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header("authorization");
  if (!header?.startsWith("Bearer ")) {
    throw new AppError(401, "Authentication required", "UNAUTHORIZED");
  }
  try {
    req.user = verifyToken(header.slice(7));
    next();
  } catch {
    next(new AppError(401, "Invalid or expired token", "UNAUTHORIZED"));
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.user?.role !== "ADMIN") {
    throw new AppError(403, "Admin access required", "FORBIDDEN");
  }
  next();
}
