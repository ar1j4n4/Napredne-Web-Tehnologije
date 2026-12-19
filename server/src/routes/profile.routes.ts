import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.use(requireAuth);

router.get("/", async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, select: { id: true, name: true, email: true, role: true, createdAt: true } });
  res.json(user);
});

router.patch("/", async (req, res) => {
  const data = z.object({ name: z.string().trim().min(2).max(80).optional(), email: z.string().email().transform((s) => s.toLowerCase()).optional() }).refine((x) => Object.keys(x).length > 0).parse(req.body);
  const user = await prisma.user.update({ where: { id: req.auth!.userId }, data, select: { id: true, name: true, email: true, role: true, createdAt: true } });
  res.json(user);
});

export default router;
