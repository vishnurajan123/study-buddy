import { ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PublicUser } from 'core';

// The shared demo account (Phase 7 step 5). DEMO_EMAIL names it; `bun run demo:seed` creates it
// with notes, cards and a few days of history (src/demo/seed.ts). Visitors get in with one click:
// POST /auth/demo issues a token for it, so its password is random and stored nowhere (nobody
// needs it, and there is no shared password to leak or to change).
export function demoEmail(config: ConfigService): string | undefined {
  const email = config.get<string>('DEMO_EMAIL');
  return email ? email.trim().toLowerCase() : undefined;
}

// Every visitor shares this account, so one of them must not be able to empty it for the next.
// Only the documents are guarded: deleting one removes its topics, cards and history with it.
// Cards can still be edited, added and reported (that is the part worth trying).
export function assertNotDemo(config: ConfigService, user: PublicUser, action: string): void {
  if (user.email === demoEmail(config)) {
    throw new ForbiddenException(`The demo account is shared, so its documents can't be ${action}. Create your own account to try this.`);
  }
}
