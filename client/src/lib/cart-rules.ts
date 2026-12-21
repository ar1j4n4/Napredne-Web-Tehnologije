import { businessDate } from "./business-time";

export type DatedCartItem = { menuDate: string; mealId: string };
export type SlotWithDate = { startAt: string; id: string };

export function isBusinessDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;

  const parsed = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
  );
}

export function cartDate(items: readonly DatedCartItem[]): string | null {
  if (!items.length || !isBusinessDate(items[0].menuDate)) return null;

  const date = items[0].menuDate;

  return items.every((item) => item.menuDate === date) ? date : null;
}

export function compatibleSlots<T extends SlotWithDate>(
  slots: readonly T[],
  items: readonly DatedCartItem[],
): T[] {
  const date = cartDate(items);
  return date ? slots.filter((slot) => businessDate(new Date(slot.startAt)) === date) : [];
}

export type StoredCartLine = DatedCartItem & {
  name: string;
  quantity: number;
  availablePortions: number;
  imageUrl?: string | null;
};

export function canAddMeal(
  items: readonly DatedCartItem[],
  day: string,
): boolean {
  return isBusinessDate(day) && items.every((item) => item.menuDate === day);
}

/** Previously stored F2 lines without a menuDate are intentionally discarded safely. */
export function parseStoredCart(input: unknown): StoredCartLine[] {
  if (!Array.isArray(input)) return [];

  const valid = input.filter(
    (line): line is StoredCartLine =>
      !!line &&
      typeof line === "object" &&
      typeof line.mealId === "string" &&
      typeof line.name === "string" &&
      isBusinessDate(line.menuDate) &&
      Number.isInteger(line.quantity) &&
      line.quantity >= 1 &&
      line.quantity <= 20 &&
      Number.isInteger(line.availablePortions) &&
      line.availablePortions >= 1,
  );
  // Legacy or corrupted mixed-day storage cannot be submitted as a single order.
  return valid.filter((line) => line.menuDate === valid[0]?.menuDate);
}
