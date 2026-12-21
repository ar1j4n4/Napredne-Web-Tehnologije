import path from "node:path";

import { env } from "../config/env.js";

export function mealImageDirectory(): string {
  if (
    env.NODE_ENV === "production" &&
    !env.MEAL_IMAGE_DIR
  ) {
    throw new Error(
      "MEAL_IMAGE_DIR must point to persistent storage in production."
    );
  }

  return path.resolve(
    env.MEAL_IMAGE_DIR ??
      path.join(
        process.cwd(),
        "uploads",
        env.NODE_ENV === "test" ? "test-meals" : "meals"
      )
  );
}

export function storedMealImagePath(
  fileName: string
): string {
  if (!/^[a-f0-9]{32}\.jpg$/.test(fileName)) {
    throw new Error("INVALID_STORED_IMAGE_NAME");
  }

  return path.join(
    mealImageDirectory(),
    fileName
  );
}

export function mealImageUrl(meal: {
  id: string;
  imageFileName: string | null;
  imageUpdatedAt: Date | null;
}): string | null {
  if (!meal.imageFileName) {
    return null;
  }

  const version = meal.imageUpdatedAt?.getTime() ?? 0;

  return (
    `/api/menu/${encodeURIComponent(meal.id)}/image` +
    `?v=${version}`
  );
}