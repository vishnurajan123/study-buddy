import { Global, Injectable, Module } from '@nestjs/common';
import { TimeZones } from './time-zones.ts';

// The current time, as a service (Phase 6). Spaced review is all about time: a card is due in 6
// days, a streak needs yesterday. Code that calls new Date() itself can only be tested by waiting.
// Code that asks the Clock can be tested by swapping it: the e2e tests use a clock they move
// forward a day at a time (test/create-app.ts), the way a test in RN might mock Date.now.
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}

// Global, so any module can inject Clock (and TimeZones, the other half of "when is today")
// without importing this one.
@Global()
@Module({ providers: [Clock, TimeZones], exports: [Clock, TimeZones] })
export class ClockModule {}
