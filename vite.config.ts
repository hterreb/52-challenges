import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cloudflare } from '@cloudflare/vite-plugin'
import { VitePWA } from 'vite-plugin-pwa'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import { APP_DESCRIPTION, APP_NAME, BRAND_COLOR, THEME_COLOR, THEME_COLOR_DARK } from './src/config.ts'

// The version is the last commit that changed the app, for example 2026.12.28-6db72ee: Settings shows it, and Sentry knows
// which deploy an error comes from. A commit to the docs or tests keeps it, so nobody gets a “new version” for nothing.
// The CI deploy job needs the full history for this (fetch-depth: 0).
const APP_FILES = 'src worker public index.html package-lock.json vite.config.ts wrangler.jsonc'
const version = execSync(`git log -1 --abbrev=7 --date=format:%Y.%m.%d --format=%cd-%h -- ${APP_FILES} ":(exclude)*.test.*"`, {
  cwd: import.meta.dirname,
  encoding: 'utf8',
}).trim()

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  // Source maps go to Sentry only: 'hidden' leaves no sourceMappingURL, and the upload plugin deletes the .map files.
  // modulePreload off: its helper and polyfill would add more to the first bundle than the one lazy chunk gains.
  build: { sourcemap: 'hidden', modulePreload: false },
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
      injectManifest: {
        sourcemap: false,
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2,webmanifest}'],
        // The error report code is fetched only after the person agrees (D56), so the service worker does not fetch it ahead.
        globIgnores: ['assets/sentry-*.js'],
        // While a deploy spreads, a server can still answer with an old file, or with the start page for a file it does not
        // have. The browser compares each file with its fingerprint, and keeps the old version if one is wrong (D89).
        manifestTransforms: [
          (entries) => ({
            manifest: entries.map((entry) => {
              const file = readFileSync(`${import.meta.dirname}/dist/client/${entry.url}`)
              return { ...entry, integrity: `sha384-${createHash('sha384').update(file).digest('base64')}` }
            }),
          }),
        ],
      },
      manifest: {
        id: '/',
        name: APP_NAME,
        short_name: APP_NAME,
        description: APP_DESCRIPTION,
        lang: 'en-GB',
        // A manifest has one colour of each. The dark one is in index.html.
        theme_color: THEME_COLOR,
        background_color: BRAND_COLOR,
        display: 'standalone',
        start_url: '/',
        scope: '/',
        categories: ['lifestyle', 'health'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
    // Last plugin. Uploads only where SENTRY_AUTH_TOKEN is set (the CI deploy job); without it, it only deletes the maps.
    sentryVitePlugin({
      org: 'ainabler',
      project: '52-chaser',
      authToken: process.env.SENTRY_AUTH_TOKEN,
      // The app and the Worker set the release themselves.
      release: { name: version, inject: false },
      sourcemaps: { delete: true }, // also without a token, so no build ships .map files
      telemetry: false,
      // A Sentry outage must not block a deploy: warn in the CI log instead.
      errorHandler: (err) => console.warn('Sentry source-map upload failed:', err.message),
    }),
  ],
})
