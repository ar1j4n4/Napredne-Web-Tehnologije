import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { signToken } from "../src/services/auth.service.js";
import { createNotification } from "../src/services/notification.service.js";

const app = createApp();
const ids: string[] = [];

beforeAll(async () => {
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

describe("Phase-3 notification ownership and read", () => {
  it("persists only the event once and refuses access to another customer's notification", async () => {
    const passwordHash = await bcrypt.hash("Phase3Demo123!", 4);
    const alice = await prisma.user.create({
      data: {
        name: "A",
        email: `n-a-${randomUUID()}@test.local`,
        passwordHash,
      },
    });
    const bob = await prisma.user.create({
      data: {
        name: "B",
        email: `n-b-${randomUUID()}@test.local`,
        passwordHash,
      },
    });
    ids.push(alice.id, bob.id);
    const jwtA = signToken({ userId: alice.id, role: "CUSTOMER" });
    const jwtB = signToken({ userId: bob.id, role: "CUSTOMER" });
    const params = {
      userId: alice.id,
      eventKey: `notif:${randomUUID()}`,
      type: "TEST",
      message: "Privatna poruka",
    };
    const first = await createNotification(prisma, params);
    const repeat = await createNotification(prisma, params);
    expect(repeat.id).toBe(first.id);
    const listing = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${jwtA}`);
    expect(listing.status).toBe(200);
    expect(
      listing.body.items.some((x: { id: string }) => x.id === first.id),
    ).toBe(true);
    const forbidden = await request(app)
      .patch(`/api/notifications/${first.id}/read`)
      .set("Authorization", `Bearer ${jwtB}`);
    expect(forbidden.status).toBe(404);
    const seen = await request(app)
      .patch(`/api/notifications/${first.id}/read`)
      .set("Authorization", `Bearer ${jwtA}`);
    expect(seen.status).toBe(200);
    expect(seen.body.readAt).toBeTruthy();
    const all = await request(app)
      .post("/api/notifications/read-all")
      .set("Authorization", `Bearer ${jwtA}`);
    expect(all.status).toBe(200);
    expect(all.body.updated).toBe(0);
    expect(
      await prisma.notification.count({ where: { eventKey: params.eventKey } }),
    ).toBe(1);
  });
});
