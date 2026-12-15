/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

// BASE_PATH lets the same build run at a sub-path (GitHub Pages: /pocked/). Default '/'.
const base = process.env.BASE_PATH ?? '/'

// jsPDF's optional html/SVG helpers; the PDF report draws with vector calls only.
const jspdfStub = fileURLToPath(new URL('./src/features/export/unused-stub.ts', import.meta.url))

export default defineConfig({
  base,
  resolve: { alias: { html2canvas: jspdfStub, dompurify: jspdfStub, canvg: jspdfStub } },
  define: {
    // Shown in Settings so it is easy to tell which build a phone is running.
    // Build time in Jakarta time (WIB), the household's time zone.
    __BUILD_ID__: JSON.stringify(`${(process.env.GITHUB_SHA ?? 'local').slice(0, 7)} · ${new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Jakarta' }).slice(0, 16)} WIB`),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // registered in src/main.tsx
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Pockéd',
        short_name: 'Pockéd',
        description: 'Payday budgets for you and your household',
        theme_color: '#F2F2EF',
        background_color: '#F2F2EF',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Add expense', short_name: 'Expense', url: base + 'tx/new?type=expense', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // Lazy routes, PDF chunks and fonts are precached; Supabase calls are never cached
        // (Dexie is the offline store).
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,ttf}'],
        navigateFallback: base + 'index.html',
        cleanupOutdatedCaches: true,
        // A new build takes over as soon as it is downloaded, and the page reloads into it (autoUpdate), so phones
        // don't stay a version behind until every tab is closed.
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'supabase/functions/**/*.test.ts'],
  },
})
