/**
 * Clients for reminders, private sync, the backup to Google Drive and usage counts. Everything works with no server:
 * a request that fails is tried again when the app is next opened or comes online.
 */
import { useCallback } from 'react'
import { useNav } from '../nav'
import { observeCommands, watchStored } from '../store'
import { saveToDrive } from './drive'
import { syncReminders, takeOffer } from './reminders'
import { noteChange, syncNow } from './sync'
import { countUsage, flushUsage, record } from './usage'

export { countSwap, leaveUncounted } from './usage'

const SYNC_DELAY_MS = 4000

/** Network jobs run in the background. A failure is never shown on Today. */
const quietly = (job: Promise<unknown>) => void job.catch(() => {})

/** Offers reminders once, after the first check-in. The Today screen calls the result after each check-in. */
export function useAskForReminders(): () => void {
  const { open } = useNav()
  return useCallback(() => {
    quietly(takeOffer().then((offer) => offer && open('reminders', 'offer')))
  }, [open])
}

/** Call once at start. Returns a function that stops everything, for tests. */
export function startNet(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let driveTimer: typeof timer
  const onFront = () => {
    if (document.visibilityState !== 'visible') return
    quietly(syncNow())
    quietly(saveToDrive())
    quietly(syncReminders())
    quietly(flushUsage())
  }
  observeCommands((before, after) => quietly(record(countUsage(before, after))))
  const unwatch = watchStored((state) => {
    clearTimeout(driveTimer)
    driveTimer = setTimeout(() => quietly(saveToDrive()), SYNC_DELAY_MS)
    quietly(syncReminders())
    quietly(
      noteChange(state).then((changed) => {
        if (!changed) return
        clearTimeout(timer)
        timer = setTimeout(() => quietly(syncNow()), SYNC_DELAY_MS)
      }),
    )
  })
  document.addEventListener('visibilitychange', onFront)
  addEventListener('online', onFront)
  onFront()
  return () => {
    clearTimeout(timer)
    clearTimeout(driveTimer)
    unwatch()
    observeCommands(undefined)
    document.removeEventListener('visibilitychange', onFront)
    removeEventListener('online', onFront)
  }
}
