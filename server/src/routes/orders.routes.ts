import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { createBasicOrder, cancelOrderAtomic } from "../services/order.service.js";
import { AppError } from "../lib/errors.js";
import { emitToUser,emitToKitchen, emitToManagers } from "../sockets/realtime.js";

const r = Router();

r.use(requireAuth, requireRole("CUSTOMER"));
const body = z.object({ pickupSlotId: z.string().min(1), items: z.array(z.object({
  mealId: z.string().min(1), quantity: z.number().int().min(1).max(20)
})).min(1).max(20) });

r.post("/", async (req, res) => {
  const key = req.get("Idempotency-Key");
  if (key !== undefined && !/^[a-zA-Z0-9._:-]{8,128}$/.test(key)) {
    throw new AppError(400, "INVALID_IDEMPOTENCY_KEY", "Ključ mora imati 8–128 dopuštenih znakova.");
  }
  const result = await createBasicOrder(req.auth!.userId, body.parse(req.body), key);
  // Preserve Phase-2 response shape. A replay uses 200; new order uses 201.
  if (!result.replayed) {
    emitToKitchen("order:updated", {id:result.order.id,status:result.order.status});
    emitToUser(req.auth!.userId,"order:updated",{id:result.order.id,status:result.order.status});
    emitToUser(req.auth!.userId,"notification:new",{orderId:result.order.id});
    emitToManagers("order:updated", {
      id: result.order.id,
      status: result.order.status,
    });
  }
  res.setHeader("Idempotency-Replayed", String(result.replayed));
  res.status(result.replayed ? 200 : 201).json(result.order);
});

r.get("/", async (req, res) => res.json(await prisma.order.findMany({
  where: { userId: req.auth!.userId }, include: { pickupSlot: true, items: true }, orderBy: { createdAt: "desc" }
})));

r.post("/:id/cancel", async (req, res) => {
  const result = await cancelOrderAtomic(req.auth!.userId, req.params.id);
  if (!result.replayed) {
    emitToUser(req.auth!.userId,"order:updated",{id:result.order.id,status:result.order.status});
    emitToUser(req.auth!.userId,"notification:new",{orderId:result.order.id});
    emitToKitchen("order:updated",{id:result.order.id,status:result.order.status});
    emitToManagers("order:updated", {
      id: result.order.id,
      status: result.order.status,
    });
  }
  res.setHeader("Idempotency-Replayed", String(result.replayed));
  res.json(result.order);
});

r.get("/:id", async (req, res) => {
  const order = await prisma.order.findFirst({
    where: { id: req.params.id, userId: req.auth!.userId }, include: { pickupSlot: true, items: true }
  });
  if (!order) throw new AppError(404, "ORDER_NOT_FOUND", "Narudžba ne postoji.");
  res.json(order);
});

export default r;