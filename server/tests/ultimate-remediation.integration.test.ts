import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "socket.io";
import { io as connect } from "socket.io-client";
import { prisma } from "../src/lib/prisma.js";
import { createApp } from "../src/app.js";
import { signToken } from "../src/services/auth.service.js";
import { configureSockets } from "../src/sockets/index.js";
import { setRealtimeServer } from "../src/sockets/realtime.js";
import { seedDemoData } from "../prisma/seed.js";

beforeAll(async () => {
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Ultimate QC — auth revocation, seed persistence and sockets", () => {
  it("rejects tokens of deleted/role-changed users and stops privileged HTTP access", async () => {
    const user = await prisma.user.create({
      data: {
        name: "QC Manager",
        email: `qc-${randomUUID()}@test.local`,
        role: "MANAGER",
        passwordHash: await bcrypt.hash("LongPassword123!", 4),
      },
    });
    const token = signToken({ userId: user.id, role: "MANAGER" });
    try {
      expect(
        (
          await request(createApp())
            .get("/api/manager/slots")
            .set("Authorization", `Bearer ${token}`)
        ).status,
      ).toBe(200);
      await prisma.user.update({
        where: { id: user.id },
        data: { role: "CUSTOMER" },
      });
      const revoked = await request(createApp())
        .get("/api/manager/slots")
        .set("Authorization", `Bearer ${token}`);
      expect(revoked.status).toBe(401);
      expect(revoked.body.error.code).toBe("SESSION_REVOKED");
      await prisma.user.delete({ where: { id: user.id } });
      expect(
        (
          await request(createApp())
            .get("/api/profile")
            .set("Authorization", `Bearer ${token}`)
        ).status,
      ).toBe(401);
    } finally {
      await prisma.user.deleteMany({ where: { id: user.id } });
    }
  });

  it("revokes a live kitchen socket when role changes and rejects phantom users", async () => {
    const user = await prisma.user.create({
      data: {
        name: "Socket QC",
        email: `qc-socket-${randomUUID()}@test.local`,
        role: "KITCHEN",
        passwordHash: await bcrypt.hash("LongPassword123!", 4),
      },
    });
    const http = createServer(createApp());
    const io = new Server(http, { cors: { origin: "*" } });
    configureSockets(io, { recheckIntervalMs: 75 });
    await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    const socket = connect(url, {
      auth: { token: signToken({ userId: user.id, role: "KITCHEN" }) },
      reconnection: false,
    });
    const invalid = connect(url, {
      auth: {
        token: signToken({ userId: "user-does-not-exist", role: "KITCHEN" }),
      },
      reconnection: false,
      autoConnect: false,
    });
    try {
      await new Promise<void>((ok, fail) => {
        socket.once("connect", () => ok());
        socket.once("connect_error", fail);
      });
      await new Promise<void>((ok, fail) => {
        invalid.once("connect_error", () => ok());
        invalid.once("connect", () => fail(new Error("phantom connected")));
        invalid.connect();
      });
      const disconnected = new Promise<void>((ok, fail) => {
        const timeout = setTimeout(
          () => fail(new Error("socket was not revoked")),
          3000,
        );
        socket.once("disconnect", () => {
          clearTimeout(timeout);
          ok();
        });
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { role: "CUSTOMER" },
      });
      await disconnected;
    } finally {
      socket.disconnect();
      invalid.disconnect();
      setRealtimeServer(null);
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await prisma.user.deleteMany({ where: { id: user.id } });
    }
  });

  it("idempotent seed leaves a pre-existing order, slots and user credentials intact", async () => {
    // Runner forces TEST_DATABASE_URL and rejects accidental development DB targeting.
    const user = await prisma.user.create({
      data: {
        name: "Existing Customer",
        email: `seed-qc-${randomUUID()}@test.local`,
        role: "CUSTOMER",
        passwordHash: await bcrypt.hash("PreserveThisPassword123!", 4),
      },
    });
    const meal = await prisma.meal.create({
      data: {
        name: "Historical meal",
        description: "Must survive seed",
        menuDate: new Date("2097-01-10T00:00:00Z"),
        availablePortions: 2,
        active: true,
      },
    });
    const slot = await prisma.pickupSlot.create({
      data: {
        startAt: new Date("2097-01-10T12:00:00Z"),
        endAt: new Date("2097-01-10T12:30:00Z"),
        capacity: 8,
        reservedOrders: 1,
        maxOrderSize: 3,
        open: true,
      },
    });
    const order = await prisma.order.create({
      data: {
        userId: user.id,
        pickupSlotId: slot.id,
        totalQuantity: 1,
        displayCode: "1001979999",
        items: {
          create: [
            { mealId: meal.id, quantity: 1, mealNameSnapshot: meal.name },
          ],
        },
      },
    });
    try {
      const existingDemo = await prisma.user.findUnique({
        where: { email: "customer@mealsync.local" },
      });
      const fixed = new Date("2098-01-10T12:00:00Z");
      const first = await seedDemoData(prisma, fixed);
      const menuBefore = await prisma.meal.findMany({
        where: {
          menuDate: { in: first.days.map((x) => new Date(`${x}T00:00:00Z`)) },
        },
        select: { id: true, availablePortions: true },
        orderBy: { id: "asc" },
      });
      const demo = await prisma.user.findUniqueOrThrow({
        where: { email: "customer@mealsync.local" },
      });
      await seedDemoData(prisma, fixed);
      expect(
        await prisma.order.findUnique({ where: { id: order.id } }),
      ).not.toBeNull();
      expect(
        (await prisma.pickupSlot.findUniqueOrThrow({ where: { id: slot.id } }))
          .reservedOrders,
      ).toBe(1);
      expect(
        (await prisma.meal.findUniqueOrThrow({ where: { id: meal.id } }))
          .availablePortions,
      ).toBe(2);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }))
          .passwordHash,
      ).toBe(user.passwordHash);
      expect(
        await prisma.meal.findMany({
          where: { id: { in: menuBefore.map((x) => x.id) } },
          select: { id: true, availablePortions: true },
          orderBy: { id: "asc" },
        }),
      ).toEqual(menuBefore);
      const after = await prisma.user.findUniqueOrThrow({
        where: { id: demo.id },
      });
      expect(after.passwordHash).toBe(demo.passwordHash);
      expect(after.role).toBe(demo.role);
      if (existingDemo) expect(after.id).toBe(existingDemo.id);
    } finally {
      await prisma.orderItem.deleteMany({ where: { orderId: order.id } });
      await prisma.order.deleteMany({ where: { id: order.id } });
      await prisma.pickupSlot.deleteMany({ where: { id: slot.id } });
      await prisma.meal.deleteMany({ where: { id: meal.id } });
      await prisma.user.deleteMany({ where: { id: user.id } });
    }
  });
});
