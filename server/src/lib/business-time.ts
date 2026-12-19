/** MealSync calendar dates and pickup timestamps use Europe/Zagreb, never the host timezone. */
export const BUSINESS_TIME_ZONE = "Europe/Zagreb";
const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: BUSINESS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function parts(instant: Date) {
  const values = Object.fromEntries(formatter.formatToParts(instant).map(x => [x.type, x.value]));
  return {date: `${values.year}-${values.month}-${values.day}`, time: `${values.hour}:${values.minute}`};
}

export function businessDate(instant: Date): string { return parts(instant).date; }

export function dateOnly(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("INVALID_DATE");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error("INVALID_DATE");
  return date;
}

export function nextBusinessDate(date: string, days = 1): string {
  const result = dateOnly(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

/** Resolves a Zagreb wall-clock minute; rejects the skipped and repeated DST minute. */
export function zagrebLocalToInstant(local: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) throw new Error("INVALID_LOCAL_TIME");
  const [day, time] = local.split("T");
  dateOnly(day);
  const [hour, minute] = time.split(":").map(Number);
  if (hour > 23 || minute > 59) throw new Error("INVALID_LOCAL_TIME");
  const base = Date.parse(`${local}:00.000Z`);
  const matching = [60, 120].map(offset => new Date(base - offset * 60_000))
    .filter(candidate => { const p = parts(candidate); return p.date === day && p.time === time; });
  if (matching.length !== 1) throw new Error("AMBIGUOUS_OR_NONEXISTENT_LOCAL_TIME");
  return matching[0];
}

export function zagrebLocalInput(instant: Date): string {
  const p = parts(instant);
  return `${p.date}T${p.time}`;
}

export function pickupDeadline(endAt: Date): Date {
  const minute = Math.floor(endAt.getTime() / 60_000);

  return new Date((minute + 1) * 60_000);
}