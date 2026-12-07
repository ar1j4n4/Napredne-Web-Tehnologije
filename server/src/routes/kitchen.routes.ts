import { OrderStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { updateKitchenStatus } from "../services/order.service.js";
import { emitToUser, emitToKitchen } from "../sockets/realtime.js";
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

router.patch("/orders/:id/status", async (req, res) => {
  const { status } = statusBody.parse(req.body);
  const updated = await updateKitchenStatus(req.params.id, status as OrderStatus);
  emitToUser(updated.userId,"order:updated",{id:updated.id,status:updated.status});
  emitToUser(updated.userId,"notification:new",{orderId:updated.id});
  emitToKitchen("order:updated",{id:updated.id,status:updated.status});
  res.json(updated);
});

export default router;
