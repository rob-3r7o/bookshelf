import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// `*.live.test.ts` hit real services; they run only through vitest.live.config.ts (`npm run test:live`).
const exclude = [...configDefaults.exclude, '**/*.live.test.ts'];

export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      { test: { name: 'node', include: ['tests/**/*.test.ts'], exclude, environment: 'node' } },
      { test: { name: 'jsdom', include: ['tests/**/*.test.tsx'], exclude, environment: 'jsdom' } },
    ],
  },
});
