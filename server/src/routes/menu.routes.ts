import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { businessDate } from "../lib/business-time.js";
import { AppError } from "../lib/errors.js";
import { mealImageUrl } from "../lib/meal-images.js";

const router = Router();

function real(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;

  const d = new Date(`${v}T00:00:00.000Z`);

  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
const q = z.object({
  date: z
    .string()
    .refine(real, "Datum mora biti stvarni datum u formatu YYYY-MM-DD.")
    .optional(),
});

router.get("/", async (req, res) => {
  const x = q.parse(req.query);

  const date = x.date ?? businessDate(new Date());

  const menuDate = new Date(`${date}T00:00:00.000Z`);

  const items = await prisma.meal.findMany({
    where: {
      menuDate,
      active: true,
      archivedAt: null,
    },

    omit: {
      imageData: true,
    },

    include: {
      ingredients: {
        include: { ingredient: true },
      },
      allergens: {
        include: { allergen: true },
      },
    },

    orderBy: { name: "asc" },
  });

  res.json({
    date,

    items: items.map((meal) => ({
      ...meal,

      imageUrl: mealImageUrl(meal),

      ingredients: meal.ingredients.map((x) => x.ingredient),

      allergens: meal.allergens.map((x) => x.allergen),
    })),
  });
});

router.get("/:id/image", async (req, res) => {
  const meal = await prisma.meal.findFirst({
    where: {
      id: req.params.id,
      archivedAt: null,
    },

    select: {
      imageData: true,
    },
  });

  if (!meal?.imageData) {
    throw new AppError(
      404,
      "IMAGE_NOT_FOUND",
      "Slika obroka ne postoji."
    );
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

  res.send(Buffer.from(meal.imageData));
});

export default router;
