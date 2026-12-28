/** Error reports of the app (D56): off until the person turns them on, and the SDK is loaded only then. */
import { loadDevice, saveDevice } from '../store'

let sdk: Promise<typeof import('./sentry')> | undefined

export const canReportErrors = () => !!import.meta.env.VITE_SENTRY_DSN

function load() {
  // Written out, so that a build without a DSN holds no SDK at all.
  if (!import.meta.env.VITE_SENTRY_DSN) return
  sdk ??= import('./sentry').then((module) => {
    module.init()
    return module
  })
  // Without a connection the code cannot be fetched. The next start tries again.
  sdk.catch(() => (sdk = undefined))
}

export function startErrorReports(): void {
  loadDevice().then(
    (device) => {
      if (device.errorReports) load()
    },
    () => {},
  )
}

export async function setErrorReports(on: boolean): Promise<void> {
  await saveDevice({ errorReports: on })
  if (on) load()
}

/** For a crash that React caught, which the SDK does not see by itself. */
export function reportError(error: unknown): void {
  sdk?.then((module) => module.report(error)).catch(() => {})
}
