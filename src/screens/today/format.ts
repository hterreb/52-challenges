import type { CardView, LocalDate, MakesRoom } from '../../domain/types'

function parts(date: LocalDate, options: Intl.DateTimeFormatOptions) {
  const [y, m, d] = date.split('-').map(Number)
  const list = new Intl.DateTimeFormat('en-GB', options).formatToParts(new Date(y!, m! - 1, d))
  return (type: Intl.DateTimeFormatPartTypes) => list.find((p) => p.type === type)?.value
}

/** 'Thursday' */
export const weekday = (date: LocalDate) => parts(date, { weekday: 'long' })('weekday')!

/** 'Saturday 9 January' */
export function longDate(date: LocalDate) {
  const get = parts(date, { weekday: 'long', day: 'numeric', month: 'long' })
  return `${get('weekday')} ${get('day')} ${get('month')}`
}

/** What a day without the challenge is called on this card (D50). */
export const restWord = (card: CardView) => (card.challenge.workout ? 'Rest day' : 'Day off')

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']
export const inWords = (n: number) => WORDS[n] ?? String(n)

const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1)

/** What is left of the week’s rest days or days off. Nothing to say for a card that runs every day. */
export function restWords(card: CardView): string | undefined {
  const all = 7 - card.needed
  if (!all) return undefined
  const left = card.restLeft
  const [one, many] = card.challenge.workout ? ['rest day', 'rest days'] : ['day off', 'days off']
  if (card.restProposed) return `Today is a good ${one}. ${inWords(left)} ${left === 1 ? one : many} left.`
  if (!left) return `No ${many} left this week.`
  const used = all - left
  if (card.challenge.workout && used > 0) return `${capital(inWords(used).toLowerCase())} ${used === 1 ? one : many} used, ${inWords(left).toLowerCase()} left.`
  return `${inWords(left)} ${left === 1 ? one : many} left.`
}

/** 'Read is saved for later', or 'Read waits until Monday 18 January' */
export const whereTo = ({ challenge, to }: MakesRoom) =>
  `${challenge.title} ${to === 'saved' ? 'is saved for later' : `waits until ${longDate(to)}`}`
