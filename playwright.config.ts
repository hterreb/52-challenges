import { defineConfig, devices } from '@playwright/test'

// End-to-end tests run against the production build served by `vite preview`.
// Set E2E_PORT when another worktree runs tests at the same time.
const PORT = Number(process.env.E2E_PORT ?? 4352)

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'en-GB',
    timezoneId: 'Europe/London',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'mobile',
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
  ],
  webServer: {
    // The local database needs its tables for reminders and usage counts.
    command: `npx wrangler d1 migrations apply 52-challenges --local && npm run build && npm run preview -- --port ${PORT} --strictPort --bypass-lock`,
    env: { VITE_E2E: '1', VITE_GOOGLE_CLIENT_ID: 'e2e.apps.example', VITE_IMPRINT: 'Anna Example\nExample Street 1\n12345 Example Town\nhello@example.com' },
    url: `http://localhost:${PORT}`,
    // Never reuse: a server on this port may serve another worktree's build.
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
