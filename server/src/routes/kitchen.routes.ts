import { OrderStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { updateKitchenStatus, markNoShowAtomic } from "../services/order.service.js";
import { emitToUser, emitToKitchen, emitToManagers } from "../sockets/realtime.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { Prisma } from "@prisma/client";
import { paginationSchema, paginated } from "../lib/list-query.js";

const router = Router();

router.use(requireAuth, requireRole("KITCHEN"));

const orderDetails = {
  user: { select: { id: true, name: true } },
  pickupSlot: true,
  items: true,
} as const;

const kitchenQuery = z.object({
  ...paginationSchema,

  search: z.string().trim().max(120).default(""),

  status: z.enum([
    "CONFIRMED",
    "PREPARING",
    "READY",
  ]).optional(),

  pickupSlotId: z.string().min(1).optional(),

  sort: z.enum([
    "oldest",
    "newest",
  ]).default("oldest"),
});

router.get("/orders", async (req, res) => {
  const q = kitchenQuery.parse(req.query);

  const where: Prisma.OrderWhereInput = {
    status: q.status
      ? q.status
      : {
          in: [
            OrderStatus.CONFIRMED,
            OrderStatus.PREPARING,
            OrderStatus.READY,
          ],
        },

    ...(q.pickupSlotId
      ? {
          pickupSlotId: q.pickupSlotId,
        }
      : {}),

    ...(q.search
      ? {
          OR: [
            {
              displayCode: {
                contains: q.search,
                mode: "insensitive",
              },
            },

            {
              user: {
                is: {
                  name: {
                    contains: q.search,
                    mode: "insensitive",
                  },
                },
              },
            },
          ],
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    prisma.order.count({ where }),

    prisma.order.findMany({
      where,

      include: orderDetails,

      orderBy: [
        {
          createdAt: q.sort === "newest" ? "desc" : "asc",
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

const statusBody = z.object({
  status: z.enum(["PREPARING", "READY", "PICKED_UP", "NO_SHOW"]),
}).strict();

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