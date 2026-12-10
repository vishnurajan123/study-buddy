import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.ts';
import { AppService } from './app.service.ts';
import { AuthModule } from './auth/auth.module.ts';
import { AllExceptionsFilter } from './common/all-exceptions.filter.ts';
import { DbModule } from './db/db.module.ts';
import { UsersModule } from './users/users.module.ts';

// The root module: Nest starts here and builds everything these imports need.
@Module({
  imports: [
    // Loads server/.env into process.env and the injectable ConfigService.
    ConfigModule.forRoot({ isGlobal: true }),
    DbModule, // database connection (global)
    UsersModule,
    AuthModule, // also installs the global auth guard
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // APP_FILTER: use this exception filter for every route in the app.
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
