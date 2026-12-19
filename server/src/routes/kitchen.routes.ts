import { OrderStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { updateKitchenStatus, markNoShowAtomic } from "../services/order.service.js";
import { emitToUser, emitToKitchen, emitToManagers } from "../sockets/realtime.js";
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
  status: z.enum(["PREPARING", "READY", "PICKED_UP", "NO_SHOW"]),
});

router.patch("/orders/:id/status", async (req, res) => {
  const { status } = statusBody.parse(req.body);

  if (status === "NO_SHOW") {
    const result = await markNoShowAtomic(req.params.id);

    if (result.changed) {
      emitToUser(result.order.userId, "order:updated", {
        id: result.order.id,
        status: result.order.status,
      });

      emitToUser(result.order.userId, "notification:new", {
        orderId: result.order.id,
      });

      emitToKitchen("order:updated", {
        id: result.order.id,
        status: result.order.status,
      });

      emitToManagers("order:updated", {
        id: result.order.id,
        status: result.order.status,
      });
    }

    return res.json(result.order);
  }

  const updated = await updateKitchenStatus(
    req.params.id,
    status as OrderStatus
  );

  const payload = {
    id: updated.id,
    status: updated.status,
  };

  emitToUser(updated.userId, "order:updated", payload);
  emitToUser(updated.userId, "notification:new", {
    orderId: updated.id,
  });
  emitToKitchen("order:updated", payload);
  emitToManagers("order:updated", payload);

  res.json(updated);
});

export default router;