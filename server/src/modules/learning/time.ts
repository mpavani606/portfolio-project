const dayFormatter = new Intl.DateTimeFormat("en-US", {
  calendar: "iso8601",
  day: "2-digit",
  month: "2-digit",
  numberingSystem: "latn",
  timeZone: "UTC",
  year: "numeric",
});

function partsInTimeZone(date: Date, timeZone: string): Record<string, string> {
  const formatter = new Intl.DateTimeFormat("en-US", {
    calendar: "iso8601",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    month: "2-digit",
    numberingSystem: "latn",
    second: "2-digit",
    timeZone,
    year: "numeric",
  });
  return Object.fromEntries(
    formatter.formatToParts(date)
      .filter(({ type }) => type !== "literal")
      .map(({ type, value }) => [type, value]),
  );
}

export function localDateInTimeZone(date: Date, timeZone: string): string {
  const parts = partsInTimeZone(date, timeZone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function isValidAllDayRange(startAt: Date, endAt: Date, timeZone: string): boolean {
  const start = partsInTimeZone(startAt, timeZone);
  const end = partsInTimeZone(endAt, timeZone);
  const startIsMidnight = start.hour === "00" && start.minute === "00" && start.second === "00";
  const endIsMidnight = end.hour === "00" && end.minute === "00" && end.second === "00";
  const endDate = `${end.year}-${end.month}-${end.day}`;
  const startDate = `${start.year}-${start.month}-${start.day}`;
  return startIsMidnight && endIsMidnight && endDate > startDate;
}

export function calendarUtcRange(month: string): { start: Date; end: Date; dayCount: number } {
  const [yearText, monthText] = month.split("-");
  const year = Number(yearText);
  const monthNumber = Number(monthText);
  const utcStart = Date.UTC(year, monthNumber - 1, 1);
  const utcEnd = Date.UTC(year, monthNumber, 1);
  const padding = 24 * 60 * 60 * 1000;
  return {
    start: new Date(utcStart - padding),
    end: new Date(utcEnd + padding),
    dayCount: new Date(Date.UTC(year, monthNumber, 0)).getUTCDate(),
  };
}

export function utcDateString(year: number, month: number, day: number): string {
  const date = new Date(Date.UTC(year, month - 1, day));
  const parts = dayFormatter.formatToParts(date);
  const values = Object.fromEntries(
    parts.filter(({ type }) => type !== "literal").map(({ type, value }) => [type, value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}
