import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };
import { licences } from './scripts/licences.ts';
import { shareTarget } from './scripts/share-target.ts';
import { siteHeaders } from './scripts/site-headers.ts';

process.env.VITE_APP_VERSION ??= pkg.version;

const licenceList = licences();
const shareHandler = shareTarget();

export default defineConfig({
  base: '/',
  // sqlite-wasm loads its .wasm via import.meta.url; pre-bundling would break that.
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  worker: { format: 'es', plugins: () => [licenceList.worker()] },
  // Never inline a font: each subset is a file of its own, cached by URL.
  build: { assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined) },
  plugins: [
    react(),
    siteHeaders(),
    shareHandler.plugin,
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // licences.json: the third-party licences screen works offline.
        globPatterns: ['**/*.{js,css,html,svg,wasm,webmanifest}', 'licences.json'],
        // The handler of what other apps share; the browser keeps it with the worker.
        importScripts: [shareHandler.file],
        // And the server's answer for files of older versions.
        globIgnores: ['assets/404.html', shareHandler.file],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // The server's own addresses (login) are not pages of the app.
        navigateFallbackDenylist: [/^\/api(\/|$)/],
        // Fonts are not precached: the page stores the chosen one in this cache
        // (src/core/themes/font-loader.ts) and the worker serves them from it first.
        runtimeCaching: [
          {
            urlPattern: /\/assets\/[^/]+\.woff2$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'bookshelf-fonts',
              matchOptions: { ignoreVary: true },
              // Only the page stores fonts: with the server's `Vary`, a copy kept by the worker
              // could be a second entry for the same file (seen in WebKit).
              plugins: [{ cacheWillUpdate: () => Promise.resolve(null) }],
            },
          },
        ],
      },
      manifest: {
        id: '/',
        name: 'Bookshelf',
        short_name: 'Bookshelf',
        description: 'Keep track of the books you read.',
        theme_color: '#6750A4',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        // The PNGs are drawn from the SVG by scripts/icons.mjs.
        icons: [
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          { name: 'Add a book', url: '/add/search' },
          { name: 'Search my books', url: '/search' },
          { name: 'Discover', url: '/discover' },
          { name: 'Statistics', url: '/statistics' },
        ],
        // Android: "Share" in another app opens the search (src/logic/open-library/shared-text.ts), or
        // with a picture the question which book it is the cover of. Pictures come only by POST, which
        // the service worker answers (src/service-worker/share-target.js).
        share_target: {
          action: '/add/share',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [{ name: 'files', accept: ['image/*'] }],
          },
        },
      },
    }),
    licenceList.app,
  ],
});
