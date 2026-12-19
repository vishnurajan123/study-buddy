import { envSchema } from './env.ts';

// Made-up values: none of these is a real secret.
const valid = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5433/studybuddy',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'x'.repeat(32),
  GROQ_API_KEY: 'gsk_test',
};
const errorsOf = (env: Record<string, unknown>) => {
  const result = envSchema.safeParse(env);
  return result.success ? [] : result.error.issues.map((i) => i.message);
};

describe('envSchema', () => {
  it('accepts a minimal production set, coerces PORT and keeps unknown variables', () => {
    const env = envSchema.parse({ ...valid, PORT: '8080', PATH: '/usr/bin', NODE_ENV: 'production' });
    expect(env.PORT).toBe(8080);
    expect(env.PATH).toBe('/usr/bin');
  });

  it('treats an empty value as not set', () => {
    expect(envSchema.parse({ ...valid, WEB_ORIGIN: '', GEMINI_API_KEY: '' }).WEB_ORIGIN).toBeUndefined();
  });

  it('names what is wrong, never the value', () => {
    const messages = errorsOf({ ...valid, JWT_SECRET: 'short-secret-value', DATABASE_URL: 'mysql://x', REDIS_URL: undefined });
    expect(messages).toEqual(
      expect.arrayContaining([
        'JWT_SECRET must be at least 32 characters',
        'DATABASE_URL must be a postgres:// URL',
        'REDIS_URL must be a redis:// or rediss:// URL',
      ]),
    );
    expect(messages.join(' ')).not.toContain('short-secret-value');
  });

  it('needs at least one model key', () => {
    expect(errorsOf({ ...valid, GROQ_API_KEY: '' })).toEqual([expect.stringContaining('Add at least one model key')]);
    expect(errorsOf({ ...valid, GROQ_API_KEY: undefined, OPENROUTER_API_KEY: 'or-test' })).toHaveLength(1); // no model name
    expect(errorsOf({ ...valid, GROQ_API_KEY: undefined, OPENROUTER_API_KEY: 'or-test', OPENROUTER_MODEL: 'some/model:free' })).toEqual([]);
  });

  it('checks the switches and the token lifetime', () => {
    expect(errorsOf({ ...valid, ONNX_MEMORY_ARENA: 'yes' })).toHaveLength(1);
    expect(errorsOf({ ...valid, JWT_TTL: 'one hour' })).toEqual(['JWT_TTL must look like 1h, 30m, 7d or a number of seconds']);
    expect(errorsOf({ ...valid, JWT_TTL: '3600', LOG_FORMAT: 'json', INGESTION_RECOVERY: 'off' })).toEqual([]);
  });
});
