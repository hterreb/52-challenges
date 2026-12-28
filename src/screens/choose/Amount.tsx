/** How much, after what, and the detail a card asks for. Ends with “Put it in week N”. */
import { useId, useState } from 'react'
import { engine } from '../../domain/engine'
import type { Amount, Challenge, Cue, Level, OwnAmount, Refusal } from '../../domain/types'
import { dispatch, loadState, now } from '../../store'
import { Button, ChoiceGroup, ChoiceRow, Field, NumberStepper } from '../../ui'
import { DETAIL_LABELS } from '../cards/text'
import { CuePicker, emptyCue, toCue, type CueDraft } from './CuePicker'
import { longDate, Refused, refusalSentence } from './text'
import type { Plan } from './usePlan'

const NUMBERS = ['atLeast', 'atMost', 'timer']

export const daysText = ({ activeDays }: Amount) =>
  activeDays === 7 ? 'every day' : `${activeDays} ${activeDays === 1 ? 'day' : 'days'} a week`

function hint(amount: Amount) {
  // “Two this week” already says how many days.
  return amount.activeDays === 7 || amount.text.endsWith('this week') ? amount.text : `${amount.text}, ${daysText(amount)}`
}

interface Props {
  plan: Plan
  week: string
  challenge: Challenge
  initialCue?: CueDraft
  onBack: () => void
  /** Saved. `needsCheck`: its safety question is still to come (D24). */
  onDone: (needsCheck: boolean) => void
}

export function AmountStep({ plan, week, challenge, initialCue, onBack, onDone }: Props) {
  const radios = useId()
  // What is set already: in this week, or since it was saved for later.
  const set: { level: Level; amount: Amount; cue?: Cue; detail?: string } | undefined =
    plan.coming.find((w) => w.week === week && w.challenge.id === challenge.id) ??
    plan.year.saved.find((s) => s.challenge.id === challenge.id)
  const { standard, light, checkType } = challenge
  const counted = NUMBERS.includes(checkType)
  const unit = standard.unit ?? light.unit
  const [level, setLevel] = useState<Level>(set?.level ?? 'standard')
  const [number, setNumber] = useState(set?.amount.target ?? standard.target ?? light.target ?? 10)
  const [words, setWords] = useState(set?.level === 'own' ? set.amount.text : '')
  const [cue, setCue] = useState(initialCue)
  const [detail, setDetail] = useState(set?.detail ?? '')
  const [problem, setProblem] = useState<Refusal | 'notSaved'>()
  const [busy, setBusy] = useState(false)

  const numberText = unit ? `${number} ${number === 1 ? unit.replace(/s$/, '') : unit}` : `${number} a day`
  const ownAmount: OwnAmount = counted ? { text: numberText, target: number, ...(unit && { unit }) } : { text: words.trim() }
  const amount: Amount = level === 'own' ? { ...ownAmount, activeDays: standard.activeDays } : challenge[level]
  const missing = level === 'own' && !ownAmount.text
  const blocked = engine.blocked(plan.state, challenge.id, plan.at)
  const note =
    blocked &&
    (plan.state.settings.hiddenChallenges.includes(challenge.id)
      ? 'You’ve hidden this one. Bring it back in Settings to take it.'
      : refusalSentence(blocked))
  // “Go without” is checked in at the end of the day, so there is nothing to do it after.
  const cued = !challenge.evening || challenge.morning

  const save = async () => {
    setBusy(true)
    setProblem(undefined)
    try {
      const result = await dispatch({
        type: 'planCard',
        week,
        challengeId: challenge.id,
        level,
        ...(level === 'own' && { ownAmount }),
        cue: (cued && cue && toCue(cue)) || set?.cue,
        ...(amount.asks && detail.trim() && { detail: detail.trim() }),
      })
      if (!result.ok) return setProblem(result.reason)
      const after = engine.yearView(await loadState(), now())
      const card = after.coming.find((w) => w.week === week)
      onDone(card ? card.needsCheck : challenge.safety !== undefined)
    } catch {
      setProblem('notSaved')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="ui-quiet">{`Week ${plan.weekNo(week)}, from ${longDate(week)}`}</p>
      <ChoiceGroup legend="How much?" hideLegend>
        <ChoiceRow name={radios} label="Standard" hint={hint(standard)} checked={level === 'standard'} onChange={() => setLevel('standard')} />
        <ChoiceRow name={radios} label="Light" hint={hint(light)} checked={level === 'light'} onChange={() => setLevel('light')} />
        <ChoiceRow
          name={radios}
          label={counted ? 'Your own number' : 'Your own amount'}
          hint="Same days as the card"
          checked={level === 'own'}
          onChange={() => setLevel('own')}
        />
      </ChoiceGroup>
      {level === 'own' &&
        (counted ? (
          <NumberStepper label="Your number" unit={unit ?? 'a day'} value={number} onChange={setNumber} min={checkType === 'atMost' ? 0 : 1} />
        ) : (
          <Field label="Your amount" value={words} maxLength={60} onChange={(e) => setWords(e.target.value)} />
        ))}
      {cued && (
        <>
          {set?.cue && !cue && <p className="ui-quiet">{`Your cue: ${set.cue.text}.`}</p>}
          <CuePicker value={cue ?? emptyCue} onChange={setCue} />
        </>
      )}
      {amount.asks && (
        <Field
          label={DETAIL_LABELS[amount.asks]}
          hint="You can add this later. Only you see it, and it stays on your phone."
          value={detail}
          maxLength={100}
          onChange={(e) => setDetail(e.target.value)}
        />
      )}
      <div className="ui-grow" />
      {challenge.safety && <p className="ui-quiet">There’s a short safety check before its Monday.</p>}
      {note && <p>{note}</p>}
      {missing && <p className="ui-quiet">Type your amount first.</p>}
      {problem && <Refused reason={problem} country={plan.state.settings.country} />}
      <Button disabled={busy || missing || note !== undefined} onClick={save}>
        {`Put it in week ${plan.weekNo(week)}`}
      </Button>
      <Button variant="quiet" onClick={onBack}>
        Back
      </Button>
    </>
  )
}
