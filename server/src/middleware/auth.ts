import type { NextFunction, Request, Response } from "express";
import type { Role } from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { verifyToken } from "../services/auth.service.js";

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  const header = req.header("authorization");

  if (!header?.startsWith("Bearer "))
    return next(new AppError(401, "UNAUTHENTICATED", "Potrebna je prijava."));
  try {
    const token = verifyToken(header.slice(7));
    if (
      !token.userId ||
      !["CUSTOMER", "KITCHEN", "MANAGER"].includes(token.role)
    ) {
      return next(new AppError(401, "INVALID_TOKEN", "Sesija nije valjana."));
    }

    const user = await prisma.user.findUnique({
      where: { id: token.userId },
      select: { role: true },
    });
    if (!user || user.role !== token.role)
      return next(
        new AppError(
          401,
          "SESSION_REVOKED",
          "Sesija je opozvana. Prijavite se ponovno.",
        ),
      );

    req.auth = { userId: token.userId, role: user.role };
    next();

  } catch (error) {
    // DB failures must remain server errors, not masquerade as an expired token.
    if (error instanceof AppError) return next(error);
    if (
      error instanceof Error &&
      (error.name === "JsonWebTokenError" ||
        error.name === "TokenExpiredError" ||
        error.name === "NotBeforeError")
    )
      return next(
        new AppError(
          401,
          "INVALID_TOKEN",
          "Sesija nije valjana ili je istekla.",
        ),
      );
    return next(error);
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth)
      return next(new AppError(401, "UNAUTHENTICATED", "Potrebna je prijava."));
    if (!roles.includes(req.auth.role))
      return next(
        new AppError(403, "FORBIDDEN", "Nemate pravo pristupa ovoj funkciji."),
      );
    next();
  };
}
