import { Router } from "express";
import { Prisma, OrderStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { AppError } from "../lib/errors.js";
import { businessDate, dateOnly, nextBusinessDate, pickupDeadline, zagrebLocalToInstant } from "../lib/business-time.js";
import { emitToManagers } from "../sockets/realtime.js";
import { paginationSchema, paginated } from "../lib/list-query.js";

const r = Router();

r.use(requireAuth, requireRole("MANAGER"));

const activeStatuses = [
  OrderStatus.CONFIRMED,
  OrderStatus.PREPARING,
  OrderStatus.READY,
];

const b = z
  .object({
    startAt: z.string().datetime(),
    endAt: z.string().datetime(),

    capacity: z.number().int().min(1).max(500),
    maxOrderSize: z.number().int().min(1).max(50),

    open: z.boolean().default(true),
  })
  .strict()
  .refine((x) => new Date(x.endAt) > new Date(x.startAt), {
    message: "Kraj mora biti nakon početka.",
    path: ["endAt"],
  })
  .refine(
    (x) =>
      businessDate(new Date(x.startAt)) === businessDate(new Date(x.endAt)),
    {
      message: "Termin mora započeti i završiti istog dana.",
      path: ["endAt"],
    },
  );

function validateNewSlotTime(startAt: Date, endAt: Date) {
  const minuteAligned = (value: Date) =>
    value.getUTCSeconds() === 0 && value.getUTCMilliseconds() === 0;

  if (!minuteAligned(startAt) || !minuteAligned(endAt)) {
    throw new AppError(
      400,
      "INVALID_SLOT_PRECISION",
      "Početak i kraj termina moraju biti zadani u punim minutama.",
    );
  }

  const now = new Date();

  if (startAt <= now || endAt <= now) {
    throw new AppError(
      400,
      "SLOT_IN_PAST",
      "Nije dopušteno stvarati ili premještati termin u prošlost.",
    );
  }
}

function overlapError() {
  return new AppError(
    409,
    "SLOT_OVERLAP",
    "Termin se vremenski preklapa s već postojećim terminom.",
  );
}

function isOverlapConstraintError(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2004" ||
      (error.code === "P2010" && error.meta?.code === "23P01"))
  );
}

const slotsQuery = z.object({
  ...paginationSchema,

  search: z
    .string()
    .trim()
    .max(10)
    .refine((value) => {
      if (!value) return true;

      try {
        dateOnly(value);
        return true;
      } catch {
        return false;
      }
    }, "Pretraga termina mora biti datum YYYY-MM-DD.")
    .default(""),

  open: z.enum(["true", "false"]).optional(),

  sort: z.enum(["newest", "oldest"]).default("newest"),
});

r.get("/", async (req, res) => {
  const q = slotsQuery.parse(req.query);

  const where: Prisma.PickupSlotWhereInput = {
    archivedAt: null,

    ...(q.open !== undefined
      ? {
          open: q.open === "true",
        }
      : {}),

    ...(q.search
      ? {
          startAt: {
            gte: zagrebLocalToInstant(`${q.search}T00:00`),

            lt: zagrebLocalToInstant(`${nextBusinessDate(q.search)}T00:00`),
          },
        }
      : {}),
  };

  const [total, slots] = await Promise.all([
    prisma.pickupSlot.count({ where }),

    prisma.pickupSlot.findMany({
      where,

      orderBy: [
        {
          startAt: q.sort === "oldest" ? "asc" : "desc",
        },
        {
          id: "asc",
        },
      ],

      skip: (q.page - 1) * q.limit,
      take: q.limit,

      include: {
        _count: {
          select: {
            orders: {
              where: {
                status: {
                  in: activeStatuses,
                },
              },
            },
          },
        },
      },
    }),
  ]);

  const items = slots.map(({ _count, ...slot }) => ({
    ...slot,
    hasActiveOrders: _count.orders > 0,
  }));

  res.json(paginated(items, total, q.page, q.limit));
});

r.post("/", async (req, res) => {
  const data = b.parse(req.body);
  const startAt = new Date(data.startAt);
  const endAt = new Date(data.endAt);

  validateNewSlotTime(startAt, endAt);

  const overlapping = await prisma.pickupSlot.findFirst({
    where: {
      archivedAt: null,

      startAt: {
        lte: endAt,
      },

      endAt: {
        gte: startAt,
      },
    },

    select: {
      id: true,
    },
  });

  if (overlapping) {
    throw overlapError();
  }

  let created;

  try {
    created = await prisma.pickupSlot.create({
      data: {
        ...data,
        startAt,
        endAt,
      },
    });
  } catch (error) {
    if (isOverlapConstraintError(error)) {
      throw overlapError();
    }

    throw error;
  }

  emitToManagers("slots:changed", {
    reason: "manager",
  });

  res.status(201).json(created);
});

function retryable(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2034" ||
      (error.code === "P2010" && error.meta?.code === "40001"))
  );
}

r.put("/:id", async (q, s) => {
  const d = b.parse(q.body);
  let updated;

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      updated = await prisma.$transaction(
        async (tx) => {
          // Lock the slot row that order confirmation also updates; SERIALIZABLE additionally
          // prevents a concurrent order from committing with a stale date/limit snapshot.
          await tx.$queryRaw(
            Prisma.sql`SELECT id FROM "PickupSlot" WHERE id = ${q.params.id} FOR UPDATE`,
          );

          const slot = await tx.pickupSlot.findUnique({
            where: { id: q.params.id },
          });

          if (!slot) throw new AppError(404, "NOT_FOUND", "Termin ne postoji.");
          if (slot.archivedAt) {
            throw new AppError(
              409,
              "SLOT_ARCHIVED",
              "Arhivirani termin ne može se uređivati.",
            );
          }

          if (pickupDeadline(slot.endAt) <= new Date()) {
            throw new AppError(
              409,
              "SLOT_FINISHED",
              "Završeni termin više se ne može uređivati.",
            );
          }
          if (slot.reservedOrders > d.capacity)
            throw new AppError(
              409,
              "SLOT_CAPACITY_BELOW_RESERVED",
              "Kapacitet ne smije biti manji od broja postojećih rezervacija.",
            );

          const hasHistory =
            (await tx.order.count({
              where: {
                pickupSlotId: slot.id,
              },
            })) > 0;

          const newStartAt = new Date(d.startAt);
          const newEndAt = new Date(d.endAt);

          const timeChanged =
            slot.startAt.getTime() !== newStartAt.getTime() ||
            slot.endAt.getTime() !== newEndAt.getTime();

          if (
            (hasHistory || slot.reservedOrders > 0) &&
            (timeChanged || slot.maxOrderSize !== d.maxOrderSize)
          ) {
            throw new AppError(
              409,
              "SLOT_IN_USE",
              "Vrijeme i maksimalna veličina termina s poviješću narudžbi ne smiju se mijenjati.",
            );
          }

          if (timeChanged) {
            validateNewSlotTime(newStartAt, newEndAt);

            const overlapping = await tx.pickupSlot.findFirst({
              where: {
                id: {
                  not: slot.id,
                },

                archivedAt: null,

                startAt: {
                  lte: newEndAt,
                },

                endAt: {
                  gte: newStartAt,
                },
              },

              select: {
                id: true,
              },
            });

            if (overlapping) {
              throw overlapError();
            }
          }

          return tx.pickupSlot.update({
            where: { id: slot.id },
            data: {
              startAt: new Date(d.startAt),
              endAt: new Date(d.endAt),
              capacity: d.capacity,
              maxOrderSize: d.maxOrderSize,
              open: d.open,
            },
          });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 10000,
        },
      );
      break;
    } catch (error) {
      if (isOverlapConstraintError(error)) {
        throw overlapError();
      }
      if (retryable(error) && attempt < 4) continue;
      if (retryable(error))
        throw new AppError(
          409,
          "CONCURRENCY_CONFLICT",
          "Termin je upravo izmijenjen. Pokušajte ponovno.",
        );
      throw error;
    }
  }

  emitToManagers("slots:changed", {
    reason: "manager",
  });

  s.json(updated);
});

r.delete("/:id", async (req, res) => {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await prisma.$transaction(
        async (tx) => {
          const locked = await tx.$queryRaw<Array<{ id: string }>>(
            Prisma.sql`
            SELECT id FROM "PickupSlot"
            WHERE id = ${req.params.id}
            FOR UPDATE
          `,
          );

          if (!locked.length) {
            throw new AppError(404, "NOT_FOUND", "Termin ne postoji.");
          }

          const slot = await tx.pickupSlot.findUniqueOrThrow({
            where: { id: req.params.id },
          });

          if (slot.archivedAt) return;

          const activeOrders = await tx.order.count({
            where: {
              pickupSlotId: slot.id,
              status: { in: activeStatuses },
            },
          });

          if (activeOrders > 0) {
            throw new AppError(
              409,
              "SLOT_IN_USE",
              "Termin se ne može ukloniti dok postoje aktivne narudžbe.",
            );
          }

          await tx.pickupSlot.update({
            where: { id: slot.id },
            data: {
              archivedAt: new Date(),
              open: false,
            },
          });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 10000,
        },
      );

      emitToManagers("slots:changed", {
        reason: "manager",
      });

      return res.status(204).end();
    } catch (error) {
      if (retryable(error) && attempt < 4) continue;

      if (retryable(error)) {
        throw new AppError(
          409,
          "CONCURRENCY_CONFLICT",
          "Termin se upravo mijenja. Pokušajte ponovno.",
        );
      }

      throw error;
    }
  }
});

export default r;
