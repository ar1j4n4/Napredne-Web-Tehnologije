import {Router} from "express";
import {prisma} from "../lib/prisma.js";
import {requireAuth,requireRole} from "../middleware/auth.js";

const r=Router();

r.use(requireAuth,requireRole("CUSTOMER"));

r.get("/", async (_req, res) => {
  const now = new Date();

  const currentMinute = new Date(
    Math.floor(now.getTime() / 60_000) * 60_000
  );

  const slots = await prisma.pickupSlot.findMany({
    where: {
      open: true,
      archivedAt: null,
      endAt: { gte: currentMinute },
    },
    orderBy: { startAt: "asc" },
  });

  res.json(slots.filter(slot => slot.reservedOrders < slot.capacity));
});

export default r;