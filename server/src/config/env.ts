import { z } from 'zod';

// Every environment variable the API reads, checked once at start-up (ConfigModule's
// validationSchema in app.module.ts). A missing or malformed value stops the app with a message
// naming the variable, instead of a confusing failure later (a 500 on the first login because
// JWT_SECRET is empty, a crash on the first upload because REDIS_URL has a typo).
//
// Zod's messages name the variable and the rule, never the value: a secret is not printed.
// Unknown variables (PATH, HOME, ...) pass through untouched: looseObject.

// An empty value (KEY= in a .env file) means "not set".
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

export const envSchema = z
  .looseObject({
    NODE_ENV: optional(z.enum(['development', 'production', 'test'])),
    PORT: optional(z.coerce.number().int().min(1).max(65535)),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'DATABASE_URL must be a postgres:// URL' }),
    REDIS_URL: z.url({ protocol: /^rediss?$/, error: 'REDIS_URL must be a redis:// or rediss:// URL' }),
    // HS256 needs a key at least as long as its 256-bit output: 32 bytes.
    JWT_SECRET: z.string({ error: 'JWT_SECRET is missing' }).min(32, 'JWT_SECRET must be at least 32 characters'),
    JWT_TTL: optional(z.string().regex(/^\d+[smhd]?$/, 'JWT_TTL must look like 1h, 30m, 7d or a number of seconds')),
    WEB_ORIGIN: optional(z.url()),
    STORAGE_DIR: optional(z.string()),
    MODELS_DIR: optional(z.string()),
    RERANKER_MODEL: optional(z.string()),
    ONNX_MEMORY_ARENA: optional(z.enum(['on', 'off'])),
    GEMINI_API_KEY: optional(z.string()),
    GEMINI_MODEL: optional(z.string()),
    GROQ_API_KEY: optional(z.string()),
    GROQ_MODEL: optional(z.string()),
    OPENROUTER_API_KEY: optional(z.string()),
    OPENROUTER_MODEL: optional(z.string()),
    QUEUE_PREFIX: optional(z.string().regex(/^[a-z0-9_-]+$/i, 'QUEUE_PREFIX: letters, digits, _ and - only')),
    INGESTION_RECOVERY: optional(z.enum(['on', 'off'])),
    LOG_FORMAT: optional(z.enum(['json', 'pretty'])),
    DEMO_EMAIL: optional(z.email('DEMO_EMAIL must be an email address')), // the shared demo account (src/demo)
  })
  // The app answers with whichever models have keys (src/llm/llm.models.ts); with none, nothing
  // that needs a model can work. OpenRouter needs its model name too (its free list changes).
  .refine((env) => env.GEMINI_API_KEY || env.GROQ_API_KEY || (env.OPENROUTER_API_KEY && env.OPENROUTER_MODEL), {
    error: 'Add at least one model key: GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY with OPENROUTER_MODEL',
  });

export type Env = z.infer<typeof envSchema>;
