import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { AppError } from "../lib/errors.js";
const r = Router();
r.use(requireAuth, requireRole("MANAGER"));
const b = z.object({
  startAt: z.string().datetime(), endAt: z.string().datetime(),
  capacity: z.number().int().min(1).max(500), maxOrderSize: z.number().int().min(1).max(50),
  open: z.boolean().default(true),
}).refine(x => new Date(x.endAt) > new Date(x.startAt), {message:"Kraj mora biti nakon početka.",path:["endAt"]});
r.get("/", async (_q,s) => s.json(await prisma.pickupSlot.findMany({orderBy:{startAt:"asc"}})));
r.post("/", async (q,s) => {
  const d=b.parse(q.body);
  s.status(201).json(await prisma.pickupSlot.create({data:{...d,startAt:new Date(d.startAt),endAt:new Date(d.endAt)}}));
});
function retryable(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2034" || (error.code === "P2010" && error.meta?.code === "40001"));
}
r.put("/:id", async (q,s) => {
  const d=b.parse(q.body);
  let updated;
  for(let attempt=0;attempt<5;attempt++) {
    try {
      updated = await prisma.$transaction(async tx => {
        // Lock the slot row that order confirmation also updates; SERIALIZABLE additionally
        // prevents a concurrent order from committing with a stale date/limit snapshot.
        await tx.$queryRaw(Prisma.sql`SELECT id FROM "PickupSlot" WHERE id = ${q.params.id} FOR UPDATE`);
        const slot = await tx.pickupSlot.findUnique({where:{id:q.params.id}});
        if(!slot) throw new AppError(404,"NOT_FOUND","Termin ne postoji.");
        if(slot.reservedOrders>d.capacity)
          throw new AppError(409,"SLOT_CAPACITY_BELOW_RESERVED","Kapacitet ne smije biti manji od broja postojećih rezervacija.");
        const hasHistory = await tx.order.count({where:{pickupSlotId:slot.id}}) > 0;
        if((hasHistory || slot.reservedOrders>0) && (slot.startAt.getTime()!==Date.parse(d.startAt) ||
            slot.endAt.getTime()!==Date.parse(d.endAt) || slot.maxOrderSize!==d.maxOrderSize)) {
          throw new AppError(409,"SLOT_IN_USE","Vrijeme i maksimalna veličina rezerviranog termina ne smiju se mijenjati.");
        }
        return tx.pickupSlot.update({where:{id:slot.id},data:{
          startAt:new Date(d.startAt),endAt:new Date(d.endAt),capacity:d.capacity,
          maxOrderSize:d.maxOrderSize,open:d.open,
        }});
      }, {isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:10000});
      break;
    } catch(error) {
      if(retryable(error) && attempt<4) continue;
      if(retryable(error)) throw new AppError(409,"CONCURRENCY_CONFLICT","Termin je upravo izmijenjen. Pokušajte ponovno.");
      throw error;
    }
  }
  s.json(updated);
});
r.delete("/:id", async(q,s)=>{
  // FK RESTRICT is the final guard against concurrent new orders.
  const slot = await prisma.pickupSlot.findUnique({where:{id:q.params.id}});
  if(!slot) throw new AppError(404,"NOT_FOUND","Termin ne postoji.");
  const history=await prisma.order.count({where:{pickupSlotId:slot.id}});
  if(slot.reservedOrders>0 || history>0) throw new AppError(409,"SLOT_IN_USE","Termin s narudžbama ne može se obrisati.");
  await prisma.pickupSlot.delete({where:{id:slot.id}});
  s.status(204).end();
});
export default r;
