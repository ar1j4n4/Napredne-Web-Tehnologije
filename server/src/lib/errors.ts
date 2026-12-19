import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export function notFound(_req: Request, _res: Response, next: NextFunction) {
  next(new AppError(404, "NOT_FOUND", "Traženi resurs ne postoji."));
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (error instanceof AppError) {
    return res
      .status(error.statusCode)
      .json({
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
        },
      });
  }
  if (error instanceof ZodError) {
    return res
      .status(400)
      .json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Podaci nisu ispravni.",
          details: error.flatten(),
        },
      });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002")
      return res
        .status(409)
        .json({
          error: { code: "CONFLICT", message: "Vrijednost već postoji." },
        });
    if (error.code === "P2003")
      return res
        .status(409)
        .json({
          error: {
            code: "CONFLICT",
            message: "Resurs se koristi i ne može se obrisati.",
          },
        });
    if (error.code === "P2025")
      return res
        .status(404)
        .json({
          error: { code: "NOT_FOUND", message: "Traženi resurs ne postoji." },
        });
  }

  if (
    error &&
    typeof error === "object" &&
    "status" in error &&
    error.status === 413
  ) {
    return res.status(413).json({
      error: {
        code: "IMAGE_TOO_LARGE",
        message: "Slika ne smije biti veća od 4 MB.",
      },
    });
  }

  console.error(error);

  return res
    .status(500)
    .json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Dogodila se neočekivana greška poslužitelja.",
      },
    });
}
