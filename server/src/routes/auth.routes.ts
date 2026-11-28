import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { hashPassword, signToken, verifyPassword } from "../services/auth.service.js";

const router = Router();
const credentials = z.object({ email: z.string().email().transform((s) => s.toLowerCase()), password: z.string().min(8) });

router.post("/register", async (req, res) => {
  const data = credentials.extend({ name: z.string().trim().min(2).max(80) }).parse(req.body);
  const exists = await prisma.user.findUnique({ where: { email: data.email } });
  if (exists) throw new AppError(409, "EMAIL_EXISTS", "Korisnik s tim emailom već postoji.");
  const user = await prisma.user.create({ data: { name: data.name, email: data.email, passwordHash: await hashPassword(data.password) } });
  const token = signToken({ userId: user.id, role: user.role });
  res.status(201).json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

router.post("/login", async (req, res) => {
  const data = credentials.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: data.email } });
  if (!user || !(await verifyPassword(data.password, user.passwordHash))) throw new AppError(401, "INVALID_CREDENTIALS", "Email ili lozinka nisu ispravni.");
  const token = signToken({ userId: user.id, role: user.role });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

export default router;
