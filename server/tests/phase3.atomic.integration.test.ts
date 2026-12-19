import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../src/app.js";
import { signToken } from "../src/services/auth.service.js";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/lib/prisma.js";
import { createBasicOrder, cancelOrderAtomic } from "../src/services/order.service.js";
import { businessDate, nextBusinessDate, dateOnly } from "../src/lib/business-time.js";

const tomorrow = () => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 2);
  d.setUTCHours(13, 0, 0, 0);
  return d;
};

let u1: { id: string },
  u2: { id: string },
  manager: { id: string },
  meal: { id: string },
  slot: { id: string };

let extraMealIds: string[] = [];

beforeAll(async () => {
  await prisma.$connect();
});

// Tests use TEST_DATABASE_URL through the preserved Windows-safe runner.
beforeEach(async () => {
  extraMealIds = [];
  const passwordHash = await bcrypt.hash("Phase3Demo123!", 4);

  u1 = await prisma.user.create({
    data: {
      name: "One",
      email: `f3one-${randomUUID()}@test.local`,
      passwordHash,
    },
  });
  u2 = await prisma.user.create({
    data: {
      name: "Two",
      email: `f3two-${randomUUID()}@test.local`,
      passwordHash,
    },
  });
  manager = await prisma.user.create({
    data: {
      name: "Manager",
      email: `f3manager-${randomUUID()}@test.local`,
      passwordHash,
      role: "MANAGER",
    },
  });
  const t = tomorrow();
  meal = await prisma.meal.create({
    data: {
      name: "Meal",
      description: "Test",
      menuDate: t,
      availablePortions: 1,
    },
  });
  slot = await prisma.pickupSlot.create({
    data: {
      startAt: t,
      endAt: new Date(t.getTime() + 3600000),
      capacity: 2,
      maxOrderSize: 5,
    },
  });
});

afterEach(async () => {
  const ids = [u1.id, u2.id, manager.id];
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
  await prisma.meal.deleteMany({
    where: { id: { in: [meal.id, ...extraMealIds] } },
  });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
});

afterAll(async () => {
  await prisma.$disconnect();
});
const input = () => ({
  pickupSlotId: slot.id,
  items: [{ mealId: meal.id, quantity: 1 }],
});
const managerCapacityPut = async (capacity: number) => {
  const existing = await prisma.pickupSlot.findUniqueOrThrow({
    where: { id: slot.id },
  });
  return request(createApp())
    .put(`/api/manager/slots/${slot.id}`)
    .set(
      "Authorization",
      `Bearer ${signToken({ userId: manager.id, role: "MANAGER" })}`,
    )
    .send({
      startAt: existing.startAt.toISOString(),
      endAt: existing.endAt.toISOString(),
      capacity,
      maxOrderSize: existing.maxOrderSize,
      open: existing.open,
    });
};

describe("Phase-3 atomic confirmations", () => {
  it("one request gets the last portion; no partial order/slot reservation", async () => {
    const attempts = await Promise.allSettled([
      createBasicOrder(u1.id, input(), "f3-race-key-0001"),
      createBasicOrder(u2.id, input(), "f3-race-key-0002"),
    ]);
    expect(attempts.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(
      (await prisma.meal.findUniqueOrThrow({ where: { id: meal.id } }))
        .availablePortions,
    ).toBe(0);
    expect(
      (await prisma.pickupSlot.findUniqueOrThrow({ where: { id: slot.id } }))
        .reservedOrders,
    ).toBe(1);
    expect(
      await prisma.order.count({ where: { userId: { in: [u1.id, u2.id] } } }),
    ).toBe(1);
  });

  it("one request gets last pickup place", async () => {
    await prisma.meal.update({
      where: { id: meal.id },
      data: { availablePortions: 5 },
    });
    await prisma.pickupSlot.update({
      where: { id: slot.id },
      data: { capacity: 1 },
    });
    const results = await Promise.allSettled([
      createBasicOrder(u1.id, input()),
      createBasicOrder(u2.id, input()),
    ]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(
      await prisma.order.count({ where: { userId: { in: [u1.id, u2.id] } } }),
    ).toBe(1);
    expect(
      (await prisma.meal.findUniqueOrThrow({ where: { id: meal.id } }))
        .availablePortions,
    ).toBe(4);
  });

  it("idempotent sequential + concurrent retry and changed payload conflict", async () => {
    const a = await createBasicOrder(u1.id, input(), "f3-idem-key-0001");
    const b = await createBasicOrder(u1.id, input(), "f3-idem-key-0001");
    expect(b.replayed).toBe(true);
    expect(a.order.id).toBe(b.order.id);
    await expect(
      createBasicOrder(
        u1.id,
        { ...input(), items: [{ mealId: meal.id, quantity: 2 }] },
        "f3-idem-key-0001",
      ),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_KEY_REUSED" });
    expect(
      await prisma.order.count({ where: { userId: { in: [u1.id, u2.id] } } }),
    ).toBe(1);
  });

  it("concurrent same key creates exactly once", async () => {
    const [a, b] = await Promise.all([
      createBasicOrder(u1.id, input(), "f3-idem-key-0002"),
      createBasicOrder(u1.id, input(), "f3-idem-key-0002"),
    ]);
    expect(a.order.id).toBe(b.order.id);
    expect(
      await prisma.order.count({ where: { userId: { in: [u1.id, u2.id] } } }),
    ).toBe(1);
  });

  it("rejects unavailable second item with full rollback", async () => {
    const other = await prisma.meal.create({
      data: {
        name: "Other",
        description: "Test",
        menuDate: tomorrow(),
        availablePortions: 0,
      },
    });
    extraMealIds.push(other.id);
    await expect(
      createBasicOrder(u1.id, {
        pickupSlotId: slot.id,
        items: [
          { mealId: meal.id, quantity: 1 },
          { mealId: other.id, quantity: 1 },
        ],
      }),
    ).rejects.toMatchObject({ code: "MEAL_UNAVAILABLE" });
    expect(
      (await prisma.meal.findUniqueOrThrow({ where: { id: meal.id } }))
        .availablePortions,
    ).toBe(1);
    expect(
      (await prisma.pickupSlot.findUniqueOrThrow({ where: { id: slot.id } }))
        .reservedOrders,
    ).toBe(0);
    expect(
      await prisma.orderItem.count({
        where: { order: { userId: { in: [u1.id, u2.id] } } },
      }),
    ).toBe(0);
  });

  it("rejects meal/slot Zagreb business-date mismatch and rolls back all reservations", async () => {
    const otherDate = nextBusinessDate(
      businessDate(
        await prisma.pickupSlot
          .findUniqueOrThrow({ where: { id: slot.id } })
          .then((s) => s.startAt),
      ),
    );
    const other = await prisma.meal.create({
      data: {
        name: "Other day",
        description: "Test",
        menuDate: dateOnly(otherDate),
        availablePortions: 1,
      },
    });
    extraMealIds.push(other.id);
    await expect(
      createBasicOrder(u1.id, {
        pickupSlotId: slot.id,
        items: [
          { mealId: meal.id, quantity: 1 },
          { mealId: other.id, quantity: 1 },
        ],
      }),
    ).rejects.toMatchObject({ code: "MEAL_SLOT_DATE_MISMATCH" });
    expect(
      (await prisma.meal.findUniqueOrThrow({ where: { id: meal.id } }))
        .availablePortions,
    ).toBe(1);
    expect(
      (await prisma.meal.findUniqueOrThrow({ where: { id: other.id } }))
        .availablePortions,
    ).toBe(1);
    expect(
      (await prisma.pickupSlot.findUniqueOrThrow({ where: { id: slot.id } }))
        .reservedOrders,
    ).toBe(0);
    expect(await prisma.order.count({ where: { userId: u1.id } })).toBe(0);
  });

  it("does not reschedule an occupied slot; allows safe capacity/open changes", async () => {
    await createBasicOrder(u1.id, input(), "occupied-slot-qc");
    const original = await prisma.pickupSlot.findUniqueOrThrow({
      where: { id: slot.id },
    });
    const changedStart = new Date(original.startAt.getTime() + 24 * 3600_000);
    const changedEnd = new Date(original.endAt.getTime() + 24 * 3600_000);
    const auth = `Bearer ${signToken({ userId: manager.id, role: "MANAGER" })}`;
    const body = {
      startAt: changedStart.toISOString(),
      endAt: changedEnd.toISOString(),
      capacity: 2,
      maxOrderSize: 5,
      open: false,
    };
    const result = await request(createApp())
      .put(`/api/manager/slots/${slot.id}`)
      .set("Authorization", auth)
      .send(body);
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe("SLOT_IN_USE");
    const unmodified = await prisma.pickupSlot.findUniqueOrThrow({
      where: { id: slot.id },
    });
    expect(unmodified.startAt.getTime()).toBe(original.startAt.getTime());
    expect(unmodified.endAt.getTime()).toBe(original.endAt.getTime());
    expect(unmodified.reservedOrders).toBe(1);
    const safe = await request(createApp())
      .put(`/api/manager/slots/${slot.id}`)
      .set("Authorization", auth)
      .send({
        ...body,
        startAt: original.startAt.toISOString(),
        endAt: original.endAt.toISOString(),
        maxOrderSize: original.maxOrderSize,
      });
    expect(safe.status).toBe(200);
    expect(safe.body.open).toBe(false);
    const decrease = await request(createApp())
      .put(`/api/manager/slots/${slot.id}`)
      .set("Authorization", auth)
      .send({
        ...body,
        startAt: original.startAt.toISOString(),
        endAt: original.endAt.toISOString(),
        capacity: 1,
        maxOrderSize: 2,
      });
    expect(decrease.status).toBe(409);
    expect(decrease.body.error.code).toBe("SLOT_IN_USE");
    const removal = await request(createApp())
      .delete(`/api/manager/slots/${slot.id}`)
      .set("Authorization", auth);
    expect(removal.status).toBe(409);
  });

  it("keeps booked-slot semantics under a manager/customer race", async () => {
    const original = await prisma.pickupSlot.findUniqueOrThrow({
      where: { id: slot.id },
    });
    const desiredStart = new Date(original.startAt.getTime() + 24 * 3600_000);
    const desiredEnd = new Date(original.endAt.getTime() + 24 * 3600_000);
    const changed = () =>
      request(createApp())
        .put(`/api/manager/slots/${slot.id}`)
        .set(
          "Authorization",
          `Bearer ${signToken({ userId: manager.id, role: "MANAGER" })}`,
        )
        .send({
          startAt: desiredStart.toISOString(),
          endAt: desiredEnd.toISOString(),
          capacity: 2,
          maxOrderSize: 5,
          open: true,
        });
    const [managerOp, customerOp] = await Promise.all([
      changed(),
      createBasicOrder(u1.id, input(), "slot-race-qc").then(
        () => true,
        () => false,
      ),
    ]);
    const current = await prisma.pickupSlot.findUniqueOrThrow({
      where: { id: slot.id },
    });
    expect(managerOp.status === 200 || managerOp.status === 409).toBe(true);
    if (customerOp) {
      expect(managerOp.status).toBe(409);
      expect(current.startAt.getTime()).toBe(original.startAt.getTime());
    }
    expect(current.reservedOrders).toBe(customerOp ? 1 : 0);
  });

  it("prevents deleting an ingredient used in a meal, but permits unused reference deletion", async () => {
    const ingredient = await prisma.ingredient.create({
      data: { name: `QC ingredient ${randomUUID()}` },
    });
    const auth = `Bearer ${signToken({ userId: manager.id, role: "MANAGER" })}`;
    try {
      await prisma.mealIngredient.create({
        data: { mealId: meal.id, ingredientId: ingredient.id },
      });
      const denied = await request(createApp())
        .delete(`/api/manager/ingredients/${ingredient.id}`)
        .set("Authorization", auth);
      expect(denied.status).toBe(409);
      expect(denied.body.error.code).toBe("REFERENCE_IN_USE");
      expect(
        await prisma.mealIngredient.count({
          where: { mealId: meal.id, ingredientId: ingredient.id },
        }),
      ).toBe(1);
      await prisma.mealIngredient.delete({
        where: {
          mealId_ingredientId: { mealId: meal.id, ingredientId: ingredient.id },
        },
      });
      const allowed = await request(createApp())
        .delete(`/api/manager/ingredients/${ingredient.id}`)
        .set("Authorization", auth);
      expect(allowed.status).toBe(204);
    } finally {
      await prisma.mealIngredient.deleteMany({
        where: { ingredientId: ingredient.id },
      });
      await prisma.ingredient.deleteMany({ where: { id: ingredient.id } });
    }
  });

  it("preserves history protection after a cancelled order has returned capacity", async () => {
    const created = await createBasicOrder(u1.id, input(), "slot-cancel-qc");
    await cancelOrderAtomic(u1.id, created.order.id);
    const original = await prisma.pickupSlot.findUniqueOrThrow({
      where: { id: slot.id },
    });
    const response = await request(createApp())
      .put(`/api/manager/slots/${slot.id}`)
      .set(
        "Authorization",
        `Bearer ${signToken({ userId: manager.id, role: "MANAGER" })}`,
      )
      .send({
        startAt: new Date(original.startAt.getTime() + 86400000).toISOString(),
        endAt: new Date(original.endAt.getTime() + 86400000).toISOString(),
        capacity: 2,
        maxOrderSize: 5,
        open: true,
      });
    expect(response.status).toBe(409);
  });

  it("rejects manager capacity below existing reservations without changing the slot", async () => {
    await prisma.meal.update({
      where: { id: meal.id },
      data: { availablePortions: 3 },
    });
    await createBasicOrder(u1.id, input(), "f3-manager-cap-01");
    await createBasicOrder(u2.id, input(), "f3-manager-cap-02");
    const rejected = await managerCapacityPut(1);
    expect(rejected.status).toBe(409);
    expect(rejected.body.error.code).toBe("SLOT_CAPACITY_BELOW_RESERVED");
    const unchanged = await prisma.pickupSlot.findUniqueOrThrow({
      where: { id: slot.id },
    });
    expect(unchanged.capacity).toBe(2);
    expect(unchanged.reservedOrders).toBe(2);
    expect((await managerCapacityPut(2)).status).toBe(200);
  });

  it("serializes a manager capacity reduction against a new order", async () => {
    await prisma.meal.update({
      where: { id: meal.id },
      data: { availablePortions: 3 },
    });
    await createBasicOrder(u1.id, input(), "f3-manager-race-existing");
    const [managerResult, orderSucceeded] = await Promise.all([
      managerCapacityPut(1),
      createBasicOrder(u2.id, input(), "f3-manager-race-new").then(
        () => true,
        () => false,
      ),
    ]);
    const current = await prisma.pickupSlot.findUniqueOrThrow({
      where: { id: slot.id },
    });
    expect(current.reservedOrders).toBeLessThanOrEqual(current.capacity);
    expect(Number(managerResult.status === 200) + Number(orderSucceeded)).toBe(
      1,
    );
    expect(managerResult.status === 200 || managerResult.status === 409).toBe(
      true,
    );
  });
});
