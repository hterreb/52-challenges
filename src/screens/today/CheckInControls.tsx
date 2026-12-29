import { useState } from 'react'
import type { CardView, LocalDate } from '../../domain/types'
import { useNav } from '../../nav'
import { useAppState } from '../../store'
import { Button, ChipGroup, Field, NumberStepper, TextArea } from '../../ui'
import { SECOND_RELEASE } from '../../config'
import { PersonSuggestion } from '../people'
import { useActions, type Entry } from './actions'
import { Timer } from './Timer'
import { t, tr } from '../../i18n'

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
  const [person, setPerson] = useState('')
  const [notReached, setNotReached] = useState(false)
  const counted = checkType === 'atLeast' || checkType === 'atMost'
  const names = [...new Set(useAppState()?.people.map((p) => p.name))].sort().map((name) => ({ value: name, label: name }))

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
        {names.length > 0 && <ChipGroup legend={t('Your people')} hideLegend options={names} value={person} onChange={setPerson} />}
        <Field label={t('Who was it? (you can leave this empty)')} value={person} onChange={(e) => setPerson(e.target.value)} />
        {button({ person: person.trim() || undefined })}
        {/* Under the button, so that checking in stays one tap. */}
        {SECOND_RELEASE && <PersonSuggestion challengeId={card.challenge.id} onPick={setPerson} />}
      </div>
    )
  }

  return <div className="ui-stackv">{button({})}</div>
}
