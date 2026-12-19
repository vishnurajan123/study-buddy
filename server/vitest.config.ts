import { defineConfig } from 'vitest/config';

// One config for both test kinds; the npm scripts pick the folder:
//   bun run test      -> vitest run src   (unit tests, *.spec.ts beside the code)
//   bun run test:e2e  -> vitest run test  (end-to-end tests, test/*.e2e-spec.ts)
export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    // Set before the app loads server/.env, and they win over it (real environment variables do).
    env: {
      // Tests use their own queues in Redis: the dev server's worker never takes a test's job,
      // and the reverse.
      QUEUE_PREFIX: 'test',
      // Tests share the database with the dev server: never re-queue its documents on start-up.
      INGESTION_RECOVERY: 'off',
      // No test may reach a real language model: a fake Gemini key, and no fallback providers.
      // (test/create-app.ts replaces the model with a fake; this is the safety net.)
      GEMINI_API_KEY: 'test-not-a-real-key',
      GROQ_API_KEY: '',
      OPENROUTER_API_KEY: '',
      // The shared demo account (src/demo); test/demo.e2e-spec.ts creates and deletes it.
      DEMO_EMAIL: 'demo@studybuddy.test',
    },
  },
});
