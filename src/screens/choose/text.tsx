/** Dates, the sentences for what the app says no to, and the steps of a sheet. */
import { useCallback, type ReactNode } from 'react'
import { generalAdvice, supportFor, type SupportKind } from '../../domain/safety'
import type { LocalDate, Refusal } from '../../domain/types'
import { addDays } from '../../domain/engine/dates'

function dateParts(date: LocalDate, options: Intl.DateTimeFormatOptions) {
  const [y, m, d] = date.split('-').map(Number)
  const parts = new Intl.DateTimeFormat('en-GB', options).formatToParts(new Date(y!, m! - 1, d))
  return (type: string) => parts.find((p) => p.type === type)?.value
}

/** '11 January' */
export function shortDate(date: LocalDate): string {
  const get = dateParts(date, { day: 'numeric', month: 'long' })
  return `${get('day')} ${get('month')}`
}

/** A week as '5–11 April' or '29 March – 4 April'. `last` is the Monday of the last week, if there are several. */
export function weekRange(monday: LocalDate, last = monday): string {
  const to = addDays(last, 6)
  return monday.slice(0, 7) === to.slice(0, 7) ? `${Number(monday.slice(8))}–${shortDate(to)}` : `${shortDate(monday)} – ${shortDate(to)}`
}

/** 'Thursday 28 December' */
export function longDate(date: LocalDate): string {
  const get = dateParts(date, { weekday: 'long', day: 'numeric', month: 'long' })
  return `${get('weekday')} ${get('day')} ${get('month')}`
}

export function refusalSentence(reason: Refusal): string {
  switch (reason) {
    case 'unknownChallenge':
      return 'This card isn’t there any more.'
    case 'alreadyRunning':
      return 'This card is running. Finish it first.'
    case 'noBoons':
      return 'You have no boons right now. A full week earns one.'
    case 'weekStarted':
      return 'That week has started, so its card stays.'
    case 'oneFoodCard':
      return 'Only one food card runs at a time.'
    case 'noOtherCard':
      return 'That’s the only one left for now.'
    case 'fastAndWorkout':
      return 'The overnight fast never runs alongside a workout.'
    case 'needsSafetyCheck':
      return 'This card is running, and the new words need a safety check first. Finish the card, or write a new one.'
    case 'tooManyWorkoutDays':
      return 'A workout card has four active days at most.'
    case 'fastTooLong':
      return 'A fast you write yourself can be 12 hours at most.'
    case 'notAllowed':
      return 'This one can’t be saved.'
    case 'invalidInput':
      return 'Please fill in every part, then try again.'
    default:
      return 'That didn’t work. Please try again.'
  }
}

/** A new step of a sheet is read out, and seen, from its top. */
export function Step({ children }: { children: ReactNode }) {
  const focus = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    // Focus alone would scroll a long step and leave the title and Close above the screen.
    el.focus({ preventScroll: true })
    const sheet = el.closest('dialog')
    if (sheet) sheet.scrollTop = 0
  }, [])
  return (
    <div className="ch-step" ref={focus} tabIndex={-1}>
      {children}
    </div>
  )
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
        <b>{reason === 'notAllowed' ? 'We can’t save this one' : '12 hours is the most for a fast of your own'}</b>
        <p>
          {reason === 'notAllowed'
            ? 'We never set a goal for weight, calories or body measurements. You could write about something you’d like to do instead.'
            : 'Longer fasts can be dangerous, so you can’t set one yourself.'}
        </p>
        <p>If food or your body is on your mind a lot, it can help to talk to someone.</p>
        <Support country={country} kind="eating" />
      </div>
    )
  }
  return <p role="alert">{reason === 'notSaved' ? NOT_SAVED : refusalSentence(reason)}</p>
}
