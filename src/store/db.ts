import type { AppState, DeviceSettings } from '../domain/types'

/* No React in this file: the service worker imports it too. Filled by the storage task. */

export async function loadState(): Promise<AppState> {
  throw new Error('Storage is not built yet')
}

export async function loadDevice(): Promise<DeviceSettings> {
  throw new Error('Storage is not built yet')
}

export async function saveDevice(_patch: Partial<DeviceSettings>): Promise<void> {
  throw new Error('Storage is not built yet')
}
