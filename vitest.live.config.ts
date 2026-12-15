import { defineConfig } from 'vitest/config';

// Live contract checks against real services. Not part of `npm test` or CI: run `npm run test:live`.
export default defineConfig({
  test: {
    name: 'live',
    include: ['tests/**/*.live.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
    fileParallelism: false,
  },
});
