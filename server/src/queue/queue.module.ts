import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { RedisConnection, createIORedisClient } from 'bullmq';
import { Redis } from 'ioredis';

// BullMQ keeps its queues in Redis (the redis service in docker-compose.yml, REDIS_URL).
//
// BullMQ 6 does not bundle a Redis driver. Left alone, it loads ioredis with require(), which plain
// ESM on Node (our Vitest tests) does not have. So we hand it a factory that builds the same
// ioredis client from an import. BullMQ still opens and closes every connection itself.
RedisConnection.clientFactory = ({ url, ...options }) =>
  createIORedisClient(url ? new Redis(url, options) : new Redis(options));

// Connection settings shared by every queue and worker in the app.
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: { url: config.getOrThrow<string>('REDIS_URL') },
        // Key prefix in Redis ("bull:ingestion:..."). Tests use another one (vitest.config.ts).
        prefix: config.get('QUEUE_PREFIX', 'bull'),
      }),
    }),
  ],
})
export class QueueModule {}
