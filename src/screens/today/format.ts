import type { CardView, LocalDate } from '../../domain/types'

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

const WORDS = ['No', 'One', 'Two', 'Three', 'Four']
export const inWords = (n: number) => WORDS[n] ?? String(n)
