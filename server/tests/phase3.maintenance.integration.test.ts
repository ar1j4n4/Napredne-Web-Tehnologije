import { beforeAll, afterAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/lib/prisma.js";
import { runMaintenance } from "../src/jobs/maintenance.js";
import { createBasicOrder } from "../src/services/order.service.js";

let user: { id: string }, meal: { id: string }, slot: { id: string };
let start: Date;

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  const pw = await bcrypt.hash("Phase3Demo123!", 4);
  user = await prisma.user.create({
    data: {
      name: "A",
      email: `f3-hello-${randomUUID()}@test.local`,
      passwordHash: pw,
    },
  });
  start = new Date();
  start.setUTCDate(start.getUTCDate() + 2);
  start.setUTCHours(13, 0, 0, 0);
  meal = await prisma.meal.create({
    data: {
      name: "M",
      description: "D",
      menuDate: start,
      availablePortions: 3,
    },
  });
  slot = await prisma.pickupSlot.create({
    data: {
      startAt: start,
      endAt: new Date(start.getTime() + 3600000),
      maxOrderSize: 3,
      capacity: 3,
    },
  });
});

afterEach(async () => {
  await prisma.notification.deleteMany({ where: { userId: user.id } });
  const orders = await prisma.order.findMany({
    where: { userId: user.id },
    select: { id: true },
  });
  await prisma.orderItem.deleteMany({
    where: { orderId: { in: orders.map((x) => x.id) } },
  });
  await prisma.order.deleteMany({ where: { userId: user.id } });
  await prisma.pickupSlot.deleteMany({ where: { id: slot.id } });
  await prisma.meal.deleteMany({ where: { id: meal.id } });
  await prisma.user.deleteMany({ where: { id: user.id } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Phase-3 persisted notifications and maintenance", () => {
  it("stores confirmation and simulated-email notifications once", async () => {
    const input = {
      pickupSlotId: slot.id,
      items: [{ mealId: meal.id, quantity: 1 }],
    };
    const a = await createBasicOrder(user.id, input, "maintenance-idem-1");
    const b = await createBasicOrder(user.id, input, "maintenance-idem-1");
    expect(b.order.id).toBe(a.order.id);
    expect(
      await prisma.notification.count({ where: { userId: user.id } }),
    ).toBe(2);
  });

  it("time cutoff, repeat-safe NO_SHOW and no inventory return", async () => {
    const order = (
      await createBasicOrder(user.id, {
        pickupSlotId: slot.id,
        items: [{ mealId: meal.id, quantity: 1 }],
      })
    ).order;
    const early = await runMaintenance(new Date(start.getTime() + 1800000));
    expect(early.noShows).toBe(0);
    const past = new Date(start.getTime() + 3600000 + 60_000);
    const one = await runMaintenance(past);
    const two = await runMaintenance(past);
    expect(one.noShows).toBe(1);
    expect(two.noShows).toBe(0);
    expect(two.closedSlots).toBe(0);
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: order.id } }))
        .status,
    ).toBe("NO_SHOW");
    expect(
      await prisma.notification.count({
        where: { eventKey: `order:${order.id}:no_show:inapp` },
      }),
    ).toBe(1);
    expect(
      (await prisma.meal.findUniqueOrThrow({ where: { id: meal.id } }))
        .availablePortions,
    ).toBe(2);
  });
});
