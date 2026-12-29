/** How much, after what, and the detail a card asks for. Ends with “Put it in week N”. */
import { useId, useState } from 'react'
import { engine } from '../../domain/engine'
import { yearOf } from '../../domain/engine/dates'
import type { Amount, CardSetup, Challenge, Cue, Level, OwnAmount, Refusal } from '../../domain/types'
import { dispatch, loadState, now } from '../../store'
import { Button, ChoiceGroup, ChoiceRow, Field, NumberStepper } from '../../ui'
import { amountText, DETAIL_LABELS, LIMIT_HINT } from '../cards/text'
import { CuePicker, draftOf, toCue, type CueDraft } from './CuePicker'
import { longDate, Refused, refusalSentence } from './text'
import type { Plan } from './usePlan'

const NUMBERS = ['atLeast', 'atMost', 'timer']

interface Props {
  plan: Plan
  week: string
  challenge: Challenge
  initialCue?: CueDraft
  onBack: () => void
  /** Saved. `needsCheck`: its safety question is still to come (D24). */
  onDone?: (needsCheck: boolean) => void
  /** Takes the card for a swap in this week (D62), instead of planning it. */
  onSwap?: (card: CardSetup) => Promise<Refusal | 'notSaved' | undefined | void>
}

export function AmountStep({ plan, week, challenge, initialCue, onBack, onDone, onSwap }: Props) {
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
      const card: CardSetup = {
        challengeId: challenge.id,
        level,
        ...(level === 'own' && { ownAmount }),
        cue: (cued && cue && toCue(cue)) || set?.cue,
        ...(amount.asks && detail.trim() && { detail: detail.trim() }),
      }
      if (onSwap) return setProblem((await onSwap(card)) || undefined)
      const result = await dispatch({ type: 'planCard', week, ...card })
      if (!result.ok) return setProblem(result.reason)
      const after = await loadState()
      const planned = engine.yearView(after, now(), yearOf(week)).coming.find((w) => w.week === week)
      const asksNow = engine.todayView(after, now()).askSafety.some((a) => a.startsOn === week)
      onDone?.(planned ? planned.needsCheck : asksNow || challenge.safety !== undefined)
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
        <ChoiceRow name={radios} label="Standard" hint={amountText(standard)} checked={level === 'standard'} onChange={() => setLevel('standard')} />
        <ChoiceRow name={radios} label="Light" hint={amountText(light)} checked={level === 'light'} onChange={() => setLevel('light')} />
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
          <CuePicker value={cue ?? draftOf(set?.cue)} onChange={setCue} />
        </>
      )}
      {amount.asks && (
        <Field
          label={amount.asks === 'time' ? 'What time is your bedtime?' : DETAIL_LABELS[amount.asks]}
          type={amount.asks === 'time' ? 'time' : 'text'}
          hint={`${amount.asks === 'limit' ? `${LIMIT_HINT} ` : ''}You can add this later. Only you see it, and it stays on your phone.`}
          value={detail}
          maxLength={100}
          onChange={(e) => setDetail(e.target.value)}
        />
      )}
      <div className="ui-grow" />
      {challenge.safety && !onSwap && (
        <p className="ui-quiet">{`There’s a short safety check before ${week === plan.thisMonday ? 'your first check-in' : 'its Monday'}.`}</p>
      )}
      {note && <p>{note}</p>}
      {missing && <p className="ui-quiet">Type your amount first.</p>}
      {problem && <Refused reason={problem} country={plan.state.settings.country} />}
      <Button disabled={busy || missing || note !== undefined} onClick={save}>
        {onSwap ? 'Swap for 1 boon' : `Put it in week ${plan.weekNo(week)}`}
      </Button>
      <Button variant="quiet" onClick={onBack}>
        Back
      </Button>
    </>
  )
}
