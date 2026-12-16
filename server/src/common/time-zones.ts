import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { sql } from 'drizzle-orm';
import type { Database } from '../db/db.module.ts';

// Checks a time zone against the names Postgres knows (Phase 6).
//
// core's timeZoneSchema checks a name with Intl, but Intl and Postgres read different copies of
// the time zone database. Postgres in our Docker image uses Debian's, which since 2024 leaves out
// old alias names such as "US/Eastern" (they moved to a package called tzdata-legacy), while Intl
// still accepts them. Without this check such a name passes validation, then the SQL fails: a 500
// instead of a 400. (The aliases browsers actually send are renamed in core: TIME_ZONE_RENAMES.)
@Injectable()
export class TimeZones {
  private known?: Promise<Set<string>>;

  constructor(@InjectDrizzle() private readonly db: Database) {}

  async check(name: string): Promise<void> {
    // pg_timezone_names reads every zone file (~600), so the list is read once and kept. A failed
    // read is not kept: the next request tries again.
    this.known ??= this.db
      .execute<{ name: string }>(sql`select name from pg_timezone_names`)
      .then(({ rows }) => new Set(rows.map((r) => r.name)))
      .catch((err: unknown) => {
        this.known = undefined;
        throw err;
      });
    if (!(await this.known).has(name)) throw new BadRequestException('Unknown time zone');
  }
}
