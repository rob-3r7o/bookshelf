import { defineConfig, devices } from '@playwright/test';
import process from 'node:process';
import { writeFakeCameraVideo } from './e2e/helpers/fake-camera';

const CAMERA_SPEC = /scanner-camera\.spec\.ts/;

// Two runs at once (another checkout of the work, an agent) would fight over the ports, the build
// folders and the result folders. E2E_PORT=4180 gives a run its own: servers on 4180 and 4181,
// builds in build/e2e-4180 / build/e2e-4181, results in test-output/results-4180.
const customPort = process.env.E2E_PORT ? Number(process.env.E2E_PORT) : null;
const PORT = customPort ?? 4173;
const PROD_PORT = PORT + 1;
const devOut = customPort ? `build/e2e-${PORT}` : 'dist';
const prodOut = customPort ? `build/e2e-${PROD_PORT}` : 'build/prod';
process.env.E2E_PROD_URL = `http://localhost:${PROD_PORT}`;

export default defineConfig({
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  testDir: './e2e',
  outputDir: customPort ? `test-output/results-${PORT}` : 'test-output/results',
  // @live: tests against real services; @perf: the 3,000-book performance procedure (e2e/perf).
  // Both are opt-in: PLAYWRIGHT_LIVE=1, PLAYWRIGHT_PERF=1.
  grepInvert: new RegExp(
    [
      process.env.PLAYWRIGHT_LIVE === '1' ? null : '@live',
      process.env.PLAYWRIGHT_PERF === '1' ? null : '@perf',
    ]
      .filter(Boolean)
      .join('|') || '^$a',
  ),
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'test-output/report' }]]
    : [['html', { outputFolder: 'test-output/report' }]],
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [
    { name: 'chromium', testIgnore: CAMERA_SPEC, use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', testIgnore: CAMERA_SPEC, use: { ...devices['Desktop Safari'] } },
    { name: 'firefox', testIgnore: CAMERA_SPEC, use: { ...devices['Desktop Firefox'] } },
    {
      // Chromium with a fake camera that films an ISBN barcode; only the scanner camera spec runs here.
      name: 'chromium-camera',
      testMatch: CAMERA_SPEC,
      use: {
        ...devices['Desktop Chrome'],
        permissions: ['camera'],
        launchOptions: {
          args: [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
            `--use-file-for-fake-video-capture=${writeFakeCameraVideo()}`,
          ],
        },
      },
    },
  ],
  // 127.0.0.1: in Docker, Node's `localhost` does not find a server that listens on ::1 only.
  webServer: [
    {
      command: customPort
        ? `npx vite build --outDir ${devOut} --emptyOutDir && npx vite preview --outDir ${devOut} --port ${PORT} --strictPort --bypass-lock --host 127.0.0.1`
        : 'npm run build && npm run preview -- --port 4173 --strictPort',
      url: `http://localhost:${PORT}`,
      // E2E runs against the dev-tools build: it exposes test hooks and the /dev screens.
      env: { VITE_DEV_TOOLS: '1' },
      reuseExistingServer: !process.env.CI,
    },
    {
      // A production build (no dev tools), for specs that check what a real deployment serves.
      // Its source maps name what is in it (the licences spec); the code does not point to them.
      command: `npx vite build --outDir ${prodOut} --emptyOutDir --sourcemap hidden && npx vite preview --outDir ${prodOut} --port ${PROD_PORT} --strictPort --bypass-lock --host 127.0.0.1`,
      url: `http://localhost:${PROD_PORT}`,
      env: { VITE_DEV_TOOLS: '' },
      reuseExistingServer: !process.env.CI,
    },
  ],
});
