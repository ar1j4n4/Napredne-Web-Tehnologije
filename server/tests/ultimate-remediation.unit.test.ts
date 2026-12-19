import { describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { envSchema, validateJwtSecret } from "../src/config/env.js";
import { createAuthLimiter } from "../src/routes/auth.routes.js";
import { assertDemoSeedAllowed } from "../src/lib/seed-guard.js";
import { businessDate, nextBusinessDate, zagrebLocalInput, zagrebLocalToInstant } from "../src/lib/business-time.js";
import { cartDate, compatibleSlots, canAddMeal, parseStoredCart } from "../../client/src/lib/cart-rules";
import { LatestRequest } from "../../client/src/lib/latest-request";
import { startMaintenanceScheduler } from "../src/jobs/scheduler.js";

const goodKey = "L1kJZcC5oAFv_E0pDWu1BybtR4rB01stMQ9orzu3ThozWIGu11d";

describe("Ultimate QC — no-DB deterministic unit coverage", () => {
  it("rejects shipped JWT placeholders, missing/weak keys and accepts random-looking keys in dev and production", () => {
    const example = "GENERATE_A_UNIQUE_RANDOM_SECRET_BEFORE_STARTING";
    for (const secret of [
      undefined,
      example,
      "replace-this-with-a-local-development-secret-at-least-16-chars",
      "tiny",
      "a".repeat(60),
    ]) {
      expect(
        envSchema.safeParse({ NODE_ENV: "production", JWT_SECRET: secret })
          .success,
      ).toBe(false);
    }
    expect(validateJwtSecret(goodKey)).toBe(true);
    for (const NODE_ENV of ["development", "production", "test"])
      expect(
        envSchema.safeParse({ NODE_ENV, JWT_SECRET: goodKey }).success,
      ).toBe(true);
  });

  it("refuses the demo seed without explicit opt in, on production, or remote or unknown databases", () => {
    const local =
      "postgresql://mealsync:pw@localhost:5432/mealsync?schema=public";
    expect(() => assertDemoSeedAllowed({ DATABASE_URL: local })).toThrow();
    expect(() =>
      assertDemoSeedAllowed({
        DATABASE_URL: local,
        DEMO_SEED_CONFIRM: "LOCAL_ONLY",
        NODE_ENV: "production",
      }),
    ).toThrow();
    expect(() =>
      assertDemoSeedAllowed({
        DATABASE_URL: local.replace("localhost", "example.com"),
        DEMO_SEED_CONFIRM: "LOCAL_ONLY",
      }),
    ).toThrow();
    expect(() =>
      assertDemoSeedAllowed({
        DATABASE_URL: local.replace("/mealsync?", "/production?"),
        DEMO_SEED_CONFIRM: "LOCAL_ONLY",
      }),
    ).toThrow();
    expect(
      assertDemoSeedAllowed({
        DATABASE_URL: local,
        DEMO_SEED_CONFIRM: "LOCAL_ONLY",
        NODE_ENV: "development",
      }),
    ).toBe("mealsync");
  });

  it("uses Zagreb calendar day at local midnight and across both DST transitions", () => {
    expect(businessDate(new Date("2026-12-07T23:30:00Z"))).toBe("2026-12-08");
    expect(businessDate(new Date("2026-06-07T22:30:00Z"))).toBe("2026-06-08");
    expect(nextBusinessDate("2026-12-31")).toBe("2027-01-01");
    expect(zagrebLocalToInstant("2026-03-29T01:30").toISOString()).toBe(
      "2026-03-29T00:30:00.000Z",
    );
    expect(() => zagrebLocalToInstant("2026-03-29T02:30")).toThrow(); // skipped spring hour
    expect(zagrebLocalToInstant("2026-03-29T03:30").toISOString()).toBe(
      "2026-03-29T01:30:00.000Z",
    );
    expect(() => zagrebLocalToInstant("2026-10-25T02:30")).toThrow(); // repeated autumn hour
    expect(zagrebLocalInput(new Date("2026-10-25T02:30:00Z"))).toBe(
      "2026-10-25T03:30",
    );
  });

  it("only offers pickup slots matching a single dated cart", () => {
    const items = [{ mealId: "a", menuDate: "2026-12-08" }];
    const slots = [
      { id: "today", startAt: "2026-12-07T12:00:00Z" },
      { id: "tomorrow", startAt: "2026-12-08T12:00:00Z" },
    ];
    expect(cartDate(items)).toBe("2026-12-08");
    expect(compatibleSlots(slots, items).map((x) => x.id)).toEqual([
      "tomorrow",
    ]);
    expect(
      compatibleSlots(slots, [
        ...items,
        { mealId: "b", menuDate: "2026-12-09" },
      ]),
    ).toEqual([]);
    expect(
      cartDate([
        { mealId: "legacy", menuDate: undefined as unknown as string },
      ]),
    ).toBeNull();
    expect(canAddMeal(items, "2026-12-09")).toBe(false);
    expect(canAddMeal(items, "2026-12-08")).toBe(true);
    expect(
      parseStoredCart([
        { mealId: "old", name: "Old", quantity: 1, availablePortions: 1 },
      ]),
    ).toEqual([]);
    expect(
      parseStoredCart([
        {
          mealId: "a",
          name: "A",
          menuDate: "2026-12-08",
          quantity: 1,
          availablePortions: 5,
        },
        {
          mealId: "b",
          name: "B",
          menuDate: "2026-12-09",
          quantity: 1,
          availablePortions: 5,
        },
      ]).map((x) => x.mealId),
    ).toEqual(["a"]);
  });

  it("prevents stale async responses after mutation, retry or unmount", () => {
    const guard = new LatestRequest();
    const slow = guard.begin();
    const newer = guard.begin();
    expect(slow()).toBe(false);
    expect(newer()).toBe(true);
    guard.invalidate();
    expect(newer()).toBe(false);
  });

  it("rate limits excessive requests while allowing normal attempts", async () => {
    const app = express();
    let current = 0;
    app.use(createAuthLimiter(2, 60000, () => current));
    app.get("/x", (_q, s) => s.sendStatus(204));
    expect((await request(app).get("/x")).status).toBe(204);
    expect((await request(app).get("/x")).status).toBe(204);
    const blocked = await request(app).get("/x");
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
    expect(blocked.headers["retry-after"]).toBeDefined();
    current = 60_001;
    expect((await request(app).get("/x")).status).toBe(204);
  });

  it("starts maintenance immediately only when deliberately enabled; stops the timer", async () => {
    let executions = 0;
    const off = startMaintenanceScheduler({
      enabled: false,
      nodeEnv: "development",
      execute: async () => {
        executions++;
      },
    });
    off();
    expect(executions).toBe(0);
    const disabledInTest = startMaintenanceScheduler({
      enabled: true,
      nodeEnv: "test",
      execute: async () => {
        executions++;
      },
    });
    disabledInTest();
    expect(executions).toBe(0);
    const stop = startMaintenanceScheduler({
      enabled: true,
      nodeEnv: "development",
      intervalMs: 60000,
      execute: async () => {
        executions++;
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(executions).toBe(1);
    stop();
  });
});
