/** Can this app be installed here, and how? */
import { useSyncExternalStore } from 'react'

export type InstallState = 'installed' | 'canPrompt' | 'iosSafari' | 'iosOther' | 'unsupported'

export interface Device {
  userAgent: string
  maxTouchPoints: number
  /** Runs from the Home Screen or as an installed app. */
  standalone: boolean
  /** The browser has offered its own install dialog. */
  canPrompt: boolean
}

export function installState({ userAgent, maxTouchPoints, standalone, canPrompt }: Device): InstallState {
  if (standalone) return 'installed'
  if (canPrompt) return 'canPrompt'
  // An iPad can call itself a Mac. A real Mac has no touch screen.
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
  if (!ios) return 'unsupported'
  // Other browsers and in-app views either lack “Version/… Safari/” or add their own name.
  const safari =
    /Version\/[\d.]+.*Safari\//.test(userAgent) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|Ddg\/|YaBrowser|Instagram|FBAN|FBAV|Line\//.test(userAgent)
  return safari ? 'iosSafari' : 'iosOther'
}

interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let offered: InstallPromptEvent | undefined
let installed = false
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((listener) => listener())

// Listen from the start: the browser offers only once, often before any screen asks.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    offered = event as InstallPromptEvent
    changed()
  })
  window.addEventListener('appinstalled', () => {
    offered = undefined
    installed = true
    changed()
  })
}

export function getInstallState(): InstallState {
  return installState({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone:
      installed ||
      window.matchMedia?.('(display-mode: standalone)').matches === true ||
      (navigator as { standalone?: boolean }).standalone === true,
    canPrompt: offered !== undefined,
  })
}

/** Opens the browser’s install dialog. Call it from a tap. Does nothing unless the state is 'canPrompt'. */
async function prompt(): Promise<void> {
  const event = offered
  if (!event) return
  offered = undefined // The event works once.
  await event.prompt()
  if ((await event.userChoice).outcome === 'accepted') installed = true
  changed()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function useInstall(): { state: InstallState; prompt(): Promise<void> } {
  return { state: useSyncExternalStore(subscribe, getInstallState), prompt }
}
