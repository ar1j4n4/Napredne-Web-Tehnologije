import { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { createNotification } from "../services/notification.service.js";
import { canMarkNoShow } from "../services/order-state.js";
import { markNoShowAtomic } from "../services/order.service.js";
import { pickupDeadline } from "../lib/business-time.js";

/** Deterministic clock, safe on repeated invocation. No inventory return for NO_SHOW. */
export async function runMaintenance(now = new Date()) {
  const currentMinute = new Date(
    Math.floor(now.getTime() / 60_000) * 60_000
  );
  const closed = await prisma.pickupSlot.updateMany({ where: { open: true, endAt: { lt: currentMinute } }, data: { open: false } });
  const pending = await prisma.order.findMany({
    where: { status: { in: [OrderStatus.CONFIRMED,OrderStatus.PREPARING,OrderStatus.READY] }, pickupSlot: { endAt: { lt: currentMinute } } },
    select: { id: true }
  });
  let noShows=0;
  const changed: {id:string;userId:string;status:OrderStatus}[]=[];

for(const candidate of pending) {
    // Row lock serializes with kitchen/cancellation and a concurrent maintenance invocation.
    const result = await markNoShowAtomic(candidate.id, now);

    if (result.changed) {
        noShows++;

        changed.push({
          id: result.order.id,
          userId: result.order.userId,
          status: result.order.status,
        });
    }
}

  return {closedSlots:closed.count,noShows,changed};
}