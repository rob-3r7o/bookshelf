import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      { test: { name: 'node', include: ['tests/**/*.test.ts'], environment: 'node' } },
      { test: { name: 'jsdom', include: ['tests/**/*.test.tsx'], environment: 'jsdom' } },
    ],
  },
});
