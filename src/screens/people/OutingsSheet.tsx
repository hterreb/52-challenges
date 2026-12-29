import { useState } from 'react'
import { localDate } from '../../domain/engine/dates'
import { splitOutings } from '../../domain/engine/people'
import type { AppState, Outing } from '../../domain/types'
import { useNav } from '../../nav'
import { now, useAppState, useNow } from '../../store'
import { Button, Field, Sheet } from '../../ui'
import { addToCalendar } from './calendar'
import { DeleteButton, ErrorText, useSave, whenText } from './shared'
import { t } from '../../i18n'

/** `edit` is 'new' or an outing's ID: the form, on top of the list. */
export function OutingsSheet({ edit }: { edit?: string }) {
  const { close } = useNav()
  const state = useAppState()
  const outing = state?.outings.find((o) => o.id === edit)
  return (
    <Sheet title={edit === 'new' ? t('Plan an outing') : edit ? t('Edit outing') : t('Outings')} onClose={close}>
      {state && (edit ? (edit === 'new' || outing) && <OutingForm outing={outing} state={state} /> : <List outings={state.outings} />)}
    </Sheet>
  )
}

function List({ outings }: { outings: Outing[] }) {
  const { open } = useNav()
  const today = localDate(useNow())
  const [message, setMessage] = useState('')
  const { coming, past } = splitOutings(outings, today)

  const group = (title: string, list: Outing[], upcoming: boolean) =>
    list.length > 0 && (
      <section className="ui-stackv" aria-label={title}>
        <h3>{title}</h3>
        <ul className="pp-list">
          {list.map((o) => (
            <li key={o.id} className="pp-item">
              <b>{o.what}</b>
              <span>{whenText(o, today)}</span>
              {o.withWhom && <span className="ui-quiet">{t('With {person}', { person: o.withWhom })}</span>}
              <div className="ui-actions">
                {upcoming && (
                  <Button variant="outline" aria-label={t('Add to calendar, {what}', { what: o.what })} onClick={async () => setMessage(await addToCalendar(o, now()))}>
                    {t('Add to calendar')}
                  </Button>
                )}
                <Button variant="outline" aria-label={t('Edit {name}', { name: o.what })} onClick={() => open('outings', o.id)}>
                  {t('Edit')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    )

  return (
    <>
      {!coming.length && !past.length && <p>{t('Nothing planned yet. Pick something you’d like to do, and a day for it.')}</p>}
      {/* The app's toast would sit behind this full-screen sheet, so the news is told here. */}
      <p role="status">{message}</p>
      {group(t('Coming up'), coming, true)}
      {group(t('Past'), past, false)}
      <div className="ui-grow" />
      <Button onClick={() => open('outings', 'new')}>{t('Plan an outing')}</Button>
    </>
  )
}

function OutingForm({ outing, state }: { outing?: Outing; state: AppState }) {
  const { close } = useNav()
  const [what, setWhat] = useState(outing?.what ?? '')
  const [date, setDate] = useState(() => outing?.date ?? localDate(now()))
  const [time, setTime] = useState(outing?.time ?? '')
  const [withWhom, setWithWhom] = useState(outing?.withWhom ?? '')
  const { error, save } = useSave({ invalidInput: 'Say what you’d like to do first.', invalidDates: 'Choose a date.' })
  return (
    <form
      className="pp-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        save({ type: 'saveOuting', id: outing?.id, outing: { what, date, time: time || undefined, withWhom: withWhom.trim() || undefined } }, close)
      }}
    >
      <Field label={t('What')} value={what} onChange={(e) => setWhat(e.target.value)} autoComplete="off" />
      <Field label={t('Date')} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <Field label={t('Time (optional)')} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      <Field label={t('With whom (optional)')} value={withWhom} onChange={(e) => setWithWhom(e.target.value)} list="pp-people" autoComplete="off" />
      <datalist id="pp-people">
        {state.people.map((p) => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>
      <ErrorText>{error}</ErrorText>
      <Button type="submit">{t('Save')}</Button>
      {outing && <DeleteButton what={outing.what} onDelete={() => save({ type: 'deleteOuting', id: outing.id }, close)} />}
    </form>
  )
}
