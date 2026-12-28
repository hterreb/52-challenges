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

/** When a card chosen now starts. While another card runs, that depends on the review. */
export function startLine({ newCardStartsOn, next }: TodayView): string {
  const date = longDate(newCardStartsOn)
  return !next || next.what === 'starts' || next.what === 'nothing'
    ? `It starts on ${date}.`
    : `It’s planned for ${date}. If it can’t start then, it moves to a later week.`
}

export function moreGoodWeeks(n: number): string {
  return `${n} more good ${n === 1 ? 'week' : 'weeks'} with your newest card and you can add another.`
}

export function refusalSentence(reason: Refusal): string {
  switch (reason) {
    case 'unknownChallenge':
      return 'This card isn’t there any more.'
    case 'alreadyRunning':
      return 'This card is running. Finish it first.'
    case 'weekStarted':
      return 'That week has started, so its card stays.'
    case 'noOtherCard':
      return 'That’s the only one left for now.'
    case 'fastAndWorkout':
      return 'The overnight fast never runs alongside a workout.'
    case 'needsSafetyCheck':
      return 'This card is running, and the new words need a safety check first. Finish the card, or write a new one.'
    case 'tooManyWorkoutDays':
      return 'A workout card has four active days at most.'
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
export function Refused({ reason, country }: { reason: Refusal | 'notSaved'; country: string }) {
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
  return <p role="alert">{reason === 'notSaved' ? NOT_SAVED : refusalSentence(reason)}</p>
}
