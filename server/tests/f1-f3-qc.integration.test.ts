import { randomUUID } from "node:crypto";

import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";

import request from "supertest";

import { createApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { signToken } from "../src/services/auth.service.js";

import type { User } from "@prisma/client";

const app = createApp();

let customer: User;
let manager: User;
let kitchen: User;

let mealId = "";
let slotId = "";

const suffix = randomUUID();

function authorization(user: User) {
  return `Bearer ${signToken({
    userId: user.id,
    role: user.role,
  })}`;
}

beforeAll(async () => {
  await prisma.$connect();

  customer = await prisma.user.create({
    data: {
      name: "QC Customer",
      email: `qc-customer-${suffix}@test.local`,
      passwordHash: "test-only",
      role: "CUSTOMER",
    },
  });

  manager = await prisma.user.create({
    data: {
      name: "QC Manager",
      email: `qc-manager-${suffix}@test.local`,
      passwordHash: "test-only",
      role: "MANAGER",
    },
  });

  kitchen = await prisma.user.create({
    data: {
      name: "QC Kitchen",
      email: `qc-kitchen-${suffix}@test.local`,
      passwordHash: "test-only",
      role: "KITCHEN",
    },
  });

  const meal = await prisma.meal.create({
    data: {
      name: `QC Meal ${suffix}`,
      description: "Testiranje sanacije",
      menuDate: new Date("2098-06-15T00:00:00.000Z"),
      availablePortions: 8,
      active: true,
    },
  });

  mealId = meal.id;

  const slot = await prisma.pickupSlot.create({
    data: {
      startAt: new Date("2098-06-15T10:00:00.000Z"),
      endAt: new Date("2098-06-15T11:00:00.000Z"),
      capacity: 8,
      maxOrderSize: 5,
      open: true,
    },
  });

  slotId = slot.id;
});

afterAll(async () => {
  const userIds = [
    customer.id,
    manager.id,
    kitchen.id,
  ];

  await prisma.notification.deleteMany({
    where: {
      userId: { in: userIds },
    },
  });

  const orders = await prisma.order.findMany({
    where: {
      userId: customer.id,
    },

    select: {
      id: true,
    },
  });

  const orderIds = orders.map((order) => order.id);

  await prisma.orderItem.deleteMany({
    where: {
      orderId: { in: orderIds },
    },
  });

  await prisma.order.deleteMany({
    where: {
      id: { in: orderIds },
    },
  });

  await prisma.pickupSlot.delete({
    where: {
      id: slotId,
    },
  });

  await prisma.meal.delete({
    where: {
      id: mealId,
    },
  });

  await prisma.user.deleteMany({
    where: {
      id: { in: userIds },
    },
  });

  await prisma.$disconnect();
});

describe("F1-F3 QC remediation", () => {
  it("odbija potvrdu bez idempotency ključa", async () => {
    const response = await request(app)
      .post("/api/orders")
      .set("Authorization", authorization(customer))
      .send({
        pickupSlotId: slotId,
        items: [
          {
            mealId,
            quantity: 1,
          },
        ],
      });

    expect(response.status).toBe(400);

    expect(
      await prisma.order.count({
        where: {
          userId: customer.id,
        },
      })
    ).toBe(0);
  });

  it("isti ključ vraća istu narudžbu", async () => {
    const key = randomUUID();

    const send = () =>
      request(app)
        .post("/api/orders")
        .set("Authorization", authorization(customer))
        .set("Idempotency-Key", key)
        .send({
          pickupSlotId: slotId,
          items: [
            {
              mealId,
              quantity: 1,
            },
          ],
        });

    const first = await send();
    const second = await send();

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);

    expect(second.body.id).toBe(first.body.id);
  });

  it("ne dopušta ponovno korištenje ključa s drugim sadržajem", async () => {
    const key = randomUUID();

    const first = await request(app)
      .post("/api/orders")
      .set("Authorization", authorization(customer))
      .set("Idempotency-Key", key)
      .send({
        pickupSlotId: slotId,
        items: [{ mealId, quantity: 1 }],
      });

    const second = await request(app)
      .post("/api/orders")
      .set("Authorization", authorization(customer))
      .set("Idempotency-Key", key)
      .send({
        pickupSlotId: slotId,
        items: [{ mealId, quantity: 2 }],
      });

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
  });

  it("dashboard odbija nepostojeći datum", async () => {
    const response = await request(app)
      .get(
        "/api/dashboard?from=2026-02-31&to=2026-02-31"
      )
      .set("Authorization", authorization(manager));

    expect(response.status).toBe(400);
  });

  it("dashboard razlikuje manager i kitchen sadržaj", async () => {
    const managerResponse = await request(app)
      .get("/api/dashboard")
      .set("Authorization", authorization(manager));

    const kitchenResponse = await request(app)
      .get("/api/dashboard")
      .set("Authorization", authorization(kitchen));

    const customerResponse = await request(app)
      .get("/api/dashboard")
      .set("Authorization", authorization(customer));

    expect(managerResponse.status).toBe(200);
    expect(managerResponse.body.scope).toBe("ALL");

    expect(
      managerResponse.body.capacity
    ).toBeDefined();

    expect(kitchenResponse.status).toBe(200);
    expect(kitchenResponse.body.scope).toBe("OPERATIONS");

    expect(
      kitchenResponse.body.operational
    ).toBeDefined();

    expect(
      kitchenResponse.body.waste
    ).toBeUndefined();

    expect(customerResponse.status).toBe(403);
  });

  it("paginacija jelovnika vraća meta podatke", async () => {
    const response = await request(app)
      .get(
        `/api/menu?date=2098-06-15&search=${encodeURIComponent(
          `QC Meal ${suffix}`
        )}&page=1&limit=1`
      );

    expect(response.status).toBe(200);

    expect(response.body.items).toHaveLength(1);

    expect(response.body.meta.page).toBe(1);
    expect(response.body.meta.limit).toBe(1);
    expect(response.body.meta.total).toBe(1);
  });

  it("odbija nevaljanu paginaciju", async () => {
    const response = await request(app)
      .get("/api/menu?page=0&limit=1000");

    expect(response.status).toBe(400);
  });
});