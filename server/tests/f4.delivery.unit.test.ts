import { describe,expect,it } from "vitest";
import { paginationSchema,paginated } from "../src/lib/list-query.js";
import { dateOnly, nextBusinessDate } from "../src/lib/business-time.js";
import { storedMealImagePath } from "../src/lib/meal-images.js";

describe("F4 isolated, deterministic utilities", () => {
  it("rejects unsafe page bounds and returns correct empty-page metadata", () => {
    expect(paginationSchema.limit.safeParse("0").success).toBe(false);
    expect(paginationSchema.limit.safeParse("51").success).toBe(false);
    expect(paginationSchema.page.safeParse("-1").success).toBe(false);
    expect(paginated([],0,1,10)).toEqual({items:[],meta:{page:1,limit:10,total:0,pages:0}});
  });
  it("rejects invalid leap dates and preserves calendar progression", () => {
    expect(() => dateOnly("2026-02-29")).toThrow();
    expect(() => dateOnly("2028-02-29")).not.toThrow();
    expect(nextBusinessDate("2028-02-28")).toBe("2028-02-29");
  });
  it("rejects traversal or arbitrary file names before opening a file", () => {
    for (const bad of ["../secret.jpg","sample.jpg","f".repeat(32)+".png","/tmp/file.jpg"])
      expect(() => storedMealImagePath(bad)).toThrow("INVALID_STORED_IMAGE_NAME");
    expect(storedMealImagePath("f".repeat(32)+".jpg")).toMatch(/f{32}\.jpg$/);
  });
});
