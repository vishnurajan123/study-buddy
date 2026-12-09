import { defineConfig } from 'vitest/config';

// One config for both test kinds; the npm scripts pick the folder:
//   bun run test      -> vitest run src   (unit tests, *.spec.ts beside the code)
//   bun run test:e2e  -> vitest run test  (end-to-end tests, test/*.e2e-spec.ts)
export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
  },
});
