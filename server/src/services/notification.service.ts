import type { NotificationChannel, Prisma, PrismaClient } from "@prisma/client";

export type DatabaseTransaction = Prisma.TransactionClient | PrismaClient;

export async function createNotification(db: DatabaseTransaction, args: {
  userId: string; type: string; message: string; eventKey: string; channel?: NotificationChannel
}) {
  // eventKey is globally unique: an idempotent logical event creates at most one row.
  return db.notification.upsert({ where: { eventKey: args.eventKey }, update: {}, create: args });
}
