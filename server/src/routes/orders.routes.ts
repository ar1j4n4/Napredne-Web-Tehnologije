import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { createBasicOrder, cancelOrderAtomic } from "../services/order.service.js";
import { AppError } from "../lib/errors.js";
import { emitToUser, emitToKitchen, emitToManagers } from "../sockets/realtime.js";
import { Prisma, OrderStatus } from "@prisma/client";
import { paginationSchema, paginated } from "../lib/list-query.js";

const r = Router();

r.use(requireAuth, requireRole("CUSTOMER"));

const body = z.object({
  pickupSlotId: z.string().min(1).max(128),

  items: z.array(
    z.object({
      mealId: z.string().min(1).max(128),
      quantity: z.number().int().min(1).max(20),
    }).strict()
  ).min(1).max(20),
}).strict();

r.post("/", async (req, res) => {
  const key = req.get("Idempotency-Key");

  if (!key || !/^[a-zA-Z0-9._:-]{8,128}$/.test(key)) {
    throw new AppError(400, "INVALID_IDEMPOTENCY_KEY", "Obavezan je Idempotency-Key od 8-128 dopuštenih znakova.");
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

const ordersQuery = z.object({
  ...paginationSchema,

  search: z.string().trim().max(30).default(""),

  status: z.nativeEnum(OrderStatus).optional(),

  sort: z.enum([
    "newest",
    "oldest",
  ]).default("newest"),
});

r.get("/", async (req, res) => {
  const q = ordersQuery.parse(req.query);

  const where: Prisma.OrderWhereInput = {
    userId: req.auth!.userId,

    ...(q.status
      ? { status: q.status }
      : {}),

    ...(q.search
      ? {
          displayCode: {
            contains: q.search,
            mode: "insensitive",
          },
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    prisma.order.count({ where }),

    prisma.order.findMany({
      where,

      include: {
        pickupSlot: true,
        items: true,
      },

      orderBy: [
        {
          createdAt: q.sort === "oldest" ? "asc" : "desc",
        },
        {
          id: "asc",
        },
      ],

      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
  ]);

  res.json(
    paginated(items, total, q.page, q.limit)
  );
});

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