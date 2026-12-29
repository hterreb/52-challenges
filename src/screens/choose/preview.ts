import { amountText } from '../../domain/engine/views'
import type { Amount, CardView, Challenge, Cue } from '../../domain/types'
import { tr } from '../../i18n'

/** A card that has not started, drawn like a real one. */
export function preview(challenge: Challenge, amount: Amount, cue?: Cue): CardView {
  return {
    runId: challenge.id,
    challenge,
    level: 'standard',
    amount,
    cue,
    corner: 1,
    goodWeeks: 0,
    stage: 'new',
    pips: Array(7).fill('open'),
    count: 0,
    needed: amount.activeDays,
    doneToday: false,
    canCheckIn: false,
    canRest: false,
    restProposed: false,
    canUndo: false,
    canSwap: false,
    canSwapForBoon: false,
    restLeft: 7 - amount.activeDays,
    pastDays: [],
    showSafetyReminder: false,
    joined: false,
    nextLevel: 'standard',
    nextAmount: amount,
    lightNow: false,
    lightCostsBoon: false,
    waitsForSafety: false,
    journal: [],
    label: `${tr(challenge.title)}. ${amountText(amount)}.`,
  }
}
