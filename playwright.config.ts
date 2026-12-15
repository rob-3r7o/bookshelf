import { defineConfig, devices } from '@playwright/test';
import process from 'node:process';
import { writeFakeCameraVideo } from './e2e/helpers/fake-camera';

const CAMERA_SPEC = /scanner-camera\.spec\.ts/;

export default defineConfig({
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  testDir: './e2e',
  grepInvert: process.env.PLAYWRIGHT_LIVE === '1' ? undefined : /@live/,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'html',
  use: { baseURL: 'http://localhost:4173' },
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
  webServer: [
    {
      command: 'npm run build && npm run preview -- --port 4173 --strictPort',
      url: 'http://localhost:4173',
      // E2E runs against the dev-tools build: it exposes test hooks and the /dev screens.
      env: { VITE_DEV_TOOLS: '1' },
      reuseExistingServer: !process.env.CI,
    },
    {
      // A production build (no dev tools), for specs that check what a real deployment serves.
      command:
        'npx vite build --outDir dist-prod --emptyOutDir && npx vite preview --outDir dist-prod --port 4174 --strictPort --bypass-lock',
      url: 'http://localhost:4174',
      env: { VITE_DEV_TOOLS: '' },
      reuseExistingServer: !process.env.CI,
    },
  ],
});
