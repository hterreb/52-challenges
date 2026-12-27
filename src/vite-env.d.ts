/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** '1' in the build that Playwright tests (allows ?now=, see docs/architecture.md). */
  readonly VITE_E2E?: string
}
