const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Zagreb",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatDateHr(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);

  if (!match) return value;

  return `${match[3]}.${match[2]}.${match[1]}.`;
}

export function parseDateHr(value: string): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})\.?$/.exec(value.trim());

  if (!match) return null;

  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(`${iso}T00:00:00.000Z`);

  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === iso
    ? iso
    : null;
}

export function formatDateTimeHr(value: string | Date): string {
  const parts = Object.fromEntries(
    formatter
      .formatToParts(new Date(value))
      .map((part) => [part.type, part.value]),
  );

  return `${parts.day}.${parts.month}.${parts.year}. ${parts.hour}:${parts.minute}`;
}

export function formatLocalHr(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);

  if (!match) return value;

  return `${match[3]}.${match[2]}.${match[1]}. ${match[4]}:${match[5]}`;
}

export function parseLocalHr(value: string): string | null {
  const match = /^(\d{2}\.\d{2}\.\d{4}\.)\s+(\d{2}):(\d{2})$/.exec(
    value.trim(),
  );

  if (!match) return null;

  const date = parseDateHr(match[1]);

  if (!date || Number(match[2]) > 23 || Number(match[3]) > 59) return null;

  return `${date}T${match[2]}:${match[3]}`;
}

export function formatSlotRangeHr(
  startAt: string,
  endAt: string,
): string {
  const [date, startTime] = formatDateTimeHr(startAt).split(" ");

  const [endDate, endTime] = formatDateTimeHr(endAt).split(" ");

  return date === endDate
    ? `${date} ${startTime} – ${endTime}`
    : `${date} ${startTime} – ${endDate} ${endTime}`;
}
