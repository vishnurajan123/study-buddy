import { sql } from 'drizzle-orm';
import type { Database } from '../db/db.module.ts';

// Where the student's "today" begins and ends, as moments in time (Phase 6).
//
// A day is local: midnight in Asia/Kolkata is 18:30 UTC the evening before. Postgres knows every
// time zone's rules (summer time included), so it does the arithmetic:
//   now AT TIME ZONE tz         -> the wall-clock time there (a timestamp without a zone)
//   date_trunc('day', ...)      -> that day's midnight on the wall clock
//   ... AT TIME ZONE tz         -> back to a real moment (timestamptz)
// `now` comes from the Clock, so tests can move "today".
export async function dayBounds(db: Database, now: Date, timeZone: string): Promise<{ start: Date; end: Date }> {
  const midnight = sql`date_trunc('day', ${now.toISOString()}::timestamptz at time zone ${timeZone})`;
  // Seconds since 1970 (epoch): a plain number, unlike Postgres's text form of a date, which not
  // every JavaScript engine parses.
  const { rows } = await db.execute<{ start: string; end: string }>(
    sql`select extract(epoch from ${midnight} at time zone ${timeZone}) as start, extract(epoch from (${midnight} + interval '1 day') at time zone ${timeZone}) as end`,
  );
  return { start: new Date(Number(rows[0]!.start) * 1000), end: new Date(Number(rows[0]!.end) * 1000) };
}
