import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'robots.txt'],
      manifest: {
        name: 'Kaffeekasse VAM2',
        short_name: 'Kaffeekasse',
        description: 'Digitale Kaffeekasse der Abteilung VAM2',
        lang: 'de',
        theme_color: '#3b2418',
        background_color: '#f6efe6',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Supabase-Daten nie aus dem Cache liefern
        navigateFallbackDenylist: [/^\/rest\//, /^\/auth\//],
        // Scanner (≈1 MB) nur laden, wenn ein Admin wirklich scannt
        globIgnores: ['**/zxing_reader-*.wasm', '**/Scanner-*.js'],
      },
    }),
  ],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
})
