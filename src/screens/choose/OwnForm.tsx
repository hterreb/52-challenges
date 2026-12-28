/** Write your own, or change one. The engine screens the words when it is saved (D8). */
import { useState, type FormEvent } from 'react'
import type { Amount, CheckType, Command, DayCount, OwnChallenge, Refusal, Suit } from '../../domain/types'
import { screenOwn } from '../../domain/safety'
import { useNav } from '../../nav'
import { dispatch } from '../../store'
import { Button, ChoiceGroup, ChoiceRow, Field, NumberStepper, ScalePicker, SUIT_NAMES, SuitIcon } from '../../ui'
import { CuePicker, emptyCue, type CueDraft } from './CuePicker'
import { Refused } from './text'

const CHECK_TYPES: { value: CheckType; label: string; hint: string }[] = [
  { value: 'tap', label: 'One tap', hint: 'Just say it’s done' },
  { value: 'atLeast', label: 'Reach a number', hint: 'Such as 10 pages' },
  { value: 'atMost', label: 'Stay under a number', hint: 'Such as 30 minutes on your phone' },
  { value: 'timer', label: 'Use a timer', hint: 'For a number of minutes' },
  { value: 'write', label: 'Write something', hint: 'A few words each day' },
  { value: 'person', label: 'Name a person', hint: 'Who you got in touch with' },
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
      toast('Card deleted.')
      close()
    })

  return (
    <form className="ch-step" onSubmit={save}>
      <Field label="What will you do, or go without?" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
      <fieldset className="ui-group">
        <legend className="ui-legend">Suit</legend>
        <div className="ch-suits">
          {(Object.keys(SUIT_NAMES) as Suit[]).map((s) => (
            <label key={s} className={`ui-chip ui-suit-${s}`}>
              <input type="radio" name="suit" checked={suit === s} onChange={() => setSuit(s)} />
              <span>
                <SuitIcon suit={s} />
                {s === 'people' ? 'People' : SUIT_NAMES[s]}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <ScalePicker legend="Active days a week" max={workout ? 4 : 7} value={activeDays} onChange={(n) => setDays(n as DayCount)} />
      <p className="ui-quiet">The other days are days off. Workouts: four at most.</p>
      {counted ? (
        <>
          {checkType !== 'timer' && (
            <Field label="What are you counting?" hint="Such as pages, glasses or minutes" value={unit} maxLength={20} onChange={(e) => setUnit(e.target.value)} />
          )}
          <NumberStepper label="Standard" unit={unitWord || undefined} value={target} onChange={setTarget} min={checkType === 'atMost' ? 0 : 1} />
          <NumberStepper label="Light" unit={unitWord || undefined} value={lightTarget} onChange={setLightTarget} min={checkType === 'atMost' ? 0 : 1} />
        </>
      ) : (
        <>
          <Field label="Standard" hint="Such as 15 minutes" value={standard} maxLength={60} onChange={(e) => setStandard(e.target.value)} />
          <Field label="Light" hint="An easier version, such as 5 minutes" value={light} maxLength={60} onChange={(e) => setLight(e.target.value)} />
        </>
      )}
      <ChoiceGroup legend="How do you check in?">
        {CHECK_TYPES.map((t) => (
          <ChoiceRow key={t.value} name="check" label={t.label} hint={t.hint} checked={checkType === t.value} onChange={() => setCheckType(t.value)} />
        ))}
      </ChoiceGroup>
      {/* D39: other “Go without” cards are checked in at the end of the day. */}
      {!old && suit !== 'without' && <CuePicker value={cue} onChange={setCue} />}
      {!complete && <p className="ui-quiet">Fill in each part to save your card.</p>}
      {problem && <Refused reason={problem} country={country} />}
      <Button type="submit" disabled={busy || !complete}>
        Save card
      </Button>
      {onBack && (
        <Button variant="quiet" onClick={onBack}>
          Back
        </Button>
      )}
      {old &&
        (sure ? (
          <div className="ui-stackv">
            <p>Delete this card for good?</p>
            <Button variant="outline" disabled={busy} onClick={remove}>
              Yes, delete it
            </Button>
            <Button variant="quiet" onClick={() => setSure(false)}>
              Keep it
            </Button>
          </div>
        ) : (
          <Button variant="quiet" onClick={() => setSure(true)}>
            Delete card
          </Button>
        ))}
    </form>
  )
}
