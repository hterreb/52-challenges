/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** '1' in the build that Playwright tests (allows ?now=, see docs/architecture.md). */
  readonly VITE_E2E?: string
  /** Where error reports of the app go (D56). Without it, the switch is not shown. */
  readonly VITE_SENTRY_DSN?: string
  /** The Google client for the backup to Google Drive (D87). It is not secret. Without it, the backup is not offered. */
  readonly VITE_GOOGLE_CLIENT_ID?: string
  /** The Impressum: name, address and email, one per line (D66). Without it, no Impressum is shown. */
  readonly VITE_IMPRINT?: string
}

/** Set by vite.config.ts from the last commit that changed the app. */
declare const __APP_VERSION__: string
