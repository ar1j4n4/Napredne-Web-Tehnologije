import { describe, expect, it } from "vitest";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";
import { prisma } from "../src/lib/prisma.js";
import { env } from "../src/config/env.js";
import { runScheduledMaintenance } from "../src/jobs/scheduler.js";
import type { AddressInfo } from "node:net";
import { Server } from "socket.io";
import { io as connect } from "socket.io-client";
import { createApp } from "../src/app.js";
import { signToken } from "../src/services/auth.service.js";
import { configureSockets } from "../src/sockets/index.js";
import { emitToUser, emitToKitchen, setRealtimeServer } from "../src/sockets/realtime.js";

describe("Phase-3 socket authentication and room isolation", () => {
  it("rejects an invalid token and protects user rooms and kitchen role", async () => {
    const server = createServer(createApp());
    const io = new Server(server, { cors: { origin: "*" } });
    configureSockets(io);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const port = (server.address() as AddressInfo).port;
    const url = `http://127.0.0.1:${port}`;
    await prisma.$connect();
    const passwordHash = await bcrypt.hash("Phase3SocketTest123!", 4);
    const identities = await Promise.all(
      ["CUSTOMER", "CUSTOMER", "KITCHEN"].map((role, index) =>
        prisma.user.create({
          data: {
            name: `Socket user ${index}`,
            email: `socket-room-${randomUUID()}@test.local`,
            role: role as "CUSTOMER" | "KITCHEN",
            passwordHash,
          },
        }),
      ),
    );
    const [aliceUser, bobUser, chefUser] = identities;
    const alice = connect(url, {
      auth: { token: signToken({ userId: aliceUser.id, role: "CUSTOMER" }) },
      reconnection: false,
    });
    const bob = connect(url, {
      auth: { token: signToken({ userId: bobUser.id, role: "CUSTOMER" }) },
      reconnection: false,
    });
    const chef = connect(url, {
      auth: { token: signToken({ userId: chefUser.id, role: "KITCHEN" }) },
      reconnection: false,
    });
    const invalid = connect(url, {
      auth: { token: "fake.invalid.jwt" },
      reconnection: false,
      autoConnect: false,
    });
    const missing = connect(url, { reconnection: false, autoConnect: false });
    const expired = connect(url, {
      auth: {
        token: jwt.sign(
          { userId: "expired", role: "CUSTOMER" },
          env.JWT_SECRET,
          { expiresIn: -1 },
        ),
      },
      reconnection: false,
      autoConnect: false,
    });
    const rejected = [invalid, missing, expired].map(
      (socket) =>
        new Promise<void>((ok, fail) => {
          socket.once("connect_error", () => ok());
          socket.once("connect", () =>
            fail(new Error("Unauthenticated socket connected")),
          );
          socket.connect();
        }),
    );
    try {
      await Promise.all(
        [alice, bob, chef].map(
          (s) =>
            new Promise<void>((ok, fail) => {
              s.once("connect", () => ok());
              s.once("connect_error", fail);
            }),
        ),
      );
      await Promise.all(rejected);
      let b = 0,
        k = 0,
        a = 0;
      bob.on("order:updated", () => b++);
      chef.on("order:updated", () => k++);
      alice.on("order:updated", () => a++);
      emitToUser(aliceUser.id, "order:updated", {
        id: "private",
        status: "READY",
      });
      emitToKitchen("order:updated", { id: "queue", status: "READY" });
      await new Promise((ok) => setTimeout(ok, 80));
      expect(a).toBe(1);
      expect(b).toBe(0);
      expect(k).toBe(1);
    } finally {
      alice.disconnect();
      bob.disconnect();
      chef.disconnect();
      invalid.disconnect();
      missing.disconnect();
      expired.disconnect();
      setRealtimeServer(null);
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await prisma.user.deleteMany({
        where: { id: { in: identities.map((user) => user.id) } },
      });
      await prisma.$disconnect();
    }
  });

  it("delivers committed HTTP orders and NO_SHOW maintenance only to authorized rooms", async () => {
    await prisma.$connect();
    const passwordHash = await bcrypt.hash("Phase3SocketTest123!", 4);
    const users: { id: string }[] = [];
    let mealId = "",
      slotId = "";
    let server: ReturnType<typeof createServer> | null = null;
    let io: Server | null = null;
    const sockets: ReturnType<typeof connect>[] = [];
    try {
      const createUser = async (role: "CUSTOMER" | "KITCHEN" | "MANAGER") => {
        const user = await prisma.user.create({
          data: {
            name: `F3 ${role}`,
            email: `socket-${randomUUID()}@test.local`,
            role,
            passwordHash,
          },
        });
        users.push(user);
        return user;
      };
      const aliceUser = await createUser("CUSTOMER");
      const bobUser = await createUser("CUSTOMER");
      const chefUser = await createUser("KITCHEN");
      const managerUser = await createUser("MANAGER");
      const startAt = new Date();
      startAt.setUTCDate(startAt.getUTCDate() + 2);
      startAt.setUTCHours(13, 0, 0, 0);
      const endAt = new Date(startAt.getTime() + 3600_000);
      const meal = await prisma.meal.create({
        data: {
          name: "Socket test meal",
          description: "Isolated",
          menuDate: startAt,
          availablePortions: 3,
        },
      });
      mealId = meal.id;
      const slot = await prisma.pickupSlot.create({
        data: { startAt, endAt, capacity: 3, maxOrderSize: 3 },
      });
      slotId = slot.id;

      server = createServer(createApp());
      io = new Server(server, { cors: { origin: "*" } });
      configureSockets(io);
      await new Promise<void>((resolve) =>
        server!.listen(0, "127.0.0.1", resolve),
      );
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const attach = async (
        user: { id: string },
        role: "CUSTOMER" | "KITCHEN" | "MANAGER",
      ) => {
        const socket = connect(url, {
          auth: { token: signToken({ userId: user.id, role }) },
          reconnection: false,
          autoConnect: false,
        });
        sockets.push(socket);
        const ready = new Promise<void>((ok, fail) => {
          socket.once("connect", () => ok());
          socket.once("connect_error", fail);
        });
        socket.connect();
        await ready;
        return socket;
      };
      const alice = await attach(aliceUser, "CUSTOMER");
      const bob = await attach(bobUser, "CUSTOMER");
      const kitchen = await attach(chefUser, "KITCHEN");
      const managers = await attach(managerUser, "MANAGER");
      const aliceOrders: { id: string; status: string }[] = [];
      const bobOrders: unknown[] = [];
      const bobNotifications: unknown[] = [];
      const kitchenOrders: { id: string; status: string }[] = [];
      const aliceNotifications: unknown[] = [];
      const managerSlots: unknown[] = [];
      alice.on("order:updated", (event) => aliceOrders.push(event));
      bob.on("order:updated", (event) => bobOrders.push(event));
      bob.on("notification:new", (event) => bobNotifications.push(event));
      kitchen.on("order:updated", (event) => kitchenOrders.push(event));
      alice.on("notification:new", (event) => aliceNotifications.push(event));
      managers.on("slots:changed", (event) => managerSlots.push(event));

      const create = () =>
        request(createApp())
          .post("/api/orders")
          .set(
            "Authorization",
            `Bearer ${signToken({ userId: aliceUser.id, role: "CUSTOMER" })}`,
          )
          .set("Idempotency-Key", "realtime-" + meal.id)
          .send({
            pickupSlotId: slot.id,
            items: [{ mealId: meal.id, quantity: 1 }],
          });
      const first = await create();
      expect(first.status).toBe(201);
      const id = first.body.id as string;
      await expect
        .poll(
          () =>
            aliceOrders.filter((e) => e.id === id && e.status === "CONFIRMED")
              .length,
        )
        .toBe(1);
      await expect
        .poll(
          () =>
            kitchenOrders.filter((e) => e.id === id && e.status === "CONFIRMED")
              .length,
        )
        .toBe(1);
      await expect.poll(() => aliceNotifications.length).toBe(1);
      expect(bobOrders).toHaveLength(0);
      expect(bobNotifications).toHaveLength(0);

      const replay = await create();
      expect(replay.status).toBe(200);
      expect(replay.body.id).toBe(id);
      await new Promise((resolve) => setTimeout(resolve, 80));
      expect(
        aliceOrders.filter((e) => e.id === id && e.status === "CONFIRMED"),
      ).toHaveLength(1);
      expect(
        kitchenOrders.filter((e) => e.id === id && e.status === "CONFIRMED"),
      ).toHaveLength(1);

      const firstTick = await runScheduledMaintenance(
        new Date(endAt.getTime() + 60_000),
      );
      expect(firstTick.noShows).toBe(1);
      expect(firstTick.closedSlots).toBe(1);
      await expect
        .poll(
          () =>
            aliceOrders.filter((e) => e.id === id && e.status === "NO_SHOW")
              .length,
        )
        .toBe(1);
      await expect
        .poll(
          () =>
            kitchenOrders.filter((e) => e.id === id && e.status === "NO_SHOW")
              .length,
        )
        .toBe(1);
      await expect.poll(() => aliceNotifications.length).toBe(2);
      await expect.poll(() => managerSlots.length).toBe(1);
      expect(bobOrders).toHaveLength(0);
      expect(bobNotifications).toHaveLength(0);
      expect(
        (await prisma.order.findUniqueOrThrow({ where: { id } })).status,
      ).toBe("NO_SHOW");
      expect(
        await prisma.notification.count({
          where: { eventKey: `order:${id}:no_show:inapp` },
        }),
      ).toBe(1);

      const repeat = await runScheduledMaintenance(
        new Date(endAt.getTime() + 60_000),
      );
      expect(repeat.noShows).toBe(0);
      expect(repeat.closedSlots).toBe(0);
      await new Promise((resolve) => setTimeout(resolve, 80));
      expect(aliceOrders).toHaveLength(2);
      expect(kitchenOrders).toHaveLength(2);
      expect(aliceNotifications).toHaveLength(2);
      expect(managerSlots).toHaveLength(1);
    } finally {
      for (const socket of sockets) socket.disconnect();
      setRealtimeServer(null);
      if (io) await new Promise<void>((resolve) => io!.close(() => resolve()));
      const ids = users.map((user) => user.id);
      if (ids.length) {
        await prisma.notification.deleteMany({
          where: { userId: { in: ids } },
        });
        const orders = await prisma.order.findMany({
          where: { userId: { in: ids } },
          select: { id: true },
        });
        await prisma.orderItem.deleteMany({
          where: { orderId: { in: orders.map((order) => order.id) } },
        });
        await prisma.order.deleteMany({ where: { userId: { in: ids } } });
      }
      if (slotId) await prisma.pickupSlot.deleteMany({ where: { id: slotId } });
      if (mealId) await prisma.meal.deleteMany({ where: { id: mealId } });
      if (ids.length)
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
      await prisma.$disconnect();
    }
  });
});
