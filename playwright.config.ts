import { defineConfig, devices } from '@playwright/test';
import process from 'node:process';

export default defineConfig({
  testDir: './e2e',
  grepInvert: process.env.PLAYWRIGHT_LIVE === '1' ? undefined : /@live/,
  reporter: 'html',
  use: { baseURL: 'http://localhost:4173' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    // E2E runs against the dev-tools build: it exposes test hooks and the /dev screens.
    env: { VITE_DEV_TOOLS: '1' },
    reuseExistingServer: !process.env.CI,
  },
});
