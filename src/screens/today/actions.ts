import { useCallback } from 'react'
import { addDays } from '../../domain/engine/dates'
import type { CardView, Command, LocalDate, Refusal } from '../../domain/types'
import { useNav } from '../../nav'
import { useAskForReminders } from '../../net'
import { dispatch } from '../../store'
import { restWord } from './format'
import { saveTimer } from './local'

const SENTENCES: Partial<Record<Refusal, string>> = {
  tooEarlyInDay: 'It’s a bit early. You can check in later today.',
  alreadyDone: 'That day is already filled in.',
  dayNotOpen: 'That day isn’t open on this card.',
  paused: 'You’re paused. Come back first, then carry on.',
  noBoons: 'You have no boons right now. A full week earns one.',
  coverLimit: 'This card has had all the boons it can take this week.',
  cannotCover: 'A boon can’t cover a day on this card.',
  noRestDays: 'There are no more days off for this card this week.',
  restDaysLeft: 'There’s still a day off left for that. It needs no boon.',
  unknownRun: 'That card isn’t running any more.',
  notPaused: 'You’re not paused.',
  weekStarted: 'That week has started, so its card stays.',
  noOtherCard: 'That’s the only one left for now.',
  needsDetail: 'Add your limit, time or prayer in the card details first.',
  needsSafetyCheck: 'This needs a safety check first, so it can’t be changed here.',
  fastTooLong: 'A fast you write yourself can be 12 hours at most.',
  notAllowed: 'That isn’t something this app can set.',
  invalidInput: 'Something in there doesn’t look right. Have another look.',
}

export const NOT_SAVED = 'That wasn’t saved. Please try again.'

export type Outcome = { ok: true } | { ok: false; reason?: Refusal; message: string }

/** `dispatch`, with a sentence for everything that can go wrong. */
export async function send(command: Command): Promise<Outcome> {
  try {
    const result = await dispatch(command)
    if (result.ok) return { ok: true }
    // For a kept habit, 'alreadyDone' means that it is not due yet (D21).
    const message =
      command.type === 'keptCheck' && result.reason === 'alreadyDone'
        ? 'Nothing to answer yet. We’ll ask again later.'
        : (SENTENCES[result.reason] ?? NOT_SAVED)
    return { ok: false, reason: result.reason, message }
  } catch {
    return { ok: false, message: NOT_SAVED }
  }
}

/** The day before is still empty. */
const missedBefore = (card: CardView, date: LocalDate) =>
  card.pastDays.some((d) => d.date === addDays(date, -1) && !d.can.includes('undo'))

export interface Entry {
  rest?: boolean
  value?: number
  text?: string
  person?: string
}

export function useActions() {
  const { toast } = useNav()
  const askForReminders = useAskForReminders()

  /** Sends a command and says what happened. */
  const run = useCallback(
    async (command: Command, done?: string) => {
      const outcome = await send(command)
      if (!outcome.ok) toast(outcome.message)
      else if (done) toast(done)
      return outcome.ok
    },
    [toast],
  )

  /** Checks in today. */
  const checkIn = useCallback(
    async (card: CardView, date: LocalDate, entry: Entry = {}): Promise<Outcome> => {
      const outcome = await send({ type: 'checkIn', runId: card.runId, date, ...entry })
      if (!outcome.ok) return outcome
      saveTimer(card.runId, undefined)
      const filled = card.pips.filter((pip) => pip === 'done' || pip === 'rest' || pip === 'covered' || pip === 'paused').length + 1
      const done = `${entry.rest ? restWord(card) : 'Done'}. ${filled} of 7.`
      toast(!entry.rest && missedBefore(card, date) ? `Good to have you back. ${done}` : done)
      askForReminders()
      return outcome
    },
    [toast, askForReminders],
  )

  return { run, checkIn }
}
