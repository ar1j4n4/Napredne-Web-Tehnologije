import { Router } from "express";
import { Prisma, OrderStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { AppError } from "../lib/errors.js";
import { businessDate, pickupDeadline } from "../lib/business-time.js";
import { emitToManagers } from "../sockets/realtime.js";

const r = Router();

r.use(requireAuth, requireRole("MANAGER"));
const activeStatuses = [
  OrderStatus.CONFIRMED,
  OrderStatus.PREPARING,
  OrderStatus.READY,
];
const b = z.object({
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),

  capacity: z.number().int().min(1).max(500),
  maxOrderSize: z.number().int().min(1).max(50),

  open: z.boolean().default(true),
})
.refine(
  x => new Date(x.endAt) > new Date(x.startAt),
  {
    message: "Kraj mora biti nakon početka.",
    path: ["endAt"],
  }
)
.refine(
  x =>
    businessDate(new Date(x.startAt)) ===
    businessDate(new Date(x.endAt)),
  {
    message: "Termin mora započeti i završiti istog dana.",
    path: ["endAt"],
  }
);

r.get("/", async (_q, res) => {
  const slots = await prisma.pickupSlot.findMany({
    where: { archivedAt: null },
    orderBy: { startAt: "desc" },

    include: {
      _count: {
        select: {
          orders: {
            where: {
              status: { in: activeStatuses },
            },
          },
        },
      },
    },
  });

  res.json(
    slots.map(({ _count, ...slot }) => ({
      ...slot,
      hasActiveOrders: _count.orders > 0,
    }))
  );
});

r.post("/", async (q,s) => {
  const d=b.parse(q.body);
  const created = await prisma.pickupSlot.create({
    data: {
      ...d,
      startAt: new Date(d.startAt),
      endAt: new Date(d.endAt),
    },
  });

  emitToManagers("slots:changed", {
    reason: "manager",
  });

  s.status(201).json(created);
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
if (slot.archivedAt) {
  throw new AppError(
    409,
    "SLOT_ARCHIVED",
    "Arhivirani termin ne može se uređivati."
  );
}

if (pickupDeadline(slot.endAt) <= new Date()) {
  throw new AppError(
    409,
    "SLOT_FINISHED",
    "Završeni termin više se ne može uređivati."
  );
}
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

  emitToManagers("slots:changed", {
    reason: "manager",
  });

  s.json(updated);
});

r.delete("/:id", async (req, res) => {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await prisma.$transaction(async tx => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`
            SELECT id FROM "PickupSlot"
            WHERE id = ${req.params.id}
            FOR UPDATE
          `
        );

        if (!locked.length) {
          throw new AppError(404, "NOT_FOUND", "Termin ne postoji.");
        }

        const slot = await tx.pickupSlot.findUniqueOrThrow({
          where: { id: req.params.id },
        });

        if (slot.archivedAt) return;

        const activeOrders = await tx.order.count({
          where: {
            pickupSlotId: slot.id,
            status: { in: activeStatuses },
          },
        });

        if (activeOrders > 0) {
          throw new AppError(
            409,
            "SLOT_IN_USE",
            "Termin se ne može ukloniti dok postoje aktivne narudžbe."
          );
        }

        await tx.pickupSlot.update({
          where: { id: slot.id },
          data: {
            archivedAt: new Date(),
            open: false,
          },
        });
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10000,
      });

      emitToManagers("slots:changed", {
        reason: "manager",
      });

      return res.status(204).end();

    } catch (error) {
      if (retryable(error) && attempt < 4) continue;

      if (retryable(error)) {
        throw new AppError(
          409,
          "CONCURRENCY_CONFLICT",
          "Termin se upravo mijenja. Pokušajte ponovno."
        );
      }

      throw error;
    }
  }
});

export default r;