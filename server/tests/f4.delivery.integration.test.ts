import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { storedMealImagePath } from "../src/lib/meal-images.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { signToken } from "../src/services/auth.service.js";
import type { User } from "@prisma/client";

// Executed ONLY via guarded run-integration.ts against local mealsync_test.
const app = createApp();
const tag = randomUUID();
const day = "2099-07-10";
let manager: User | undefined;
let kitchen: User | undefined;
let customer: User | undefined;
let slotId: string | undefined;
let mealId: string | undefined;
function auth(user: User) { return `Bearer ${signToken({ userId:user.id, role:user.role })}`; }

beforeAll(async () => {
  await prisma.$connect();
  manager = await prisma.user.create({data:{name:"F4 Manager",email:`f4-manager-${tag}@test.invalid`,passwordHash:"test-only",role:"MANAGER"}});
  kitchen = await prisma.user.create({data:{name:"F4 Kitchen",email:`f4-kitchen-${tag}@test.invalid`,passwordHash:"test-only",role:"KITCHEN"}});
  customer = await prisma.user.create({data:{name:"F4 Customer",email:`f4-customer-${tag}@test.invalid`,passwordHash:"test-only",role:"CUSTOMER"}});
  const slot = await prisma.pickupSlot.create({data:{startAt:new Date(`${day}T08:00:00Z`),endAt:new Date(`${day}T08:30:00Z`),capacity:7,open:false,maxOrderSize:3}});
  slotId = slot.id;
  const meal = await prisma.meal.create({data:{name:`F4 regression ${tag}`,description:"Test fixture",menuDate:new Date(`${day}T00:00:00Z`),availablePortions:9,active:true}});
  mealId = meal.id;
});
afterAll(async () => {
  try {
    if (mealId) {
      const image=await prisma.meal.findUnique({where:{id:mealId},select:{imageFileName:true}});
      if(image?.imageFileName) await rm(storedMealImagePath(image.imageFileName),{force:true});
      await prisma.meal.delete({where:{id:mealId}});
    }
    if (slotId) await prisma.pickupSlot.delete({where:{id:slotId}});
    const userIds=[manager?.id,kitchen?.id,customer?.id].filter((v):v is string=>!!v);
    if (userIds.length) await prisma.user.deleteMany({where:{id:{in:userIds}}});
  } finally { await prisma.$disconnect(); }
});

describe("Phase-4 targeted regression (isolated PostgreSQL)", () => {
  it("closed slot contributes zero reservable places to both totals and details", async () => {
    const response=await request(app).get(`/api/dashboard?from=${day}&to=${day}`).set("Authorization",auth(manager!));
    expect(response.status).toBe(200);
    const item=response.body.slots.find((s:{id:string})=>s.id===slotId);
    expect(item).toBeDefined();
    expect(item.free).toBe(0);
    expect(response.body.capacity.free).toBe(response.body.slots.reduce((n:number,s:{free:number})=>n+s.free,0));
  });
  it("calendar-invalid range is 400 and CUSTOMER cannot read analytics", async () => {
    const invalid=await request(app).get("/api/dashboard?from=2026-02-31&to=2026-02-31").set("Authorization",auth(manager!));
    expect(invalid.status).toBe(400);
    expect((await request(app).get("/api/dashboard").set("Authorization",auth(customer!))).status).toBe(403);
  });
  it("role-specific kitchen dashboard excludes manager capacity fields", async () => {
    const response=await request(app).get(`/api/dashboard?from=${day}&to=${day}`).set("Authorization",auth(kitchen!));
    expect(response.status).toBe(200);
    expect(response.body.scope).toBe("OPERATIONS");
    expect(response.body.operational).toBeDefined();
    expect(response.body.capacity).toBeUndefined();
  });
  it("menu pagination, date filter and unsupported query validation are server-side", async () => {
    const response=await request(app).get(`/api/menu?date=${day}&page=1&limit=1&search=${encodeURIComponent(tag)}`);
    expect(response.status).toBe(200);
    expect(response.body.meta.page).toBe(1);
    expect(response.body.meta.limit).toBe(1);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].id).toBe(mealId);
    expect((await request(app).get(`/api/menu?date=${day}&limit=0`)).status).toBe(400);
  });
  it("manager JPEG upload is authorized, stored on disk, publicly served and replaceable", async () => {
    const jpeg=Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAcFBQYFBAcGBgYIBwcICxILCwoKCxYPEA0SGhYbGhkWGRgcICgiHB4mHhgZIzAkJiorLS4tGyIyNTEsNSgsLSz/2wBDAQcICAsJCxULCxUsHRkdLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCz/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD6RooooA//2Q==","base64");
    const url=`/api/manager/meals/${mealId}/image`;
    expect((await request(app).get(`/api/menu/${mealId}/image`)).status).toBe(404);
    expect((await request(app).put(url).set("Content-Type","image/jpeg").send(jpeg)).status).toBe(401);
    expect((await request(app).put(url).set("Authorization",auth(customer!)).set("Content-Type","image/jpeg").send(jpeg)).status).toBe(403);
    const upload=await request(app).put(url).set("Authorization",auth(manager!)).set("Content-Type","image/jpeg").send(jpeg);
    expect(upload.status).toBe(200);
    expect(upload.body.imageUrl).toContain(`/api/menu/${mealId}/image`);
    const image=await prisma.meal.findUniqueOrThrow({where:{id:mealId},select:{imageFileName:true}});
    expect(image.imageFileName).toMatch(/^[a-f0-9]{32}\.jpg$/);
    expect((await readFile(storedMealImagePath(image.imageFileName!))).equals(jpeg)).toBe(true);
    const served=await request(app).get(`/api/menu/${mealId}/image`);
    expect(served.status).toBe(200);
    expect(served.headers["content-type"]).toMatch(/image\/jpeg/);
    expect((served.body as Buffer).equals(jpeg)).toBe(true);
    const replacement=await request(app).put(url).set("Authorization",auth(manager!)).set("Content-Type","image/jpeg").send(jpeg);
    expect(replacement.status).toBe(200);
    const revised=await prisma.meal.findUniqueOrThrow({where:{id:mealId},select:{imageFileName:true}});
    expect(revised.imageFileName).not.toBe(image.imageFileName);
    await expect(readFile(storedMealImagePath(image.imageFileName!))).rejects.toMatchObject({code:"ENOENT"});
  });
});
