import { useState } from 'react'
import type { OutingPlan } from '../../domain/types'
import { useNav } from '../../nav'
import { now, useToday } from '../../store'
import { Button, Field, Sheet } from '../../ui'
import { addToCalendar, googleLink } from './calendar'
import { t } from '../../i18n'
import './today.css'

/** The two fields for a day, in “Plan an outing” and here. */
export function DayFields({ date, time, onDate, onTime }: { date: string; time: string; onDate(date: string): void; onTime(time: string): void }) {
  return (
    <div className="td-dates">
      <Field label={t('Date')} type="date" value={date} onChange={(e) => onDate(e.target.value)} />
      <Field label={t('Time (optional)')} type="time" value={time} onChange={(e) => onTime(e.target.value)} />
    </div>
  )
}

/** Hands the outing over to the calendar of the phone (D91). Nothing typed here is kept. */
export function OutingSheet({ runId }: { runId: string }) {
  const { close } = useNav()
  const plan = useToday()?.cards.find((c) => c.runId === runId)?.outing
  return (
    <Sheet title={t('Add to calendar')} onClose={close}>
      {plan && <Form runId={runId} plan={plan} />}
    </Sheet>
  )
}

function Form({ runId, plan }: { runId: string; plan: OutingPlan }) {
  const [what, setWhat] = useState(plan.what ?? '')
  const [date, setDate] = useState<string>(plan.date ?? '')
  const [time, setTime] = useState<string>(plan.time ?? '')
  const [message, setMessage] = useState('')
  const ready = !!what.trim() && !!date
  const add = async () => setMessage(await addToCalendar({ id: `${runId}:${date}`, what: what.trim(), date, time: time || undefined }, now()))
  return (
    <>
      <Field label={t('What')} value={what} onChange={(e) => setWhat(e.target.value)} autoComplete="off" />
      <DayFields date={date} time={time} onDate={setDate} onTime={setTime} />
      {/* The app's toast would sit behind this full-screen sheet, so the news is told here. */}
      <p role="status">{message}</p>
      <div className="ui-grow" />
      <Button disabled={!ready} onClick={() => void add()}>
        {t('Add to calendar')}
      </Button>
      {ready && (
        <>
          <a className="ui-button ui-button--outline" href={googleLink({ what: what.trim(), date, time: time || undefined })} target="_blank" rel="noopener noreferrer">
            {t('Open in Google Calendar')}
          </a>
          <p className="ui-hint">{t('This link sends what, date and time to Google.')}</p>
        </>
      )}
    </>
  )
}
