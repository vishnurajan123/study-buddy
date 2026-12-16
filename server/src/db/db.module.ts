import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DrizzleModule } from '@nestjs/drizzle';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema.ts';

// The type of the injected database client. Knowing the schema lets Drizzle type every query.
export type Database = NodePgDatabase<typeof schema>;
// The client inside db.transaction(async (tx) => ...): same queries, all in one transaction.
export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

// Opens one connection pool for the whole app. DrizzleModule registers it globally:
// any service can ask for it with @InjectDrizzle(), no need to import this module again.
@Module({
  imports: [
    DrizzleModule.forRootAsync({
      inject: [ConfigService], // Nest passes ConfigService into useFactory (dependency injection)
      useFactory: (config: ConfigService) => ({
        db: drizzle({ connection: config.getOrThrow<string>('DATABASE_URL'), schema }),
        autoCloseConnection: true, // close the pool when the app shuts down
      }),
    }),
  ],
})
export class DbModule {}
