// Calendar days as 'YYYY-MM-DD' strings (Phase 6, FR-22). The database turns each review time into
// the student's local date (in their time zone); from then on a day is just a label, and these
// helpers count with labels. Date.UTC is used only as a calendar: no time zone is involved, so
// summer time cannot shift a day.

const DAY_MS = 24 * 60 * 60 * 1000;

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d) + n * DAY_MS).toISOString().slice(0, 10);
}

// The n days up to and including `today`, oldest first.
export function lastDays(today: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)));
}

// Days in a row with activity, ending today. When nothing is done yet today, the streak is the run
// ending yesterday: it is not lost until the day is over.
export function streak(activeDays: Iterable<string>, today: string): { days: number; studiedToday: boolean } {
  const active = new Set(activeDays);
  const studiedToday = active.has(today);
  let day = studiedToday ? today : addDays(today, -1);
  let days = 0;
  while (active.has(day)) {
    days++;
    day = addDays(day, -1);
  }
  return { days, studiedToday };
}
