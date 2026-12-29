/** Write your own, or change one. The engine screens the words when it is saved (D8). */
import { useState, type FormEvent } from 'react'
import type { Amount, CheckType, Command, DayCount, OwnChallenge, Refusal, Suit } from '../../domain/types'
import { screenOwn } from '../../domain/safety'
import { useNav } from '../../nav'
import { dispatch } from '../../store'
import { Button, ChoiceGroup, ChoiceRow, Field, NumberStepper, ScalePicker, SUIT_NAMES, SuitIcon } from '../../ui'
import { CuePicker, emptyCue, type CueDraft } from './CuePicker'
import { Refused } from './text'
import { t, tr, type Text } from '../../i18n'

const CHECK_TYPES: { value: CheckType; label: Text; hint: Text }[] = [
  { value: 'tap', label: 'One tap', hint: 'Just say it’s done' },
  { value: 'atLeast', label: 'Reach a number', hint: 'Such as 10 pages' },
  { value: 'atMost', label: 'Stay under a number', hint: 'Such as 30 minutes on your phone' },
  { value: 'timer', label: 'Use a timer', hint: 'For a number of minutes' },
  { value: 'write', label: 'Write something', hint: 'A few words each day' },
  { value: 'person', label: 'Call or text someone', hint: 'With links to your phone and messages' },
]

interface Props {
  country: string
  old?: OwnChallenge
  /** Where the form was opened from, if that was not a sheet of its own. */
  onBack?: () => void
  /** Gets the ID of the card and, for a new one, the cue chosen here. */
  onSaved: (id: string, cue: CueDraft) => void
}

export function OwnForm({ country, old, onBack, onSaved }: Props) {
  const { close, toast } = useNav()
  const [title, setTitle] = useState(old?.title ?? '')
  const [suit, setSuit] = useState<Suit>(old?.suit ?? 'body')
  const [days, setDays] = useState<DayCount>(old?.standard.activeDays ?? 7)
  const [checkType, setCheckType] = useState<CheckType>(old?.checkType ?? 'tap')
  const [standard, setStandard] = useState(old?.standard.target === undefined ? (old?.standard.text ?? '') : '')
  const [light, setLight] = useState(old?.light.target === undefined ? (old?.light.text ?? '') : '')
  const [target, setTarget] = useState(old?.standard.target ?? 20)
  const [lightTarget, setLightTarget] = useState(old?.light.target ?? 10)
  const [unit, setUnit] = useState(old?.standard.unit ?? '')
  const [cue, setCue] = useState(emptyCue)
  const [problem, setProblem] = useState<Refusal | 'notSaved'>()
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)

  const counted = checkType === 'atLeast' || checkType === 'atMost' || checkType === 'timer'
  const unitWord = checkType === 'timer' ? 'minutes' : unit.trim()
  const amount = (words: string, n: number, activeDays = days): Amount =>
    counted
      ? { text: unitWord ? `${n} ${unitWord}` : `${n}`, activeDays, target: n, ...(unitWord && { unit: unitWord }) }
      : { text: words.trim(), activeDays }
  // A workout card has four active days at most (D30). The words decide whether it is one.
  const workout =
    old?.workout === true ||
    screenOwn({ name: title, title, standard: amount(standard, target), light: amount(light, lightTarget) }).safety === 'workout'
  const activeDays = (workout ? Math.min(days, 4) : days) as DayCount
  const complete = title.trim() !== '' && (counted ? unitWord !== '' : standard.trim() !== '' && light.trim() !== '')

  const send = async (command: Command, done: (id: string) => void) => {
    setBusy(true)
    setProblem(undefined)
    try {
      const result = await dispatch(command)
      if (result.ok) done(result.changes.find((c) => c.table === 'own')!.record.id)
      else setProblem(result.reason)
    } catch {
      setProblem('notSaved')
    } finally {
      setBusy(false)
    }
  }

  const save = (event: FormEvent) => {
    event.preventDefault()
    void send(
      {
        type: 'saveOwn',
        ...(old && { id: old.id }),
        challenge: {
          suit,
          name: title.trim(),
          title: title.trim(),
          standard: amount(standard, target, activeDays),
          light: amount(light, lightTarget, activeDays),
          checkType,
          // The engine adds topics and the safety check from the words.
          topics: [],
          food: false,
          workout: false,
          // “Go without” is checked in once the day is mostly over.
          evening: suit === 'without',
          boonCover: true,
        },
      },
      (id) => onSaved(id, suit === 'without' ? emptyCue : cue),
    )
  }

  const remove = () =>
    send({ type: 'deleteOwn', id: old!.id }, () => {
      toast(t('Card deleted.'))
      close()
    })

  return (
    <form className="ch-step" onSubmit={save}>
      <Field label={t('What will you do, or go without?')} value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
      <fieldset className="ui-group">
        <legend className="ui-legend">{t('Suit')}</legend>
        <div className="ch-suits">
          {(Object.keys(SUIT_NAMES) as Suit[]).map((s) => (
            <label key={s} className={`ui-chip ui-suit-${s}`}>
              <input type="radio" name="suit" checked={suit === s} onChange={() => setSuit(s)} />
              <span>
                <SuitIcon suit={s} />
                {s === 'people' ? t('People|suit') : t(SUIT_NAMES[s])}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <ScalePicker legend={t('Active days a week')} max={workout ? 4 : 7} value={activeDays} onChange={(n) => setDays(n as DayCount)} />
      <p className="ui-quiet">{t('The other days are days off. Workouts: four at most.')}</p>
      {counted ? (
        <>
          {checkType !== 'timer' && (
            <Field label={t('What are you counting?')} hint={t('Such as pages, glasses or minutes')} value={unit} maxLength={20} onChange={(e) => setUnit(e.target.value)} />
          )}
          <NumberStepper label={t('Standard')} unit={tr(unitWord) || undefined} value={target} onChange={setTarget} min={checkType === 'atMost' ? 0 : 1} />
          <NumberStepper label={t('Light')} unit={tr(unitWord) || undefined} value={lightTarget} onChange={setLightTarget} min={checkType === 'atMost' ? 0 : 1} />
        </>
      ) : (
        <>
          <Field label={t('Standard')} hint={t('Such as 15 minutes')} value={standard} maxLength={60} onChange={(e) => setStandard(e.target.value)} />
          <Field label={t('Light')} hint={t('An easier version, such as 5 minutes')} value={light} maxLength={60} onChange={(e) => setLight(e.target.value)} />
        </>
      )}
      <ChoiceGroup legend={t('How do you check in?')}>
        {CHECK_TYPES.map((c) => (
          <ChoiceRow key={c.value} name="check" label={t(c.label)} hint={t(c.hint)} checked={checkType === c.value} onChange={() => setCheckType(c.value)} />
        ))}
      </ChoiceGroup>
      {/* D39: other “Go without” cards are checked in at the end of the day. */}
      {!old && suit !== 'without' && <CuePicker value={cue} onChange={setCue} />}
      {!complete && <p className="ui-quiet">{t('Fill in each part to save your card.')}</p>}
      {problem && <Refused reason={problem} country={country} />}
      <Button type="submit" disabled={busy || !complete}>
        {t('Save card')}
      </Button>
      {onBack && (
        <Button variant="quiet" onClick={onBack}>
          {t('Back')}
        </Button>
      )}
      {old &&
        (sure ? (
          <div className="ui-stackv">
            <p>{t('Delete this card for good?')}</p>
            <Button variant="outline" disabled={busy} onClick={remove}>
              {t('Yes, delete it')}
            </Button>
            <Button variant="quiet" onClick={() => setSure(false)}>
              {t('Keep it')}
            </Button>
          </div>
        ) : (
          <Button variant="quiet" onClick={() => setSure(true)}>
            {t('Delete card')}
          </Button>
        ))}
    </form>
  )
}
