import { vi } from 'vitest'

/** Cards start on Mondays only (D22), so a test that needs a running card sets the date to one. The time stands still. */
export const MONDAY = '2027-01-04'

export const setClock = (date = MONDAY, time = '12:00') =>
  void vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${date}T${time}`) })
