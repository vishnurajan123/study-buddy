import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import type { PublicUser } from 'core';
import type { Database } from '../db/db.module.ts';
import { users, type User } from '../db/schema.ts';

// @Injectable(): Nest can create this class and hand it to anyone who asks for it in a constructor.
@Injectable()
export class UsersService {
  // @InjectDrizzle(): "give me the database client DbModule registered".
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async findByEmail(email: string): Promise<User | undefined> {
    const [user] = await this.db.select().from(users).where(eq(users.email, email)).limit(1);
    return user;
  }

  async findById(id: string): Promise<User | undefined> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return user;
  }

  // Throws a Postgres unique-violation error (code 23505) if the email is taken;
  // the global error filter turns that into 409 Conflict.
  async create(email: string, passwordHash: string): Promise<User> {
    const [user] = await this.db.insert(users).values({ email, passwordHash }).returning();
    return user!; // insert ... returning always gives back the one row
  }
}

// The only shape of a user that leaves the server: never the password hash.
export function toPublicUser(user: User): PublicUser {
  return { id: user.id, email: user.email, createdAt: user.createdAt.toISOString() };
}
