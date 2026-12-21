import { randomUUID } from "node:crypto";
import { Role, type User } from "@prisma/client";
import bcrypt from "bcryptjs";
import request from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { signToken } from "../src/services/auth.service.js";
import { businessDate } from "../src/lib/business-time.js";

const app = createApp();
const password = "TestPassword123!";
let customer: User;
let secondCustomer: User;
let manager: User;
let kitchen: User;
let mealId = "";
let slotId = "";
let userIds: string[] = [];
let mealIds: string[] = [];
let ingredientIds: string[] = [];

const auth = (user: User) =>
  `Bearer ${signToken({ userId: user.id, role: user.role })}`;
const postOrder = (user: User, quantity = 1) =>
  request(app)
    .post("/api/orders")
    .set("Authorization", auth(user))
    .set("Idempotency-Key", randomUUID())
    .send({
      pickupSlotId: slotId,
      items: [{ mealId, quantity }],
    });

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  userIds = [];
  mealIds = [];
  ingredientIds = [];
  mealId = "";
  slotId = "";
  const suffix = randomUUID();
  const passwordHash = await bcrypt.hash(password, 4);
  async function createUser(label: string, role: Role) {
    const user = await prisma.user.create({
      data: {
        name: label,
        email: `${label.toLowerCase().replace(/\s/g, "-")}-${suffix}@test.local`,
        passwordHash,
        role,
      },
    });
    userIds.push(user.id);
    return user;
  }
  customer = await createUser("Customer", Role.CUSTOMER);
  secondCustomer = await createUser("Customer B", Role.CUSTOMER);
  manager = await createUser("Manager", Role.MANAGER);
  kitchen = await createUser("Kitchen", Role.KITCHEN);

  const slotStartAt = new Date(Date.now() + 4 * 60 * 60_000);
  const meal = await prisma.meal.create({
    data: {
      name: "F2 acceptance obrok",
      description: "Testni obrok u izoliranoj bazi",
      menuDate: new Date(businessDate(slotStartAt) + "T00:00:00.000Z"),
      availablePortions: 10,
      active: true,
    },
  });
  mealId = meal.id;
  mealIds.push(mealId);

  const slot = await prisma.pickupSlot.create({
    data: {
      startAt: slotStartAt,
      endAt: new Date(Date.now() + 5 * 60 * 60_000),
      capacity: 5,
      maxOrderSize: 5,
      open: true,
    },
  });
  slotId = slot.id;
});

afterEach(async () => {
  // Brisemo iskljucivo podatke stvorene u vlastitim F2 testovima, ne sve zapise u bazi.
  const createdOrders = await prisma.order.findMany({
    where: { userId: { in: userIds } },
    select: { id: true },
  });
  const orderIds = createdOrders.map((order) => order.id);
  if (orderIds.length) {
    await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  }

  if (slotId) {
    await prisma.pickupSlot.deleteMany({
      where: { id: slotId },
    });
  }

  if (mealIds.length) {
    await prisma.meal.deleteMany({
      where: {
        id: { in: mealIds },
      },
    });
  }

  if (ingredientIds.length) {
    await prisma.ingredient.deleteMany({
      where: {
        id: { in: ingredientIds },
      },
    });
  }

  if (userIds.length) {
    await prisma.user.deleteMany({
      where: {
        id: { in: userIds },
      },
    });
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Phase-2 auth, RBAC i profil", () => {
  it("registracija, duplikat, login i neispravna lozinka", async () => {
    const email = `new-${randomUUID()}@test.local`;
    const registered = await request(app)
      .post("/api/auth/register")
      .send({ name: "New User", email, password });
    expect(registered.status).toBe(201);
    userIds.push(registered.body.user.id);
    expect(registered.body.user.passwordHash).toBeUndefined();
    expect(
      (
        await request(app)
          .post("/api/auth/register")
          .send({ name: "Again", email, password })
      ).status,
    ).toBe(409);
    expect(
      (
        await request(app)
          .post("/api/auth/login")
          .send({ email: customer.email, password })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post("/api/auth/login")
          .send({ email: customer.email, password: "wrongpass" })
      ).status,
    ).toBe(401);
  });

  it("bez tokena i s nevaljanim tokenom vraca 401, pogresna uloga 403", async () => {
    expect((await request(app).get("/api/profile")).status).toBe(401);
    expect(
      (
        await request(app)
          .get("/api/profile")
          .set("Authorization", "Bearer invalid")
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .get("/api/manager/meals")
          .set("Authorization", auth(customer))
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get("/api/kitchen/orders")
          .set("Authorization", auth(customer))
      ).status,
    ).toBe(403);
    expect((await request(app).get("/api/kitchen/orders")).status).toBe(401);
    expect(
      (
        await request(app)
          .get("/api/kitchen/orders")
          .set("Authorization", auth(kitchen))
      ).status,
    ).toBe(200);
  });

  it("GET i PATCH profila nikad ne vracaju hash lozinke", async () => {
    const profile = await request(app)
      .get("/api/profile")
      .set("Authorization", auth(customer));
    expect(profile.status).toBe(200);
    expect(profile.body.email).toBe(customer.email);
    expect(profile.body.passwordHash).toBeUndefined();
    const updated = await request(app)
      .patch("/api/profile")
      .set("Authorization", auth(customer))
      .send({ name: "Updated Customer" });
    expect(updated.status).toBe(200);
    expect(updated.body.name).toBe("Updated Customer");
    expect(updated.body.passwordHash).toBeUndefined();
  });

  it("manager moze stvoriti obrok, CUSTOMER ne moze", async () => {
    const ingredient = await prisma.ingredient.create({
      data: {
        name: `F2 test ingredient ${randomUUID()}`,
      },
    });

    ingredientIds.push(ingredient.id);

    const payload = {
      name: "Manager acceptance meal",
      description: "Stvoren API-jem",
      menuDate: "2031-02-01",
      availablePortions: 4,
      ingredientIds: [ingredient.id],
      allergenIds: [],
    };
    expect(
      (
        await request(app)
          .post("/api/manager/meals")
          .set("Authorization", auth(customer))
          .send(payload)
      ).status,
    ).toBe(403);
    const created = await request(app)
      .post("/api/manager/meals")
      .set("Authorization", auth(manager))
      .send(payload);
    expect(created.status).toBe(201);
    mealIds.push(created.body.id);
    expect(created.body.name).toBe(payload.name);
  });
});

describe("Phase-2 narudzbe i kitchen", () => {
  it("CUSTOMER zapisuje Order/OrderItem, vidi vlastite i ne vidi tudje", async () => {
    const created = await postOrder(customer, 2);
    expect(created.status).toBe(201);
    const list = await request(app)
      .get("/api/orders")
      .set("Authorization", auth(customer));
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].id).toBe(created.body.id);
    expect(await prisma.order.count({ where: { userId: customer.id } })).toBe(
      1,
    );
    expect(
      await prisma.orderItem.count({ where: { orderId: created.body.id } }),
    ).toBe(1);
    expect(
      (await prisma.meal.findUniqueOrThrow({ where: { id: mealId } }))
        .availablePortions,
    ).toBe(8);
    expect(
      (await prisma.pickupSlot.findUniqueOrThrow({ where: { id: slotId } }))
        .reservedOrders,
    ).toBe(1);
    expect(
      (
        await request(app)
          .get(`/api/orders/${created.body.id}`)
          .set("Authorization", auth(secondCustomer))
      ).status,
    ).toBe(404);
    const otherOrders = await request(app)
      .get("/api/orders")
      .set("Authorization", auth(secondCustomer));
    expect(otherOrders.status).toBe(200);
    expect(otherOrders.body.items).toHaveLength(0);
  });

  it("KITCHEN odbija preranu pripremu i preuzimanje", async () => {
    const created = await postOrder(customer);
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    const first = await request(app)
      .get("/api/kitchen/orders")
      .set("Authorization", auth(kitchen));
    expect(first.status).toBe(200);
    expect(first.body.items.map((order: { id: string }) => order.id)).toContain(
      id,
    );
    expect(
      (
        await request(app)
          .patch(`/api/kitchen/orders/${id}/status`)
          .set("Authorization", auth(customer))
          .send({ status: "PREPARING" })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/kitchen/orders/${id}/status`)
          .set("Authorization", auth(kitchen))
          .send({ status: "READY" })
      ).status,
    ).toBe(409);

    const slot = await prisma.pickupSlot.findUniqueOrThrow({
      where: { id: slotId },
    });

    const canPrepareToday =
      businessDate(new Date()) === businessDate(slot.startAt);

    const preparing = await request(app)
      .patch(`/api/kitchen/orders/${id}/status`)
      .set("Authorization", auth(kitchen))
      .send({ status: "PREPARING" });

    expect(preparing.status).toBe(canPrepareToday ? 200 : 409);

    if (canPrepareToday) {
      const ready = await request(app)
        .patch(`/api/kitchen/orders/${id}/status`)
        .set("Authorization", auth(kitchen))
        .send({ status: "READY" });

      expect(ready.status).toBe(200);

      const earlyPickup = await request(app)
        .patch(`/api/kitchen/orders/${id}/status`)
        .set("Authorization", auth(kitchen))
        .send({ status: "PICKED_UP" });

      expect(earlyPickup.status).toBe(409);

      expect(earlyPickup.body.error.code).toBe("PICKUP_NOT_STARTED");
    }

    const last = await request(app)
      .get("/api/kitchen/orders")
      .set("Authorization", auth(kitchen));

    expect(last.status).toBe(200);

    expect(last.body.items.map((order: { id: string }) => order.id)).toContain(
      id,
    );
  });

  it("nevaljana promjena statusa: 400/404/409", async () => {
    const created = await postOrder(customer);
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    expect(
      (
        await request(app)
          .patch(`/api/kitchen/orders/${id}/status`)
          .set("Authorization", auth(kitchen))
          .send({ status: "CONFIRMED" })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch("/api/kitchen/orders/nonexistent/status")
          .set("Authorization", auth(kitchen))
          .send({ status: "PREPARING" })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/kitchen/orders/${id}/status`)
          .set("Authorization", auth(kitchen))
          .send({ status: "PICKED_UP" })
      ).status,
    ).toBe(409);
  });
});

describe("Manager — povijest svih narudžbi", () => {
  it("samo MANAGER može čitati arhivu narudžbi", async () => {
    expect((await request(app).get("/api/manager/orders")).status).toBe(401);

    expect(
      (
        await request(app)
          .get("/api/manager/orders")
          .set("Authorization", auth(customer))
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .get("/api/manager/orders")
          .set("Authorization", auth(kitchen))
      ).status,
    ).toBe(403);

    const result = await request(app)
      .get("/api/manager/orders")
      .set("Authorization", auth(manager));

    expect(result.status).toBe(200);

    expect(Array.isArray(result.body.items)).toBe(true);

    expect(result.body.meta.total).toBeGreaterThanOrEqual(0);
  });

  it("pretražuje kod, ime i e-poštu svih korisnika, uključujući otkazane narudžbe", async () => {
    const old = await postOrder(customer);

    const other = await postOrder(secondCustomer);

    expect(old.status).toBe(201);
    expect(other.status).toBe(201);

    await prisma.order.update({
      where: {
        id: old.body.id,
      },

      data: {
        status: "CANCELLED",

        createdAt: new Date("2024-01-15T12:00:00.000Z"),
      },
    });

    const find = (search: string) =>
      request(app)
        .get("/api/manager/orders")
        .set("Authorization", auth(manager))
        .query({ search });

    const byCode = await find(old.body.displayCode);

    expect(byCode.status).toBe(200);

    expect(byCode.body.items.map((row: { id: string }) => row.id)).toContain(
      old.body.id,
    );

    const byName = await find("Customer B");

    expect(byName.status).toBe(200);

    expect(byName.body.items.map((row: { id: string }) => row.id)).toContain(
      other.body.id,
    );

    expect(
      byName.body.items.map((row: { id: string }) => row.id),
    ).not.toContain(old.body.id);

    const byEmail = await find(secondCustomer.email);

    expect(byEmail.body.items.map((row: { id: string }) => row.id)).toContain(
      other.body.id,
    );

    const cancelled = await request(app)
      .get("/api/manager/orders")
      .set("Authorization", auth(manager))
      .query({
        status: "CANCELLED",
        from: "2024-01-15",
        to: "2024-01-15",
      });

    expect(cancelled.status).toBe(200);

    expect(cancelled.body.items.map((row: { id: string }) => row.id)).toContain(
      old.body.id,
    );

    const kitchenList = await request(app)
      .get("/api/kitchen/orders")
      .set("Authorization", auth(kitchen));

    expect(kitchenList.status).toBe(200);

    expect(
      kitchenList.body.items.map((row: { id: string }) => row.id),
    ).not.toContain(old.body.id);
  });

  it("paginira, sortira i odbija nevaljane parametre", async () => {
    const first = await postOrder(customer);

    const second = await postOrder(secondCustomer);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);

    await prisma.order.update({
      where: {
        id: first.body.id,
      },

      data: {
        createdAt: new Date("2024-01-15T12:00:00.000Z"),
      },
    });

    const uniqueSearch = customer.email.slice("customer-".length).split("@")[0];

    const list = (query: Record<string, string>) =>
      request(app)
        .get("/api/manager/orders")
        .set("Authorization", auth(manager))
        .query({
          ...query,
          search: uniqueSearch,
        });

    const newest = await list({
      page: "1",
      limit: "1",
      sort: "newest",
    });

    const oldest = await list({
      page: "1",
      limit: "1",
      sort: "oldest",
    });

    const secondPage = await list({
      page: "2",
      limit: "1",
      sort: "newest",
    });

    expect(newest.status).toBe(200);

    expect(newest.body.items[0].id).toBe(second.body.id);

    expect(oldest.body.items[0].id).toBe(first.body.id);

    expect(secondPage.body.items[0].id).toBe(first.body.id);

    expect(newest.body.meta.total).toBe(2);

    expect(newest.body.meta.pages).toBe(2);

    expect((await list({ page: "0" })).status).toBe(400);

    expect((await list({ status: "UNKNOWN" })).status).toBe(400);

    expect((await list({ from: "2026-02-31" })).status).toBe(400);

    expect(
      (
        await list({
          from: "2026-02-02",
          to: "2026-02-01",
        })
      ).status,
    ).toBe(400);
  });
});
