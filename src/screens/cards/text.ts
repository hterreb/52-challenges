/** Words that the Cards and Settings screens share. */
import type { Difficulty } from '../../domain/library/difficulty'
import type { Challenge, Command, DetailKind, Refusal, Suit } from '../../domain/types'
import { dispatch } from '../../store'
import { t, type Text } from '../../i18n'

export { amountText } from '../../domain/engine/views'

export const SUITS: Suit[] = ['body', 'without', 'mind', 'people']

export const DIFFICULTY: Record<Difficulty, Text> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }

/** The words for the detail a card asks for (D40). */
export const DETAIL_LABELS: Record<DetailKind, Text> = { limit: 'Your limit', time: 'Your bedtime', prayer: 'Which prayer' }

/** A limit to start from (D71). */
export const LIMIT_HINT: Text = 'Easy: €20 or $20 a day. Hard: 10. Extreme: 0.'

/** The kind of detail any amount of this challenge asks for. */
export const detailKind = ({ standard, light }: Challenge) => standard.asks ?? light.asks

/** Why a card cannot be taken, hidden or deleted now. */
export function refusalText(reason: Refusal): string {
  switch (reason) {
    case 'fastAndWorkout':
      return t('The overnight fast and a workout don’t run together. Finish one first.')
    case 'alreadyRunning':
      return t('This card is in your stack now. Finish it first.')
    case 'notAllowed':
      return t('You’ve hidden this card. Unhide it to take it.')
    case 'notSetUp':
      return t('Finish setting up first.')
    case 'unknownChallenge':
      return t('This card isn’t here any more.')
    case 'invalidInput':
      return t('That doesn’t look right. Please check it and try again.')
    default:
      return t('That can’t be done right now.')
  }
}

export const NOT_SAVED: Text = 'That wasn’t saved. Please try again.'

/** A sentence to show if nothing was saved, or undefined if all is well. */
export async function send(command: Command): Promise<string | undefined> {
  try {
    const result = await dispatch(command)
    return result.ok ? undefined : refusalText(result.reason)
  } catch {
    return t(NOT_SAVED)
  }
}
