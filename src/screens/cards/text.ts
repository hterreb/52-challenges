/** Words that the Cards and Settings screens share. */
import type { Amount, Challenge, Command, DetailKind, Refusal, Suit } from '../../domain/types'
import { dispatch } from '../../store'

export const SUITS: Suit[] = ['body', 'without', 'mind', 'people']

/** The words for the detail a card asks for (D40). */
export const DETAIL_LABELS: Record<DetailKind, string> = { limit: 'Your limit', time: 'Your bedtime', prayer: 'Which prayer' }

/** The kind of detail any amount of this challenge asks for. */
export const detailKind = ({ standard, light }: Challenge) => standard.asks ?? light.asks

const COUNT_WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six']

/** The amount and its days. “Two this week” and “Four evenings” say the days themselves. */
export function amountText({ text, activeDays }: Amount) {
  if (activeDays === 7) return `${text}, every day`
  if (text.includes('this week') || text.toLowerCase().startsWith(`${COUNT_WORDS[activeDays]} `)) return text
  return `${text}, ${activeDays} ${activeDays === 1 ? 'day' : 'days'} a week`
}

/** Why a card cannot be taken, hidden or deleted now. */
export function refusalText(reason: Refusal): string {
  switch (reason) {
    case 'fastAndWorkout':
      return 'The overnight fast and a workout don’t run together. Finish one first.'
    case 'alreadyRunning':
      return 'This card is in your stack now. Finish it first.'
    case 'notAllowed':
      return 'You’ve hidden this card. Unhide it to take it.'
    case 'notSetUp':
      return 'Finish setting up first.'
    case 'unknownChallenge':
      return 'This card isn’t here any more.'
    case 'invalidInput':
      return 'That doesn’t look right. Please check it and try again.'
    default:
      return 'That can’t be done right now.'
  }
}

export const NOT_SAVED = 'That wasn’t saved. Please try again.'

/** A sentence to show if nothing was saved, or undefined if all is well. */
export async function send(command: Command): Promise<string | undefined> {
  try {
    const result = await dispatch(command)
    return result.ok ? undefined : refusalText(result.reason)
  } catch {
    return NOT_SAVED
  }
}
