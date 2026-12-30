import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// `*.live.test.ts` hit real services; they run only through vitest.live.config.ts (`npm run test:live`).
const exclude = [...configDefaults.exclude, '**/*.live.test.ts'];

// Also what is not released yet.
const env = { VITE_AUTO_SYNC: '1' };

export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      {
        test: { name: 'node', include: ['tests/**/*.test.ts'], exclude, environment: 'node', env },
      },
      {
        test: {
          name: 'jsdom',
          include: ['tests/**/*.test.tsx'],
          exclude,
          environment: 'jsdom',
          env,
        },
      },
    ],
  },
});
