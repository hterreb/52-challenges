/* A CardView for the gallery and the tests. */
import type { CardView, Pip, Suit } from '../domain/types'

interface Options {
  runId?: string
  suit?: Suit
  title?: string
  corner?: CardView['corner']
  cue?: string
  /** Seven, Monday to Sunday. */
  pips?: Pip[]
  doneToday?: boolean
  canCheckIn?: boolean
  opensAt?: string
}

export function cardView({ runId = 'a', suit = 'body', title = 'Walk 20 minutes', corner = 3, cue = 'After lunch', pips = ['today', 'open', 'open', 'open', 'open', 'open', 'open'], doneToday = false, canCheckIn = true, opensAt }: Options = {}): CardView {
  const needed = 7
  const count = pips.filter((p) => p === 'done' || p === 'covered').length
  const amount = { text: '20 minutes', activeDays: needed } as const
  return {
    runId,
    challenge: { id: `lib:${runId}`, source: 'library', suit, name: title, title, standard: amount, light: amount, checkType: 'tap', topics: [], food: false, workout: false, evening: false, boonCover: true },
    level: 'standard',
    amount,
    cue: { text: cue },
    corner,
    goodWeeks: 2,
    stage: corner === 'K' ? 'kept' : 'tried',
    pips,
    count,
    needed,
    doneToday,
    canCheckIn: canCheckIn && !doneToday,
    canRest: false,
    restProposed: false,
    canUndo: doneToday,
    canSwap: false,
    canSwapForBoon: false,
    restLeft: 0,
    pastDays: [],
    opensAt,
    joined: true,
    nextLevel: 'standard',
    nextAmount: amount,
    lightNow: true,
    lightCostsBoon: true,
    waitsForSafety: false,
    journal: [],
    showSafetyReminder: false,
    label: `Week ${corner}. ${title}. ${count} of ${needed} days done.`,
  }
}
