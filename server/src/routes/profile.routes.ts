import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.use(requireAuth);

router.get("/", async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.auth!.userId },
    select: { id: true, name: true, email: true, role: true, createdAt: true },
  });

  res.json(user);
});

router.patch("/", async (req, res) => {
  const data = z
    .object({
      name: z.string().trim().min(2).max(80).optional(),

      email: z
        .string()
        .trim()
        .email()
        .max(254)
        .transform((value) => value.toLowerCase())
        .optional(),
    })
    .strict()
    .refine(
      (value) => Object.keys(value).length > 0,
      "Potrebno je navesti barem jedno polje.",
    )
    .parse(req.body);

  const user = await prisma.user.update({
    where: { id: req.auth!.userId },
    data,
    select: { id: true, name: true, email: true, role: true, createdAt: true },
  });

  res.json(user);
});

export default router;
