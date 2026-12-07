import {Router} from "express";import {z} from "zod";import {prisma} from "../lib/prisma.js";import {requireAuth,requireRole} from "../middleware/auth.js";import {AppError} from "../lib/errors.js";const r=Router();r.use(requireAuth,requireRole("MANAGER"));const b=z.object({startAt:z.string().datetime(),endAt:z.string().datetime(),capacity:z.number().int().min(1).max(500),maxOrderSize:z.number().int().min(1).max(50),open:z.boolean().default(true)}).refine(x=>new Date(x.endAt)>new Date(x.startAt),{message:"Kraj mora biti nakon početka.",path:["endAt"]});r.get("/",async(_q,s)=>s.json(await prisma.pickupSlot.findMany({orderBy:{startAt:"asc"}})));r.post("/",async(q,s)=>{const d=b.parse(q.body);s.status(201).json(await prisma.pickupSlot.create({data:{...d,startAt:new Date(d.startAt),endAt:new Date(d.endAt)}}))});r.put("/:id",async(q,s)=>{
 const d=b.parse(q.body);
 // The conditional DB update races safely with order reservations on the same slot row.
 const updated=await prisma.pickupSlot.updateMany({
  where:{id:q.params.id,reservedOrders:{lte:d.capacity}},
  data:{...d,startAt:new Date(d.startAt),endAt:new Date(d.endAt)}
 });
 if(updated.count===0){
  const exists=await prisma.pickupSlot.findUnique({where:{id:q.params.id},select:{id:true}});
  if(!exists)throw new AppError(404,"NOT_FOUND","Termin ne postoji.");
  throw new AppError(409,"SLOT_CAPACITY_BELOW_RESERVED","Kapacitet ne smije biti manji od broja postojećih rezervacija.");
 }
 s.json(await prisma.pickupSlot.findUniqueOrThrow({where:{id:q.params.id}}));
});r.delete("/:id",async(q,s)=>{const slot=await prisma.pickupSlot.findUniqueOrThrow({where:{id:q.params.id}});if(slot.reservedOrders>0)throw new AppError(409,"SLOT_IN_USE","Termin s rezervacijama se ne briše; zatvorite ga.");await prisma.pickupSlot.delete({where:{id:q.params.id}});s.status(204).end()});export default r;
