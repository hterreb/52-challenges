import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cloudflare } from '@cloudflare/vite-plugin'
import { VitePWA } from 'vite-plugin-pwa'
import { APP_DESCRIPTION, APP_NAME, THEME_COLOR, THEME_COLOR_DARK } from './src/config.ts'

export default defineConfig({
  plugins: [
    react(),
    // No remote bindings: dev and preview must work without a Cloudflare login.
    cloudflare({ remoteBindings: false }),
    {
      name: 'app-name',
      transformIndexHtml: (html) =>
        html
          .replaceAll('%APP_NAME%', APP_NAME)
          .replaceAll('%THEME_COLOR%', THEME_COLOR)
          .replaceAll('%THEME_COLOR_DARK%', THEME_COLOR_DARK),
    },
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src/pwa',
      filename: 'sw.ts',
      registerType: 'prompt',
      // src/pwa/update.ts registers the service worker itself.
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'] },
      manifest: {
        id: '/',
        name: APP_NAME,
        short_name: APP_NAME,
        description: APP_DESCRIPTION,
        lang: 'en-GB',
        // A manifest has one colour of each. The dark one is in index.html.
        theme_color: THEME_COLOR,
        background_color: THEME_COLOR,
        display: 'standalone',
        start_url: '/',
        scope: '/',
        orientation: 'portrait',
        categories: ['lifestyle', 'health'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
