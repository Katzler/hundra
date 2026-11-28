/// <reference types="vitest/config" />
import { execSync } from 'node:child_process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Versionen syns i Profil, så att man kan se på telefonen om en publicering har kommit fram.
function gitVersion(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return 'dev'
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(gitVersion()),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  // GitHub Pages serverar sajten under /hundra/
  base: process.env.GITHUB_PAGES ? '/hundra/' : '/',
  plugins: [
    react(),
    VitePWA({
      // Vi bestämmer själva när en ny version tas i bruk (se main.tsx).
      registerType: 'prompt',
      // Matikonerna (ca 3 MB WebP) följer med i offline-cachen så att de syns utan nät.
      // Appikonerna i full storlek behövs inte offline – bara vid installation. Utan
      // includeManifestIcons: false kommer de ändå med, via ikonerna i manifestet.
      includeManifestIcons: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp}'],
        // Anthropics SDK (ca 400 kB) behövs bara för Beskriv måltiden, som ändå kräver nät. Den hämtas
        // första gången och sparas sedan, i stället för att göra varje uppdatering större.
        globIgnores: ['icon-512.png', 'icon-maskable-512.png', 'assets/sdk-*.js'],
        // Streckkodsläsaren (ca 1 MB WebAssembly) ligger inte i precachen, som öppnas vid varje start.
        // Den hämtas första gången man skannar och sparas sedan, så att skannern fungerar offline.
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.endsWith('.wasm'),
            handler: 'CacheFirst',
            options: { cacheName: 'hundra-streckkod', expiration: { maxEntries: 2 } },
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/assets\/sdk-[\w-]+\.js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'hundra-claude', expiration: { maxEntries: 2 } },
          },
        ],
      },
      manifest: {
        name: 'Hundra',
        short_name: 'Hundra',
        description: 'Logga mat snabbt. 100 poäng är din dag.',
        lang: 'sv',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F6F1E7',
        theme_color: '#F6F1E7',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    setupFiles: ['src/test/setup.ts'],
  },
})
