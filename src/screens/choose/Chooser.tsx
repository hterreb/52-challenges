/** The card for next week: take it, swap it, hide it or write your own. A safety check follows at once. */
import { useId, useState, type ReactNode } from 'react'
import { engine } from '../../domain/engine'
import type { Amount, OwnAmount, CardView, Challenge, Command, Level, PlannedCard, Refusal, SafetyAsk, TodayView } from '../../domain/types'
import { useNav } from '../../nav'
import { countSwap } from '../../net'
import { dispatch, loadState, now, useAppState, useNow, useToday } from '../../store'
import { Button, CardStrip, ChoiceGroup, ChoiceRow, Field, Notice, NumberStepper } from '../../ui'
import { DETAIL_LABELS } from '../cards/text'
import { Questions } from '../today/Safety'
import { CuePicker, emptyCue, toCue, type CueDraft } from './CuePicker'
import { moreGoodWeeks, refusalSentence, Refused, startLine } from './text'
import './choose.css'

type Take = Omit<Extract<Command, { type: 'planCard' }>, 'type' | 'week' | 'challengeId'>

interface Props {
  title: string
  /** A card the person picked. Without one, it is the planned card of next week. */
  challengeId?: string
  initialCue?: CueDraft
  /** Puts the content in a screen or a sheet. */
  frame: (title: string, children: ReactNode) => ReactNode
}

export function Chooser({ title, challengeId, initialCue, frame }: Props) {
  const state = useAppState()
  const today = useToday()
  const at = useNow()
  const { open, goTo, toast } = useNav()
  const [picked, setPicked] = useState(challengeId)
  const [hidden, setHidden] = useState<Challenge>()
  const [ask, setAsk] = useState<SafetyAsk>()
  const [problem, setProblem] = useState<Refusal | 'notSaved'>()
  const [busy, setBusy] = useState(false)

  if (!state || !today) return frame(title, null)
  const { country } = state.settings
  const week = today.newCardStartsOn
  const planned = today.next?.card
  const challenge = picked ? engine.allChallenges(state).find((c) => c.id === picked) : planned?.challenge
  const problemLine = problem && <Refused reason={problem} country={country} />

  /** True if it was saved. Anything else is shown. */
  const send = async (command: Command) => {
    setBusy(true)
    setProblem(undefined)
    try {
      const result = await dispatch(command)
      if (result.ok) return true
      setProblem(result.reason)
    } catch {
      setProblem('notSaved')
    } finally {
      setBusy(false)
    }
    return false
  }

  const done = (line = startLine(today)) => {
    toast(`Card taken. ${line}`)
    goTo('today')
  }
  const take = async (command: Command, { id }: Challenge) => {
    if (!(await send(command))) return
    // Its question is open from the Monday before, so it can be answered right away (D24).
    const after = engine.todayView(await loadState(), now())
    const open = after.askSafety.find((a) => a.startsOn === week && a.challenge.id === id)
    if (open) setAsk(open)
    else done()
  }

  if (ask) {
    return frame(
      'Before you start',
      <Questions
        ask={ask}
        onDone={(result) => {
          if (result === 'passed') return done()
          if (result === 'later') return done('Its question waits on Today.')
          setAsk(undefined)
          setPicked(undefined)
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
  const swap = async (c: Challenge) => {
    if (!(await send({ type: 'swapWeek', week }))) return
    void countSwap(c.id).catch(() => {})
    setPicked(undefined)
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

  const blocked = engine.blocked(state, challenge.id, at)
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
            : refusalSentence(blocked))
        }
        problem={problemLine}
        busy={busy}
        planned={challenge.id === planned?.challenge.id ? planned : undefined}
        onTake={(card) => take({ type: 'planCard', week, challengeId: challenge.id, ...card }, challenge)}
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
    canSwap: false,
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
  /** Set if this card is the planned one: what is planned stays until it is changed here. */
  planned?: PlannedCard
  /** Why it cannot be taken now. */
  note?: string
  problem: ReactNode
  busy: boolean
  onTake: (card: Take) => void
  onSwap: () => void
  onHide: () => void
}

function Offer({ challenge, today, initialCue, planned, note, problem, busy, onTake, onSwap, onHide }: OfferProps) {
  const { open } = useNav()
  // Unique, because a sheet with the same choices can lie over this screen.
  const radios = useId()
  const { standard, light, checkType } = challenge
  const counted = NUMBERS.includes(checkType)
  const unit = standard.unit ?? light.unit
  const [level, setLevel] = useState<Level>(planned?.level ?? 'standard')
  const [number, setNumber] = useState(planned?.amount.target ?? standard.target ?? light.target ?? 10)
  const [words, setWords] = useState(planned?.level === 'own' ? planned.amount.text : '')
  const [cue, setCue] = useState(initialCue)
  const [detail, setDetail] = useState(planned?.detail ?? '')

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
      {planned?.cue && !cue && <p className="ui-quiet">{`Your cue: ${planned.cue.text}.`}</p>}
      <CuePicker value={cue ?? emptyCue} onChange={setCue} />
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
          onTake({ level, ...(level === 'own' && { ownAmount }), cue: cue ? toCue(cue) : planned?.cue, ...(amount.asks && detail.trim() && { detail }) })
        }
      >
        Take this card
      </Button>
      <div className="ch-row">
        {planned && (
          <Button variant="quiet" disabled={busy} onClick={onSwap}>
            Swap
          </Button>
        )}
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
