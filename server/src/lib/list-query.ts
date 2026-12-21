import { z } from "zod";

export const paginationSchema = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
};

export function paginated<T>(
  items: T[],
  total: number,
  page: number,
  limit: number
) {
  return {
    items,
    meta: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  };
}