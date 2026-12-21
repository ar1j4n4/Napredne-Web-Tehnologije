import { OrderStatus } from "@prisma/client";
import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { z } from "zod";
import { dateOnly, nextBusinessDate, pickupDeadline, zagrebLocalToInstant } from "../lib/business-time.js";

const router = Router();

router.use(requireAuth, requireRole("MANAGER", "KITCHEN"));

const date = z.string().refine((value) => {
  try {
    dateOnly(value);
    return true;
  } catch {
    return false;
  }
}, "Datum mora biti stvarni kalendarski datum u formatu YYYY-MM-DD.");

const querySchema = z
  .object({
    from: date.optional(),
    to: date.optional(),
  })
  .refine(
    (value) =>
      (!value.from && !value.to) ||
      (!!value.from && !!value.to && value.from <= value.to),
    "Neispravan raspon datuma.",
  );

router.get("/", async (req, res) => {
  const query = querySchema.parse(req.query);
  const now = new Date();

  const filtered = !!query.from && !!query.to;

  const range = filtered
    ? {
        gte: zagrebLocalToInstant(`${query.from}T00:00`),
        lt: zagrebLocalToInstant(`${nextBusinessDate(query.to!)}T00:00`),
      }
    : undefined;

  const [groups, slots] = await Promise.all([
    prisma.order.groupBy({
      by: ["status"],

      where: range
        ? {
            pickupSlot: {
              is: { startAt: range },
            },
          }
        : undefined,

      _count: { _all: true },
      _sum: { totalQuantity: true },
    }),

    prisma.pickupSlot.findMany({
      where: range
        ? { startAt: range }
        : {
            startAt: { gt: now },
            archivedAt: null,
            open: true,
          },

      orderBy: { startAt: "asc" },

      select: {
        id: true,
        startAt: true,
        endAt: true,
        capacity: true,
        reservedOrders: true,
        open: true,
        archivedAt: true,
      },
    }),
  ]);

  const statuses = Object.values(OrderStatus);

  const orders = Object.fromEntries(
    statuses.map((status) => {
      const group = groups.find((x) => x.status === status);

      return [
        status,
        {
          count: group?._count._all ?? 0,
          portions: group?._sum.totalQuantity ?? 0,
        },
      ];
    }),
  ) as Record<OrderStatus, { count: number; portions: number }>;

  const pickedUp = orders.PICKED_UP.portions;
  const noShow = orders.NO_SHOW.portions;
  const completed = pickedUp + noShow;

  const displayedSlots = slots.map((slot) => {
    const available =
      slot.open && slot.archivedAt === null && now < pickupDeadline(slot.endAt);

    const free = available
      ? Math.max(0, slot.capacity - slot.reservedOrders)
      : 0;

    return {
      ...slot,
      free,
    };
  });

  const capacity = displayedSlots.reduce(
    (acc, slot) => {
      acc.total += slot.capacity;
      acc.reserved += slot.reservedOrders;
      acc.free += slot.free;

      return acc;
    },
    {
      total: 0,
      reserved: 0,
      free: 0,
    },
  );

  if (req.auth!.role === "KITCHEN") {
    return res.json({
      role: "KITCHEN",
      scope: "OPERATIONS",

      period: filtered ? { from: query.from, to: query.to } : null,

      operational: {
        confirmed: orders.CONFIRMED,
        preparing: orders.PREPARING,
        ready: orders.READY,

        activePortions:
          orders.CONFIRMED.portions +
          orders.PREPARING.portions +
          orders.READY.portions,

        slots: displayedSlots
          .filter(
            (slot) =>
              slot.open &&
              slot.archivedAt === null &&
              now < pickupDeadline(slot.endAt),
          )
          .slice(0, 5),
      },
    });
  }

  res.json({
    role: req.auth!.role,
    scope: "ALL",
    period: filtered ? { from: query.from, to: query.to } : null,

    capacity,
    slots: displayedSlots,
    orders,

    waste: {
      pickedUpPortions: pickedUp,
      noShowPortions: noShow,
      pickedUpPercent: completed ? Math.round((pickedUp / completed) * 100) : 0,
      noShowPercent: completed ? Math.round((noShow / completed) * 100) : 0,
    },
  });
});

export default router;
