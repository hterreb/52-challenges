import { outingDay } from '../../domain/engine/outing'
import type { CardView, LocalDate, MakesRoom } from '../../domain/types'
import { dateText, t, tn, tr, type Text } from '../../i18n'

/** 'Thursday' */
export const weekday = (date: LocalDate) => dateText(date, { weekday: 'long' })

/** 'Saturday 9 January' */
export const longDate = (date: LocalDate) => dateText(date, { weekday: 'long', day: 'numeric', month: 'long' })

/** A note as it was written. The day of an outing is put into words. */
export function noteText(note: string): string {
  const day = outingDay(note)
  if (!day) return note
  return day.time ? t('{day} at {time}', { day: longDate(day.date), time: day.time }) : longDate(day.date)
}

/** What a day without the challenge is called on this card (D50). */
export const restWord = (card: CardView) => (card.challenge.workout ? t('Rest day') : t('Day off'))

const WORDS: Text[] = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']
export const inWords = (n: number) => (WORDS[n] ? t(WORDS[n]) : String(n))

/** What is left of the week’s rest days or days off. Nothing to say for a card that runs every day. */
export function restWords(card: CardView): string | undefined {
  const all = 7 - card.needed
  if (!all) return undefined
  const left = card.restLeft
  const { workout } = card.challenge
  // `n` in words for the start of a sentence, `d` as a digit for the languages that need it elsewhere.
  const say = (one: Text, many: Text) => t(left === 1 ? one : many, { n: inWords(left), low: inWords(left).toLowerCase(), d: left })
  if (card.restProposed) {
    return workout
      ? say('Today is a good rest day. One left.', 'Today is a good rest day. {n} left.')
      : say('Today is a good day off. One left.', 'Today is a good day off. {n} left.')
  }
  if (!left) return workout ? t('No rest days left this week.') : t('No days off left this week.')
  const used = all - left
  if (workout && used > 0) {
    return `${tn(used, 'One rest day used', '{n} rest days used', { n: inWords(used) })}, ${t('{low} left.', { low: inWords(left).toLowerCase(), d: left })}`
  }
  return workout ? say('One rest day left.', '{n} rest days left.') : say('One day off left.', '{n} days off left.')
}

/** 'Read is saved for later', or 'Read waits until Monday 18 January' */
export const whereTo = ({ challenge, to }: MakesRoom) =>
  to === 'saved'
    ? t('{title} is saved for later', { title: tr(challenge.title) })
    : t('{title} waits until {date}', { title: tr(challenge.title), date: longDate(to) })
