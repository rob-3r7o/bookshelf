import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

process.env.VITE_APP_VERSION ??= pkg.version;

export default defineConfig({
  base: '/',
  // sqlite-wasm loads its .wasm via import.meta.url; pre-bundling would break that.
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  worker: { format: 'es' },
  // Never inline a font: each subset is a file of its own, cached by URL.
  build: { assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,wasm,webmanifest}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // Fonts are not precached: the page stores the chosen one in this cache
        // (src/core/themes/font-loader.ts) and the worker serves them from it first.
        runtimeCaching: [
          {
            urlPattern: /\/assets\/[^/]+\.woff2$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'bookshelf-fonts',
              matchOptions: { ignoreVary: true },
              // A removed file is answered with the app's HTML page: never keep that.
              cacheableResponse: { statuses: [200], headers: { 'content-type': 'font/woff2' } },
            },
          },
        ],
      },
      manifest: {
        name: 'Bookshelf',
        short_name: 'Bookshelf',
        theme_color: '#6750A4',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
    }),
  ],
});
