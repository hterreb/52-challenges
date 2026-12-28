/** One card on offer: take, swap, hide or write your own, with the safety check in between. */
import { useId, useState, type ReactNode } from 'react'
import { engine } from '../../domain/engine'
import { safetyChecks, screenOwn } from '../../domain/safety'
import type { Amount, OwnAmount, CardView, Challenge, Command, Level, Refusal, SafetyKind, TodayView } from '../../domain/types'
import { useNav } from '../../nav'
import { countSwap, leaveUncounted } from '../../net'
import { dispatch, useAppState, useNow, useToday } from '../../store'
import { Button, CardStrip, ChoiceGroup, ChoiceRow, Field, Notice, NumberStepper } from '../../ui'
import { DETAIL_LABELS } from '../cards/text'
import { CuePicker, emptyCue, toCue, type CueDraft } from './CuePicker'
import { SafetyAdvice, SafetyQuestion } from './Safety'
import { moreGoodWeeks, refusalSentence, Refused, startLine } from './text'
import './choose.css'

type Take = Extract<Command, { type: 'takeCard' }>

interface Check {
  command: Take
  challenge: Challenge
  /** Checks still to answer, the one on screen first. */
  kinds: SafetyKind[]
  advice: boolean
}

interface Props {
  title: string
  /** A card the person picked. Without one, the app suggests. */
  challengeId?: string
  initialCue?: CueDraft
  /** Puts the content in a screen or a sheet. */
  frame: (title: string, children: ReactNode) => ReactNode
}

export function Chooser({ title, challengeId, initialCue, frame }: Props) {
  const state = useAppState()
  const today = useToday()
  const now = useNow()
  const { open, goTo, toast } = useNav()
  const [picked, setPicked] = useState(challengeId)
  const [skipped, setSkipped] = useState<string[]>([])
  const [hidden, setHidden] = useState<Challenge>()
  const [check, setCheck] = useState<Check>()
  const [problem, setProblem] = useState<Refusal | 'notSaved'>()
  const [busy, setBusy] = useState(false)

  if (!state || !today) return frame(title, null)
  const { country } = state.settings
  const challenge = picked ? engine.allChallenges(state).find((c) => c.id === picked) : engine.suggest(state, now, skipped)
  const problemLine = problem && <Refused reason={problem} country={country} goodWeeksToAdd={today.goodWeeksToAdd} />

  /** True if it was saved. Anything else is shown. */
  const send = async (command: Command, onRefused?: (reason: Refusal) => boolean) => {
    setBusy(true)
    setProblem(undefined)
    try {
      const result = await dispatch(command)
      if (result.ok) return true
      if (!onRefused?.(result.reason)) setProblem(result.reason)
    } catch {
      setProblem('notSaved')
    } finally {
      setBusy(false)
    }
    return false
  }

  const take = async (command: Take, offered: Challenge) => {
    const saved = await send(command, (reason) => {
      // The engine says whether a check is needed. An own amount can bring up one of its own (D8).
      if (reason !== 'needsSafetyCheck' || command.safetyPassed) return false
      const amount = command.ownAmount && { ...command.ownAmount, activeDays: offered.standard.activeDays }
      const fromAmount = amount && screenOwn({ name: offered.name, title: offered.title, standard: amount, light: amount }).safety
      const kinds = [...new Set([fromAmount, offered.safety].filter((k) => k !== undefined))]
      if (!kinds.length) return false
      setCheck({ command, challenge: offered, kinds, advice: false })
      return true
    })
    if (!saved) return
    toast(`Card taken. ${startLine(today)}`)
    goTo('today')
  }

  const another = () => {
    if (check) setSkipped((all) => [...all, check.challenge.id])
    setCheck(undefined)
    setPicked(undefined)
    setProblem(undefined)
  }

  if (check) {
    const kind = check.kinds[0]!
    const shared = {
      kind,
      country,
      busy,
      problem: problemLine,
      onOther: another,
      onPass: () => {
        const rest = check.kinds.slice(1)
        if (rest.length) setCheck({ ...check, kinds: rest, advice: false })
        else void take({ ...check.command, safetyPassed: true }, check.challenge)
      },
    }
    if (check.advice) return frame(safetyChecks[kind].advice!.title, <SafetyAdvice key="advice" {...shared} />)
    return frame(
      'Before you start',
      <SafetyQuestion
        key={kind}
        {...shared}
        suit={check.challenge.suit}
        onSome={() => {
          setCheck({ ...check, advice: true })
          // Only that the card is hidden is saved, never the answer.
          if (!safetyChecks[kind].blocks) return
          // Before the save, so that the hide is never counted (D44).
          leaveUncounted(check.challenge.id)
          void send({ type: 'hideChallenge', challengeId: check.challenge.id })
        }}
      />,
    )
  }

  const hide = async (c: Challenge) => {
    if (!(await send({ type: 'hideChallenge', challengeId: c.id }))) return
    setHidden(c)
    setPicked(undefined)
  }
  const undo = async (c: Challenge) => {
    if (!(await send({ type: 'unhideChallenge', challengeId: c.id }))) return
    setHidden(undefined)
    setPicked(c.id)
  }
  const swap = (c: Challenge) => {
    const next = [...skipped, c.id]
    const offer = engine.suggest(state, now, next)
    if (!offer || offer.id === c.id) return toast('That’s the only one left for now.')
    setSkipped(next)
    void countSwap(c.id).catch(() => {})
    setPicked(undefined)
    setProblem(undefined)
  }

  const undoNotice = hidden && (
    <Notice
      title={`${hidden.title} is hidden`}
      actions={
        <Button variant="outline" disabled={busy} onClick={() => undo(hidden)}>
          Undo
        </Button>
      }
    >
      You can also bring it back in Settings.
    </Notice>
  )

  if (!challenge) {
    const full = today.cards.length >= 3
    return frame(
      title,
      <>
        {undoNotice}
        {problemLine}
        <p>
          <b>No card to suggest right now.</b>
        </p>
        <p>
          {today.goodWeeksToAdd
            ? moreGoodWeeks(today.goodWeeksToAdd)
            : full
              ? refusalSentence('stackFull')
              : 'You can write your own, or bring back hidden cards and topics in Settings.'}
        </p>
        <div className="ui-grow" />
        <div className="ui-stackv">
          <Button onClick={() => open('own')}>Write my own</Button>
          <Button variant="outline" onClick={() => open('settings')}>
            Open Settings
          </Button>
        </div>
      </>,
    )
  }

  const blocked = engine.blocked(state, challenge.id, now)
  return frame(
    title,
    <>
      {undoNotice}
      <Offer
        key={challenge.id}
        challenge={challenge}
        today={today}
        initialCue={challenge.id === challengeId ? initialCue : undefined}
        note={
          blocked &&
          (state.settings.hiddenChallenges.includes(challenge.id)
            ? 'You’ve hidden this one. Bring it back in Settings to take it.'
            : refusalSentence(blocked, today.goodWeeksToAdd))
        }
        problem={problemLine}
        busy={busy}
        onTake={(command) => take(command, challenge)}
        onSwap={() => swap(challenge)}
        onHide={() => hide(challenge)}
      />
    </>,
  )
}

/** A card that is not taken yet, drawn like a real one. */
function preview(challenge: Challenge, amount: Amount): CardView {
  return {
    runId: challenge.id,
    challenge,
    level: 'standard',
    amount,
    corner: 1,
    goodWeeks: 0,
    stage: 'new',
    pips: Array(7).fill('open'),
    count: 0,
    needed: amount.activeDays,
    doneToday: false,
    canCheckIn: false,
    canRest: false,
    canUndo: false,
    restLeft: 7 - amount.activeDays,
    pastDays: [],
    showSafetyReminder: false,
    joined: false,
    nextLevel: 'standard',
    nextAmount: amount,
    lightNow: false,
    lightCostsBoon: false,
    waitsForSafety: false,
    journal: [],
    label: `${challenge.title}. ${amount.activeDays} ${amount.activeDays === 1 ? 'day' : 'days'} a week.`,
  }
}

const NUMBERS = ['atLeast', 'atMost', 'timer']

function hint(amount: Amount) {
  // “Two this week” already says how many days.
  return amount.activeDays === 7 || amount.text.endsWith('this week') ? amount.text : `${amount.text}, ${amount.activeDays} ${amount.activeDays === 1 ? 'day' : 'days'} a week`
}

interface OfferProps {
  challenge: Challenge
  today: TodayView
  initialCue?: CueDraft
  /** Why it cannot be taken now. */
  note?: string
  problem: ReactNode
  busy: boolean
  onTake: (command: Take) => void
  onSwap: () => void
  onHide: () => void
}

function Offer({ challenge, today, initialCue, note, problem, busy, onTake, onSwap, onHide }: OfferProps) {
  const { open } = useNav()
  // Unique, because a sheet with the same choices can lie over this screen.
  const radios = useId()
  const { standard, light, checkType } = challenge
  const counted = NUMBERS.includes(checkType)
  const unit = standard.unit ?? light.unit
  const [level, setLevel] = useState<Level>('standard')
  const [number, setNumber] = useState(standard.target ?? light.target ?? 10)
  const [words, setWords] = useState('')
  const [cue, setCue] = useState(initialCue ?? emptyCue)
  const [detail, setDetail] = useState('')

  const numberText = unit ? `${number} ${number === 1 ? unit.replace(/s$/, '') : unit}` : `${number} a day`
  const ownAmount: OwnAmount = counted
    ? { text: numberText, target: number, ...(unit && { unit }) }
    : { text: words.trim() }
  const amount: Amount = level === 'own' ? { ...ownAmount, activeDays: standard.activeDays } : challenge[level]
  const missing = level === 'own' && !ownAmount.text

  return (
    <>
      <div className="ch-preview">
        <CardStrip card={preview(challenge, amount)} />
        <ChoiceGroup legend="How much?" hideLegend>
          <ChoiceRow name={radios} label="Standard" hint={hint(standard)} checked={level === 'standard'} onChange={() => setLevel('standard')} />
          <ChoiceRow name={radios} label="Light" hint={hint(light)} checked={level === 'light'} onChange={() => setLevel('light')} />
          <ChoiceRow name={radios} label={counted ? 'My own number' : 'My own amount'} checked={level === 'own'} onChange={() => setLevel('own')} />
        </ChoiceGroup>
      </div>
      {level === 'own' &&
        (counted ? (
          <NumberStepper label="My number" unit={unit ?? 'a day'} value={number} onChange={setNumber} min={checkType === 'atMost' ? 0 : 1} />
        ) : (
          <Field label="My amount" value={words} maxLength={60} onChange={(e) => setWords(e.target.value)} />
        ))}
      <CuePicker value={cue} onChange={setCue} />
      {amount.asks && (
        <Field
          label={DETAIL_LABELS[amount.asks]}
          hint="You can also add this later."
          value={detail}
          maxLength={100}
          onChange={(e) => setDetail(e.target.value)}
        />
      )}
      <div className="ui-grow" />
      {note ? <p>{note}</p> : <p className="ui-quiet">{startLine(today)}</p>}
      {missing && <p className="ui-quiet">Type your amount first.</p>}
      {problem}
      <Button
        disabled={busy || missing || note !== undefined}
        onClick={() =>
          onTake({ type: 'takeCard', challengeId: challenge.id, level, ...(level === 'own' && { ownAmount }), cue: toCue(cue), ...(amount.asks && detail.trim() && { detail }) })
        }
      >
        Take this card
      </Button>
      <div className="ch-row">
        <Button variant="quiet" disabled={busy} onClick={onSwap}>
          Swap
        </Button>
        <Button variant="quiet" disabled={busy} onClick={onHide}>
          Hide
        </Button>
        <Button variant="quiet" onClick={() => open('own')}>
          Write my own
        </Button>
      </div>
    </>
  )
}
