import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { AppError } from "../lib/errors.js";

const r = Router();

r.use(requireAuth);
const query = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(10).default(10),
  unreadOnly: z.enum(["true", "false"]).default("false"),
});

r.get("/", async (req, res) => {
  const q = query.parse(req.query);
  const where = {
    userId: req.auth!.userId,
    ...(q.unreadOnly === "true" ? { readAt: null } : {}),
  };
  const [total, items, unread] = await prisma.$transaction([
    prisma.notification.count({ where }),
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    prisma.notification.count({
      where: { userId: req.auth!.userId, readAt: null },
    }),
  ]);
  res.json({
    items,
    unread,
    meta: {
      page: q.page,
      limit: q.limit,
      total,
      pages: Math.ceil(total / q.limit),
    },
  });
});

r.patch("/:id/read", async (req, res) => {
  const updated = await prisma.notification.updateMany({
    where: { id: req.params.id, userId: req.auth!.userId, readAt: null },
    data: { readAt: new Date() },
  });
  const found = await prisma.notification.findFirst({
    where: { id: req.params.id, userId: req.auth!.userId },
  });
  if (!found)
    throw new AppError(404, "NOTIFICATION_NOT_FOUND", "Obavijest ne postoji.");
  res.json(found);
});

r.post("/read-all", async (req, res) => {
  const changed = await prisma.notification.updateMany({
    where: { userId: req.auth!.userId, readAt: null },
    data: { readAt: new Date() },
  });
  res.json({ updated: changed.count });
});

export default r;
