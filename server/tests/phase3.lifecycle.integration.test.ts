import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { OrderStatus } from "@prisma/client";
import { prisma } from "../src/lib/prisma.js";
import { createBasicOrder, cancelOrderAtomic, updateKitchenStatus } from "../src/services/order.service.js";
import { assertKitchenTransition, canCustomerCancel, canMarkNoShow } from "../src/services/order-state.js";

let user: { id: string },
  stranger: { id: string },
  meal: { id: string },
  slot: { id: string };

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  const hash = await bcrypt.hash("Phase3Demo123!", 4);
  user = await prisma.user.create({
    data: {
      name: "A",
      email: `f3a-${randomUUID()}@test.local`,
      passwordHash: hash,
    },
  });
  stranger = await prisma.user.create({
    data: {
      name: "B",
      email: `f3b-${randomUUID()}@test.local`,
      passwordHash: hash,
    },
  });
  const t = new Date();
  t.setUTCDate(t.getUTCDate() + 2);
  t.setUTCHours(13, 0, 0, 0);
  meal = await prisma.meal.create({
    data: {
      name: "Meal",
      description: "Test",
      menuDate: t,
      availablePortions: 5,
    },
  });
  slot = await prisma.pickupSlot.create({
    data: {
      startAt: t,
      endAt: new Date(t.getTime() + 3600000),
      capacity: 5,
      maxOrderSize: 5,
    },
  });
});

afterEach(async () => {
  const ids = [user.id, stranger.id];
  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  const orders = await prisma.order.findMany({
    where: { userId: { in: ids } },
    select: { id: true },
  });
  await prisma.orderItem.deleteMany({
    where: { orderId: { in: orders.map((x) => x.id) } },
  });
  await prisma.order.deleteMany({ where: { userId: { in: ids } } });
  await prisma.pickupSlot.deleteMany({ where: { id: slot.id } });
  await prisma.meal.deleteMany({ where: { id: meal.id } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
});

afterAll(async () => {
  await prisma.$disconnect();
});
async function order() {
  return (
    await createBasicOrder(user.id, {
      pickupSlotId: slot.id,
      items: [{ mealId: meal.id, quantity: 2 }],
    })
  ).order;
}

describe("Phase-3 cancellation and lifecycle", () => {
  it("returns portions and slot exactly once", async () => {
    const o = await order();
    const [a, b] = await Promise.all([
      cancelOrderAtomic(user.id, o.id),
      cancelOrderAtomic(user.id, o.id),
    ]);
    expect([a.replayed, b.replayed].sort()).toEqual([false, true]);
    expect(
      (await prisma.meal.findUniqueOrThrow({ where: { id: meal.id } }))
        .availablePortions,
    ).toBe(5);
    expect(
      (await prisma.pickupSlot.findUniqueOrThrow({ where: { id: slot.id } }))
        .reservedOrders,
    ).toBe(0);
  });

  it("does not reveal an order to the other customer", async () => {
    const o = await order();
    await expect(cancelOrderAtomic(stranger.id, o.id)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("rejects after preparation and leaves resources reserved", async () => {
    const o = await order();

    const start = (
      await prisma.pickupSlot.findUniqueOrThrow({
        where: { id: slot.id },
      })
    ).startAt;

    await updateKitchenStatus(
      o.id,
      OrderStatus.PREPARING,
      prisma,
      new Date(start.getTime() - 60_000),
    );

    await expect(cancelOrderAtomic(user.id, o.id)).rejects.toMatchObject({
      code: "CANCEL_NOT_ALLOWED",
    });
    expect(
      (await prisma.meal.findUniqueOrThrow({ where: { id: meal.id } }))
        .availablePortions,
    ).toBe(3);
  });

  it("serializes kitchen transition vs cancellation", async () => {
    const o = await order();

    const start = (
      await prisma.pickupSlot.findUniqueOrThrow({
        where: { id: slot.id },
      })
    ).startAt;

    const results = await Promise.allSettled([
      cancelOrderAtomic(user.id, o.id),

      updateKitchenStatus(
        o.id,
        OrderStatus.PREPARING,
        prisma,
        new Date(start.getTime() - 60_000),
      ),
    ]);

    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const state = (
      await prisma.order.findUniqueOrThrow({ where: { id: o.id } })
    ).status;
    expect([OrderStatus.CANCELLED, OrderStatus.PREPARING]).toContain(state);
    expect(
      (await prisma.meal.findUniqueOrThrow({ where: { id: meal.id } }))
        .availablePortions,
    ).toBe(state === OrderStatus.CANCELLED ? 5 : 3);
  });

  it("rejects preparation before the pickup day and pickup before the slot", async () => {
    const o = await order();

    const start = (
      await prisma.pickupSlot.findUniqueOrThrow({
        where: { id: slot.id },
      })
    ).startAt;

    // Priprema dan ranije ne smije biti dopuštena.
    await expect(
      updateKitchenStatus(
        o.id,
        OrderStatus.PREPARING,
        prisma,
        new Date(start.getTime() - 36 * 3600000),
      ),
    ).rejects.toMatchObject({
      code: "PREPARATION_TOO_EARLY",
    });

    // Simuliramo dopušten početak pripreme.
    const beforeStart = new Date(start.getTime() - 60_000);

    await updateKitchenStatus(o.id, OrderStatus.PREPARING, prisma, beforeStart);

    await updateKitchenStatus(o.id, OrderStatus.READY, prisma, beforeStart);

    // Obrok je spreman, ali preuzimanje još nije počelo.
    await expect(
      updateKitchenStatus(o.id, OrderStatus.PICKED_UP, prisma, beforeStart),
    ).rejects.toMatchObject({
      code: "PICKUP_NOT_STARTED",
    });

    // Nakon početka termina preuzimanje je dopušteno.
    const duringPickup = new Date(start.getTime() + 60_000);

    await updateKitchenStatus(
      o.id,
      OrderStatus.PICKED_UP,
      prisma,
      duringPickup,
    );

    const finalOrder = await prisma.order.findUniqueOrThrow({
      where: { id: o.id },
    });

    expect(finalOrder.status).toBe(OrderStatus.PICKED_UP);
  });

  it("central state machine rejects illegal transitions", () => {
    expect(() =>
      assertKitchenTransition(OrderStatus.CONFIRMED, OrderStatus.READY),
    ).toThrow();
    expect(() =>
      assertKitchenTransition(OrderStatus.READY, OrderStatus.PICKED_UP),
    ).not.toThrow();
    expect(() =>
      assertKitchenTransition(OrderStatus.CANCELLED, OrderStatus.PREPARING),
    ).toThrow();
    expect(
      canCustomerCancel(OrderStatus.CONFIRMED, new Date(Date.now() + 3600000)),
    ).toBe(true);
    expect(canMarkNoShow(OrderStatus.PICKED_UP)).toBe(false);
  });
});
