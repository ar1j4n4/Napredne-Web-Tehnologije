import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { hashPassword, signToken, verifyPassword } from "../services/auth.service.js";

const router = Router();
// Simple per-process/IP rate limit. Keep trust proxy OFF unless an actual trusted proxy is configured.
export function createAuthLimiter(
  limit = 10,
  windowMs = 15 * 60_000,
  now: () => number = Date.now,
) {
  const attempts = new Map<string, { count: number; resetAt: number }>();

  return (
    req: import("express").Request,
    res: import("express").Response,
    next: import("express").NextFunction,
  ) => {
    const time = now();
    const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";

    if (attempts.size > 2000)
      for (const [key, value] of attempts)
        if (value.resetAt <= time) attempts.delete(key);

    let record = attempts.get(ip);

    if (!record || record.resetAt <= time) {
      record = { count: 0, resetAt: time + windowMs };
      attempts.set(ip, record);
    }
    record.count++;

    if (record.count > limit) {
      res.setHeader(
        "Retry-After",
        String(Math.max(1, Math.ceil((record.resetAt - time) / 1000))),
      );
      res
        .status(429)
        .json({
          error: {
            code: "RATE_LIMITED",
            message: "Previše pokušaja. Pokušajte ponovno kasnije.",
          },
        });
      return;
    }
    next();
  };
}

const credentials = z.object({
  email: z
    .string()
    .email()
    .max(254)
    .transform((s) => s.toLowerCase()),
  password: z
    .string()
    .min(8)
    .max(128)
    .refine(
      (s) => Buffer.byteLength(s, "utf8") <= 72,
      "Lozinka smije imati najviše 72 UTF-8 bajta.",
    ),
}).strict();

router.use(createAuthLimiter());

router.post("/register", async (req, res) => {
  const data = credentials
    .extend({ name: z.string().trim().min(2).max(80) })
    .parse(req.body);
  const exists = await prisma.user.findUnique({ where: { email: data.email } });

  if (exists)
    throw new AppError(
      409,
      "EMAIL_EXISTS",
      "Korisnik s tim emailom već postoji.",
    );
  const user = await prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      passwordHash: await hashPassword(data.password),
    },
  });
  res
    .status(201)
    .json({
      token: signToken({ userId: user.id, role: user.role }),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
});

router.post("/login", async (req, res) => {
  const data = credentials.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: data.email } });
  if (!user || !(await verifyPassword(data.password, user.passwordHash)))
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      "Email ili lozinka nisu ispravni.",
    );
  res.json({
    token: signToken({ userId: user.id, role: user.role }),
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
});

export default router;
