import { Module } from '@nestjs/common';
import { UsersService } from './users.service.ts';

// providers: classes this module creates. exports: which of them other modules may inject.
@Module({
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
