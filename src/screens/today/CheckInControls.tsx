import { useState, type ReactNode } from 'react'
import type { CardView, LocalDate } from '../../domain/types'
import { useNav } from '../../nav'
import { TIPS } from '../../domain/library/tips'
import { Button, Field, NumberStepper, TextArea } from '../../ui'
import { useActions, type Entry } from './actions'
import { DayFields } from './OutingSheet'
import { Timer } from './Timer'
import { t, tr } from '../../i18n'

/** Opens the phone or the messages app, where the person chooses someone. The app asks for no name and no number (D91). */
function CallText() {
  return (
    <div className="td-row">
      <a className="ui-button ui-button--outline" href="tel:">
        {t('Call')}
      </a>
      <a className="ui-button ui-button--outline" href="sms:">
        {t('Text|send')}
      </a>
    </div>
  )
}

/** Today’s step of “Plan an outing” (D91). What and when are the note of their day, and the last step hands them to the calendar. */
function OutingStep({ card, button }: { card: CardView; button: (entry: Entry) => ReactNode }) {
  const { open } = useNav()
  const { step } = card.outing!
  const [what, setWhat] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  return (
    <div className="ui-stackv">
      <p className="td-say">{tr(TIPS[card.challenge.id]!.steps![step]!)}</p>
      {step === 0 && <Field label={t('What')} value={what} onChange={(e) => setWhat(e.target.value)} autoComplete="off" />}
      {step === 1 && <DayFields date={date} time={time} onDate={setDate} onTime={setTime} />}
      {step === 3 && <CallText />}
      {step === 6 && (
        <Button variant="outline" onClick={() => open('outing', card.runId)}>
          {t('Add to calendar')}
        </Button>
      )}
      {button({ text: what.trim() || (date && `${date} ${time}`.trim()) || undefined })}
    </div>
  )
}

/** The way to check in that fits the card: one of the six types. */
/** `short`: in a stack, a field takes as little height as it can. */
export function CheckInControls({ card, date, short }: { card: CardView; date: LocalDate; short?: boolean }) {
  const { toast } = useNav()
  const { checkIn } = useActions()
  const { checkType } = card.challenge
  const { target, unit, text: goal } = card.amount
  const [value, setValue] = useState(target ?? 0)
  // A number counts only if the person gave one (D35).
  const [given, setGiven] = useState(false)
  const [text, setText] = useState('')
  const [notReached, setNotReached] = useState(false)
  const counted = checkType === 'atLeast' || checkType === 'atMost'

  const done = async (day: LocalDate, entry: Entry) => {
    const outcome = await checkIn(card, day, entry)
    if (outcome.ok) return
    // A number that misses the goal is not a check-in, and that is fine.
    if (counted && entry.value !== undefined && outcome.reason === 'invalidInput') setNotReached(true)
    else toast(outcome.message)
  }
  const button = (entry: Entry) => <Button onClick={() => done(date, entry)}>{t('Done for today')}</Button>

  // Some amounts name no number. Then there is nothing to ask.
  if (target !== undefined && checkType === 'timer') return <Timer card={card} today={date} onDone={done} />

  if (target !== undefined && counted) {
    return (
      <div className="ui-stackv">
        <NumberStepper
          label={checkType === 'atLeast' ? t('How many today?') : t('How much today?')}
          unit={unit && tr(unit)}
          value={value}
          step={unit === 'minutes' && target >= 10 ? 5 : 1}
          onChange={(n) => {
            setValue(n)
            setGiven(true)
            setNotReached(false)
          }}
        />
        <p role="status" className="td-say">
          {notReached && t('Thanks for telling it like it is. The goal is {goal}, so today isn’t filled in.', { goal: tr(goal) })}
        </p>
        {button(given ? { value } : {})}
      </div>
    )
  }

  if (checkType === 'write') {
    return (
      <div className="ui-stackv">
        <TextArea label={t('Write it here')} hint={short ? undefined : t('You can leave this empty.')} rows={short ? 1 : 2} value={text} onChange={(e) => setText(e.target.value)} />
        {button({ text: text.trim() || undefined })}
      </div>
    )
  }

  if (checkType === 'person') {
    return (
      <div className="ui-stackv">
        <CallText />
        {button({})}
      </div>
    )
  }

  if (card.outing) return <OutingStep card={card} button={button} />

  return <div className="ui-stackv">{button({})}</div>
}
