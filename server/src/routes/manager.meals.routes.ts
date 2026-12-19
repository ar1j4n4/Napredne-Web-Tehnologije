import { Router, raw } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { AppError } from "../lib/errors.js";
import { Prisma, OrderStatus } from "@prisma/client";
import { mealImageUrl } from "../lib/meal-images.js";

const r = Router();

r.use(requireAuth,requireRole("MANAGER"));
const activeStatuses = [
  OrderStatus.CONFIRMED,
  OrderStatus.PREPARING,
  OrderStatus.READY,
];

const date=z.string().refine(v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
const d=new Date(`${v}T00:00:00.000Z`);
return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===v},"Neispravan datum");

const body=z.object({name:z.string().trim().min(2).max(120),description:z.string().trim().min(2).max(500),menuDate:date,availablePortions:z.number().int().min(0).max(10000),active:z.boolean().default(true),ingredientIds:z.array(z.string()).default([]),allergenIds:z.array(z.string()).default([])});

const include = {
  ingredients: { include: { ingredient: true } },
  allergens: { include: { allergen: true } },
} as const;

const view = (m: any) => ({
  ...m,

  imageUrl: mealImageUrl(m),

  ingredients: m.ingredients.map(
    (x: any) => x.ingredient
  ),

  allergens: m.allergens.map(
    (x: any) => x.allergen
  ),
});

r.get("/", async (_req, res) => {
  const meals = await prisma.meal.findMany({
    where: { archivedAt: null },

    omit: {
      imageData: true,
    },

    include: {
      ...include,
      _count: {
        select: {
          orderItems: {
            where: {
              order: {
                is: {
                  status: { in: activeStatuses },
                },
              },
            },
          },
        },
      },
    },
    orderBy: [
      { menuDate: "desc" },
      { name: "asc" },
    ],
  });

  res.json(
    meals.map(({ _count, ...meal }) => ({
      ...view(meal),
      hasActiveOrders: _count.orderItems > 0,
    }))
  );
});

r.post("/",async(q,s)=>{const d=body.parse(q.body);

const m=await prisma.meal.create({data:{name:d.name,description:d.description,menuDate:new Date(`${d.menuDate}T00:00:00.000Z`),availablePortions:d.availablePortions,active:d.active,ingredients:{create:d.ingredientIds.map(ingredientId=>({ingredientId}))},allergens:{create:d.allergenIds.map(allergenId=>({allergenId}))}},omit:{imageData:true},include});;s.status(201).json(view(m))});

const sameIds = (a: string[], b: string[]) =>
  a.length === b.length && a.every(id => b.includes(id));

const editBody = body.extend({
  expectedAvailablePortions: z.number().int().min(0).max(10000),
});

r.put("/:id", async (q, s) => {
  const d = editBody.parse(q.body);

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const m = await prisma.$transaction(async tx => {

        await tx.$queryRaw(
          Prisma.sql`
            SELECT id FROM "Meal"
            WHERE id = ${q.params.id}
            FOR UPDATE
          `
        );

        const existing = await tx.meal.findUnique({
          where: { id: q.params.id },
          include: {
            ingredients: true,
            allergens: true,
          },
        });

        if (!existing) {
          throw new AppError(
            404,
            "MEAL_NOT_FOUND",
            "Obrok ne postoji."
          );
        }

        if (existing.archivedAt) {
          throw new AppError(
            409,
            "MEAL_ARCHIVED",
            "Arhivirani obrok više se ne može uređivati."
          );
        }

        // Zaštita od spremanja zastarjelog broja porcija.
        if (
          existing.availablePortions !==
          d.expectedAvailablePortions
        ) {
          throw new AppError(
            409,
            "MEAL_STALE",
            "Broj porcija se promijenio. Osvježite ponudu i pokušajte ponovno."
          );
        }

        const hasActiveOrders = await tx.orderItem.count({
          where: {
            mealId: existing.id,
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
          },
        }) > 0;

        // Datum i sastav obroka s poviješću narudžbi
        // ne smiju se naknadno mijenjati.
        if (
          hasActiveOrders &&
          (
            existing.menuDate.toISOString().slice(0, 10) !== d.menuDate ||

            !sameIds(
              existing.ingredients.map(x => x.ingredientId),
              d.ingredientIds
            ) ||

            !sameIds(
              existing.allergens.map(x => x.allergenId),
              d.allergenIds
            )
          )
        ) {
          throw new AppError(
            409,
            "MEAL_IN_USE",
            "Datum, sastojci i alergeni ne mogu se mijenjati dok postoje aktivne narudžbe."
          );
        }

        await tx.mealIngredient.deleteMany({
          where: { mealId: existing.id },
        });

        await tx.mealAllergen.deleteMany({
          where: { mealId: existing.id },
        });

        return tx.meal.update({
          where: { id: existing.id },
          data: {
            name: d.name,
            description: d.description,

            menuDate: new Date(
              `${d.menuDate}T00:00:00.000Z`
            ),

            availablePortions: d.availablePortions,
            active: d.active,

            ingredients: {
              create: d.ingredientIds.map(ingredientId => ({
                ingredientId,
              })),
            },

            allergens: {
              create: d.allergenIds.map(allergenId => ({
                allergenId,
              })),
            },
          },
          omit: {
            imageData: true,
          },
          include,
        });

      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10000,
      });

      return s.json(view(m));

    } catch (error) {
      const retryable =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (
          error.code === "P2034" ||
          (
            error.code === "P2010" &&
            error.meta?.code === "40001"
          )
        );

      if (retryable && attempt < 4) continue;

      if (retryable) {
        throw new AppError(
          409,
          "CONCURRENCY_CONFLICT",
          "Obrok se upravo mijenja. Osvježite ponudu."
        );
      }

      throw error;
    }
  }
});

r.put(
  "/:id/image",

  raw({
    type: "image/jpeg",
    limit: "4mb",
  }),

  async (req, res) => {
    if (!req.is("image/jpeg")) {
      throw new AppError(
        415,
        "INVALID_IMAGE_TYPE",
        "Dopuštene su samo JPG/JPEG slike."
      );
    }

    const bytes: unknown = req.body;

    if (
      !Buffer.isBuffer(bytes) ||
      bytes.length < 4 ||
      bytes.length > 4 * 1024 * 1024 ||
      bytes[0] !== 0xff ||
      bytes[1] !== 0xd8 ||
      bytes[2] !== 0xff ||
      bytes[bytes.length - 2] !== 0xff ||
      bytes[bytes.length - 1] !== 0xd9
    ) {
      throw new AppError(
        400,
        "INVALID_JPEG",
        "Datoteka nije valjana JPG/JPEG slika."
      );
    }

    const current = await prisma.meal.findUnique({
      where: { id: req.params.id },

      select: {
        id: true,
        archivedAt: true,
        imageUpdatedAt: true,
      },
    });

    if (!current || current.archivedAt) {
      throw new AppError(
        404,
        "MEAL_NOT_FOUND",
        "Obrok ne postoji."
      );
    }

    const updated = await prisma.meal.updateMany({
      where: {
        id: current.id,
        archivedAt: null,
        imageUpdatedAt: current.imageUpdatedAt,
      },

      data: {
        imageData: bytes,
        imageUpdatedAt: new Date(),
      },
    });

    if (updated.count !== 1) {
      throw new AppError(
        409,
        "MEAL_CHANGED",
        "Slika obroka je u međuvremenu izmijenjena."
      );
    }

    const meal = await prisma.meal.findUniqueOrThrow({
      where: { id: current.id },

      select: {
        id: true,
        imageUpdatedAt: true,
      },
    });

    res.json({
      imageUrl: mealImageUrl(meal),
    });
  }
);

r.delete("/:id", async (req, res) => {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await prisma.$transaction(async tx => {
        const rows = await tx.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`
            SELECT id FROM "Meal"
            WHERE id = ${req.params.id}
            FOR UPDATE
          `
        );

        if (!rows.length) {
          throw new AppError(404, "MEAL_NOT_FOUND", "Obrok ne postoji.");
        }

        const meal = await tx.meal.findUniqueOrThrow({
          where: { id: req.params.id },
        });

        if (meal.archivedAt) return;

        const activeOrders = await tx.orderItem.count({
          where: {
            mealId: meal.id,
            order: {
              is: {
                status: { in: activeStatuses },
              },
            },
          },
        });

        if (activeOrders > 0) {
          throw new AppError(
            409,
            "MEAL_IN_USE",
            "Obrok se ne može obrisati dok postoje aktivne narudžbe."
          );
        }

        await tx.meal.update({
          where: { id: meal.id },
          data: {
            active: false,
            archivedAt: new Date(),
          },
        });
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10000,
      });

      return res.status(204).end();
    } catch (error) {
      const retryable =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (
          error.code === "P2034" ||
          (error.code === "P2010" && error.meta?.code === "40001")
        );

      if (retryable && attempt < 4) continue;

      if (retryable) {
        throw new AppError(
          409,
          "CONCURRENCY_CONFLICT",
          "Obrok se upravo mijenja. Pokušajte ponovno."
        );
      }

      throw error;
    }
  }
});

export default r;