/* Pieces both sheets and the two small components use. */
import { useRef, useState } from 'react'
import { dialable } from '../../domain/engine/people'
import type { Command, LocalDate, Outing, Person, Refusal } from '../../domain/types'
import { dispatch } from '../../store'
import { Button } from '../../ui'
import './people.css'

/** 'Saturday 9 January', with the year when it is not this one. */
export function dayText(date: LocalDate, today: LocalDate): string {
  const [y, m, d] = date.split('-').map(Number)
  const year = date.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric'
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year })
    .format(new Date(y!, m! - 1, d))
    .replace(',', '')
}

export const whenText = (outing: Outing, today: LocalDate) =>
  `${dayText(outing.date, today)}${outing.time ? ` at ${outing.time}` : ''}`

/** Call and Text links, or nothing without a number that can be dialled. */
export function CallText({ person }: { person: Person }) {
  const number = dialable(person.phone)
  if (!number) return null
  return (
    <>
      <a className="ui-button ui-button--outline pp-link" href={`tel:${number}`} aria-label={`Call ${person.name}`}>
        Call
      </a>
      <a className="ui-button ui-button--outline pp-link" href={`sms:${number}`} aria-label={`Text ${person.name}`}>
        Text
      </a>
    </>
  )
}

/** Saves through the engine. Every way it can go wrong ends up in `error`. */
export function useSave(sentences: Partial<Record<Refusal, string>>) {
  const [error, setError] = useState('')
  // A double tap must not save twice.
  const busy = useRef(false)
  const save = async (command: Command, done: () => void) => {
    if (busy.current) return
    busy.current = true
    setError('')
    try {
      const result = await dispatch(command)
      if (result.ok) return done()
      setError(sentences[result.reason] ?? 'That could not be saved. It may have been removed already.')
    } catch {
      setError('That could not be saved. Your phone’s storage may be full or blocked.')
    }
    busy.current = false
  }
  return { error, setError, save }
}

export function ErrorText({ children }: { children: string }) {
  return children ? (
    <p className="pp-error" role="alert">
      {children}
    </p>
  ) : null
}

/** Delete asks once more, because there is no undo. */
export function DeleteButton({ what, onDelete }: { what: string; onDelete(): void }) {
  const [asking, setAsking] = useState(false)
  if (!asking)
    return (
      <Button variant="quiet" onClick={() => setAsking(true)}>
        Delete
      </Button>
    )
  return (
    <div role="group" aria-label={`Delete ${what}?`}>
      <p>Delete {what}? This can’t be undone.</p>
      <div className="ui-actions">
        <Button variant="outline" onClick={onDelete}>
          Yes, delete
        </Button>
        <Button variant="outline" onClick={() => setAsking(false)} autoFocus>
          Keep
        </Button>
      </div>
    </div>
  )
}
