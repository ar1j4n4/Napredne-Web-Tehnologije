import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { businessDate, nextBusinessDate, zagrebLocalInput, zagrebLocalToInstant } from "../server/src/lib/business-time.js";

// This script runs ONLY through guarded e2e/run.ts. Defence in depth:
const url=new URL(process.env.DATABASE_URL??"none");
if (!["localhost","127.0.0.1","[::1]"].includes(url.hostname.toLowerCase()) || decodeURIComponent(url.pathname.slice(1))!=="mealsync_e2e" || process.env.NODE_ENV!=="test")
  throw new Error("E2E fixtures are restricted to local mealsync_e2e in test mode");
const file=resolve(".e2e-fixture.json");
const prisma=new PrismaClient();
const mode=process.argv[2];
async function setup() {
  if(existsSync(file)) throw new Error("Refusing to overwrite an existing E2E fixture manifest");
  const now=new Date();
  // Preparation is allowed only on pickup day; keep slot on current Zagreb day.
  // Deliberately fail near midnight instead of silently bypassing business rules.
  const start=new Date(Math.ceil((now.getTime()+8*60_000)/60_000)*60_000);
  const end=new Date(start.getTime()+20*60_000);
  const today=businessDate(now);
  if (businessDate(start)!==today || businessDate(end)!==today)
    throw new Error("E2E full kitchen workflow requires a same-day future slot; rerun outside the 30-minute Zagreb-midnight boundary.");
  const id=randomUUID().slice(0,12);
  const password=randomBytes(30).toString("base64url");
  const passwordHash=await bcrypt.hash(password,10);
  const managerDay=nextBusinessDate(today,2);
  // One transaction: if a fixture insert fails, no partial user/meal/slot state remains.
  const obj=await prisma.$transaction(async tx => {
    const users:Record<string,{id:string;email:string;password:string}>={};
    for(const role of ["CUSTOMER","KITCHEN","MANAGER"] as const) {
      const email=`f4-${role.toLowerCase()}-${id}@e2e.invalid`;
      const user=await tx.user.create({data:{name:`F4 ${role} ${id}`,email,role,passwordHash}});
      users[role]={id:user.id,email,password};
    }
    const ingredient=await tx.ingredient.create({data:{name:`E2E Ingredient ${id}`}});
    const mealName=`E2E Meal ${id}`;
    const meal=await tx.meal.create({data:{name:mealName,description:"Preglednički testni obrok",menuDate:new Date(`${today}T00:00:00Z`),availablePortions:5,active:true,ingredients:{create:{ingredientId:ingredient.id}}}});
    const slot=await tx.pickupSlot.create({data:{startAt:start,endAt:end,capacity:3,maxOrderSize:3,open:true}});
    return {id,users,mealName,mealId:meal.id,slotId:slot.id,ingredientId:ingredient.id,day:today,managerDay,managerMealName:`UI Added ${id}`,managerStartAt:zagrebLocalToInstant(`${managerDay}T10:00`).toISOString(),managerEndAt:zagrebLocalToInstant(`${managerDay}T10:30`).toISOString(),createdAt:now.toISOString()};
  });
  writeFileSync(file,JSON.stringify(obj,null,2),{mode:0o600,flag:"wx"});
  console.info(`E2E fixtures ready for ${today}; IDs scoped to ${id}.`);
}
async function cleanup() {
  if(!existsSync(file)) throw new Error("No fixture manifest; refusing unscoped cleanup");
  const obj=JSON.parse(readFileSync(file,"utf-8"));
  const userIds=Object.values(obj.users).map((u:any)=>u.id) as string[];
  await prisma.notification.deleteMany({where:{userId:{in:userIds}}});
  const orders=await prisma.order.findMany({where:{userId:{in:userIds}},select:{id:true}});
  const ids=orders.map(x=>x.id);
  await prisma.orderItem.deleteMany({where:{orderId:{in:ids}}});
  await prisma.order.deleteMany({where:{id:{in:ids}}});
  await prisma.meal.deleteMany({where:{name:obj.managerMealName}});
  await prisma.meal.delete({where:{id:obj.mealId}});
  await prisma.pickupSlot.deleteMany({where:{startAt:new Date(obj.managerStartAt),endAt:new Date(obj.managerEndAt),orders:{none:{}}}});
  await prisma.pickupSlot.delete({where:{id:obj.slotId}});
  await prisma.ingredient.delete({where:{id:obj.ingredientId}});
  await prisma.user.deleteMany({where:{id:{in:userIds}}});
  unlinkSync(file);
  console.info("E2E scoped cleanup complete.");
}
async function main() {
try {if(mode==="setup")await setup();else if(mode==="cleanup")await cleanup();else throw new Error("usage: fixtures.ts setup|cleanup");}
finally {await prisma.$disconnect();}
}
main().catch(error => { console.error(error); process.exitCode = 1; });
