/** Words that the Cards and Settings screens share. */
import type { Amount, Challenge, Command, DetailKind, Refusal, Suit } from '../../domain/types'
import { dispatch } from '../../store'

export const SUITS: Suit[] = ['body', 'without', 'mind', 'people']

/** The words for the detail a card asks for (D40). */
export const DETAIL_LABELS: Record<DetailKind, string> = { limit: 'Your limit', time: 'Your time', prayer: 'Which prayer' }

/** The kind of detail any amount of this challenge asks for. */
export const detailKind = ({ standard, light }: Challenge) => standard.asks ?? light.asks

export const amountText = ({ text, activeDays }: Amount) =>
  `${text}, ${activeDays === 7 ? 'every day' : `${activeDays} ${activeDays === 1 ? 'day' : 'days'} a week`}`

/** Why a card cannot be taken, hidden or deleted now. */
export function refusalText(reason: Refusal, goodWeeksToAdd = 0): string {
  switch (reason) {
    case 'stackFull':
      return 'You have three cards on the go, and three is the most. Finish one to take another.'
    case 'newestNotSteady':
      return goodWeeksToAdd === 1
        ? 'One more good week with your newest card and you can add another.'
        : `${goodWeeksToAdd || 'A few'} more good weeks with your newest card and you can add another.`
    case 'oneFoodAtATime':
      return 'One food challenge at a time. Finish the one you have first.'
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
