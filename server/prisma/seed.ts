import { Prisma, PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { assertDemoSeedAllowed } from "../src/lib/seed-guard.js";
import { businessDate, nextBusinessDate, dateOnly, zagrebLocalToInstant } from "../src/lib/business-time.js";

/** Demo credentials work ONLY in local development. Existing users are never altered. */
const DEMO_PASSWORD = "MealSync123!";
type DB = PrismaClient;

export async function seedDemoData(prisma: DB, now = new Date()) {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const dates = [businessDate(now), nextBusinessDate(businessDate(now))];
  return prisma.$transaction(
    async (tx) => {
      // Serializes simultaneous seed invocations without changing any application table.
      await tx.$queryRaw(
        Prisma.sql`SELECT pg_advisory_xact_lock(212121, 303030)::text AS acquired`,
      );
      for (const user of [
        {
          name: "Demo Customer",
          email: "customer@mealsync.local",
          role: Role.CUSTOMER,
        },
        {
          name: "Demo Kitchen",
          email: "kitchen@mealsync.local",
          role: Role.KITCHEN,
        },
        {
          name: "Demo Manager",
          email: "manager@mealsync.local",
          role: Role.MANAGER,
        },
      ]) {
        const existing = await tx.user.findUnique({
          where: { email: user.email },
        });
        if (!existing)
          await tx.user.create({ data: { ...user, passwordHash: hash } });
        // NEVER reset a password, role or profile in an existing account.
      }
      const refs = new Map<string, string>();
      for (const name of ["Riža", "Piletina", "Tjestenina", "Rajčica", "Grah"]) {
        const ingredient = await tx.ingredient.upsert({
          where: { name },
          create: { name },
          update: {},
        });
        refs.set(name, ingredient.id);
      }
      const gluten = await tx.allergen.upsert({
        where: { name: "Gluten" },
        create: { name: "Gluten" },
        update: {},
      });
      const meals = [
        {
          name: "Pileći rižoto",
          description: "Pileći rižoto s povrćem",
          portions: 20,
          ingredientNames: ["Riža", "Piletina"],
          allergens: [] as string[],
        },
        {
          name: "Tjestenina s rajčicom",
          description: "Tjestenina u umaku od rajčice",
          portions: 15,
          ingredientNames: ["Tjestenina", "Rajčica"],
          allergens: [gluten.id],
        },
        {
          name: "Varivo od graha",
          description: "Grah s povrćem",
          portions: 12,
          ingredientNames: ["Grah"],
          allergens: [] as string[],
        },
      ];
      for (const [index, meal] of meals.entries()) {
        const day = dates[index === 2 ? 1 : 0];
        const menuDate = dateOnly(day);
        const existing = await tx.meal.findFirst({
          where: { name: meal.name, menuDate },
        });
        if (!existing)
          await tx.meal.create({
            data: {
              name: meal.name,
              description: meal.description,
              menuDate,
              availablePortions: meal.portions,
              active: true,
              ingredients: {
                create: meal.ingredientNames.map((name) => ({
                  ingredientId: refs.get(name)!,
                })),
              },
              allergens: {
                create: meal.allergens.map((allergenId) => ({ allergenId })),
              },
            },
          });
        // NEVER replenish existing meals, overwrite reservations or change their relations.
      }
      for (const day of dates)
        for (const hour of [11, 12, 13]) {
          const h = String(hour).padStart(2, "0");
          const startAt = zagrebLocalToInstant(`${day}T${h}:00`);
          const endAt = zagrebLocalToInstant(`${day}T${h}:30`);
          const existing = await tx.pickupSlot.findFirst({
            where: { startAt, endAt },
          });
          if (!existing)
            await tx.pickupSlot.create({
              data: {
                startAt,
                endAt,
                capacity: 8,
                maxOrderSize: 5,
                open: true,
              },
            });
        }
      return { days: dates };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 10000,
      timeout: 30000,
    },
  );
}

async function main() {
  assertDemoSeedAllowed(process.env); // Preflight BEFORE opening a DB connection.
  const prisma = new PrismaClient();
  try {
    const result = await seedDemoData(prisma);
    console.info(
      `Demo seed dovršen, dani: ${result.days.join(", ")}. Postojeći podaci nisu brisani.`,
    );
    console.info(
      "Ako demo korisnik već postoji, njegova uloga i lozinka ostaju nepromijenjene.",
    );
  } finally {
    await prisma.$disconnect();
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
)
  main().catch((error) => {
    console.error("Demo seed neuspješan:", error.message);
    process.exitCode = 1;
  });
