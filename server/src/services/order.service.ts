import { createHash } from "node:crypto";
import { Prisma, OrderStatus, type PrismaClient } from "@prisma/client";
import { createNotification } from "./notification.service.js";
import { assertKitchenTransition, canCustomerCancel } from "./order-state.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { businessDate, pickupDeadline } from "../lib/business-time.js";

export type BasicOrderInput = {
  pickupSlotId: string;
  items: { mealId: string; quantity: number }[];
};
type Database = PrismaClient;
export const orderInclude = { pickupSlot: true, items: true } as const;

function normalized(input: BasicOrderInput) {
  const map = new Map<string, number>();
  for (const item of input.items)
    map.set(item.mealId, (map.get(item.mealId) ?? 0) + item.quantity);
  return [...map]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([mealId, quantity]) => ({ mealId, quantity }));
}
function fingerprint(input: BasicOrderInput) {
  return createHash("sha256")
    .update(
      JSON.stringify({ slot: input.pickupSlotId, items: normalized(input) }),
    )
    .digest("hex");
}
function isRetryable(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2034" ||
      (error.code === "P2010" && error.meta?.code === "40001"))
  );
}
function isUniqueConflict(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

/** Legacy F2 request without a key remains supported. A provided key is scoped to one user. */
export async function createBasicOrder(
  userId: string,
  input: BasicOrderInput,
  idempotencyKey?: string,
  db: Database = prisma,
) {
  const items = normalized(input);
  const total = items.reduce((sum, i) => sum + i.quantity, 0);
  const requestFingerprint = fingerprint(input);
  const existing = async () => {
    if (!idempotencyKey) return null;
    const found = await db.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: orderInclude,
    });
    if (found && found.requestFingerprint !== requestFingerprint) {
      throw new AppError(
        409,
        "IDEMPOTENCY_KEY_REUSED",
        "Ključ je već iskorišten za drugu narudžbu.",
      );
    }
    return found;
  };
  for (let attempt = 0; attempt < 5; attempt++) {
    const replay = await existing();
    if (replay) return { order: replay, replayed: true };
    try {
      const created = await db.$transaction(
        async (tx) => {
          // Atomic guarded update: under Postgres Serializable concurrent writers cannot both reserve last place.
          const slot = await tx.pickupSlot.findUnique({
            where: { id: input.pickupSlotId },
          });
          if (!slot)
            throw new AppError(404, "SLOT_NOT_FOUND", "Termin ne postoji.");
          if (total > slot.maxOrderSize)
            throw new AppError(
              400,
              "ORDER_TOO_LARGE",
              `Najviše ${slot.maxOrderSize} porcija za ovaj termin.`,
            );

          const now = new Date();

          if (
            !slot.open ||
            slot.archivedAt ||
            now >= pickupDeadline(slot.endAt)
          ) {
            throw new AppError(
              409,
              "SLOT_CLOSED",
              "Termin više nije dostupan.",
            );
          }

          const reserved = await tx.pickupSlot.updateMany({
            where: {
              id: slot.id,
              open: true,
              archivedAt: null,
              endAt: {
                gte: new Date(Math.floor(now.getTime() / 60_000) * 60_000),
              },
              reservedOrders: { lt: slot.capacity },
            },
            data: { reservedOrders: { increment: 1 } },
          });
          if (reserved.count !== 1)
            throw new AppError(409, "SLOT_FULL", "Termin je popunjen.");

          const snapshots: {
            mealId: string;
            quantity: number;
            mealNameSnapshot: string;
          }[] = [];
          for (const i of items) {
            const meal = await tx.meal.findUnique({
              where: { id: i.mealId },
              omit: { imageData: true },
            });
            if (!meal)
              throw new AppError(
                404,
                "MEAL_NOT_FOUND",
                "Jedan od obroka ne postoji.",
              );
            if (
              meal.menuDate.toISOString().slice(0, 10) !==
              businessDate(slot.startAt)
            ) {
              throw new AppError(
                409,
                "MEAL_SLOT_DATE_MISMATCH",
                "Obrok i termin moraju pripadati istom danu.",
              );
            }
            const updated = await tx.meal.updateMany({
              where: {
                id: i.mealId,
                active: true,
                archivedAt: null,
                availablePortions: { gte: i.quantity },
              },
              data: { availablePortions: { decrement: i.quantity } },
            });
            if (updated.count !== 1)
              throw new AppError(
                409,
                "MEAL_UNAVAILABLE",
                `${meal.name} nema dovoljno dostupnih porcija.`,
              );
            snapshots.push({ ...i, mealNameSnapshot: meal.name });
          }

          const createdAt = new Date();

          const [year, month, day] = businessDate(createdAt).split("-");

          const prefix = `${day}${month}${year.slice(2)}`;

          const latest = await tx.order.findFirst({
            where: {
              displayCode: { startsWith: prefix },
            },

            orderBy: {
              displayCode: "desc",
            },

            select: {
              displayCode: true,
            },
          });

          const nextNumber = latest
            ? Number(latest.displayCode.slice(-4)) + 1
            : 1;

          if (nextNumber > 9999) {
            throw new AppError(
              409,
              "DAILY_ORDER_LIMIT",
              "Dosegnut je najveći broj narudžbi za današnji datum.",
            );
          }

          const displayCode = prefix + String(nextNumber).padStart(4, "0");

          const created = await tx.order.create({
            data: {
              userId,
              pickupSlotId: slot.id,
              totalQuantity: total,
              createdAt,
              displayCode,
              idempotencyKey: idempotencyKey ?? null,
              requestFingerprint: idempotencyKey ? requestFingerprint : null,
              items: { create: snapshots },
            },
            include: orderInclude,
          });
          await createNotification(tx, {
            userId,
            type: "ORDER_CONFIRMED",
            message: `Narudžba ${created.displayCode} je potvrđena.`,
            eventKey: `order:${created.id}:confirmed:inapp`,
          });
          // DB-only simulated email: never sends to a real address.
          await createNotification(tx, {
            userId,
            type: "ORDER_CONFIRMATION_EMAIL",
            message: `Simulirana potvrda ${created.displayCode}.`,
            channel: "SIMULATED_EMAIL",
            eventKey: `order:${created.id}:confirmed:sim-email`,
          });
          return created;
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 10000,
        },
      );
      return { order: created, replayed: false };
    } catch (error) {
      if (isUniqueConflict(error)) {
        const replay = await existing();

        if (replay) {
          return { order: replay, replayed: true };
        }

        if (attempt < 4) continue;

        throw new AppError(
          409,
          "CONCURRENCY_CONFLICT",
          "Istodobno je zaprimljena druga narudžba. Pokušajte ponovno.",
        );
      }
      if (isRetryable(error)) {
        // Existing successful writer may have committed between the retries.
        if (attempt < 4) continue;
        const replay = await existing();
        if (replay) return { order: replay, replayed: true };
        throw new AppError(
          409,
          "CONCURRENCY_CONFLICT",
          "Sustav je zauzet. Ponovite zahtjev.",
        );
      }
      throw error;
    }
  }
  throw new AppError(
    409,
    "CONCURRENCY_CONFLICT",
    "Sustav je zauzet. Ponovite zahtjev.",
  );
}

/** The row lock serializes double cancellation against a concurrent kitchen transition. */
export async function cancelOrderAtomic(
  userId: string,
  orderId: string,
  db: Database = prisma,
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await db.$transaction(
        async (tx) => {
          const locked = await tx.$queryRaw<Array<{ id: string }>>(
            Prisma.sql`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`,
          );
          if (!locked.length)
            throw new AppError(404, "ORDER_NOT_FOUND", "Narudžba ne postoji.");
          const order = await tx.order.findFirst({
            where: { id: orderId, userId },
            include: orderInclude,
          });
          if (!order)
            throw new AppError(404, "ORDER_NOT_FOUND", "Narudžba ne postoji.");
          if (order.status === OrderStatus.CANCELLED)
            return { order, replayed: true };
          if (!canCustomerCancel(order.status, order.pickupSlot.startAt)) {
            throw new AppError(
              409,
              "CANCEL_NOT_ALLOWED",
              "Otkazivanje više nije dopušteno.",
            );
          }
          // Same transaction as order transition; subsequent cancellation cannot return resources again.
          for (const item of order.items) {
            await tx.meal.update({
              where: { id: item.mealId },
              data: { availablePortions: { increment: item.quantity } },
            });
          }
          const released = await tx.pickupSlot.updateMany({
            where: { id: order.pickupSlotId, reservedOrders: { gt: 0 } },
            data: { reservedOrders: { decrement: 1 } },
          });
          if (released.count !== 1)
            throw new AppError(
              409,
              "RESERVATION_INCONSISTENT",
              "Rezervirani kapacitet nije konzistentan.",
            );
          const changed = await tx.order.update({
            where: { id: order.id },
            data: { status: OrderStatus.CANCELLED, cancelledAt: new Date() },
            include: orderInclude,
          });
          await createNotification(tx, {
            userId,
            type: "ORDER_CANCELLED",
            message: `Narudžba ${order.displayCode} je otkazana.`,
            eventKey: `order:${order.id}:cancelled:inapp`,
          });
          return { order: changed, replayed: false };
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 10000,
        },
      );
    } catch (error) {
      if (isRetryable(error) && attempt < 4) continue;
      if (isRetryable(error))
        throw new AppError(
          409,
          "CONCURRENCY_CONFLICT",
          "Otkazivanje je u konfliktu. Pokušajte ponovno.",
        );
      throw error;
    }
  }
  throw new AppError(
    409,
    "CONCURRENCY_CONFLICT",
    "Otkazivanje je u konfliktu.",
  );
}

export async function updateKitchenStatus(
  orderId: string,
  next: OrderStatus,
  db: Database = prisma,
  at?: Date,
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await db.$transaction(
        async (tx) => {
          const locked = await tx.$queryRaw<Array<{ id: string }>>(
            Prisma.sql`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`,
          );
          if (!locked.length)
            throw new AppError(404, "ORDER_NOT_FOUND", "Narudžba ne postoji.");
          const order = await tx.order.findUnique({
            where: { id: orderId },
            include: orderInclude,
          });
          if (!order)
            throw new AppError(404, "ORDER_NOT_FOUND", "Narudžba ne postoji.");
          assertKitchenTransition(order.status, next);

          const now = at ?? new Date();

          if (
            next === OrderStatus.PREPARING &&
            businessDate(now) !== businessDate(order.pickupSlot.startAt)
          ) {
            throw new AppError(
              409,
              "PREPARATION_TOO_EARLY",
              "Priprema smije početi tek na dan preuzimanja.",
            );
          }

          if (
            next === OrderStatus.PICKED_UP &&
            now < order.pickupSlot.startAt
          ) {
            throw new AppError(
              409,
              "PICKUP_NOT_STARTED",
              "Preuzimanje nije dopušteno prije početka termina.",
            );
          }

          if (now >= pickupDeadline(order.pickupSlot.endAt)) {
            throw new AppError(
              409,
              "PICKUP_EXPIRED",
              "Termin preuzimanja je istekao.",
            );
          }

          const changed = await tx.order.update({
            where: { id: orderId },
            data: { status: next },
            include: {
              ...orderInclude,
              user: { select: { id: true, name: true } },
            },
          });
          await createNotification(tx, {
            userId: order.userId,
            type: `ORDER_${next}`,
            message: `Status narudžbe ${order.displayCode}: ${next}.`,
            eventKey: `order:${order.id}:status:${next}:inapp`,
          });
          return changed;
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 10000,
        },
      );
    } catch (error) {
      if (isRetryable(error) && attempt < 4) continue;
      if (isRetryable(error))
        throw new AppError(
          409,
          "CONCURRENCY_CONFLICT",
          "Status je u konfliktu. Pokušajte ponovno.",
        );
      throw error;
    }
  }
  throw new AppError(409, "CONCURRENCY_CONFLICT", "Status je u konfliktu.");
}

export async function markNoShowAtomic(
  orderId: string,
  now = new Date(),
  db: Database = prisma,
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await db.$transaction(
        async (tx) => {
          const rows = await tx.$queryRaw<Array<{ id: string }>>(
            Prisma.sql`
            SELECT id FROM "Order"
            WHERE id = ${orderId}
            FOR UPDATE
          `,
          );

          if (!rows.length) {
            throw new AppError(404, "ORDER_NOT_FOUND", "Narudžba ne postoji.");
          }

          const order = await tx.order.findUniqueOrThrow({
            where: { id: orderId },
            include: orderInclude,
          });

          if (order.status === OrderStatus.NO_SHOW) {
            return { order, changed: false };
          }

          if (
            order.status !== OrderStatus.CONFIRMED &&
            order.status !== OrderStatus.PREPARING &&
            order.status !== OrderStatus.READY
          ) {
            throw new AppError(
              409,
              "INVALID_STATUS_TRANSITION",
              "Narudžba se ne može označiti kao nepreuzeta.",
            );
          }

          if (now < pickupDeadline(order.pickupSlot.endAt)) {
            throw new AppError(
              409,
              "PICKUP_NOT_EXPIRED",
              "Termin preuzimanja još nije istekao.",
            );
          }

          const updated = await tx.order.update({
            where: { id: order.id },
            data: { status: OrderStatus.NO_SHOW },
            include: orderInclude,
          });

          await createNotification(tx, {
            userId: order.userId,
            type: "ORDER_NO_SHOW",
            message: `Narudžba ${order.displayCode} nije preuzeta.`,
            eventKey: `order:${order.id}:no_show:inapp`,
          });

          return { order: updated, changed: true };
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 10000,
        },
      );
    } catch (error) {
      if (isRetryable(error) && attempt < 4) continue;

      if (isRetryable(error)) {
        throw new AppError(
          409,
          "CONCURRENCY_CONFLICT",
          "Status se upravo mijenja. Pokušajte ponovno.",
        );
      }

      throw error;
    }
  }

  throw new AppError(
    409,
    "CONCURRENCY_CONFLICT",
    "Promjena statusa nije uspjela.",
  );
}
