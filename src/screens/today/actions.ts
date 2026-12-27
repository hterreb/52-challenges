import { useCallback } from 'react'
import type { CardView, Command, LocalDate, Refusal } from '../../domain/types'
import { useNav } from '../../nav'
import { useAskForReminders } from '../../net'
import { dispatch } from '../../store'
import { saveTimer } from './local'

const SENTENCES: Partial<Record<Refusal, string>> = {
  tooEarlyInDay: 'It’s a bit early. You can check in later today.',
  tooLateForYesterday: 'Yesterday closed at noon. Today is still yours.',
  alreadyDone: 'That day is already filled in.',
  dayNotOpen: 'That day isn’t open on this card.',
  paused: 'You’re paused. Come back first, then carry on.',
  noBoons: 'You have no boons right now. A full week earns one.',
  coverLimit: 'This card has had all the boons it can take this week.',
  cannotCover: 'A boon can’t cover a day on this card.',
  nothingMissed: 'Nothing needs covering here.',
  unknownRun: 'That card isn’t running any more.',
  reviewFirst: 'Look at your week first, then try again.',
  notPaused: 'You’re not paused.',
  needsSafetyCheck: 'This needs a safety check first, so it can’t be changed here.',
  fastTooLong: 'A fast can be 12 hours at most.',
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

export interface Entry {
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

  /** `welcome`: the day before was missed. */
  const checkIn = useCallback(
    async (card: CardView, date: LocalDate, entry: Entry = {}, welcome = card.yesterday !== undefined): Promise<Outcome> => {
      const outcome = await send({ type: 'checkIn', runId: card.runId, date, ...entry })
      if (!outcome.ok) return outcome
      saveTimer(card.runId, undefined)
      const done = `Done. ${card.count + 1} of ${card.needed}.`
      toast(welcome ? `Good to have you back. ${done}` : done)
      askForReminders()
      return outcome
    },
    [toast, askForReminders],
  )

  return { run, checkIn }
}
