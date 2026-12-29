/* Pieces both sheets and the two small components use. */
import { useRef, useState } from 'react'
import { dialable } from '../../domain/engine/people'
import type { Command, LocalDate, Outing, Person, Refusal } from '../../domain/types'
import { dispatch } from '../../store'
import { Button } from '../../ui'
import { dateText, t, type Text } from '../../i18n'
import './people.css'

/** 'Saturday 9 January', with the year when it is not this one. */
export const dayText = (date: LocalDate, today: LocalDate) =>
  dateText(date, { weekday: 'long', day: 'numeric', month: 'long', ...(date.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) })

export const whenText = (outing: Outing, today: LocalDate) =>
  outing.time ? t('{day} at {time}', { day: dayText(outing.date, today), time: outing.time }) : dayText(outing.date, today)

/** Call and Text links, or nothing without a number that can be dialled. */
export function CallText({ person }: { person: Person }) {
  const number = dialable(person.phone)
  if (!number) return null
  return (
    <>
      <a className="ui-button ui-button--outline pp-link" href={`tel:${number}`} aria-label={t('Call {name}', { name: person.name })}>
        {t('Call')}
      </a>
      <a className="ui-button ui-button--outline pp-link" href={`sms:${number}`} aria-label={t('Text {name}', { name: person.name })}>
        {t('Text|send')}
      </a>
    </>
  )
}

/** Saves through the engine. Every way it can go wrong ends up in `error`. */
export function useSave(sentences: Partial<Record<Refusal, Text>>) {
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
      setError(t(sentences[result.reason] ?? 'That could not be saved. It may have been removed already.'))
    } catch {
      setError(t('That could not be saved. Your phone’s storage may be full or blocked.'))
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
        {t('Delete')}
      </Button>
    )
  return (
    <div role="group" aria-label={t('Delete {what}?', { what })}>
      <p>{t('Delete {what}?', { what })} {t('This can’t be undone.')}</p>
      <div className="ui-actions">
        <Button variant="outline" onClick={onDelete}>
          {t('Yes, delete')}
        </Button>
        <Button variant="outline" onClick={() => setAsking(false)} autoFocus>
          {t('Keep')}
        </Button>
      </div>
    </div>
  )
}
