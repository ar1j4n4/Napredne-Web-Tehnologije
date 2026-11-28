import type { NextFunction, Request, Response } from "express";
import type { Role } from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { verifyToken } from "../services/auth.service.js";

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.header("authorization");
  if (!header?.startsWith("Bearer ")) return next(new AppError(401, "UNAUTHENTICATED", "Potrebna je prijava."));
  try {
    req.auth = verifyToken(header.slice(7));
    next();
  } catch {
    next(new AppError(401, "INVALID_TOKEN", "Sesija nije valjana ili je istekla."));
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(new AppError(401, "UNAUTHENTICATED", "Potrebna je prijava."));
    if (!roles.includes(req.auth.role)) return next(new AppError(403, "FORBIDDEN", "Nemate pravo pristupa ovoj funkciji."));
    next();
  };
}
