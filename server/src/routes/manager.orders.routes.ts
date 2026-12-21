import { OrderStatus, Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { dateOnly, nextBusinessDate, zagrebLocalToInstant } from "../lib/business-time.js";
import { paginationSchema, paginated } from "../lib/list-query.js";

const router = Router();

router.use(requireAuth, requireRole("MANAGER"));

const date = z.string().refine(
  (value) => {
    try {
      dateOnly(value);
      return true;
    } catch {
      return false;
    }
  },
  "Datum mora biti stvarni datum YYYY-MM-DD."
);

const query = z
  .object({
    ...paginationSchema,

    search: z.string().trim().max(120).default(""),

    status: z.nativeEnum(OrderStatus).optional(),

    from: date.optional(),

    to: date.optional(),

    sort: z.enum([
      "newest",
      "oldest",
    ]).default("newest"),
  })
  .refine(
    (value) =>
      !value.from ||
      !value.to ||
      value.from <= value.to,
    "Početni datum ne smije biti nakon završnog."
  );

router.get("/", async (req, res) => {
  const q = query.parse(req.query);

  const where: Prisma.OrderWhereInput = {
    ...(q.status
      ? {
          status: q.status,
        }
      : {}),

    ...(q.search
      ? {
          OR: [
            {
              displayCode: {
                contains: q.search,
                mode: Prisma.QueryMode.insensitive,
              },
            },

            {
              user: {
                is: {
                  name: {
                    contains: q.search,
                    mode: Prisma.QueryMode.insensitive,
                  },
                },
              },
            },

            {
              user: {
                is: {
                  email: {
                    contains: q.search,
                    mode: Prisma.QueryMode.insensitive,
                  },
                },
              },
            },
          ],
        }
      : {}),

    ...(q.from || q.to
      ? {
          createdAt: {
            ...(q.from
              ? {
                  gte: zagrebLocalToInstant(
                    `${q.from}T00:00`
                  ),
                }
              : {}),

            ...(q.to
              ? {
                  lt: zagrebLocalToInstant(
                    `${nextBusinessDate(q.to)}T00:00`
                  ),
                }
              : {}),
          },
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    prisma.order.count({
      where,
    }),

    prisma.order.findMany({
      where,

      select: {
        id: true,
        displayCode: true,
        status: true,
        totalQuantity: true,
        createdAt: true,

        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },

        pickupSlot: {
          select: {
            startAt: true,
          },
        },

        items: {
          select: {
            id: true,
            mealNameSnapshot: true,
            quantity: true,
          },
        },
      },

      orderBy: [
        {
          createdAt:
            q.sort === "newest" ? "desc" : "asc",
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

export default router;