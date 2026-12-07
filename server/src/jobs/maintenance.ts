import { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { createNotification } from "../services/notification.service.js";
import { canMarkNoShow } from "../services/order-state.js";

/** Deterministic clock, safe on repeated invocation. No inventory return for NO_SHOW. */
export async function runMaintenance(now = new Date()) {
  const closed = await prisma.pickupSlot.updateMany({ where: { open: true, endAt: { lte: now } }, data: { open: false } });
  const pending = await prisma.order.findMany({
    where: { status: { in: [OrderStatus.CONFIRMED,OrderStatus.PREPARING,OrderStatus.READY] }, pickupSlot: { endAt: { lte: now } } },
    select: { id: true }
  });
  let noShows=0;
  const changed: {id:string;userId:string;status:OrderStatus}[]=[];
  for(const candidate of pending) {
    // Row lock serializes with kitchen/cancellation and a concurrent maintenance invocation.
    const result=await prisma.$transaction(async(tx)=>{
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "Order" WHERE id = ${candidate.id} FOR UPDATE`);
      const order=await tx.order.findUnique({where:{id:candidate.id},include:{pickupSlot:true}});
      if(!order || !canMarkNoShow(order.status) || order.pickupSlot.endAt>now) return null;
      const updated=await tx.order.update({where:{id:order.id},data:{status:OrderStatus.NO_SHOW}});
      await createNotification(tx,{userId:order.userId,type:"ORDER_NO_SHOW",message:`Narudžba ${order.id} nije preuzeta.`,eventKey:`order:${order.id}:no_show:inapp`});
      return {id:updated.id,userId:updated.userId,status:updated.status};
    });
    if(result){noShows++;changed.push(result);}
  }
  return {closedSlots:closed.count,noShows,changed};
}
