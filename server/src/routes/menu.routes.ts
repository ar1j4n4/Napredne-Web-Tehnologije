import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { businessDate } from "../lib/business-time.js";
import { AppError } from "../lib/errors.js";
import { mealImageUrl, storedMealImagePath } from "../lib/meal-images.js";
import { Prisma } from "@prisma/client";
import { paginationSchema, paginated } from "../lib/list-query.js";
import { readFile } from "node:fs/promises";

const router = Router();

function real(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;

  const d = new Date(`${v}T00:00:00.000Z`);

  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const q = z.object({
  ...paginationSchema,

  date: z
    .string()
    .refine(real, "Datum mora biti stvarni datum u formatu YYYY-MM-DD.")
    .optional(),

  search: z.string().trim().max(120).default(""),

  availableOnly: z.enum(["true", "false"]).default("false"),

  sort: z.enum([
    "name",
    "name_desc",
    "portions",
  ]).default("name"),
});

router.get("/", async (req, res) => {
  const x = q.parse(req.query);

  const date = x.date ?? businessDate(new Date());

  const menuDate = new Date(`${date}T00:00:00.000Z`);

  const where: Prisma.MealWhereInput = {
    menuDate,
    active: true,
    archivedAt: null,

    ...(x.availableOnly === "true"
      ? {
          availablePortions: {
            gt: 0,
          },
        }
      : {}),

    ...(x.search
      ? {
          OR: [
            {
              name: {
                contains: x.search,
                mode: Prisma.QueryMode.insensitive,
              },
            },

            {
              description: {
                contains: x.search,
                mode: Prisma.QueryMode.insensitive,
              },
            },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.MealOrderByWithRelationInput[] =
    x.sort === "name_desc"
      ? [{ name: "desc" }, { id: "asc" }]
      : x.sort === "portions"
        ? [{ availablePortions: "desc" }, { id: "asc" }]
        : [{ name: "asc" }, { id: "asc" }];

  const [total, meals] = await Promise.all([
    prisma.meal.count({ where }),

    prisma.meal.findMany({
      where,

      include: {
        ingredients: {
          include: {
            ingredient: true,
          },
        },

        allergens: {
          include: {
            allergen: true,
          },
        },
      },

      orderBy,

      skip: (x.page - 1) * x.limit,
      take: x.limit,
    }),
  ]);

  const items = meals.map((meal) => ({
    ...meal,

    imageUrl: mealImageUrl(meal),

    ingredients: meal.ingredients.map(
      (item) => item.ingredient
    ),

    allergens: meal.allergens.map(
      (item) => item.allergen
    ),
  }));

  res.json({
    date,
    ...paginated(items, total, x.page, x.limit),
  });
});

router.get("/:id/image", async (req, res) => {
  const meal = await prisma.meal.findFirst({
    where: {
      id: req.params.id,
      archivedAt: null,
    },

    select: {
      imageFileName: true,
    },
  });

  if (!meal?.imageFileName) {
    throw new AppError(
      404,
      "IMAGE_NOT_FOUND",
      "Slika obroka ne postoji."
    );
  }

  let bytes: Buffer;

  try {
    bytes = await readFile(
      storedMealImagePath(meal.imageFileName)
    );
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      throw new AppError(
        404,
        "IMAGE_NOT_FOUND",
        "Datoteka slike nije pronađena."
      );
    }

    throw error;
  }

  res.type("jpeg");

  res.setHeader(
    "Cross-Origin-Resource-Policy",
    "cross-origin"
  );

  res.setHeader(
    "Cache-Control",
    "public, max-age=3600"
  );

  res.send(bytes);
});

export default router;
