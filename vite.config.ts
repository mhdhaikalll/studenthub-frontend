import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import ui from '@nuxt/ui/vite'
import vueDevTools from 'vite-plugin-vue-devtools'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    vue(),
    vueDevTools(),
    ui({
      colorMode: false,
      ui: { colors: { primary: 'campus', neutral: 'ink' } },
      theme: { colors: ['primary'] },
    }),
    VitePWA({
      registerType: 'autoUpdate',
      // The manifest is generated here, not read from public/: one source, so the
      // plugin links it and precaches what it names. Brand files: public/icons, public/svg.
      includeAssets: [
        'icons/favicon.ico',
        'icons/apple-touch-icon-180.png',
        'icons/notification-badge-96.png',
        'svg/mark-dark-rail.svg',
      ],
      manifest: {
        id: '/',
        name: 'StudentHub',
        short_name: 'StudentHub',
        description: 'A shared desk for FSKM UiTM students.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui', 'browser'],
        orientation: 'portrait-primary',
        theme_color: '#f7f8f2',
        background_color: '#f6f7f4',
        categories: ['education', 'productivity'],
        lang: 'en',
        dir: 'ltr',
        icons: [
          { src: '/icons/icon-dark-64.png', sizes: '64x64', type: 'image/png' },
          { src: '/icons/icon-dark-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-dark-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          {
            name: 'Home',
            short_name: 'Home',
            description: 'Your campus brief',
            url: '/',
            icons: [{ src: '/icons/icon-dark-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Resources',
            short_name: 'Resources',
            description: 'Shared study material',
            url: '/resources',
            icons: [{ src: '/icons/icon-dark-192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [
          /^\/api\//,
          /^\/socket\.io\//,
          /^\/sw\.js$/,
          /^\/manifest\.webmanifest$/,
        ],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,webmanifest}'],
        // `push` and `notificationclick` live in public/push-handler.js (14-web-push.md §6).
        importScripts: ['/push-handler.js'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'studenthub-images',
              expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: ({ request }) => request.destination === 'font',
            handler: 'CacheFirst',
            options: {
              cacheName: 'studenthub-fonts',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          // No runtime cache for /api/: in production the API shares this origin, and
          // its responses are per-user (profile, planner, notifications). Caching
          // them would leave one student's data in Cache Storage on a shared lab
          // machine after logout. Offline reads fall back to TanStack Query's memory.
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
