/** Dates and the sentences for what the app says no to. */
import { generalAdvice, supportFor, type SupportKind } from '../../domain/safety'
import type { LocalDate, Refusal, TodayView } from '../../domain/types'

function dateParts(date: LocalDate, options: Intl.DateTimeFormatOptions) {
  const [y, m, d] = date.split('-').map(Number)
  const parts = new Intl.DateTimeFormat('en-GB', options).formatToParts(new Date(y!, m! - 1, d))
  return (type: string) => parts.find((p) => p.type === type)?.value
}

/** 'Thursday 28 December' */
export function longDate(date: LocalDate): string {
  const get = dateParts(date, { weekday: 'long', day: 'numeric', month: 'long' })
  return `${get('weekday')} ${get('day')} ${get('month')}`
}

/** 'Thu 28 Dec' */
export function shortDate(date: LocalDate): string {
  const get = dateParts(date, { weekday: 'short', day: 'numeric', month: 'short' })
  return `${get('weekday')} ${get('day')} ${get('month')}`
}

/** When a card taken now starts. */
export function startLine(today: TodayView): string {
  if (today.mode === 'paused') return 'It joins when your next week starts.'
  const date = today.newCardStartsOn
  if (!date || date <= today.date) return 'It starts today.'
  return today.cards.length ? `It joins your next week, on ${longDate(date)}.` : `Your week starts on ${longDate(date)}.`
}

export function moreGoodWeeks(n: number): string {
  return `${n} more good ${n === 1 ? 'week' : 'weeks'} with your newest card and you can add another.`
}

export function refusalSentence(reason: Refusal, goodWeeksToAdd = 4): string {
  switch (reason) {
    case 'unknownChallenge':
      return 'This card isn’t there any more.'
    case 'alreadyRunning':
      return 'This card is running. Finish it first.'
    case 'stackFull':
      return 'Three cards is the most. Finish one, or keep it as a habit, to make room.'
    case 'newestNotSteady':
      return moreGoodWeeks(goodWeeksToAdd)
    case 'oneFoodAtATime':
      return 'Only one food challenge runs at a time.'
    case 'fastAndWorkout':
      return 'The overnight fast never runs alongside a workout.'
    case 'needsSafetyCheck':
      return 'This card is running, and the new words need a safety check first. Finish the card, or write a new one.'
    case 'fastTooLong':
      return 'A fast can be 12 hours at most.'
    case 'notAllowed':
      return 'This one can’t be saved.'
    case 'invalidInput':
      return 'Please fill in every part, then try again.'
    default:
      return 'That didn’t work. Please try again.'
  }
}

export const NOT_SAVED = 'That didn’t save. Please try again.'

export function Support({ country, kind }: { country: string; kind: SupportKind }) {
  const contacts = supportFor(country, kind)
  if (!contacts.length) return <p>{generalAdvice}</p>
  return (
    <ul className="ch-support">
      {contacts.map((c) => (
        <li key={c.name}>
          <b>{c.name}</b>
          {c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}>{c.phone}</a>}
          {c.url && (
            <a href={c.url} target="_blank" rel="noreferrer">
              Open website
            </a>
          )}
        </li>
      ))}
    </ul>
  )
}

/** The refusal of a long fast, or of a weight or calorie goal, gets a kind explanation. */
export function Refused({ reason, country, goodWeeksToAdd }: { reason: Refusal | 'notSaved'; country: string; goodWeeksToAdd?: number }) {
  if (reason === 'notAllowed' || reason === 'fastTooLong') {
    return (
      <div className="ch-box" role="alert">
        <b>{reason === 'notAllowed' ? 'We can’t save this one' : '12 hours is the most'}</b>
        <p>
          {reason === 'notAllowed'
            ? 'We never set a goal for weight, calories or body measurements. You could write about something you’d like to do instead.'
            : 'Longer fasts can be dangerous, so there is no setting for them.'}
        </p>
        <p>If food or your body is on your mind a lot, it can help to talk to someone.</p>
        <Support country={country} kind="eating" />
      </div>
    )
  }
  return <p role="alert">{reason === 'notSaved' ? NOT_SAVED : refusalSentence(reason, goodWeeksToAdd)}</p>
}
