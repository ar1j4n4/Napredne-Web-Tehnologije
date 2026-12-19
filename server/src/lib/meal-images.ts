export function mealImageUrl(meal: {
  id: string;
  imageUpdatedAt: Date | null;
}): string | null {
  if (!meal.imageUpdatedAt) {
    return null;
  }

  return (
    `/api/menu/${encodeURIComponent(meal.id)}/image` +
    `?v=${meal.imageUpdatedAt.getTime()}`
  );
}