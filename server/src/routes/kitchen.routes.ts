import { OrderStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth, requireRole("KITCHEN"));

const orderDetails = {
  user: { select: { id: true, name: true } },
  pickupSlot: true,
  items: true,
} as const;

router.get("/orders", async (_req, res) => {
  const orders = await prisma.order.findMany({
    where: {
      status: { in: [OrderStatus.CONFIRMED, OrderStatus.PREPARING, OrderStatus.READY] },
    },
    include: orderDetails,
    orderBy: { createdAt: "asc" },
  });
  res.json(orders);
});

const statusBody = z.object({
  status: z.enum(["PREPARING", "READY", "PICKED_UP"]),
});

const nextStatus: Partial<Record<OrderStatus, OrderStatus>> = {
  CONFIRMED: OrderStatus.PREPARING,
  PREPARING: OrderStatus.READY,
  READY: OrderStatus.PICKED_UP,
};

router.patch("/orders/:id/status", async (req, res) => {
  const { status } = statusBody.parse(req.body);
  const order = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!order) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Narudžba ne postoji.");
  }
  if (nextStatus[order.status] !== status) {
    throw new AppError(
      409,
      "INVALID_STATUS_TRANSITION",
      `Iz ${order.status} nije dopušten prijelaz u ${status}.`
    );
  }
  const updated = await prisma.order.update({
    where: { id: order.id },
    data: { status },
    include: orderDetails,
  });
  res.json(updated);
});

export default router;
