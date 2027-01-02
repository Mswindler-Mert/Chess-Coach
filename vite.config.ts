import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // GitHub Pages serves the site under /<repo-name>/; the Android app reads local files.
  base: mode === 'capacitor' ? './' : '/Chess-Coach/',
  define: {
    __BUILD_ID__: JSON.stringify(Date.now().toString(36)),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // The Android app already has every file on the phone.
      disable: mode === 'capacitor',
      // New versions install in the background and take over on the next load.
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      // To remove the service worker from users' browsers later, set this to true and deploy.
      selfDestroying: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Satranç Antrenörü',
        short_name: 'Satranç',
        description:
          'Chess.com ve Lichess oyunlarını Stockfish ile analiz edip kişisel alıştırmalar üreten satranç antrenörü.',
        lang: 'tr',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0c0d10',
        theme_color: '#0c0d10',
        // YouTube → Share → this app: see `ui/sharedVideo.ts`.
        share_target: {
          action: './',
          method: 'GET',
          params: { title: 'title', text: 'text', url: 'url' },
        },
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The app shell plus the Stockfish engine (≈1.8 MB wasm), so analysis, puzzles and
        // endgames work offline. Chess.com and Lichess requests always go to the network.
        // Fonts: only the Latin subsets (Turkish needs latin-ext); others load on demand.
        // Trap lessons are small JSON files, so all of them are cached up front.
        globPatterns: [
          '**/*.{js,css,html,svg,png,wasm,webmanifest}',
          '**/*-latin-*.woff2',
          'lessons/*.json',
        ],
        // Lichess puzzle bands are cached on first use instead of up front.
        // So are the pictures of the kids mode.
        runtimeCaching: [
          {
            urlPattern: /\/assets\/kid-[^/]+\.webp$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'kids-pictures',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 40 },
            },
          },
          {
            urlPattern: /\/puzzles\/[^/]+\.json$/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'puzzle-packs',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 32 },
            },
          },
        ],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  build: {
    outDir: mode === 'capacitor' ? 'dist-app' : 'dist',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 20,
            },
            {
              name: 'chessboard',
              test: /node_modules[\\/](react-chessboard|@dnd-kit)[\\/]/,
              priority: 15,
            },
            {
              name: 'dexie',
              test: /node_modules[\\/]dexie[\\/]/,
              priority: 10,
            },
            {
              name: 'chess',
              test: /node_modules[\\/]chess\.js[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
  },
}))
