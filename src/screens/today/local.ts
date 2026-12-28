/* What only this screen remembers. None of it is a record: it never changes the person’s data. */

function read<T>(key: string): T | undefined {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? undefined
  } catch {
    return undefined
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === undefined) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Without storage it is remembered until the screen is left.
  }
}

// The preview named its keys “today:…”. What it kept here goes, like the rest of its data (D53).
try {
  for (const key of Object.keys(localStorage)) if (key.startsWith('today:')) localStorage.removeItem(key)
} catch {
  // Without access to it, nothing was ever stored there.
}

/* ---------- questions that were closed ('Leave it', 'Keep it as it is') ---------- */

const CLOSED = 'closed'

export const loadClosed = () => read<string[]>(CLOSED) ?? []

export function saveClosed(ids: string[]) {
  write(CLOSED, ids.slice(-30))
}

/* ---------- the running timer of a card ---------- */

export interface TimerState {
  /** The day it was started, which is the day it counts for. */
  date: string
  /** Milliseconds from before the last start. */
  elapsed: number
  /** When it last started. Missing while paused. */
  since?: number
}

const timerKey = (runId: string) => `timer:${runId}`

export const loadTimer = (runId: string) => read<TimerState>(timerKey(runId))

export function saveTimer(runId: string, timer: TimerState | undefined) {
  write(timerKey(runId), timer)
}
