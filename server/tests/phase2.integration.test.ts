import { randomUUID } from "node:crypto";
import { Role, type User } from "@prisma/client";
import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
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

const auth = (user: User) => `Bearer ${signToken({ userId: user.id, role: user.role })}`;
const postOrder = (user: User, quantity = 1) =>
  request(app).post("/api/orders").set("Authorization", auth(user))
    .send({ pickupSlotId: slotId, items: [{ mealId, quantity }] });

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  userIds = [];
  mealIds = [];
  mealId = "";
  slotId = "";
  const suffix = randomUUID();
  const passwordHash = await bcrypt.hash(password, 4);
  async function createUser(label: string, role: Role) {
    const user = await prisma.user.create({
      data: { name: label, email: `${label.toLowerCase().replace(/\s/g, "-")}-${suffix}@test.local`, passwordHash, role },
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
    where: { userId: { in: userIds } }, select: { id: true },
  });
  const orderIds = createdOrders.map((order) => order.id);
  if (orderIds.length) {
    await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  }
  if (slotId) await prisma.pickupSlot.deleteMany({ where: { id: slotId } });
  if (mealIds.length) await prisma.meal.deleteMany({ where: { id: { in: mealIds } } });
  if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Phase-2 auth, RBAC i profil", () => {
  it("registracija, duplikat, login i neispravna lozinka", async () => {
    const email = `new-${randomUUID()}@test.local`;
    const registered = await request(app).post("/api/auth/register")
      .send({ name: "New User", email, password });
    expect(registered.status).toBe(201);
    userIds.push(registered.body.user.id);
    expect(registered.body.user.passwordHash).toBeUndefined();
    expect((await request(app).post("/api/auth/register").send({ name: "Again", email, password })).status).toBe(409);
    expect((await request(app).post("/api/auth/login").send({ email: customer.email, password })).status).toBe(200);
    expect((await request(app).post("/api/auth/login").send({ email: customer.email, password: "wrongpass" })).status).toBe(401);
  });

  it("bez tokena i s nevaljanim tokenom vraca 401, pogresna uloga 403", async () => {
    expect((await request(app).get("/api/profile")).status).toBe(401);
    expect((await request(app).get("/api/profile").set("Authorization", "Bearer invalid")).status).toBe(401);
    expect((await request(app).get("/api/manager/meals").set("Authorization", auth(customer))).status).toBe(403);
    expect((await request(app).get("/api/kitchen/orders").set("Authorization", auth(customer))).status).toBe(403);
    expect((await request(app).get("/api/kitchen/orders")).status).toBe(401);
    expect((await request(app).get("/api/kitchen/orders").set("Authorization", auth(kitchen))).status).toBe(200);
  });

  it("GET i PATCH profila nikad ne vracaju hash lozinke", async () => {
    const profile = await request(app).get("/api/profile").set("Authorization", auth(customer));
    expect(profile.status).toBe(200);
    expect(profile.body.email).toBe(customer.email);
    expect(profile.body.passwordHash).toBeUndefined();
    const updated = await request(app).patch("/api/profile").set("Authorization", auth(customer))
      .send({ name: "Updated Customer" });
    expect(updated.status).toBe(200);
    expect(updated.body.name).toBe("Updated Customer");
    expect(updated.body.passwordHash).toBeUndefined();
  });

  it("manager moze stvoriti obrok, CUSTOMER ne moze", async () => {
    const payload = {
      name: "Manager acceptance meal", description: "Stvoren API-jem",
      menuDate: "2031-02-01", availablePortions: 4,
    };
    expect((await request(app).post("/api/manager/meals").set("Authorization", auth(customer)).send(payload)).status).toBe(403);
    const created = await request(app).post("/api/manager/meals")
      .set("Authorization", auth(manager)).send(payload);
    expect(created.status).toBe(201);
    mealIds.push(created.body.id);
    expect(created.body.name).toBe(payload.name);
  });
});

describe("Phase-2 narudzbe i kitchen", () => {
  it("CUSTOMER zapisuje Order/OrderItem, vidi vlastite i ne vidi tudje", async () => {
    const created = await postOrder(customer, 2);
    expect(created.status).toBe(201);
    const list = await request(app).get("/api/orders").set("Authorization", auth(customer));
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].id).toBe(created.body.id);
    expect(await prisma.order.count({ where: { userId: customer.id } })).toBe(1);
    expect(await prisma.orderItem.count({ where: { orderId: created.body.id } })).toBe(1);
    expect((await prisma.meal.findUniqueOrThrow({ where: { id: mealId } })).availablePortions).toBe(8);
    expect((await prisma.pickupSlot.findUniqueOrThrow({ where: { id: slotId } })).reservedOrders).toBe(1);
    expect((await request(app).get(`/api/orders/${created.body.id}`).set("Authorization", auth(secondCustomer))).status).toBe(404);
    const otherOrders = await request(app).get("/api/orders").set("Authorization", auth(secondCustomer));
    expect(otherOrders.status).toBe(200);
    expect(otherOrders.body).toHaveLength(0);
  });

  it("KITCHEN odbija preranu pripremu i preuzimanje", async () => {
    const created = await postOrder(customer);
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    const first = await request(app).get("/api/kitchen/orders").set("Authorization", auth(kitchen));
    expect(first.status).toBe(200);
    expect(first.body.map((order: { id: string }) => order.id)).toContain(id);
    expect((await request(app).patch(`/api/kitchen/orders/${id}/status`).set("Authorization", auth(customer)).send({ status: "PREPARING" })).status).toBe(403);
    expect((await request(app).patch(`/api/kitchen/orders/${id}/status`).set("Authorization", auth(kitchen)).send({ status: "READY" })).status).toBe(409);

    const slot = await prisma.pickupSlot.findUniqueOrThrow({
      where: { id: slotId },
    });

    const canPrepareToday =
      businessDate(new Date()) === businessDate(slot.startAt);

    const preparing = await request(app)
      .patch(`/api/kitchen/orders/${id}/status`)
      .set("Authorization", auth(kitchen))
      .send({ status: "PREPARING" });

    expect(preparing.status).toBe(
      canPrepareToday ? 200 : 409
    );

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

      expect(earlyPickup.body.error.code).toBe(
        "PICKUP_NOT_STARTED"
      );
    }

    const last = await request(app)
      .get("/api/kitchen/orders")
      .set("Authorization", auth(kitchen));

    expect(last.status).toBe(200);

    expect(
      last.body.map((order: { id: string }) => order.id)
    ).toContain(id);
  });

  it("nevaljana promjena statusa: 400/404/409", async () => {
    const created = await postOrder(customer);
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    expect((await request(app).patch(`/api/kitchen/orders/${id}/status`).set("Authorization", auth(kitchen)).send({ status: "CONFIRMED" })).status).toBe(400);
    expect((await request(app).patch("/api/kitchen/orders/nonexistent/status").set("Authorization", auth(kitchen)).send({ status: "PREPARING" })).status).toBe(404);
    expect((await request(app).patch(`/api/kitchen/orders/${id}/status`).set("Authorization", auth(kitchen)).send({ status: "PICKED_UP" })).status).toBe(409);
  });
});
