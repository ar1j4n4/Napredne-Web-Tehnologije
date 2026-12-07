import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";

export type BasicOrderInput = { pickupSlotId: string; items: { mealId: string; quantity: number }[] };
type Database = PrismaClient;
export const orderInclude = { pickupSlot: true, items: true } as const;

function normalized(input: BasicOrderInput) {
  const map = new Map<string, number>();
  for (const item of input.items) map.set(item.mealId, (map.get(item.mealId) ?? 0) + item.quantity);
  return [...map].sort(([a], [b]) => a.localeCompare(b)).map(([mealId, quantity]) => ({ mealId, quantity }));
}
function fingerprint(input: BasicOrderInput) {
  return createHash("sha256").update(JSON.stringify({ slot: input.pickupSlotId, items: normalized(input) })).digest("hex");
}
function isRetryable(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
}
function isUniqueConflict(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/** Legacy F2 request without a key remains supported. A provided key is scoped to one user. */
export async function createBasicOrder(userId: string, input: BasicOrderInput, idempotencyKey?: string, db: Database = prisma) {
  const items = normalized(input);
  const total = items.reduce((sum, i) => sum + i.quantity, 0);
  const requestFingerprint = fingerprint(input);
  const existing = async () => {
    if (!idempotencyKey) return null;
    const found = await db.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } }, include: orderInclude
    });
    if (found && found.requestFingerprint !== requestFingerprint) {
      throw new AppError(409, "IDEMPOTENCY_KEY_REUSED", "Ključ je već iskorišten za drugu narudžbu.");
    }
    return found;
  };
  for (let attempt = 0; attempt < 5; attempt++) {
    const replay = await existing();
    if (replay) return { order: replay, replayed: true };
    try {
      const created = await db.$transaction(async (tx) => {
        // Atomic guarded update: under Postgres Serializable concurrent writers cannot both reserve last place.
        const slot = await tx.pickupSlot.findUnique({ where: { id: input.pickupSlotId } });
        if (!slot) throw new AppError(404, "SLOT_NOT_FOUND", "Termin ne postoji.");
        if (total > slot.maxOrderSize) throw new AppError(400, "ORDER_TOO_LARGE", `Najviše ${slot.maxOrderSize} porcija za ovaj termin.`);
        if (!slot.open || slot.startAt <= new Date() || slot.endAt <= new Date()) throw new AppError(409, "SLOT_CLOSED", "Termin nije dostupan.");
        const reserved = await tx.pickupSlot.updateMany({
          where: { id: slot.id, open: true, startAt: { gt: new Date() }, endAt: { gt: new Date() }, reservedOrders: { lt: slot.capacity } },
          data: { reservedOrders: { increment: 1 } }
        });
        if (reserved.count !== 1) throw new AppError(409, "SLOT_FULL", "Termin je popunjen.");

        const snapshots: { mealId: string; quantity: number; mealNameSnapshot: string }[] = [];
        for (const i of items) {
          const meal = await tx.meal.findUnique({ where: { id: i.mealId } });
          if (!meal) throw new AppError(404, "MEAL_NOT_FOUND", "Jedan od obroka ne postoji.");
          if (meal.menuDate.toISOString().slice(0, 10) !== slot.startAt.toISOString().slice(0, 10)) {
            throw new AppError(409, "MEAL_SLOT_DATE_MISMATCH", "Obrok i termin moraju pripadati istom danu.");
          }
          const updated = await tx.meal.updateMany({
            where: { id: i.mealId, active: true, availablePortions: { gte: i.quantity } },
            data: { availablePortions: { decrement: i.quantity } }
          });
          if (updated.count !== 1) throw new AppError(409, "MEAL_UNAVAILABLE", `${meal.name} nema dovoljno dostupnih porcija.`);
          snapshots.push({ ...i, mealNameSnapshot: meal.name });
        }
        return tx.order.create({
          data: { userId, pickupSlotId: slot.id, totalQuantity: total,
            idempotencyKey: idempotencyKey ?? null, requestFingerprint: idempotencyKey ? requestFingerprint : null,
            items: { create: snapshots } },
          include: orderInclude
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000 });
      return { order: created, replayed: false };
    } catch (error) {
      if (isUniqueConflict(error) && idempotencyKey) {
        const replay = await existing();
        if (replay) return { order: replay, replayed: true };
      }
      if (isRetryable(error)) {
        // Existing successful writer may have committed between the retries.
        if (attempt < 4) continue;
        const replay = await existing();
        if (replay) return { order: replay, replayed: true };
        throw new AppError(409, "CONCURRENCY_CONFLICT", "Sustav je zauzet. Ponovite zahtjev.");
      }
      throw error;
    }
  }
  throw new AppError(409, "CONCURRENCY_CONFLICT", "Sustav je zauzet. Ponovite zahtjev.");
}
