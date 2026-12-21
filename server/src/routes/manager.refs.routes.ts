import { Router } from "express";
import { z } from "zod";
import { Prisma, OrderStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { AppError } from "../lib/errors.js";

const r = Router();

r.use(requireAuth, requireRole("MANAGER"));

const body = z.object({ name: z.string().trim().min(2).max(80) }).strict();

for (const [path, model, relationship] of [
  ["ingredients", "ingredient", "mealIngredient"],
  ["allergens", "allergen", "mealAllergen"],
] as const) {

  r.get(`/${path}`, async (_q, s) =>
    s.json(await (prisma[model] as any).findMany({ orderBy: { name: "asc" } })),
  );

  r.post(`/${path}`, async (q, s) =>
    s
      .status(201)
      .json(await (prisma[model] as any).create({ data: body.parse(q.body) })),
  );

  r.put(`/${path}/:id`, async (q, s) => {
    const d = body.parse(q.body);

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const updated = await prisma.$transaction(
          async (tx) => {
            const rows = await tx.$queryRaw<Array<{ id: string }>>(
              path === "ingredients"
                ? Prisma.sql`
                SELECT id FROM "Ingredient"
                WHERE id = ${q.params.id}
                FOR UPDATE
              `
                : Prisma.sql`
                SELECT id FROM "Allergen"
                WHERE id = ${q.params.id}
                FOR UPDATE
              `,
            );

            if (!rows.length) {
              throw new AppError(404, "NOT_FOUND", "Zapis ne postoji.");
            }

            const used =
              path === "ingredients"
                ? await tx.orderItem.count({
                    where: {
                      order: {
                        is: {
                          status: {
                            in: [
                              OrderStatus.CONFIRMED,
                              OrderStatus.PREPARING,
                              OrderStatus.READY,
                            ],
                          },
                        },
                      },
                      meal: {
                        is: {
                          ingredients: {
                            some: { ingredientId: q.params.id },
                          },
                        },
                      },
                    },
                  })
                : await tx.orderItem.count({
                    where: {
                      order: {
                        is: {
                          status: {
                            in: [
                              OrderStatus.CONFIRMED,
                              OrderStatus.PREPARING,
                              OrderStatus.READY,
                            ],
                          },
                        },
                      },
                      meal: {
                        is: {
                          allergens: {
                            some: { allergenId: q.params.id },
                          },
                        },
                      },
                    },
                  });

            if (used > 0) {
              const current =
                path === "ingredients"
                  ? await tx.ingredient.findUniqueOrThrow({
                      where: { id: q.params.id },
                    })
                  : await tx.allergen.findUniqueOrThrow({
                      where: { id: q.params.id },
                    });

              if (current.name !== d.name) {
                throw new AppError(
                  409,
                  "REFERENCE_IN_USE",
                  "Naziv se ne može mijenjati dok postoje aktivne narudžbe povezane s ovim sastojkom ili alergenom.",
                );
              }

              return current;
            }

            return path === "ingredients"
              ? tx.ingredient.update({
                  where: { id: q.params.id },
                  data: d,
                })
              : tx.allergen.update({
                  where: { id: q.params.id },
                  data: d,
                });
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            maxWait: 10000,
          },
        );

        return s.json(updated);
      } catch (error) {
        const retryable =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === "P2034" ||
            (error.code === "P2010" && error.meta?.code === "40001"));

        if (retryable && attempt < 4) continue;

        if (retryable) {
          throw new AppError(
            409,
            "CONCURRENCY_CONFLICT",
            "Zapis se upravo mijenja. Pokušajte ponovno.",
          );
        }

        throw error;
      }
    }
  });

  r.delete(`/${path}/:id`, async (q, s) => {
    // Prisma reference relations have onDelete:Cascade. Prevent silently removing
    // ingredients/allergens from existing meals when deleting a catalog reference.
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await prisma.$transaction(
          async (tx) => {
            const rows = await tx.$queryRaw<Array<{ id: string }>>(
              path === "ingredients"
                ? Prisma.sql`SELECT id FROM "Ingredient" WHERE id = ${q.params.id} FOR UPDATE`
                : Prisma.sql`SELECT id FROM "Allergen" WHERE id = ${q.params.id} FOR UPDATE`,
            );
            if (!rows.length)
              throw new AppError(404, "NOT_FOUND", "Zapis ne postoji.");

            const references =
              path === "ingredients"
                ? await tx.mealIngredient.count({
                    where: { ingredientId: q.params.id },
                  })
                : await tx.mealAllergen.count({
                    where: { allergenId: q.params.id },
                  });

            if (references > 0)
              throw new AppError(
                409,
                "REFERENCE_IN_USE",
                "Sastojak ili alergen koristi se u postojećem obroku.",
              );
            if (path === "ingredients")
              await tx.ingredient.delete({ where: { id: q.params.id } });
            else await tx.allergen.delete({ where: { id: q.params.id } });
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            maxWait: 10000,
          },
        );
        s.status(204).end();
        return;
      } catch (error) {
        const retry =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === "P2034" ||
            (error.code === "P2010" && error.meta?.code === "40001"));
        if (retry && attempt < 4) continue;
        if (retry)
          throw new AppError(
            409,
            "CONCURRENCY_CONFLICT",
            "Zapis je istodobno izmijenjen.",
          );
        throw error;
      }
    }
  });
}

export default r;
